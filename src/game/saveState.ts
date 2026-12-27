// The single source of truth for player progress. Every scene reads from
// and writes to a SaveState; the SaveBackend hides where it actually lives.
//
// Three backends ship today:
// - LocalStorageBackend: device-local cache, works offline, always written.
// - SupabaseBackend: cross-device cloud sync, requires sign-in.
// - SyncedBackend: composes the two with timestamp-aware union merging,
//   mirroring cloud wins back to localStorage and serializing cloud writes.

import { supabase } from "./supabaseClient";

export interface RealmProgress {
  cleared: boolean;
  choices: Record<string, string>;
  /** True once the §5.5.10 Quiet Lord intrusion has fired in this realm. */
  quietLordIntruded?: boolean;
  /** True once the boss-defeat fragment flash has fired for this realm. */
  quietLordFragmentRevealed?: boolean;
}

export interface KeyStat {
  hits: number;
  misses: number;
  /** Sum of sampled inter-keystroke latencies (ms) for slow-key adaptivity. */
  totalMs?: number;
  /** Number of latency samples folded into `totalMs`. */
  latencySamples?: number;
}

export interface AudioMix {
  music: number;    // 0..1
  sfx: number;      // 0..1
  voice: number;    // 0..1
  ambience: number; // 0..1
}

export interface AccessibilitySettings {
  slowMode: boolean;
  typingFont: "serif" | "sans";
  wordSize: "standard" | "large";
  highContrastPlates: boolean;
  reducedMotion: boolean;
}

export interface CodexState {
  discoveredRelics: string[];
  discoveredCompanions: string[];
  discoveredLore: string[];
  discoveredPhrases: string[];
  runsCompleted: number;
}

export interface SaveState {
  schemaVersion: number;
  profileName: string;
  /** Customizable brass typewriter name (§5.5.12). Defaults to "Bjarn". */
  typewriterName: string;
  typewriterAwakened: boolean;
  /** §5.5.2 — Wren is gender-selectable. */
  wrenGender: "girl" | "boy" | null;
  /** Optional player-assigned names for each companion id. */
  companionNames: Record<string, string>;
  /** When true, the player has vowed to enter the Great Battle bare-satchel. */
  walkAloneVow: boolean;
  realms: Record<string, RealmProgress>;
  satchel: string[];
  keyStats: Record<string, KeyStat>;
  almanacLore: string[];
  difficulty: Difficulty;
  audioLevel: AudioLevel;
  audioMix: AudioMix;
  accessibility: AccessibilitySettings;
  /** Persistent cross-NG+ discoveries so replays accumulate a full codex. */
  codex: CodexState;
  updatedAt: number;
}

export type AudioLevel = "loud" | "medium" | "quiet" | "off";
export type Difficulty = "forgiving" | "standard" | "purist";

const VALID_AUDIO_LEVELS = new Set<AudioLevel>(["loud", "medium", "quiet", "off"]);
const VALID_DIFFICULTIES = new Set<Difficulty>(["forgiving", "standard", "purist"]);

export const CURRENT_SCHEMA_VERSION = 2;

export function defaultAudioMix(): AudioMix {
  return { music: 0.75, sfx: 0.85, voice: 0.9, ambience: 0.6 };
}

export function defaultAccessibility(): AccessibilitySettings {
  return {
    slowMode: false,
    typingFont: "serif",
    wordSize: "standard",
    highContrastPlates: false,
    reducedMotion: false,
  };
}

export function emptyCodex(): CodexState {
  return {
    discoveredRelics: [],
    discoveredCompanions: [],
    discoveredLore: [],
    discoveredPhrases: [],
    runsCompleted: 0,
  };
}

export function emptySave(profileName = "Wren"): SaveState {
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    profileName,
    typewriterName: "Bjarn",
    typewriterAwakened: false,
    wrenGender: null,
    companionNames: {},
    walkAloneVow: false,
    realms: {},
    satchel: [],
    keyStats: {},
    almanacLore: [],
    difficulty: "standard",
    audioLevel: "medium",
    audioMix: defaultAudioMix(),
    accessibility: defaultAccessibility(),
    codex: emptyCodex(),
    updatedAt: Date.now(),
  };
}

type RawSave = Record<string, unknown>;

function readSchemaVersion(raw: RawSave): number {
  const v = raw.schemaVersion;
  return typeof v === "number" && Number.isFinite(v) ? v : 0;
}

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return typeof val === "object" && val !== null && !Array.isArray(val);
}

function stringArray(val: unknown): string[] {
  if (!Array.isArray(val)) return [];
  return [...new Set(val.filter((x): x is string => typeof x === "string"))];
}

function clamp01(val: unknown, fallback: number): number {
  if (typeof val !== "number" || !Number.isFinite(val)) return fallback;
  return Math.max(0, Math.min(1, val));
}

function sanitizeKeyStats(val: unknown): Record<string, KeyStat> {
  if (!isPlainObject(val)) return {};
  const out: Record<string, KeyStat> = {};
  for (const [k, rawStat] of Object.entries(val)) {
    if (!isPlainObject(rawStat)) continue;
    const hits = typeof rawStat.hits === "number" && Number.isFinite(rawStat.hits) ? Math.max(0, Math.floor(rawStat.hits)) : 0;
    const misses = typeof rawStat.misses === "number" && Number.isFinite(rawStat.misses) ? Math.max(0, Math.floor(rawStat.misses)) : 0;
    const stat: KeyStat = { hits, misses };
    if (typeof rawStat.totalMs === "number" && Number.isFinite(rawStat.totalMs) && rawStat.totalMs >= 0) {
      stat.totalMs = rawStat.totalMs;
    }
    if (typeof rawStat.latencySamples === "number" && Number.isFinite(rawStat.latencySamples) && rawStat.latencySamples >= 0) {
      stat.latencySamples = Math.floor(rawStat.latencySamples);
    }
    out[k] = stat;
  }
  return out;
}

function sanitizeRealms(val: unknown): Record<string, RealmProgress> {
  if (!isPlainObject(val)) return {};
  const out: Record<string, RealmProgress> = {};
  for (const [id, rawRealm] of Object.entries(val)) {
    if (!isPlainObject(rawRealm)) continue;
    const choices: Record<string, string> = {};
    if (isPlainObject(rawRealm.choices)) {
      for (const [ck, cv] of Object.entries(rawRealm.choices)) {
        if (typeof cv === "string") choices[ck] = cv;
      }
    }
    out[id] = {
      cleared: rawRealm.cleared === true,
      choices,
      ...(rawRealm.quietLordIntruded === true ? { quietLordIntruded: true } : {}),
      ...(rawRealm.quietLordFragmentRevealed === true ? { quietLordFragmentRevealed: true } : {}),
    };
  }
  return out;
}

function sanitizeSave(raw: RawSave): SaveState {
  const base = emptySave(
    typeof raw.profileName === "string" && raw.profileName.trim()
      ? raw.profileName.trim().slice(0, 24)
      : "Wren",
  );
  const rawMix = isPlainObject(raw.audioMix) ? raw.audioMix : {};
  const defMix = defaultAudioMix();
  const rawAcc = isPlainObject(raw.accessibility) ? raw.accessibility : {};
  const rawCodex = isPlainObject(raw.codex) ? raw.codex : {};
  const rawNames = isPlainObject(raw.companionNames) ? raw.companionNames : {};
  const companionNames: Record<string, string> = {};
  for (const [k, v] of Object.entries(rawNames)) {
    if (typeof v === "string" && v.trim()) companionNames[k] = v.trim().slice(0, 20);
  }
  const difficulty = VALID_DIFFICULTIES.has(raw.difficulty as Difficulty)
    ? (raw.difficulty as Difficulty)
    : base.difficulty;
  const audioLevel = VALID_AUDIO_LEVELS.has(raw.audioLevel as AudioLevel)
    ? (raw.audioLevel as AudioLevel)
    : base.audioLevel;
  const wrenGender = raw.wrenGender === "boy" || raw.wrenGender === "girl" ? raw.wrenGender : null;

  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    profileName: base.profileName,
    typewriterName:
      typeof raw.typewriterName === "string" && raw.typewriterName.trim()
        ? raw.typewriterName.trim().slice(0, 20)
        : "Bjarn",
    typewriterAwakened: raw.typewriterAwakened === true,
    wrenGender,
    companionNames,
    walkAloneVow: raw.walkAloneVow === true,
    realms: sanitizeRealms(raw.realms),
    satchel: stringArray(raw.satchel),
    keyStats: sanitizeKeyStats(raw.keyStats),
    almanacLore: stringArray(raw.almanacLore),
    difficulty,
    audioLevel,
    audioMix: {
      music: clamp01(rawMix.music, defMix.music),
      sfx: clamp01(rawMix.sfx, defMix.sfx),
      voice: clamp01(rawMix.voice, defMix.voice),
      ambience: clamp01(rawMix.ambience, defMix.ambience),
    },
    accessibility: {
      slowMode: rawAcc.slowMode === true,
      typingFont: rawAcc.typingFont === "sans" ? "sans" : "serif",
      wordSize: rawAcc.wordSize === "large" ? "large" : "standard",
      highContrastPlates: rawAcc.highContrastPlates === true,
      reducedMotion: rawAcc.reducedMotion === true,
    },
    codex: {
      discoveredRelics: stringArray(rawCodex.discoveredRelics),
      discoveredCompanions: stringArray(rawCodex.discoveredCompanions),
      discoveredLore: stringArray(rawCodex.discoveredLore),
      discoveredPhrases: stringArray(rawCodex.discoveredPhrases),
      runsCompleted:
        typeof rawCodex.runsCompleted === "number" && Number.isFinite(rawCodex.runsCompleted)
          ? Math.max(0, Math.floor(rawCodex.runsCompleted))
          : 0,
    },
    updatedAt:
      typeof raw.updatedAt === "number" && Number.isFinite(raw.updatedAt)
        ? raw.updatedAt
        : Date.now(),
  };
}

/**
 * Bring a raw loaded save up to CURRENT_SCHEMA_VERSION by walking an explicit
 * version ladder (v0 -> v1 -> v2). Defensive against corrupt/null fields.
 */
export function migrate(raw: RawSave): SaveState {
  if (!isPlainObject(raw)) return emptySave();
  let state: RawSave = { ...raw };
  while (readSchemaVersion(state) < CURRENT_SCHEMA_VERSION) {
    switch (readSchemaVersion(state)) {
      case 0:
        state = migrateV0ToV1(state);
        break;
      case 1:
        state = migrateV1ToV2(state);
        break;
      default:
        state = { ...state, schemaVersion: CURRENT_SCHEMA_VERSION };
        break;
    }
  }
  return sanitizeSave(state);
}

function migrateV0ToV1(raw: RawSave): RawSave {
  const next: RawSave = { ...raw };
  if (typeof next.purist === "boolean") {
    next.difficulty = next.purist ? "purist" : "standard";
    delete next.purist;
  }
  next.schemaVersion = 1;
  return next;
}

function migrateV1ToV2(raw: RawSave): RawSave {
  const existingLore = stringArray(raw.almanacLore);
  const existingSatchel = stringArray(raw.satchel);
  const rawCodex = isPlainObject(raw.codex) ? raw.codex : {};
  const next: RawSave = {
    ...raw,
    typewriterName: typeof raw.typewriterName === "string" ? raw.typewriterName : "Bjarn",
    companionNames: isPlainObject(raw.companionNames) ? raw.companionNames : {},
    walkAloneVow: raw.walkAloneVow === true,
    audioMix: isPlainObject(raw.audioMix) ? raw.audioMix : defaultAudioMix(),
    accessibility: isPlainObject(raw.accessibility) ? raw.accessibility : defaultAccessibility(),
    codex: {
      discoveredRelics: [...new Set([...stringArray(rawCodex.discoveredRelics), ...existingSatchel])],
      discoveredCompanions: stringArray(rawCodex.discoveredCompanions),
      discoveredLore: [...new Set([...stringArray(rawCodex.discoveredLore), ...existingLore])],
      discoveredPhrases: stringArray(rawCodex.discoveredPhrases),
      runsCompleted: typeof rawCodex.runsCompleted === "number" ? rawCodex.runsCompleted : 0,
    },
    schemaVersion: 2,
  };
  return next;
}

/** Merge two SaveStates preferring the newer `updatedAt` for scalar/run fields
 *  while union-merging cumulative collections (`almanacLore`, `codex`) and
 *  keeping the higher-count `keyStats` per key so offline play is never lost. */
export function mergeSaves(localRaw: SaveState, cloudRaw: SaveState): SaveState {
  const local = migrate(localRaw as unknown as RawSave);
  const cloud = migrate(cloudRaw as unknown as RawSave);
  const winner = local.updatedAt > cloud.updatedAt ? local : cloud;
  const loser = winner === local ? cloud : local;

  const keyStats: Record<string, KeyStat> = { ...loser.keyStats };
  for (const [k, wStat] of Object.entries(winner.keyStats)) {
    const lStat = keyStats[k];
    if (!lStat) {
      keyStats[k] = { ...wStat };
      continue;
    }
    keyStats[k] = {
      hits: Math.max(wStat.hits, lStat.hits),
      misses: Math.max(wStat.misses, lStat.misses),
      totalMs: Math.max(wStat.totalMs ?? 0, lStat.totalMs ?? 0),
      latencySamples: Math.max(wStat.latencySamples ?? 0, lStat.latencySamples ?? 0),
    };
  }

  return {
    ...winner,
    almanacLore: [...new Set([...winner.almanacLore, ...loser.almanacLore])],
    keyStats,
    codex: {
      discoveredRelics: [...new Set([...winner.codex.discoveredRelics, ...loser.codex.discoveredRelics])],
      discoveredCompanions: [...new Set([...winner.codex.discoveredCompanions, ...loser.codex.discoveredCompanions])],
      discoveredLore: [...new Set([...winner.codex.discoveredLore, ...loser.codex.discoveredLore])],
      discoveredPhrases: [...new Set([...winner.codex.discoveredPhrases, ...loser.codex.discoveredPhrases])],
      runsCompleted: Math.max(winner.codex.runsCompleted, loser.codex.runsCompleted),
    },
    updatedAt: Math.max(local.updatedAt, cloud.updatedAt),
  };
}

export interface SaveBackend {
  load(): Promise<SaveState | null>;
  save(state: SaveState): Promise<void>;
  /** Optional immediate cloud push (used on realm clear / reset / pagehide). */
  flush?(state: SaveState): Promise<void>;
}

const STORAGE_KEY = "portalwrights-almanac.save.v1";
const SUPABASE_TABLE = "player_saves";
const LAST_KNOWN_GOOD_KEY = "portalwrights-almanac.save.v1.lkg";

export function snapshotLastKnownGood(): void {
  try {
    const current = localStorage.getItem(STORAGE_KEY);
    if (current !== null) {
      localStorage.setItem(LAST_KNOWN_GOOD_KEY, current);
    }
  } catch {
    // Best-effort only; ignore quota/availability failures.
  }
}

export function loadLastKnownGood(): SaveState | null {
  try {
    const raw = localStorage.getItem(LAST_KNOWN_GOOD_KEY);
    return raw ? (JSON.parse(raw) as SaveState) : null;
  } catch {
    return null;
  }
}

const CLOUD_LOAD_TIMEOUT_MS = 4000;
const LOCAL_FLUSH_MS = 500;
const CLOUD_FLUSH_MS = 5000;

export class LocalStorageBackend implements SaveBackend {
  async load(): Promise<SaveState | null> {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const parsed: unknown = JSON.parse(raw);
      return isPlainObject(parsed) ? (parsed as unknown as SaveState) : null;
    } catch {
      return null;
    }
  }

  async save(state: SaveState): Promise<void> {
    try {
      snapshotLastKnownGood();
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Private mode / quota exceeded — keep running in memory without throwing.
    }
  }
}

export class SupabaseBackend implements SaveBackend {
  private writeChain: Promise<void> = Promise.resolve();

  async load(userIdOverride?: string): Promise<SaveState | null> {
    const userId = userIdOverride ?? (await this.getUserId());
    if (!userId) return null;
    const { data, error } = await supabase
      .from(SUPABASE_TABLE)
      .select("state")
      .eq("user_id", userId)
      .maybeSingle();
    if (error || !data || !isPlainObject(data.state)) return null;
    return data.state as unknown as SaveState;
  }

  async save(state: SaveState): Promise<void> {
    const snapshot = JSON.parse(JSON.stringify(state)) as SaveState;
    // Serialize cloud writes so an older slow upsert cannot overwrite a newer one.
    this.writeChain = this.writeChain
      .then(async () => {
        const userId = await this.getUserId();
        if (!userId) return;
        const { error } = await supabase
          .from(SUPABASE_TABLE)
          .upsert({ user_id: userId, state: snapshot }, { onConflict: "user_id" });
        if (error) {
          console.warn("[saveState] cloud upsert failed:", error.message);
        }
      })
      .catch((err) => {
        console.warn("[saveState] cloud write error:", err);
      });
    return this.writeChain;
  }

  private async getUserId(): Promise<string | undefined> {
    const { data: sessionData } = await supabase.auth.getSession();
    return sessionData.session?.user.id;
  }
}

export class SyncedBackend implements SaveBackend {
  private cloudTimer: number | null = null;
  private latestPending: SaveState | null = null;

  constructor(
    private readonly local: LocalStorageBackend = new LocalStorageBackend(),
    private readonly cloud: SupabaseBackend = new SupabaseBackend(),
  ) {}

  async load(): Promise<SaveState | null> {
    const FALLBACK = Symbol("local-fallback");
    let timedOut = false;
    const cloudPromise = this.loadViaCloud(() => timedOut).catch(() => FALLBACK);
    const timeout = new Promise<typeof FALLBACK>((resolve) =>
      window.setTimeout(() => {
        timedOut = true;
        resolve(FALLBACK);
      }, CLOUD_LOAD_TIMEOUT_MS),
    );
    const result = await Promise.race([cloudPromise, timeout]);
    return typeof result === "symbol" ? this.local.load() : result;
  }

  private async loadViaCloud(isTimedOut: () => boolean): Promise<SaveState | null> {
    const { data: sessionData } = await supabase.auth.getSession();
    const userId = sessionData.session?.user.id;
    const localState = await this.local.load();
    if (!userId) return localState;

    const cloudState = await this.cloud.load(userId);
    if (isTimedOut()) return localState;

    if (cloudState && localState) {
      const merged = mergeSaves(localState, cloudState);
      await this.local.save(merged);
      if (localState.updatedAt > cloudState.updatedAt) {
        void this.cloud.save(merged);
      }
      return merged;
    }
    if (cloudState) {
      const migrated = migrate(cloudState as unknown as RawSave);
      await this.local.save(migrated);
      return migrated;
    }
    if (localState) {
      await this.cloud.save(localState);
    }
    return localState;
  }

  async save(state: SaveState): Promise<void> {
    await this.local.save(state);
    this.latestPending = state;
    if (this.cloudTimer === null) {
      this.cloudTimer = window.setTimeout(() => {
        this.cloudTimer = null;
        if (this.latestPending) {
          const toSend = this.latestPending;
          this.latestPending = null;
          void this.cloud.save(toSend);
        }
      }, CLOUD_FLUSH_MS);
    }
  }

  async flush(state: SaveState): Promise<void> {
    if (this.cloudTimer !== null) {
      window.clearTimeout(this.cloudTimer);
      this.cloudTimer = null;
    }
    this.latestPending = null;
    await this.local.save(state);
    await this.cloud.save(state);
  }
}

export class SaveStore {
  private state: SaveState;
  private flushTimer: number | null = null;
  private static unloadBound = false;
  private static activeStore: SaveStore | null = null;

  constructor(
    private readonly backend: SaveBackend,
    initial: SaveState,
  ) {
    this.state = initial;
    SaveStore.activeStore = this;
    SaveStore.bindUnloadFlush();
  }

  private static bindUnloadFlush(): void {
    if (SaveStore.unloadBound || typeof window === "undefined") return;
    SaveStore.unloadBound = true;
    const flushActive = (): void => {
      const store = SaveStore.activeStore;
      if (store) void store.flushNow();
    };
    window.addEventListener("pagehide", flushActive);
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "hidden") flushActive();
      });
    }
  }

  static async load(backend: SaveBackend): Promise<SaveStore> {
    const loaded = await backend.load();
    let state: SaveState;
    if (loaded) {
      snapshotLastKnownGood();
      state = migrate(loaded as unknown as RawSave);
    } else {
      state = emptySave();
    }
    return new SaveStore(backend, state);
  }

  get(): Readonly<SaveState> {
    return this.state;
  }

  update(mutator: (s: SaveState) => void): void {
    mutator(this.state);
    this.state.updatedAt = Date.now();
    this.scheduleFlush();
  }

  recordKeystroke(key: string, hit: boolean, latencyMs?: number): void {
    this.update((s) => {
      const stat = s.keyStats[key] ?? { hits: 0, misses: 0 };
      if (hit) {
        stat.hits += 1;
        if (latencyMs !== undefined && Number.isFinite(latencyMs) && latencyMs > 0) {
          stat.totalMs = (stat.totalMs ?? 0) + latencyMs;
          stat.latencySamples = (stat.latencySamples ?? 0) + 1;
        }
      } else {
        stat.misses += 1;
      }
      s.keyStats[key] = stat;
    });
  }

  /** Immediately flush pending local + cloud writes. Use on realm clear,
   *  save reset, and tab hide/unload so progress is never dropped. */
  async flushNow(): Promise<void> {
    if (this.flushTimer !== null) {
      window.clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }
    if (this.backend.flush) {
      await this.backend.flush(this.state);
    } else {
      await this.backend.save(this.state);
    }
  }

  private scheduleFlush(): void {
    if (this.flushTimer !== null) return;
    this.flushTimer = window.setTimeout(() => {
      this.flushTimer = null;
      void this.backend.save(this.state);
    }, LOCAL_FLUSH_MS);
  }
}
