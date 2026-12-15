// Validated player progress, durable local autosaves and optional account-scoped
// cloud sync. Scene code only mutates SaveStore; storage and network failures
// never turn an existing save into a new, empty profile.
import { compareCheckpoints } from "./checkpointProgress";
import type { SupabaseClient } from "@supabase/supabase-js";

export interface RealmProgress {
  cleared: boolean;
  choices: Record<string, string>;
  quietLordIntruded?: boolean;
  quietLordFragmentRevealed?: boolean;
}
export interface KeyStat { hits: number; misses: number }
export type Difficulty = "forgiving" | "standard" | "purist";
export type AudioLevel = "loud" | "medium" | "quiet" | "off";
export type CheckpointValue = string | number | boolean | null;
export interface SaveCheckpoint {
  scene: "OpeningScene" | keyof typeof CHECKPOINT_REALMS;
  step: string;
  data: Record<string, CheckpointValue>;
}
export interface SaveState {
  schemaVersion: number;
  /** Distinguishes deliberate new runs from conflicting branches of one run. */
  runId: string;
  profileName: string;
  typewriterAwakened: boolean;
  wrenGender: "girl" | "boy" | null;
  realms: Record<string, RealmProgress>;
  satchel: string[];
  keyStats: Record<string, KeyStat>;
  almanacLore: string[];
  difficulty: Difficulty;
  audioLevel: AudioLevel;
  checkpoint: SaveCheckpoint | null;
  textScale: "standard" | "large";
  reducedMotion: boolean;
  reducedFlashes: boolean;
  updatedAt: number;
}

// v0: unversioned; v1: difficulty; v2: first-chapter/presentation; v3: all realms.
export const CURRENT_SCHEMA_VERSION = 3;
export const CHECKPOINT_REALMS = {
  WinterMountainScene: "winter-mountain",
  SunkenBellScene: "sunken-bell",
  ClockworkForgeScene: "clockwork-forge",
  SkyIslandScene: "sky-island",
  HauntedWoodScene: "haunted-wood",
} as const;
export function emptySave(profileName = "Wren"): SaveState {
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION, runId: globalThis.crypto?.randomUUID?.() ?? `run-${Date.now()}-${Math.random().toString(36).slice(2)}`, profileName,
    typewriterAwakened: false, wrenGender: null, realms: {}, satchel: [],
    keyStats: {}, almanacLore: [], difficulty: "standard", audioLevel: "medium",
    checkpoint: null, textScale: "standard", reducedMotion: false,
    reducedFlashes: false, updatedAt: Date.now(),
  };
}

export class InvalidSaveError extends Error {
  constructor(message = "This save is damaged. Your saved data has been preserved.") {
    super(message); this.name = "InvalidSaveError";
  }
}
export class UnsupportedSaveVersionError extends Error {
  constructor(readonly version: number) {
    super("This save was written by a newer game version. Update the game before loading it.");
    this.name = "UnsupportedSaveVersionError";
  }
}
export class SaveConflictError extends Error {
  constructor(message = "Local and cloud progress disagree. Both copies have been preserved; choose a save before syncing.") {
    super(message); this.name = "SaveConflictError";
  }
}
export class LocalSaveConflictError extends SaveConflictError {
  constructor(message = "Another window changed this device's save. Both journeys are preserved; choose one before continuing.") {
    super(message); this.name = "LocalSaveConflictError";
  }
}
export class CloudSaveError extends Error {
  constructor(message = "Cloud saving is unavailable. Your progress is still saved on this device.") {
    super(message); this.name = "CloudSaveError";
  }
}
/** A successful retry found an account journey that the active scene did not
 * load. This does not promise that an empty fallback was saved on the device. */
export class SaveReloadRequiredError extends Error {
  constructor(message = "An account journey is available. Return to the title and continue to load it; neither copy has been changed.") {
    super(message); this.name = "SaveReloadRequiredError";
  }
}

type RawSave = Record<string, unknown>;
function record(value: unknown): value is RawSave {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
function safeKey(key: string): boolean {
  return key !== "__proto__" && key !== "prototype" && key !== "constructor";
}
function invalid(field: string): never { throw new InvalidSaveError(`Invalid save field: ${field}. Your saved data has been preserved.`); }
function stringField(value: unknown, fallback: string, field: string): string {
  if (value === undefined) return fallback;
  if (typeof value !== "string") return invalid(field);
  return value;
}
function booleanField(value: unknown, fallback: boolean, field: string): boolean {
  if (value === undefined) return fallback;
  if (typeof value !== "boolean") return invalid(field);
  return value;
}
function choice<T extends string>(value: unknown, allowed: readonly T[], fallback: T, field: string): T {
  if (value === undefined) return fallback;
  if (!allowed.includes(value as T)) return invalid(field);
  return value as T;
}
function strings(value: unknown, field: string): string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.some((v) => typeof v !== "string")) return invalid(field);
  return [...new Set(value as string[])];
}
export function validateCheckpoint(value: unknown): SaveCheckpoint | null {
  if (value === undefined || value === null) return null;
  if (!record(value) || (value.scene !== "OpeningScene" &&
      !(typeof value.scene === "string" && Object.hasOwn(CHECKPOINT_REALMS, value.scene))) ||
      typeof value.step !== "string" || !value.step.trim() || value.step.length > 100 || !record(value.data)) {
    return invalid("checkpoint");
  }
  const data: Record<string, CheckpointValue> = {};
  for (const [key, v] of Object.entries(value.data)) {
    if (!safeKey(key) || !(v === null || typeof v === "string" || typeof v === "boolean" ||
      (typeof v === "number" && Number.isFinite(v)))) return invalid("checkpoint.data");
    data[key] = v;
  }
  return { scene: value.scene as SaveCheckpoint["scene"], step: value.step, data };
}

/** Validate before migration. Missing historical fields get defaults; malformed
 * existing fields and future versions are refused, never silently erased. */
export function migrate(raw: unknown): SaveState {
  if (!record(raw)) return invalid("root");
  const version = raw.schemaVersion === undefined ? 0 : raw.schemaVersion;
  if (typeof version !== "number" || !Number.isInteger(version) || version < 0) return invalid("schemaVersion");
  if (version > CURRENT_SCHEMA_VERSION) throw new UnsupportedSaveVersionError(version);
  const defaults = emptySave();
  const realms: Record<string, RealmProgress> = {};
  if (raw.realms !== undefined) {
    if (!record(raw.realms)) return invalid("realms");
    for (const [id, progress] of Object.entries(raw.realms)) {
      if (!safeKey(id) || !record(progress) || typeof progress.cleared !== "boolean" || !record(progress.choices)) return invalid("realms");
      const choices: Record<string, string> = {};
      for (const [key, value] of Object.entries(progress.choices)) {
        if (!safeKey(key) || typeof value !== "string") return invalid("realms.choices");
        choices[key] = value;
      }
      realms[id] = { cleared: progress.cleared, choices };
      for (const flag of ["quietLordIntruded", "quietLordFragmentRevealed"] as const) {
        if (progress[flag] !== undefined) realms[id][flag] = booleanField(progress[flag], false, flag);
      }
    }
  }
  const keyStats: Record<string, KeyStat> = {};
  if (raw.keyStats !== undefined) {
    if (!record(raw.keyStats)) return invalid("keyStats");
    for (const [key, stat] of Object.entries(raw.keyStats)) {
      if (!safeKey(key) || !record(stat) || ![stat.hits, stat.misses].every((v) => typeof v === "number" && Number.isSafeInteger(v) && v >= 0)) return invalid("keyStats");
      keyStats[key] = { hits: stat.hits as number, misses: stat.misses as number };
    }
  }
  if (raw.wrenGender !== undefined && raw.wrenGender !== null && raw.wrenGender !== "boy" && raw.wrenGender !== "girl") return invalid("wrenGender");
  if (raw.updatedAt !== undefined && (typeof raw.updatedAt !== "number" || !Number.isFinite(raw.updatedAt) || raw.updatedAt < 0)) return invalid("updatedAt");
  let difficulty = choice(raw.difficulty, ["forgiving", "standard", "purist"], "standard", "difficulty");
  if (version === 0 && raw.purist !== undefined) {
    if (typeof raw.purist !== "boolean") return invalid("purist");
    difficulty = raw.purist ? "purist" : "standard";
  }
  const state: SaveState = {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    runId: stringField(raw.runId, "legacy", "runId"),
    profileName: stringField(raw.profileName, defaults.profileName, "profileName"),
    typewriterAwakened: booleanField(raw.typewriterAwakened, false, "typewriterAwakened"),
    wrenGender: (raw.wrenGender ?? null) as SaveState["wrenGender"],
    realms, satchel: strings(raw.satchel, "satchel"), keyStats,
    almanacLore: strings(raw.almanacLore, "almanacLore"), difficulty,
    audioLevel: choice(raw.audioLevel, ["loud", "medium", "quiet", "off"], "medium", "audioLevel"),
    checkpoint: validateCheckpoint(raw.checkpoint),
    textScale: choice(raw.textScale, ["standard", "large"], "standard", "textScale"),
    reducedMotion: booleanField(raw.reducedMotion, false, "reducedMotion"),
    reducedFlashes: booleanField(raw.reducedFlashes, false, "reducedFlashes"),
    updatedAt: raw.updatedAt as number ?? defaults.updatedAt,
  };
  const cp = state.checkpoint;
  if (cp && ((cp.scene === "OpeningScene" && state.typewriterAwakened) ||
      (cp.scene !== "OpeningScene" && (!state.typewriterAwakened || state.realms[CHECKPOINT_REALMS[cp.scene]]?.cleared)))) state.checkpoint = null;
  return state;
}

export interface SaveConflict {
  local: SaveState;
  cloud: SaveState;
  /** For device conflicts, local is the blocked window and cloud is the
   * durable device copy. The historical field names keep existing callers. */
  kind?: "cloud" | "device";
}
export type SaveSource = "local" | "cloud";
/** Exact device bytes for a player-requested download. None of these values
 * are interpreted as a playable save or silently uploaded to an account. */
export interface SaveRecoverySnapshot {
  version: 1;
  capturedAt: number;
  scope: "guest" | "account";
  reason: "damaged" | "newer-version";
  canStartFresh: boolean;
  message: string;
  /** Opaque confirmation of a snapshot issued by this backend instance. */
  token: string;
  copies: {
    primary: string | null;
    backup: string | null;
    pendingDeviceChoice: string | null;
    previousDeviceChoice: string | null;
  };
}
/** Read-only comparison shown before an explicit guest journey transfer. The
 * candidate returned to the UI is a copy, never the authority used at commit. */
export interface SaveImportPreview {
  token: string;
  current: SaveState | null;
  incoming: SaveState;
}
export interface SaveBackend {
  /** Desktop close drains the current in-memory autosave before exiting. */
  onStoreReady?(store: SaveStore): void;
  load(): Promise<SaveState | null>;
  save(state: SaveState): Promise<void>;
  /** Drain optional remote work after the durable local write. */
  flush?(): Promise<void>;
  getLastError?(): Error | null;
  /** The active save slot, which can differ from a newly signed-in browser. */
  matchesSaveOwner?(userId: string | null): boolean;
  getConflict?(): SaveConflict | null;
  resolveConflict?(source: SaveSource): Promise<SaveState>;
  getRecovery?(): Promise<SaveRecoverySnapshot | null>;
  startFreshAfterRecovery?(snapshot: SaveRecoverySnapshot): Promise<SaveState>;
  snapshotForTransfer?(): Promise<SaveState | null>;
  canImportJourney?(): boolean;
  prepareImport?(state: SaveState): Promise<SaveImportPreview>;
  commitImport?(token: string): Promise<SaveState>;
}
export interface StoragePort {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}
export interface LocalSaveLock {
  run<T>(slot: string, work: () => T): Promise<T>;
}
const localWriteQueues = new Map<string, Promise<void>>();
const defaultLocalLock: LocalSaveLock = {
  run<T>(slot: string, work: () => T): Promise<T> {
    // Web Locks serialize cooperating browser documents. Node24 also exposes
    // navigator.locks, but its pending locks do not keep a main/test process
    // alive. Electron's single-instance main process uses the local queue;
    // injected ports and legacy browsers still get optimistic checks too.
    if (typeof window !== "undefined" && typeof navigator !== "undefined" && navigator.locks?.request) {
      return navigator.locks.request(`portalwrights-save:${slot}`, work);
    }
    const previous = localWriteQueues.get(slot) ?? Promise.resolve();
    const task = previous.then(work);
    const tail = task.then(() => {}, () => {});
    localWriteQueues.set(slot, tail);
    void tail.then(() => { if (localWriteQueues.get(slot) === tail) localWriteQueues.delete(slot); });
    return task;
  },
};
let localWriterSequence = 0;
interface DeviceConflictRecord {
  version: 1;
  writer: string;
  currentRaw: string | null;
  local: SaveState;
  cloud: SaveState;
}
interface SaveImportTransaction {
  token: string;
  sequence: number;
  copies: SaveRecoverySnapshot["copies"];
  current: SaveState | null;
  incoming: SaveState;
  planned?: SaveState;
  plannedRaw?: string;
  archiveRaw?: string;
  archiveAcknowledged: boolean;
  started: boolean;
  completed: boolean;
}
const STORAGE_KEY = "portalwrights-almanac.save.v1";
function browserStorage(): StoragePort {
  // Resolve at use time: constructing a store never opens Supabase or accesses
  // player storage, and tests inject isolated storage instead.
  return { getItem: (key) => localStorage.getItem(key), setItem: (key, value) => localStorage.setItem(key, value) };
}
function parseSave(raw: string): SaveState {
  let value: unknown;
  try { value = JSON.parse(raw); } catch { throw new InvalidSaveError(); }
  return migrate(value);
}
function asError(error: unknown): Error { return error instanceof Error ? error : new Error(String(error)); }

export function snapshotLastKnownGood(storage: StoragePort = browserStorage(), key = STORAGE_KEY): void {
  // Only damaged data is recoverable here. A read or write failure must
  // reach the caller before it can replace the last known playable save.
  const backup = storage.getItem(`${key}.lkg`);
  if (backup !== null) {
    try { parseSave(backup); }
    catch (error) { if (!(error instanceof InvalidSaveError)) throw error; }
  }
  const current = storage.getItem(key);
  if (current === null) return;
  try { parseSave(current); }
  catch (error) { if (error instanceof InvalidSaveError) return; throw error; }
  storage.setItem(`${key}.lkg`, current);
}
export function loadLastKnownGood(storage: StoragePort = browserStorage(), key = STORAGE_KEY): SaveState | null {
  try { const raw = storage.getItem(`${key}.lkg`); return raw === null ? null : parseSave(raw); } catch { return null; }
}

export class LocalStorageBackend implements SaveBackend {
  private observedRaw: string | null | undefined;
  private recoverySnapshot: SaveRecoverySnapshot | null = null;
  private importSequence = 0;
  private importTransaction: SaveImportTransaction | null = null;
  private readonly writer = `${Date.now()}-${++localWriterSequence}-${Math.random().toString(36).slice(2)}`;
  constructor(private readonly storage: StoragePort = browserStorage(), readonly userId: string | null = null, private readonly lock: LocalSaveLock = defaultLocalLock) {}
  get storageKey(): string { return this.userId === null ? STORAGE_KEY : `${STORAGE_KEY}.user.${encodeURIComponent(this.userId)}`; }
  forUser(userId: string | null): LocalStorageBackend { return new LocalStorageBackend(this.storage, userId, this.lock); }
  private get pendingKey(): string { return `${this.storageKey}.device-conflict.pending`; }
  private get recoveryKey(): string { return `${this.storageKey}.device-conflict.previous`; }
  private get cloudChoiceKey(): string { return `${this.storageKey}.cloud-conflict.pending`; }
  /** One unresolved comparison per account, separate from the primary, its
   * rotating backup, and the permanent archives made on explicit selection. */
  pendingCloudChoice(): SaveConflict | null {
    if (this.userId === null) return null;
    const raw = this.storage.getItem(this.cloudChoiceKey);
    if (raw === null || raw === "null") return null;
    let value: unknown;
    try { value = JSON.parse(raw); } catch { throw new InvalidSaveError("The saved account comparison could not be read. Both journeys have been kept."); }
    if (record(value) && typeof value.version === "number" && value.version > 1) throw new UnsupportedSaveVersionError(value.version);
    if (!record(value) || value.version !== 1) return invalid("account comparison");
    return { local: migrate(value.local), cloud: migrate(value.cloud) };
  }
  keepCloudChoice(choice: SaveConflict): void {
    if (this.userId === null) throw new CloudSaveError();
    const raw = JSON.stringify({ version: 1, local: choice.local, cloud: choice.cloud });
    if (this.storage.getItem(this.cloudChoiceKey) !== raw) this.storage.setItem(this.cloudChoiceKey, raw);
  }
  clearCloudChoice(expected: SaveState): void {
    const pending = this.pendingCloudChoice();
    if (!pending) return;
    if (!sameSave(pending.cloud, expected)) throw new SaveConflictError();
    this.storage.setItem(this.cloudChoiceKey, "null");
  }
  private readDeviceRecord(key: string): DeviceConflictRecord | null {
    return this.parseDeviceRecord(this.storage.getItem(key));
  }
  private parseDeviceRecord(raw: string | null): DeviceConflictRecord | null {
    if (raw === null || raw === "null") return null;
    let value: unknown;
    try { value = JSON.parse(raw); } catch { throw new InvalidSaveError("Device save recovery data could not load. It has been preserved."); }
    if (record(value) && typeof value.version === "number" && Number.isInteger(value.version) && value.version > 1) {
      throw new UnsupportedSaveVersionError(value.version);
    }
    if (!record(value) || value.version !== 1 || typeof value.writer !== "string" ||
        !(value.currentRaw === null || typeof value.currentRaw === "string")) return invalid("device conflict");
    return { version: 1, writer: value.writer, currentRaw: value.currentRaw, local: migrate(value.local), cloud: migrate(value.cloud) };
  }
  private deviceChoice(value: DeviceConflictRecord): SaveConflict {
    return { kind: "device", local: migrate(value.local), cloud: migrate(value.cloud) };
  }
  getConflict(): SaveConflict | null {
    // Loading/writing reports damaged recovery bytes. This UI probe must not
    // throw a second error while the title is already handling that failure.
    try {
      const pending = this.readDeviceRecord(this.pendingKey);
      return pending ? this.deviceChoice(pending) : null;
    } catch { return null; }
  }
  /** One bounded archive remains after an explicit choice; subsequent ordinary
   * autosaves never rotate away the nonselected journey. */
  getLastDeviceRecovery(): SaveConflict | null {
    const previous = this.readDeviceRecord(this.recoveryKey);
    return previous ? this.deviceChoice(previous) : null;
  }
  /** An older window must not upload its queued branch after another window
   * explicitly chose a different device journey. */
  async isCurrentWriter(): Promise<boolean> {
    return this.lock.run(this.storageKey, () => this.observedRaw !== undefined &&
      this.storage.getItem(this.storageKey) === this.observedRaw && !this.readDeviceRecord(this.pendingKey));
  }
  private currentState(raw: string | null): SaveState | null {
    // A missing primary is only a new game when there is no backup either.
    // Malformed/future backup bytes and denied storage reads must not become
    // an empty profile through the convenience last-known-good helper.
    const backupRaw = this.storage.getItem(`${this.storageKey}.lkg`);
    let backup: SaveState | null = null, backupError: unknown;
    if (backupRaw !== null) {
      try { backup = parseSave(backupRaw); }
      catch (error) {
        if (error instanceof UnsupportedSaveVersionError) throw error;
        backupError = error;
      }
    }
    if (raw !== null) {
      try { return parseSave(raw); }
      catch (error) {
        if (error instanceof UnsupportedSaveVersionError) throw error;
        if (backup) return backup;
        throw error;
      }
    }
    if (backupError) throw backupError;
    return backup;
  }
  private recoveryCopies(): SaveRecoverySnapshot["copies"] {
    return {
      primary: this.storage.getItem(this.storageKey),
      backup: this.storage.getItem(`${this.storageKey}.lkg`),
      pendingDeviceChoice: this.storage.getItem(this.pendingKey),
      previousDeviceChoice: this.storage.getItem(this.recoveryKey),
    };
  }
  private transferState(copies: SaveRecoverySnapshot["copies"]): SaveState | null {
    let primary: SaveState | null = null, backup: SaveState | null = null;
    let damaged: unknown;
    for (const [name, raw] of [["primary", copies.primary], ["backup", copies.backup]] as const) {
      if (raw === null) continue;
      try {
        const value = parseSave(raw);
        if (name === "primary") primary = value; else backup = value;
      } catch (error) {
        if (error instanceof UnsupportedSaveVersionError) throw error;
        damaged ??= error;
      }
    }
    // Transfers are stricter than normal last-good fallback: never hide a
    // damaged active copy while presenting an apparently clear replacement.
    const pending = this.parseDeviceRecord(copies.pendingDeviceChoice);
    if (damaged) throw damaged;
    if (pending) throw new LocalSaveConflictError("Resolve the device-save choice before transferring a journey. Both copies have been kept.");
    return primary ?? backup;
  }
  /** Export only acknowledged device bytes, never a caller's in-memory store.
   * This does not refresh the writer baseline or mutate pending choices. */
  async snapshotForTransfer(): Promise<SaveState | null> {
    return this.lock.run(this.storageKey, () => {
      const current = this.transferState(this.recoveryCopies());
      return current ? structuredClone(current) : null;
    });
  }
  async prepareImport(state: SaveState): Promise<SaveImportPreview> {
    if (this.userId !== null) throw new InvalidSaveError("A transferred journey can only replace guest progress. Account and cloud progress have not been changed.");
    const sequence = ++this.importSequence;
    this.importTransaction = null;
    const incoming = migrate(state);
    return this.lock.run(this.storageKey, () => {
      if (sequence !== this.importSequence) throw new InvalidSaveError("Another transfer was selected. Review that journey before importing.");
      const copies = this.recoveryCopies();
      const current = this.transferState(copies);
      const token = globalThis.crypto?.randomUUID?.() ?? `transfer-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      this.importTransaction = { token, sequence, copies, current, incoming, archiveAcknowledged: false, started: false, completed: false };
      return { token, current: current ? structuredClone(current) : null, incoming: structuredClone(incoming) };
    });
  }
  async commitImport(token: string, guard?: () => void): Promise<SaveState> {
    return this.lock.run(this.storageKey, () => {
      guard?.();
      const issued = this.importTransaction;
      if (this.userId !== null || typeof token !== "string" || !issued || issued.token !== token || issued.sequence !== this.importSequence) {
        throw new InvalidSaveError("This transfer has not been confirmed for the current guest save. Choose the file and review it again.");
      }
      const copies = this.recoveryCopies();
      try { this.transferState(copies); }
      catch (error) { this.importTransaction = null; throw error; }
      const sameOriginals = stableJson(copies) === stableJson(issued.copies);
      const sameMetadata = copies.pendingDeviceChoice === issued.copies.pendingDeviceChoice && copies.previousDeviceChoice === issued.copies.previousDeviceChoice;
      const ownPartialWrite = issued.started && sameMetadata && copies.primary === issued.plannedRaw &&
        (copies.backup === issued.copies.backup || copies.backup === issued.plannedRaw);
      if ((!issued.completed && !sameOriginals && !ownPartialWrite) ||
          (issued.completed && !(sameMetadata && copies.primary === issued.plannedRaw && copies.backup === issued.plannedRaw))) {
        this.importTransaction = null;
        throw new InvalidSaveError("Saved progress changed while this transfer was open. Choose the file and review both journeys again.");
      }
      if (!issued.planned) {
        const previousTime = Math.max(Date.now(), issued.incoming.updatedAt, issued.current?.updatedAt ?? 0);
        const updatedAt = previousTime + 1;
        if (!Number.isFinite(updatedAt) || updatedAt <= previousTime) throw new InvalidSaveError("This journey's save time cannot be advanced safely. Existing progress has not been changed.");
        issued.planned = migrate({ ...issued.incoming, updatedAt });
        issued.plannedRaw = JSON.stringify(issued.planned);
        issued.archiveRaw = JSON.stringify({ version: 1, kind: "journey-transfer", token: issued.token,
          capturedAt: Date.now(), copies: issued.copies, incoming: issued.planned });
      }
      const archiveKey = `${this.storageKey}.transfer.${issued.token}`;
      const existingArchive = this.storage.getItem(archiveKey);
      if ((existingArchive !== null && existingArchive !== issued.archiveRaw) ||
          (issued.archiveAcknowledged && existingArchive !== issued.archiveRaw)) {
        this.importTransaction = null;
        throw new InvalidSaveError("The transfer's recovery copy changed. Existing progress has been kept; choose the file and review it again.");
      }
      if (issued.completed) return structuredClone(issued.planned);
      // An unconfirmed archive or primary write may have reached disk before
      // reporting failure. Retry uses the same timestamp/bytes and archive;
      // it never adopts unrelated changes or rotates a backup ahead of primary.
      if (!issued.archiveAcknowledged) {
        this.storage.setItem(archiveKey, issued.archiveRaw!);
        issued.archiveAcknowledged = true;
      }
      issued.started = true;
      this.storage.setItem(this.storageKey, issued.plannedRaw!);
      this.storage.setItem(`${this.storageKey}.lkg`, issued.plannedRaw!);
      this.observedRaw = issued.plannedRaw;
      this.recoverySnapshot = null;
      issued.completed = true;
      return structuredClone(issued.planned);
    });
  }
  private recoveryReason(copies: SaveRecoverySnapshot["copies"]): SaveRecoverySnapshot["reason"] | null {
    let damaged = false;
    // Check every possibly active copy for a newer format before permitting
    // an explicit new journey. A usable primary still loads normally when its
    // backup is malformed; only an actual load failure enters recovery.
    let primary: SaveState | null = null, backup: SaveState | null = null;
    for (const [name, raw] of [["primary", copies.primary], ["backup", copies.backup]] as const) {
      if (raw === null) continue;
      try {
        const value = parseSave(raw);
        if (name === "primary") primary = value; else backup = value;
      } catch (error) {
        if (error instanceof UnsupportedSaveVersionError) return "newer-version";
        damaged = true;
      }
    }
    try { this.parseDeviceRecord(copies.pendingDeviceChoice); }
    catch (error) {
      if (error instanceof UnsupportedSaveVersionError) return "newer-version";
      return "damaged";
    }
    return damaged && !primary && !backup ? "damaged" : null;
  }
  async getRecovery(): Promise<SaveRecoverySnapshot | null> {
    return this.lock.run(this.storageKey, () => {
      const copies = this.recoveryCopies();
      const reason = this.recoveryReason(copies);
      if (!reason) { this.recoverySnapshot = null; return null; }
      if (this.recoverySnapshot && this.recoverySnapshot.reason === reason &&
          stableJson(this.recoverySnapshot.copies) === stableJson(copies)) return structuredClone(this.recoverySnapshot);
      this.recoverySnapshot = {
        version: 1, capturedAt: Date.now(), scope: this.userId === null ? "guest" : "account",
        reason, canStartFresh: reason === "damaged" && this.userId === null,
        message: reason === "newer-version"
          ? "This progress needs a newer game version. Update the game and retry. Your saved copies are unchanged."
          : this.userId === null
            ? "The saved journey could not be read. Download a copy or retry. Starting a new journey first keeps the unreadable copies on this device."
            : "This account's saved device copies could not be read. Download a copy or retry. Account and cloud progress will not be replaced here.",
        token: globalThis.crypto?.randomUUID?.() ?? `recovery-${Date.now()}-${Math.random().toString(36).slice(2)}`,
        copies,
      };
      return structuredClone(this.recoverySnapshot);
    });
  }
  async startFreshAfterRecovery(snapshot: SaveRecoverySnapshot): Promise<SaveState> {
    return this.lock.run(this.storageKey, () => {
      const issued = this.recoverySnapshot;
      if (!issued || stableJson(issued) !== stableJson(snapshot) || !issued.canStartFresh || this.userId !== null) {
        throw new InvalidSaveError("A new journey cannot replace these saved copies. Retry to review their current recovery options.");
      }
      const copies = this.recoveryCopies();
      if (stableJson(copies) !== stableJson(issued.copies) || this.recoveryReason(copies) !== "damaged") {
        this.recoverySnapshot = null;
        throw new InvalidSaveError("The saved copies changed while recovery was open. Retry before choosing a new journey.");
      }
      // Each explicit recovery gets its own immutable archive. Ordinary saves
      // never add/rotate these records or overwrite a previous incident.
      const archiveKey = `${this.storageKey}.damaged-recovery.${issued.token}`;
      const archive = JSON.stringify(issued);
      const prior = this.storage.getItem(archiveKey);
      if (prior !== null && prior !== archive) throw new InvalidSaveError("The recovery archive changed. Your current copies have not been replaced.");
      if (prior === null) this.storage.setItem(archiveKey, archive);
      // A failed archive write aborts before any active bytes change. If a
      // later storage write fails, the exact originals are already retained.
      if (copies.pendingDeviceChoice !== null && copies.pendingDeviceChoice !== "null") this.storage.setItem(this.pendingKey, "null");
      const fresh = emptySave();
      const raw = JSON.stringify(fresh);
      this.storage.setItem(this.storageKey, raw);
      this.observedRaw = raw;
      this.recoverySnapshot = null;
      return fresh;
    });
  }
  private keepDeviceConflict(state: SaveState, raw: string | null): never {
    const current = this.currentState(raw) ?? emptySave();
    const pending: DeviceConflictRecord = { version: 1, writer: this.writer, currentRaw: raw, local: migrate(state), cloud: current };
    // If this bounded recovery write fails, propagate the storage error instead
    // of claiming that the in-memory journey is safe to leave behind.
    this.storage.setItem(this.pendingKey, JSON.stringify(pending));
    throw new LocalSaveConflictError();
  }
  preserveConflict(source: SaveSource, state: SaveState): void {
    // Kept separately from the rotating last-known-good slot: choosing one
    // branch must not make the unchosen branch disappear on the next autosave.
    this.storage.setItem(`${this.storageKey}.conflict.${source}.${Date.now()}.${state.updatedAt}`, JSON.stringify(migrate(state)));
  }
  async load(): Promise<SaveState | null> {
    return this.lock.run(this.storageKey, () => {
      const raw = this.storage.getItem(this.storageKey);
      const current = this.currentState(raw);
      this.observedRaw = raw;
      const pending = this.readDeviceRecord(this.pendingKey);
      if (pending) {
        if (pending.currentRaw !== raw) {
          pending.currentRaw = raw; pending.cloud = current ?? emptySave();
          this.storage.setItem(this.pendingKey, JSON.stringify(pending));
        }
        throw new LocalSaveConflictError();
      }
      return current;
    });
  }
  async save(state: SaveState): Promise<void> {
    const valid = migrate(state);
    return this.lock.run(this.storageKey, () => {
      const raw = this.storage.getItem(this.storageKey);
      if (raw !== null) {
        try { parseSave(raw); }
        catch (error) { if (error instanceof UnsupportedSaveVersionError) throw error; }
      }
      const pending = this.readDeviceRecord(this.pendingKey);
      if (pending) {
        if (pending.writer === this.writer) this.keepDeviceConflict(valid, raw);
        throw new Error("Another window has an unresolved device-save choice. This window's new progress is still in this session; keep it open until that choice is resolved.");
      }
      if (raw !== this.observedRaw && !(this.observedRaw === undefined && raw === null)) {
        // An identical retry can simply adopt the current revision. Otherwise
        // even a new adapter must load first, not overwrite an existing slot.
        if (raw !== null && sameSave(valid, parseSave(raw))) { this.observedRaw = raw; return; }
        this.keepDeviceConflict(valid, raw);
      }
      this.writeValid(valid);
    });
  }
  private writeValid(valid: SaveState): void {
    snapshotLastKnownGood(this.storage, this.storageKey);
    const raw = JSON.stringify(valid);
    this.storage.setItem(this.storageKey, raw);
    this.observedRaw = raw;
  }
  async resolveConflict(source: SaveSource): Promise<SaveState> {
    return this.lock.run(this.storageKey, () => {
      const pending = this.readDeviceRecord(this.pendingKey);
      if (!pending) throw new LocalSaveConflictError("There is no pending device-save choice.");
      const raw = this.storage.getItem(this.storageKey);
      const current = this.currentState(raw);
      if (pending.currentRaw !== raw) {
        pending.currentRaw = raw; pending.cloud = current ?? emptySave();
        this.storage.setItem(this.pendingKey, JSON.stringify(pending));
        throw new LocalSaveConflictError("The device save changed while this choice was open. Review the refreshed journeys before continuing.");
      }
      // Preserve both alternatives before changing either the primary or its
      // rotating backup. Exactly one previous conflict is retained per slot.
      this.storage.setItem(this.recoveryKey, JSON.stringify(pending));
      const selected = migrate({ ...pending[source], updatedAt: Math.max(Date.now(), pending.local.updatedAt + 1, pending.cloud.updatedAt + 1) });
      this.writeValid(selected);
      this.storage.setItem(this.pendingKey, "null");
      return selected;
    });
  }
}

export interface CloudSaveBackend {
  currentUserId(): Promise<string | null>;
  load(userId?: string): Promise<SaveState | null>;
  save(state: SaveState, userId?: string): Promise<void>;
  /** Atomic compare-and-write against the observed row; false means another
   * writer changed/created it. Adapters without this cannot safely upload. */
  saveIfUnchanged?(state: SaveState, observed: SaveState | null, userId?: string): Promise<boolean>;
}
const CLOUD_TIMEOUT_MS = 4000;
async function deadline<T>(work: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([work, new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new CloudSaveError()), timeoutMs);
    })]);
  } finally { if (timer !== undefined) clearTimeout(timer); }
}
async function defaultClient(): Promise<SupabaseClient> {
  return (await import("./supabaseClient")).supabase;
}
export class SupabaseBackend implements CloudSaveBackend, SaveBackend {
  private observations = new Map<string, { state: SaveState | null; revision: string | null }>();
  constructor(private readonly client: () => Promise<SupabaseClient> = defaultClient, private readonly timeoutMs = CLOUD_TIMEOUT_MS) {}
  async currentUserId(): Promise<string | null> {
    const client = await this.client();
    const { data, error } = await deadline(client.auth.getSession(), this.timeoutMs);
    if (error) throw new CloudSaveError();
    return data.session?.user.id ?? null;
  }
  private async owner(expected?: string): Promise<string | null> {
    const actual = await this.currentUserId();
    if (expected !== undefined && actual !== expected) throw new CloudSaveError("The signed-in account changed. Your original account's local save is preserved; reopen the game before syncing.");
    return actual;
  }
  private async request<T>(work: (signal: AbortSignal) => PromiseLike<T>): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try { return await work(controller.signal); }
    finally { clearTimeout(timer); }
  }
  async load(expected?: string): Promise<SaveState | null> {
    const userId = await this.owner(expected);
    if (!userId) return null;
    const client = await this.client();
    const { data, error } = await this.request((signal) => client.from("player_saves").select("state, updated_at").eq("user_id", userId).abortSignal(signal).maybeSingle());
    if (error) throw new CloudSaveError();
    const state = data === null ? null : migrate(data.state);
    if (data !== null && typeof data.updated_at !== "string") throw new CloudSaveError("Cloud save revision is unavailable. Device progress has been preserved.");
    this.observations.set(userId, { state, revision: data?.updated_at ?? null });
    return state;
  }
  async save(state: SaveState, expected?: string): Promise<void> {
    const observed = await this.load(expected);
    if (observed) {
      assertCompatible(state, observed);
      if (observed.updatedAt > state.updatedAt) throw new SaveConflictError();
    }
    if (!await this.saveIfUnchanged(state, observed, expected)) throw new SaveConflictError();
  }
  async saveIfUnchanged(state: SaveState, observed: SaveState | null, expected?: string): Promise<boolean> {
    const valid = migrate(state);
    const userId = await this.owner(expected);
    if (!userId) return false;
    const observation = this.observations.get(userId);
    if (!observation || !sameNullableSave(observation.state, observed)) return false;
    const client = await this.client();
    // Existing schema already supplies a server-controlled updated_at trigger.
    // Filtering the UPDATE by that revision makes the check and write one SQL
    // operation. A new row uses INSERT + the unique user_id key, never upsert.
    const result = observed === null
      ? await this.request((signal) => client.from("player_saves")
        .insert({ user_id: userId, state: valid }).select("state, updated_at").abortSignal(signal).maybeSingle())
      : await this.request((signal) => client.from("player_saves")
        .update({ state: valid }).eq("user_id", userId).eq("updated_at", observation.revision!)
        .select("state, updated_at").abortSignal(signal).maybeSingle());
    const { data, error } = result;
    if (error?.code === "23505") return false;
    if (error) throw new CloudSaveError();
    if (data === null) return false;
    if (typeof data.updated_at !== "string") throw new CloudSaveError();
    this.observations.set(userId, { state: migrate(data.state), revision: data.updated_at });
    return true;
  }
}

function resolvedChoice(state: SaveState, realmId: string, key: string, value: string): boolean {
  if ((key === "fork1" || key === "fork2") && value === "none") return false;
  if (realmId === "winter-mountain" && key === "fox" && value === "ignored" &&
      !state.realms[realmId]?.cleared && state.checkpoint?.scene === "WinterMountainScene" &&
      state.checkpoint.data.foxDecided === false) return false;
  return true;
}
function conflictingBranches(a: SaveState, b: SaveState): boolean {
  // A newer device clock does not prove that an old journey supersedes a new
  // run on another device. Reset is safe during a session only when its last
  // observed cloud row is still current; boot-time run differences need choice.
  if (a.runId !== b.runId) return true;
  if (a.wrenGender && b.wrenGender && a.wrenGender !== b.wrenGender) return true;
  for (const [id, realm] of Object.entries(a.realms)) {
    const other = b.realms[id];
    if (!other) continue;
    for (const [key, value] of Object.entries(realm.choices)) {
      if (other.choices[key] !== undefined && other.choices[key] !== value &&
          resolvedChoice(a, id, key, value) && resolvedChoice(b, id, key, other.choices[key])) return true;
    }
  }
  return false;
}
function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (record(value)) return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableJson(value[key])}`).join(",")}}`;
  return JSON.stringify(value);
}
function sameSave(a: SaveState, b: SaveState): boolean { return stableJson(a) === stableJson(b); }
function sameNullableSave(a: SaveState | null, b: SaveState | null): boolean {
  return a === null || b === null ? a === b : sameSave(a, b);
}
function retainsProgress(candidate: SaveState, previous: SaveState): boolean {
  if (previous.typewriterAwakened && !candidate.typewriterAwakened) return false;
  if (previous.wrenGender && candidate.wrenGender !== previous.wrenGender) return false;
  // A preference change on an older device can have the newest clock. Do
  // not drop an unfinished marker without evidence of chapter progress.
  const chapter = previous.checkpoint?.scene;
  if (previous.checkpoint && candidate.checkpoint && candidate.checkpoint.scene === chapter) {
    const order = compareCheckpoints(candidate.checkpoint, previous.checkpoint);
    if ((order === null && stableJson(candidate.checkpoint) !== stableJson(previous.checkpoint)) ||
      (order !== null && order < 0)) return false;
  } else if (chapter) {
    if (chapter === "OpeningScene") {
      if (!candidate.typewriterAwakened) return false;
    } else {
      const realm = CHECKPOINT_REALMS[chapter];
      const next = candidate.realms[realm];
      // Legacy saves occasionally recorded a resolved choice in place of a
      // pending placeholder, before every encounter had a checkpoint.
      if (!next?.cleared && !Object.entries(previous.realms[realm]?.choices ?? {}).some(([key, value]) =>
        !resolvedChoice(previous, realm, key, value) && next?.choices[key] !== undefined &&
        resolvedChoice(candidate, realm, key, next.choices[key]))) return false;
    }
  }
  for (const [id, realm] of Object.entries(previous.realms)) {
    const next = candidate.realms[id];
    if (realm.cleared && !next?.cleared) return false;
    for (const [key, value] of Object.entries(realm.choices)) {
      if (resolvedChoice(previous, id, key, value) && next?.choices[key] !== value) return false;
    }
  }
  if (previous.satchel.some((id) => !candidate.satchel.includes(id)) ||
    previous.almanacLore.some((id) => !candidate.almanacLore.includes(id))) return false;
  for (const [key, stat] of Object.entries(previous.keyStats)) {
    const next = candidate.keyStats[key];
    if (!next || next.hits < stat.hits || next.misses < stat.misses) return false;
  }
  return true;
}
function assertCompatible(a: SaveState, b: SaveState): void {
  const newer = a.updatedAt >= b.updatedAt ? a : b;
  const older = newer === a ? b : a;
  if (conflictingBranches(a, b) || (a.updatedAt === b.updatedAt && !sameSave(a, b)) ||
    !retainsProgress(newer, older)) throw new SaveConflictError();
}
interface SyncOptions { cloudDelayMs?: number; loadTimeoutMs?: number }

export class SyncedBackend implements SaveBackend {
  private scoped: LocalStorageBackend;
  private owner: string | null = null;
  private bound = false;
  private observedCloud: SaveState | null | undefined;
  private pendingCloud: SaveState | null = null;
  private cloudTimer: ReturnType<typeof setTimeout> | null = null;
  private cloudChain: Promise<void> = Promise.resolve();
  private cloudError: Error | null = null;
  private cloudSequence = 0;
  private loadSequence = 0;
  private conflict: SaveConflict | null = null;
  private choiceUpload: SaveState | null = null;
  private applyingChoice = false;
  private reviewedGuest?: SaveState;
  /** A failed boot read is not evidence that the account has no save. Keep
   * the exact fallback so an explicit flush can recheck without reloading or
   * replacing the active store behind its scene. */
  private loadFallback: SaveState | null | undefined;
  private readRetry: Promise<void> | null = null;
  constructor(private readonly local = new LocalStorageBackend(), private readonly cloud: CloudSaveBackend = new SupabaseBackend(), private readonly options: SyncOptions = {}) {
    this.scoped = local;
  }
  getLastError(): Error | null { return this.cloudError; }
  matchesSaveOwner(userId: string | null): boolean { return this.bound && this.owner === userId; }
  getConflict(): SaveConflict | null {
    const device = this.scoped.getConflict();
    if (device) return device;
    return this.conflict ? { local: migrate(this.conflict.local), cloud: migrate(this.conflict.cloud) } : null;
  }
  private async verifyRecoveryOwner(): Promise<void> {
    if (!this.bound) throw new InvalidSaveError("Retry loading before opening save recovery.");
    let owner: string | null;
    try { owner = await deadline(this.cloud.currentUserId(), this.options.loadTimeoutMs ?? CLOUD_TIMEOUT_MS); }
    catch (error) {
      // Offline guest recovery can only touch the guest slot. An account
      // cache, however, is never exported without verifying its identity.
      if (this.owner !== null) throw new CloudSaveError("The account could not be verified. Retry before downloading its device save.");
      return;
    }
    if (owner !== this.owner) throw new CloudSaveError("The signed-in account changed. Retry loading before opening save recovery.");
  }
  async getRecovery(): Promise<SaveRecoverySnapshot | null> {
    const scoped = this.scoped;
    const owner = this.owner;
    await this.verifyRecoveryOwner();
    if (scoped !== this.scoped || owner !== this.owner) throw new CloudSaveError("The signed-in account changed. Retry loading before opening save recovery.");
    const snapshot = await scoped.getRecovery();
    // Reading can wait behind another document's storage lock. Recheck both
    // identity and the exact cache binding after that wait, before exposing
    // any raw account data to a download or another caller.
    await this.verifyRecoveryOwner();
    if (scoped !== this.scoped || owner !== this.owner) throw new CloudSaveError("The signed-in account changed. Retry loading before opening save recovery.");
    return snapshot;
  }
  async snapshotForTransfer(): Promise<SaveState | null> {
    const scoped = this.scoped;
    const owner = this.owner;
    const verify = async () => {
      await this.verifyRecoveryOwner();
      if (scoped !== this.scoped || owner !== this.owner) throw new CloudSaveError("The signed-in account changed. Retry loading before transferring its device save.");
      if (this.conflict) throw new SaveConflictError("Resolve the cloud-save choice before transferring a journey. Both versions have been kept.");
    };
    await verify();
    const snapshot = await scoped.snapshotForTransfer();
    // The read may wait for another document's lock. Do not expose an earlier
    // account cache after its identity or binding changed during that wait.
    await verify();
    return snapshot;
  }
  async startFreshAfterRecovery(snapshot: SaveRecoverySnapshot): Promise<SaveState> {
    await this.verifyRecoveryOwner();
    // A damaged device cache must never authorize replacing an account's
    // remote journey. Signed-in players can download/retry without mutation.
    if (this.owner !== null) throw new InvalidSaveError("Account progress cannot be replaced from this recovery screen.");
    if (this.cloudTimer !== null) { clearTimeout(this.cloudTimer); this.cloudTimer = null; }
    this.pendingCloud = null; this.cloudSequence++;
    await this.cloudChain;
    await this.verifyRecoveryOwner();
    const fresh = await this.scoped.startFreshAfterRecovery(snapshot);
    this.observedCloud = undefined; this.cloudError = null; this.conflict = null;
    return fresh;
  }
  /** Incoming files belong to the local guest slot only. Identity checks and
   * the writer instance must still match after a picker or storage wait. */
  canImportJourney(): boolean {
    return this.bound && this.owner === null && !this.getConflict();
  }
  private async importDestination(): Promise<LocalStorageBackend> {
    const scoped = this.scoped;
    if (!this.canImportJourney()) throw new SaveConflictError("Import is only available for a guest journey.");
    await this.verifyRecoveryOwner();
    if (this.scoped !== scoped || !this.canImportJourney()) throw new SaveConflictError();
    return scoped;
  }
  async prepareImport(state: SaveState): Promise<SaveImportPreview> {
    const scoped = await this.importDestination();
    const preview = await scoped.prepareImport(state);
    if (await this.importDestination() !== scoped) throw new SaveConflictError();
    return preview;
  }
  async commitImport(token: string): Promise<SaveState> {
    const scoped = await this.importDestination();
    return scoped.commitImport(token, () => {
      if (scoped !== this.scoped || !this.canImportJourney()) throw new SaveConflictError();
    });
  }
  private retainCloudChoice(local: SaveState, cloud: SaveState): void {
    this.conflict = { local: migrate(local), cloud: migrate(cloud) };
    this.choiceUpload = null;
    this.cloudError = new SaveConflictError();
    this.scoped.keepCloudChoice(this.conflict);
  }
  private checkCompatibility(local: SaveState, cloud: SaveState): void {
    try { assertCompatible(local, cloud); }
    catch (error) { this.retainCloudChoice(local, cloud); throw error; }
  }
  private bind(owner: string | null): void {
    this.reviewedGuest = undefined;
    // A reload establishes a new device writer. Older queued work belongs to
    // the previous binding, never whichever account is selected next.
    if (this.cloudTimer !== null) { clearTimeout(this.cloudTimer); this.cloudTimer = null; }
    this.pendingCloud = null; this.cloudSequence++; this.choiceUpload = null;
    if (this.bound && owner !== this.owner) { this.conflict = null; this.cloudError = null; }
    this.owner = owner; this.scoped = this.local.forUser(owner); this.bound = true;
  }
  async load(): Promise<SaveState | null> {
    const sequence = ++this.loadSequence;
    const requireCurrent = () => {
      if (sequence !== this.loadSequence) throw new CloudSaveError("A different journey has been opened. Retry from the title.");
    };
    this.observedCloud = undefined;
    this.loadFallback = undefined;
    // A Title reload creates a new scoped writer. An older read can finish
    // only for its old caller; it cannot block or change the new binding.
    this.readRetry = null;
    let owner: string | null;
    try { owner = await deadline(this.cloud.currentUserId(), this.options.loadTimeoutMs ?? CLOUD_TIMEOUT_MS); }
    catch (error) {
      requireCurrent();
      // Without verified identity, never expose another account's cached save.
      // Guest progress remains playable; account caches stay untouched.
      this.bind(null);
      this.cloudError = asError(error);
      const guest = await this.scoped.load();
      requireCurrent();
      return guest;
    }
    requireCurrent();
    this.bind(owner);
    const local = await this.scoped.load();
    requireCurrent();
    if (owner === null) { this.cloudError = null; return local; }
    // Returning to Title normally constructs a fresh backend. Check after
    // the request, since another tab may discover a conflict while we wait.
    const restoreChoice = () => {
      requireCurrent();
      this.conflict = this.scoped.pendingCloudChoice() ?? this.conflict;
    };
    let remote: SaveState | null;
    try { remote = await deadline(this.cloud.load(owner), this.options.loadTimeoutMs ?? CLOUD_TIMEOUT_MS); }
    catch (error) {
      restoreChoice();
      // Invalid/newer cloud data is protected just like local data. Network
      // failure permits local play but NEVER implies there is no cloud row.
      if (error instanceof InvalidSaveError || error instanceof UnsupportedSaveVersionError) throw error;
      this.loadFallback = local === null ? null : migrate(local);
      if (this.conflict) {
        this.conflict.local = local ?? this.conflict.local;
        this.cloudError = new SaveConflictError("The account save could not be refreshed. Both known journeys remain available; retry the save choice when the account is reachable.");
        throw this.cloudError;
      }
      this.cloudError = asError(error); return local;
    }
    restoreChoice();
    this.cloudError = null;
    const cloud = remote === null ? null : migrate(remote);
    this.observedCloud = cloud;
    if (this.conflict) {
      // A player already needs an explicit choice for this owner. Title
      // reload may refresh its candidates, but cannot choose the newer one.
      this.retainCloudChoice(local ?? this.conflict.local, cloud ?? this.conflict.cloud);
      throw this.cloudError;
    }
    if (cloud && local) this.checkCompatibility(local, cloud);
    if (cloud && (!local || cloud.updatedAt > local.updatedAt)) {
      await this.scoped.save(cloud);
      requireCurrent();
      return cloud;
    }
    if (local && (!cloud || !sameSave(local, cloud))) this.queueCloud(local);
    return local ?? cloud;
  }
  async save(state: SaveState): Promise<void> {
    if (!this.bound) await this.load();
    const valid = migrate(state);
    const scoped = this.scoped, owner = this.owner;
    await scoped.save(valid);
    if (scoped !== this.scoped || owner !== this.owner) throw new CloudSaveError("The active save changed. Your original device progress is preserved; return to the title before continuing.");
    if (this.conflict) {
      // Continued typing/preferences are still made durable on this device,
      // but a newer clock is never permission to dismiss a discovered choice.
      this.conflict.local = migrate(valid);
      if (!this.choiceUpload || !sameSave(valid, this.choiceUpload)) {
        this.choiceUpload = null;
        this.cloudError = new SaveConflictError();
      }
    }
    if (this.owner !== null) this.queueCloud(valid);
  }
  private queueCloud(state: SaveState): void {
    this.pendingCloud = migrate(state);
    this.cloudSequence++;
    // Coalesce frequent keystroke saves with a bounded wait (continuous typing
    // cannot postpone sync forever). One network writer preserves ordering.
    if (this.cloudTimer !== null) return;
    this.cloudTimer = setTimeout(() => {
      this.cloudTimer = null;
      void this.drainCloud().catch(() => { /* surfaced through getLastError/flush */ });
    }, this.options.cloudDelayMs ?? 2000);
  }
  private drainCloud(): Promise<void> {
    if (!this.pendingCloud || this.owner === null) return this.cloudChain;
    const snapshot = this.pendingCloud;
    const sequence = this.cloudSequence;
    const owner = this.owner;
    const scoped = this.scoped;
    const requireBinding = () => {
      if (owner !== this.owner || scoped !== this.scoped) throw new CloudSaveError("The active save changed. Your original device progress is preserved; return to the title before syncing.");
    };
    this.pendingCloud = null;
    const write = this.cloudChain.then(async () => {
      requireBinding();
      this.requireCloudChoice(snapshot);
      if (!await scoped.isCurrentWriter()) throw new Error("The device save changed in another window. Reopen or resolve its device-save choice before syncing; pending cloud work has been retained.");
      requireBinding();
      this.requireCloudChoice(snapshot);
      const remote = await this.cloud.load(owner);
      requireBinding();
      const current = remote === null ? null : migrate(remote);
      this.requireCloudChoice(snapshot);
      if (this.observedCloud !== undefined) {
        if (!sameNullableSave(current, this.observedCloud)) {
          // An uncertain previous request may already have written exactly this
          // snapshot. Recognize that success without rewriting someone else.
          if (current && sameSave(current, snapshot)) {
            this.observedCloud = current;
            this.finishCloudChoice(snapshot);
            return;
          }
          this.cloudChanged(snapshot, current);
        }
      } else if (current) {
        this.checkCompatibility(snapshot, current);
        if (current.updatedAt > snapshot.updatedAt) this.cloudChanged(snapshot, current);
      }
      this.observedCloud = current;
      if (!await scoped.isCurrentWriter()) throw new Error("The device save changed in another window. Reopen or resolve its device-save choice before syncing; pending cloud work has been retained.");
      requireBinding();
      this.requireCloudChoice(snapshot);
      if (!this.cloud.saveIfUnchanged) throw new CloudSaveError("This cloud adapter cannot protect simultaneous saves. Your device progress is preserved.");
      if (!await this.cloud.saveIfUnchanged(snapshot, current, owner)) {
        const latest = await this.cloud.load(owner);
        requireBinding();
        this.cloudChanged(snapshot, latest === null ? null : migrate(latest));
      }
      requireBinding();
      this.observedCloud = migrate(snapshot);
      this.finishCloudChoice(snapshot);
    }).catch((error: unknown) => {
      if (owner !== this.owner || scoped !== this.scoped) throw error;
      this.cloudError = asError(error);
      // Retain the newest unsynced snapshot for an explicit retry. A failed
      // old write must never replace an already pending newer snapshot.
      if (sequence === this.cloudSequence && (!this.pendingCloud || this.pendingCloud.updatedAt < snapshot.updatedAt)) this.pendingCloud = snapshot;
      throw error;
    });
    this.cloudChain = write.catch(() => {});
    return write;
  }
  private requireCloudChoice(snapshot: SaveState): void {
    // Another tab may have discovered a conflict after this writer loaded.
    const pending = this.scoped.pendingCloudChoice();
    if (pending && (!this.conflict || !sameSave(pending.cloud, this.conflict.cloud))) {
      this.conflict = { local: migrate(snapshot), cloud: pending.cloud };
      this.choiceUpload = null;
    }
    if (this.conflict && (!this.choiceUpload || !sameSave(snapshot, this.choiceUpload))) {
      // A previous storage failure must be retried before the caller can
      // safely leave for a fresh Title backend to review this comparison.
      if (!pending) this.scoped.keepCloudChoice(this.conflict);
      throw new SaveConflictError();
    }
  }
  private finishCloudChoice(snapshot: SaveState): void {
    if (this.choiceUpload && sameSave(snapshot, this.choiceUpload)) {
      if (this.conflict) this.scoped.clearCloudChoice(this.conflict.cloud);
      this.conflict = null; this.choiceUpload = null; this.loadFallback = undefined;
    }
    // A later ordinary save may have revoked this upload's choice while the
    // conditional request was already in flight. Keep that newer choice live.
    this.cloudError = this.conflict ? new SaveConflictError() : null;
  }
  private cloudChanged(local: SaveState, cloud: SaveState | null): never {
    if (cloud) {
      this.retainCloudChoice(local, cloud);
      throw new SaveConflictError("The cloud save changed on another device. Both journeys are preserved; choose which to continue.");
    }
    throw new CloudSaveError("The cloud copy changed while you were playing. Your device progress is preserved; reopen the game before syncing.");
  }
  private retryFailedLoad(): Promise<void> {
    if (this.readRetry) return this.readRetry;
    if (!this.bound || !this.cloudError || (this.owner !== null && this.loadFallback === undefined)) return Promise.resolve();
    // Once recovery discovers another journey, retry is not permission to
    // select either alternative, even if the remote row changes again.
    if (this.conflict) {
      if (!this.scoped.pendingCloudChoice()) this.scoped.keepCloudChoice(this.conflict);
      return Promise.reject(this.cloudError instanceof SaveConflictError ? this.cloudError : new SaveConflictError());
    }
    const local = this.loadFallback, owner = this.owner, scoped = this.scoped;
    const sequence = this.cloudSequence;
    const verify = async () => {
      const currentOwner = await deadline(this.cloud.currentUserId(), this.options.loadTimeoutMs ?? CLOUD_TIMEOUT_MS);
      if (owner !== this.owner || scoped !== this.scoped || currentOwner !== owner) {
        throw new CloudSaveError("The signed-in account changed. Return to the title before retrying cloud saving.");
      }
      if (!await scoped.isCurrentWriter()) throw new Error("The device save changed in another window. Return to the title to review its current save before syncing.");
      const confirmedOwner = await deadline(this.cloud.currentUserId(), this.options.loadTimeoutMs ?? CLOUD_TIMEOUT_MS);
      if (owner !== this.owner || scoped !== this.scoped || confirmedOwner !== owner) throw new CloudSaveError("The signed-in account changed. Return to the title before retrying cloud saving.");
    };
    const retry = (async () => {
      try {
        if (owner === null) {
          // The first identity lookup timed out. A verified guest can sign
          // in again. A newly discovered account needs a separate Title load.
          const current = await deadline(this.cloud.currentUserId(), this.options.loadTimeoutMs ?? CLOUD_TIMEOUT_MS);
          if (owner !== this.owner || scoped !== this.scoped) throw new CloudSaveError();
          if (current !== null) throw new SaveReloadRequiredError("You are now signed in. Return to the title to open your account. Your guest journey stays on this device.");
          this.cloudError = null;
          return;
        }
        await verify();
        const remote = await deadline(this.cloud.load(owner), this.options.loadTimeoutMs ?? CLOUD_TIMEOUT_MS);
        const current = remote === null ? null : migrate(remote);
        await verify();
        // A normal save may have queued (or begun uploading) newer progress
        // while the read waited. Its existing guarded queue owns that result;
        // never resurrect this older boot fallback or change its baseline.
        if (sequence !== this.cloudSequence || this.pendingCloud) return;
        if (local && current) this.checkCompatibility(local, current);
        if (current && (!local || current.updatedAt > local.updatedAt)) {
          if (local) this.cloudChanged(local, current);
          // There is no active local journey to compare. Loading the newly
          // available account save belongs to Title, not a silent store swap.
          throw new SaveReloadRequiredError();
        }
        this.observedCloud = current;
        this.cloudError = null;
        this.loadFallback = undefined;
        if (local && (!current || !sameSave(local, current))) this.queueCloud(local);
      } catch (error) {
        if (owner === this.owner && scoped === this.scoped) this.cloudError = asError(error);
        throw error;
      }
    })();
    this.readRetry = retry;
    void retry.finally(() => { if (this.readRetry === retry) this.readRetry = null; }).catch(() => {});
    return retry;
  }
  async flush(): Promise<void> {
    if (this.cloudTimer !== null) { clearTimeout(this.cloudTimer); this.cloudTimer = null; }
    // A second flush or a timer may enqueue behind the chain first observed
    // here. Reach a settled writer before considering the boot-read retry.
    let settled: Promise<void>;
    do { settled = this.cloudChain; await settled; } while (settled !== this.cloudChain);
    if (!this.pendingCloud) await this.retryFailedLoad();
    // Progress saved while the retry waited can already be on the queue.
    do { settled = this.cloudChain; await settled; } while (settled !== this.cloudChain);
    while (this.pendingCloud) {
      if (this.cloudTimer !== null) { clearTimeout(this.cloudTimer); this.cloudTimer = null; }
      await this.drainCloud();
    }
    if (this.cloudError) throw this.cloudError;
  }
  async resolveConflict(source: SaveSource): Promise<SaveState> {
    if (this.scoped.getConflict()?.kind === "device") {
      // Guest recovery touches only the guest slot and needs no network or
      // verified account. Account-scoped recovery must still verify its owner.
      if (this.owner !== null && await this.cloud.currentUserId() !== this.owner) throw new CloudSaveError("The signed-in account changed. Reopen the game before choosing a device save.");
      // This choice only authorizes replacing the device slot. Do not replay a
      // previously queued, potentially nonselected branch to an account.
      if (this.cloudTimer !== null) { clearTimeout(this.cloudTimer); this.cloudTimer = null; }
      this.pendingCloud = null; this.cloudSequence++;
      await this.cloudChain;
      const selected = await this.scoped.resolveConflict(source);
      this.observedCloud = undefined; this.cloudError = null; this.conflict = null;
      return selected;
    }
    if (this.applyingChoice) throw new SaveConflictError("A save choice is already being applied. Wait for it to finish before choosing again.");
    this.applyingChoice = true;
    try {
      const owner = this.owner, scoped = this.scoped;
      const conflict = this.getConflict();
      if (!conflict || owner === null) throw new SaveConflictError("There is no pending account-save choice.");
      const requireBinding = () => {
        if (owner !== this.owner || scoped !== this.scoped) throw new CloudSaveError("The active save changed. Return to the title before choosing a save.");
      };
      if (await this.cloud.currentUserId() !== owner) throw new CloudSaveError("The signed-in account changed. Reopen the game before choosing a save.");
      requireBinding();
      const latest = await this.cloud.load(owner);
      requireBinding();
      if (latest && !sameSave(migrate(latest), conflict.cloud)) {
        this.retainCloudChoice(this.conflict?.local ?? conflict.local, latest);
        throw new SaveConflictError("The cloud save changed while this choice was open. Review the refreshed choices before continuing.");
      }
      // An ordinary device save may have completed while the remote read was
      // waiting. Ask for an informed choice of that updated candidate instead.
      if (!this.conflict || !sameSave(this.conflict.local, conflict.local)) throw new SaveConflictError("Device progress changed while this choice was open. Review the refreshed choices before continuing.");
      scoped.preserveConflict("local", conflict.local);
      scoped.preserveConflict("cloud", conflict.cloud);
      const selected = migrate({ ...conflict[source], updatedAt: Math.max(Date.now(), conflict.local.updatedAt + 1, conflict.cloud.updatedAt + 1) });
      this.observedCloud = latest === null ? null : migrate(latest);
      this.choiceUpload = migrate(selected);
      await this.save(selected);
      requireBinding();
      await this.flush();
      return selected;
    } finally { this.applyingChoice = false; }
  }
  /** Return a preview only for a known empty account. A failed read does not
   * make a cloud slot empty, and a preview cannot follow an account switch. */
  async guestForEmptyAccount(): Promise<SaveState | null> {
    if (!this.bound) await this.load();
    const owner = this.owner, scoped = this.scoped;
    if (!owner || this.observedCloud !== null || this.cloudError || this.getConflict()) return null;
    await this.verifyRecoveryOwner();
    if (await this.local.forUser(owner).load()) return null;
    const guest = await this.local.forUser(null).load();
    if (owner !== this.owner || scoped !== this.scoped) throw new CloudSaveError();
    this.reviewedGuest = guest ? migrate(guest) : undefined;
    return guest;
  }

  /** Copy only the reviewed guest revision. Check again after the network
   * wait. The local writer and cloud insert both protect concurrent changes. */
  async importGuestSave(reviewed: SaveState): Promise<SaveState> {
    if (!this.bound) await this.load();
    const owner = this.owner, scoped = this.scoped;
    if (owner === null) throw new CloudSaveError("Sign in before importing device-local guest progress.");
    const requireEmpty = () => {
      if (!this.reviewedGuest || !sameSave(this.reviewedGuest, reviewed)) throw new SaveConflictError();
      if (owner !== this.owner || scoped !== this.scoped) throw new CloudSaveError();
      if (this.cloudError || this.observedCloud !== null || this.getConflict() || this.pendingCloud) throw new SaveConflictError();
    };
    requireEmpty();
    await this.verifyRecoveryOwner();
    const remote = await deadline(this.cloud.load(owner), this.options.loadTimeoutMs ?? CLOUD_TIMEOUT_MS);
    if (remote || await this.local.forUser(owner).load()) throw new SaveConflictError("This account already has progress. Guest progress has been preserved separately.");
    await this.verifyRecoveryOwner();
    const guest = await this.local.forUser(null).load();
    requireEmpty();
    if (!guest || !sameSave(reviewed, guest)) throw new SaveConflictError("The guest journey changed. Review it again before making a copy.");
    this.reviewedGuest = undefined;
    const imported = migrate({ ...guest, updatedAt: Math.max(Date.now(), guest.updatedAt + 1) });
    this.observedCloud = null;
    await this.save(imported); await this.flush();
    return imported;
  }
}

interface StoreOptions { saveDelayMs?: number; onError?: (error: Error) => void }
export class SaveStore {
  private state: SaveState;
  private flushTimer: ReturnType<typeof setTimeout> | null = null;
  private checkpointQueued = false;
  private writeChain: Promise<void> = Promise.resolve();
  private generation = 0;
  private persistedGeneration = 0;
  private inFlight: Promise<void> | null = null;
  private queuedGeneration = -1;
  private lastError: Error | null = null;
  constructor(private readonly backend: SaveBackend, initial: SaveState, private readonly options: StoreOptions = {}) {
    this.state = migrate(initial);
    backend.onStoreReady?.(this);
  }
  static async load(backend: SaveBackend, options: StoreOptions = {}): Promise<SaveStore> {
    const loaded = await backend.load();
    return new SaveStore(backend, loaded === null ? emptySave() : migrate(loaded), options);
  }
  get(): Readonly<SaveState> { return this.state; }
  getLastError(): Error | null { return this.lastError ?? this.backend.getLastError?.() ?? null; }
  matchesSaveOwner(userId: string | null): boolean { return this.backend.matchesSaveOwner?.(userId) ?? true; }
  update(mutator: (state: SaveState) => void): void {
    const previousCheckpoint = this.state.checkpoint;
    mutator(this.state);
    this.state.updatedAt = Math.max(Date.now(), this.state.updatedAt + 1);
    this.generation++;
    if (previousCheckpoint !== this.state.checkpoint) {
      // A completed choice can be followed immediately by a refresh. Commit
      // the whole synchronous scene response together, without waiting for
      // the ordinary typing debounce. Cloud writes still coalesce separately.
      if (!this.checkpointQueued) {
        this.checkpointQueued = true;
        queueMicrotask(() => {
          this.checkpointQueued = false;
          if (this.flushTimer !== null) { clearTimeout(this.flushTimer); this.flushTimer = null; }
          void this.writeCurrent().catch(() => { /* reported by the write queue */ });
        });
      }
    } else this.scheduleFlush();
  }
  setCheckpoint(checkpoint: SaveCheckpoint): void {
    const valid = validateCheckpoint(checkpoint);
    this.update((state) => { state.checkpoint = valid; });
  }
  clearCheckpoint(): void { this.update((state) => { state.checkpoint = null; }); }
  recordKeystroke(key: string, hit: boolean): void {
    this.update((state) => {
      const stat = state.keyStats[key] ?? { hits: 0, misses: 0 };
      if (hit) stat.hits++; else stat.misses++;
      state.keyStats[key] = stat;
    });
  }
  private reportError(error: unknown): void {
    this.lastError = asError(error);
    try { this.options.onError?.(this.lastError); } catch { /* UI callbacks cannot break save recovery. */ }
  }
  private scheduleFlush(): void {
    if (this.flushTimer !== null) return;
    this.flushTimer = setTimeout(() => {
      this.flushTimer = null;
      void this.writeCurrent().catch(() => { /* reported by the write queue */ });
    }, this.options.saveDelayMs ?? 250);
  }
  private writeCurrent(): Promise<void> {
    if (this.persistedGeneration >= this.generation) return this.writeChain;
    if (this.inFlight && this.queuedGeneration === this.generation) return this.inFlight;
    const generation = this.generation;
    let snapshot: SaveState;
    try { snapshot = migrate(this.state); }
    catch (error) { this.reportError(error); return Promise.reject(error); }
    const write = this.writeChain.then(async () => {
      await this.backend.save(snapshot);
      this.persistedGeneration = generation; this.lastError = null;
    }).catch((error: unknown) => { this.reportError(error); throw error; });
    this.writeChain = write.catch(() => {});
    this.queuedGeneration = generation; this.inFlight = write;
    void write.finally(() => { if (this.inFlight === write) this.inFlight = null; }).catch(() => {});
    return write;
  }
  /** Call before pause/quit/navigation. Awaits local durability and drains
   * optional cloud work; rejects visibly while retaining data for retry. */
  async flush(): Promise<void> {
    if (this.flushTimer !== null) { clearTimeout(this.flushTimer); this.flushTimer = null; }
    try { await this.writeCurrent(); await this.backend.flush?.(); this.lastError = null; }
    catch (error) { this.reportError(error); throw error; }
  }
}
