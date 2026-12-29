import Phaser from "phaser";
import { playChime } from "../audio/chime";
import { playClack } from "../audio/clack";
import { playPageTurn as playPageTurnSfx } from "../audio/sfx";
import {
  ALMANAC_LORE_PAGES,
  lorePageIdsForRealm,
} from "../game/almanacLorePages";
import { PALETTE, PALETTE_HEX, SERIF } from "../game/palette";
import { UI_CSS, UI_HEX, UI_TEXTURES } from "../game/ui/uiTheme";
import { attachRelicTooltip } from "../game/ui/relicTooltips";
import { formatWrenText } from "../game/pronouns";
import { REALM_LORE, REALM_ORDER } from "../game/realmLore";
import { RELICS } from "../game/relics";
import type { SaveStore } from "../game/saveState";
import { TypingInputController } from "../game/typingInput";
import { TextWordTarget } from "../game/wordTarget";
import {
  addAmbientDrift,
  addContainerWake,
  addLivingLight,
  attachWordBodyAnchor,
  type WordBodyAnchorHandle,
} from "../game/livingScene";

/** Page-stack entry. The Almanac walks: overview → progress (Cartographer's
 *  Notes) → for each cleared realm, the realm summary page then each of that
 *  realm's stamped lore pages, in spec sequence. */
type AlmanacPageEntry =
  | { kind: "overview" }
  | { kind: "progress" }
  | { kind: "realm"; realmId: string }
  | { kind: "lore"; loreId: string; realmId: string };

interface AlmanacSceneData {
  store: SaveStore;
  /** When opened at Runa's desk, the chamber stays paused and visible beneath
   *  this book. The fallback remains for isolated scene use. */
  overlay?: boolean;
  /** Optionally jump straight to the Cartographer's Notes progress spread. */
  startPage?: "progress";
  /** Optional scene to return to when closing (e.g. SettingsScene). */
  returnTo?: string;
}

const PAGE_INK = UI_CSS.ink; // "#2a1f12" — shared with the dialogue-card ink
const PAGE_INK_DIM = "#6a543a";
const PAGE_INK_DIM_HEX = 0x6a543a;

// Companion creature IDs, one per realm. Stored in `satchel` alongside relics
// but called out separately on the overview page (they're the kindness-gated
// collectibles, not just souvenirs). Order matches REALM_ORDER.
const COMPANION_IDS: readonly string[] = [
  "snow-fox-cub",
  "glass-fish",
  "brass-songbird",
  "lantern-moth",
  "wisp-cat",
];

import { preloadSatchelIcons, satchelIconFor } from "../game/ui/satchelIcons";
import { preloadStorybookUi } from "../game/ui/uiTextures";

// Quiet Lord's fragment per cleared-realm count, per §5.5.10. The period
// only clicks in at the finale, not at the 5th realm boss — so count=5 is
// "Again", not "Again."
const QUIET_LORD_FRAGMENTS: readonly string[] = [
  "",
  "A",
  "Ag",
  "Aga",
  "Agai",
  "Again",
];

export class AlmanacScene extends Phaser.Scene {
  private store!: SaveStore;
  private typingInput!: TypingInputController;
  private bookGraphics!: Phaser.GameObjects.Graphics;
  private pageTexts: Phaser.GameObjects.GameObject[] = [];
  private currentPage = 0;
  private clearedRealms: string[] = [];
  /** The full ordered page sequence the player walks. Built in create();
   *  currentPage is an index into this array. */
  private pageStack: AlmanacPageEntry[] = [];
  private nextTarget?: TextWordTarget;
  private prevTarget?: TextWordTarget;
  private closeTarget?: TextWordTarget;
  private navAnchorReleases: Array<() => void> = [];
  private navTypingPulseTimes = new Map<string, number>();
  private pageWakeIndex = 0;
  private closing = false;
  private overlay = false;
  private returnTo?: string;

  constructor() {
    super("AlmanacScene");
  }

  init(data: AlmanacSceneData): void {
    this.store = data.store;
    this.overlay = data.overlay === true;
    this.returnTo = data.returnTo;
    this.currentPage = data.startPage === "progress" ? 1 : 0;
    this.pageTexts = [];
    this.pageStack = [];
    this.navAnchorReleases = [];
    this.navTypingPulseTimes.clear();
    this.nextTarget = undefined;
    this.prevTarget = undefined;
    this.closeTarget = undefined;
    this.pageWakeIndex = 0;
    this.closing = false;
  }

  preload(): void {
    preloadSatchelIcons(this, Object.keys(RELICS));
    preloadStorybookUi(this);
  }

  create(): void {
    this.cameras.main.fadeIn(350, 11, 10, 15);

    // Rich reading backdrop so world text behind the open Almanac never bleeds through.
    const g = this.add.graphics();
    g.fillStyle(0x0b0a0f, 0.96);
    g.fillRect(0, 0, this.scale.width, this.scale.height);
    g.setDepth(-20);

    addAmbientDrift(this, {
      kind: "mote",
      count: 18,
      depth: -2,
      area: {
        x: 240,
        y: 120,
        width: this.scale.width - 480,
        height: this.scale.height - 230,
      },
      alpha: 0.16,
      minSize: 1.5,
      maxSize: 4,
      driftX: 62,
      driftY: -118,
      minDurationMs: 7200,
      maxDurationMs: 14500,
    });
    addAmbientDrift(this, {
      kind: "mote",
      count: 8,
      depth: -0.35,
      area: {
        x: BOOK_X + 60,
        y: BOOK_Y + 120,
        width: BOOK_WIDTH - 120,
        height: BOOK_HEIGHT - 210,
      },
      alpha: 0.12,
      minSize: 3,
      maxSize: 6.5,
      driftX: 32,
      driftY: -56,
      minDurationMs: 6600,
      maxDurationMs: 12200,
    });
    addLivingLight(this, {
      x: BOOK_X + 180,
      y: BOOK_Y + 150,
      width: 420,
      height: 210,
      color: UI_HEX.brass,
      alpha: 0.035,
      depth: -4,
      durationMs: 3100,
    });
    addLivingLight(this, {
      x: BOOK_X + BOOK_WIDTH - 210,
      y: BOOK_Y + 650,
      width: 380,
      height: 220,
      color: UI_HEX.parchment,
      alpha: 0.028,
      depth: -4,
      durationMs: 3700,
      delayMs: 600,
      scale: 1.035,
    });
    this.startAlmanacSourceWakes();

    this.bookGraphics = this.add.graphics();
    this.drawBook();

    const state = this.store.get();
    this.clearedRealms = REALM_ORDER.filter(
      (id) => state.realms[id]?.cleared,
    );
    this.pageStack = this.buildPageStack(state.almanacLore);

    this.typingInput = new TypingInputController(this.store);
    this.input.keyboard?.on("keydown", this.onKeyDown, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.typingInput.reset();
      this.input.keyboard?.off("keydown", this.onKeyDown, this);
    });

    this.renderCurrentPage();
    this.placeNavigationTargets();
    this.playBookEntryWake();
  }

  private startAlmanacSourceWakes(): void {
    const spine = this.add.container(BOOK_X + BOOK_WIDTH / 2, BOOK_Y + BOOK_HEIGHT / 2);
    addContainerWake(this, spine, {
      kind: "mote",
      intervalMs: 760,
      spreadX: 14,
      spreadY: BOOK_HEIGHT * 0.32,
      color: UI_HEX.brass,
      alpha: 0.16,
      size: 2.4,
      depth: 0.16,
      driftX: 10,
      driftY: -26,
      durationMs: 1050,
    });

    const pageCorners = this.add.container(BOOK_X + BOOK_WIDTH - 92, BOOK_Y + 86);
    addContainerWake(this, pageCorners, {
      kind: "mote",
      intervalMs: 940,
      spreadX: 120,
      spreadY: 36,
      color: UI_HEX.parchment,
      alpha: 0.11,
      size: 2.7,
      depth: 0.14,
      driftX: 18,
      driftY: -22,
      durationMs: 1120,
    });
  }

  /** Walk cleared realms in REALM_ORDER and inline the lore pages the
   *  player has stamped for each one, in the spec sequence defined by
   *  almanacLorePages.ts. Hidden / unknown IDs in saveState.almanacLore are
   *  ignored so a stale save can't crash the reader. */
  private buildPageStack(stampedLoreIds: string[]): AlmanacPageEntry[] {
    const stack: AlmanacPageEntry[] = [{ kind: "overview" }, { kind: "progress" }];
    const stamped = new Set(stampedLoreIds);
    for (const realmId of this.clearedRealms) {
      stack.push({ kind: "realm", realmId });
      for (const loreId of lorePageIdsForRealm(realmId)) {
        if (stamped.has(loreId) && ALMANAC_LORE_PAGES[loreId]) {
          stack.push({ kind: "lore", loreId, realmId });
        }
      }
    }
    return stack;
  }

  private renderCurrentPage(): void {
    for (const t of this.pageTexts) t.destroy();
    this.pageTexts = [];
    this.pageWakeIndex = 0;

    const entry = this.pageStack[this.currentPage];
    if (!entry || entry.kind === "overview") {
      this.renderOverviewPage();
      return;
    }
    if (entry.kind === "progress") {
      this.renderProgressPage();
      return;
    }
    if (entry.kind === "lore") {
      this.renderLorePage(entry.loreId, entry.realmId);
      return;
    }

    const realmId = entry.realmId;
    const lore = REALM_LORE[realmId];
    const state = this.store.get();
    const realmProgress = state.realms[realmId];
    if (!lore || !realmProgress) {
      // Stale stack entry (cleared-realm flag flipped between create() and
      // now somehow) — clamp back to overview rather than rendering blank.
      this.currentPage = 0;
      this.renderOverviewPage();
      return;
    }

    // Left page: title + stamp + intro
    this.addPageText(
      LEFT_PAGE_X,
      TOP_TEXT_Y,
      lore.title,
      { fontSize: "48px", color: PAGE_INK },
    );
    this.addPageText(
      LEFT_PAGE_X,
      TOP_TEXT_Y + 70,
      "stamped in the almanac",
      {
        fontSize: "22px",
        fontStyle: "italic",
        color: PAGE_INK_DIM,
      },
    );
    this.addPageText(
      LEFT_PAGE_X,
      TOP_TEXT_Y + 160,
      formatWrenText(lore.intro, state.wrenGender),
      {
        fontSize: "26px",
        color: PAGE_INK,
        wordWrap: { width: PAGE_TEXT_WIDTH },
      },
    );

    // Right page: ending + companion + satchel
    const choices = realmProgress.choices as Record<string, string> | undefined;
    const primaryKey = this.resolveEndingKey(realmId, choices);
    const secondaryKey = this.resolveSecondaryEndingKey(realmId, choices);
    const companionKey = this.resolveCompanionLoreKey(realmId, state.satchel);
    const primaryText = formatWrenText(
      (primaryKey && lore.endings[primaryKey]) ?? "{Poss} path remains unwritten.",
      state.wrenGender,
    );
    const secondaryText = secondaryKey && lore.endings[secondaryKey]
      ? formatWrenText(lore.endings[secondaryKey]!, state.wrenGender)
      : undefined;
    const companionText = companionKey && lore.endings[companionKey]
      ? formatWrenText(lore.endings[companionKey]!, state.wrenGender)
      : undefined;

    this.addPageText(RIGHT_PAGE_X, TOP_TEXT_Y, formatWrenText("{Poss} path:", state.wrenGender), {
      fontSize: "28px",
      fontStyle: "italic",
      color: PAGE_INK_DIM,
    });
    const primaryObj = this.addPageText(RIGHT_PAGE_X, TOP_TEXT_Y + 42, primaryText, {
      fontSize: "22px",
      color: PAGE_INK,
      wordWrap: { width: PAGE_TEXT_WIDTH },
    });

    let nextRightY = primaryObj.y + primaryObj.height + 18;
    if (secondaryText) {
      const secObj = this.addPageText(RIGHT_PAGE_X, nextRightY, secondaryText, {
        fontSize: "22px",
        color: PAGE_INK,
        wordWrap: { width: PAGE_TEXT_WIDTH },
      });
      nextRightY = secObj.y + secObj.height + 16;
    }
    if (companionText) {
      const compObj = this.addPageText(RIGHT_PAGE_X, nextRightY, companionText, {
        fontSize: "20px",
        fontStyle: "italic",
        color: PAGE_INK_DIM,
        wordWrap: { width: PAGE_TEXT_WIDTH },
      });
      nextRightY = compObj.y + compObj.height + 16;
    }

    const relicsY = Math.min(Math.max(nextRightY + 12, TOP_TEXT_Y + 290), PAGE_BOTTOM_Y - 235);

    const realmRelics = state.satchel
      .map((id) => RELICS[id])
      .filter((r) => r?.realmId === realmId);

    if (realmRelics.length > 0) {
      this.addPageText(
        RIGHT_PAGE_X,
        relicsY,
        formatWrenText("{Subj} carried away:", state.wrenGender),
        {
          fontSize: "22px",
          fontStyle: "italic",
          color: PAGE_INK_DIM,
        },
      );
      const twoCol = realmRelics.length > 3;
      realmRelics.forEach((r, i) => {
        const customName = state.companionNames?.[r.id];
        const label = customName ? `${r.name} (“${customName}”)` : r.name;
        const rx = twoCol ? RIGHT_PAGE_X + (i % 2) * 305 : RIGHT_PAGE_X;
        const ry = twoCol
          ? relicsY + 34 + Math.floor(i / 2) * 38
          : relicsY + 34 + i * 36;
        this.addSatchelRow(rx, ry, r.id, label, twoCol ? 288 : PAGE_TEXT_WIDTH);
      });
    }

    // Left page bottom — list any lore pages stamped for this realm. Each
    // title is rendered in italic; bodies live on their own sub-pages,
    // reachable by typing forward through the navigation.
    const stampedLoreIds = lorePageIdsForRealm(realmId).filter((id) =>
      state.almanacLore.includes(id),
    );
    if (stampedLoreIds.length > 0) {
      const loreY = TOP_TEXT_Y + 380;
      this.addPageText(
        LEFT_PAGE_X,
        loreY,
        `Pages stamped (${stampedLoreIds.length}):`,
        {
          fontSize: "22px",
          fontStyle: "italic",
          color: PAGE_INK_DIM,
        },
      );
      stampedLoreIds.forEach((loreId, i) => {
        const page = ALMANAC_LORE_PAGES[loreId];
        if (!page) return;
        this.addPageText(
          LEFT_PAGE_X,
          loreY + 40 + i * 32,
          `• ${page.title}`,
          { fontSize: "22px", color: PAGE_INK },
        );
      });
    }

    this.renderPageFooter();
  }

  /** Per-page footer line — same format across overview, realm, and lore
   *  sub-pages, indexed against the full pageStack so the player can see
   *  their position in the book. */
  private renderPageFooter(): void {
    const total = this.pageStack.length;
    this.addPageText(
      RIGHT_PAGE_X + 180,
      PAGE_BOTTOM_Y - 112,
      `page ${this.currentPage + 1} of ${total}`,
      {
        fontSize: "19px",
        fontStyle: "italic",
        color: PAGE_INK_DIM,
        align: "center",
      },
      { centerX: true },
    );
  }

  /** Render a single lore sub-page: title spread across the top of the left
   *  page; body wrapped across both pages. Mirrors the typographic feel of
   *  the realm-summary spreads but with no relics or path summary. */
  private renderLorePage(loreId: string, realmId: string): void {
    const page = ALMANAC_LORE_PAGES[loreId];
    const realm = REALM_LORE[realmId];
    if (!page) {
      // Stamped ID without a content entry — log to console (dev only) and
      // clamp back to overview so the reader doesn't render an empty spread.
      // eslint-disable-next-line no-console
      console.warn(`AlmanacScene: no content for lore page "${loreId}"`);
      this.currentPage = 0;
      this.renderOverviewPage();
      return;
    }

    // Left page: realm name (small caps feel via italic) + lore title large.
    if (realm) {
      this.addPageText(
        LEFT_PAGE_X,
        TOP_TEXT_Y,
        realm.title,
        {
          fontSize: "22px",
          fontStyle: "italic",
          color: PAGE_INK_DIM,
        },
      );
    }
    this.addPageText(
      LEFT_PAGE_X,
      TOP_TEXT_Y + 40,
      page.title,
      { fontSize: "44px", color: PAGE_INK },
    );

    // Right page: body, wrapped within the page text width. Larger margin
    // from the top so the title-to-body relationship reads as page-spread,
    // not column-flow.
    this.addPageText(
      RIGHT_PAGE_X,
      TOP_TEXT_Y + 20,
      formatWrenText(page.body, this.store.get().wrenGender),
      {
        fontSize: "26px",
        color: PAGE_INK,
        wordWrap: { width: PAGE_TEXT_WIDTH },
      },
    );

    this.renderPageFooter();
  }

  /** Returns the companion lore key if this realm's companion joined the satchel. */
  private resolveCompanionLoreKey(
    realmId: string,
    satchel: readonly string[],
  ): string | undefined {
    const map: Record<string, { relic: string; loreKey: string }> = {
      "winter-mountain": { relic: "snow-fox-cub", loreKey: "fox" },
      "sunken-bell": { relic: "glass-fish", loreKey: "glass" },
      "clockwork-forge": { relic: "brass-songbird", loreKey: "songbird" },
      "sky-island": { relic: "lantern-moth", loreKey: "moth" },
      "haunted-wood": { relic: "wisp-cat", loreKey: "wisp-cat" },
    };
    const entry = map[realmId];
    return entry && satchel.includes(entry.relic) ? entry.loreKey : undefined;
  }

  /** Returns the primary (fork1) lore ending key for a realm. */
  private resolveEndingKey(
    realmId: string,
    choices: Record<string, string> | undefined,
  ): string | undefined {
    if (!choices) return undefined;
    switch (realmId) {
      case "winter-mountain":
        // fork1: "huntress" | "firefly" — both match lore keys directly
        return choices["fork1"];
      case "sunken-bell":
        // fork1: "chant" | "force"
        if (choices["fork1"] === "chant") return "chant";
        if (choices["fork1"] === "force") return "force";
        return undefined;
      case "clockwork-forge":
        // choices.ending is e.g. "forn-peaceful" — extract the fork1 part
        return choices["ending"]?.split("-")[0]; // "forn" | "cabal"
      case "sky-island":
        // fork1: "help-etta" → lore "help-etta"; "steal-flame" → lore "beacon"
        if (choices["fork1"] === "help-etta") return "help-etta";
        if (choices["fork1"] === "steal-flame") return "beacon";
        return choices["fork1"];
      case "haunted-wood":
        // fork1: "offering" | "bone-flute" — both match lore keys directly
        return choices["fork1"];
      default:
        return choices["ending"];
    }
  }

  /** Returns the secondary (fork2) lore ending key for a realm, or undefined if none. */
  private resolveSecondaryEndingKey(
    realmId: string,
    choices: Record<string, string> | undefined,
  ): string | undefined {
    if (!choices) return undefined;
    switch (realmId) {
      case "winter-mountain":
        // fork2: "bury" | "pelt" — both match lore keys directly
        return choices["fork2"];
      case "sunken-bell":
        // fork2: "free-aurland" → lore "free-king"; "claim-tongue" → lore "claim-tongue"
        if (choices["fork2"] === "free-aurland") return "free-king";
        return choices["fork2"]; // "claim-tongue"
      case "clockwork-forge":
        // choices.ending second part: "peaceful" | "fought" — both match lore keys
        return choices["ending"]?.split("-")[1];
      case "sky-island":
        // fork2: "answer-kindly" | "cut-tether" — both match lore keys directly
        return choices["fork2"];
      case "haunted-wood":
        // fork2: "bargain" → lore "bargain"; "force" → lore "light-grove"
        if (choices["fork2"] === "force") return "light-grove";
        return choices["fork2"]; // "bargain"
      default:
        return undefined;
    }
  }

  private renderProgressPage(): void {
    const state = this.store.get();
    const ks = state.keyStats;

    this.addPageText(LEFT_PAGE_X, TOP_TEXT_Y, "Cartographer's Notes", {
      fontSize: "40px",
      color: PAGE_INK,
    });
    this.addPageText(LEFT_PAGE_X, TOP_TEXT_Y + 52, "Keystroke Accuracy & Speed Heatmap", {
      fontSize: "20px",
      fontStyle: "italic",
      color: PAGE_INK_DIM,
    });

    const rows = ["QWERTYUIOP", "ASDFGHJKL", "ZXCVBNM"];
    const keyW = 50;
    const keyH = 48;
    const gap = 6;
    let totalSealed = 0;
    let sumMs = 0;
    let sumSamples = 0;
    const practiced: Array<{ key: string; acc: number; avgMs: number; total: number }> = [];

    const kbContainer = this.add.container(LEFT_PAGE_X + 20, TOP_TEXT_Y + 126).setDepth(10);
    rows.forEach((rowStr, rIdx) => {
      const rowOffsetX = rIdx === 1 ? 22 : rIdx === 2 ? 52 : 0;
      const ry = rIdx * (keyH + gap);
      for (let c = 0; c < rowStr.length; c++) {
        const letter = rowStr[c]!;
        const lower = letter.toLowerCase();
        const st = ks[lower];
        const hits = st?.hits ?? 0;
        const misses = st?.misses ?? 0;
        const total = hits + misses;
        const avgMs = st?.latencySamples ? (st.totalMs ?? 0) / st.latencySamples : 0;
        totalSealed += hits;
        if (st?.latencySamples) {
          sumMs += st.totalMs ?? 0;
          sumSamples += st.latencySamples;
        }
        let fill = 0x463d34;
        if (total > 0) {
          const acc = hits / total;
          practiced.push({ key: letter, acc, avgMs, total });
          if (acc < 0.84) fill = 0xa83a32;
          else if (acc < 0.94 || (avgMs > 380 && st?.latencySamples)) fill = 0xc9922c;
          else fill = 0x3e8c5c;
        }
        const kx = rowOffsetX + c * (keyW + gap);
        const tile = this.add.graphics();
        // Grounded drop shadow
        tile.fillStyle(0x160f0a, 0.34);
        tile.fillRoundedRect(kx + 1, ry + 2, keyW, keyH, 13);
        // Brushed brass outer bezel
        tile.fillStyle(0xc9a14a, 0.92);
        tile.fillRoundedRect(kx, ry, keyW, keyH, 13);
        // Dark espresso collar
        tile.fillStyle(0x1e1610, 0.96);
        tile.fillRoundedRect(kx + 2.5, ry + 2.5, keyW - 5, keyH - 5, 11.5);
        // Colored enamel face
        tile.fillStyle(fill, 0.96);
        tile.fillRoundedRect(kx + 4, ry + 4, keyW - 8, keyH - 8, 10.5);
        // Soft top highlight sheen
        tile.fillStyle(0xffffff, 0.16);
        tile.fillRoundedRect(kx + 8, ry + 6.5, keyW - 16, 8, 4);
        // Subtle inner rim
        tile.lineStyle(0.9, 0xf2dfad, 0.24);
        tile.strokeRoundedRect(kx + 4.5, ry + 4.5, keyW - 9, keyH - 9, 10);
        const lbl = this.add
          .text(kx + keyW / 2, ry + keyH / 2 - 4, letter, {
            fontFamily: SERIF,
            fontSize: "20px",
            color: "#f8f0dc",
          })
          .setOrigin(0.5);
        const sub = this.add
          .text(
            kx + keyW / 2,
            ry + keyH - 12,
            total > 0 ? `${Math.round((hits / total) * 100)}%` : "·",
            { fontFamily: SERIF, fontSize: "10.5px", color: "#ede0c4" },
          )
          .setOrigin(0.5);
        kbContainer.add([tile, lbl, sub]);
      }
    });
    this.pageTexts.push(kbContainer);
    this.stagePageObject(kbContainer, this.nextPageWakeDelay(), { offsetY: 6 });

    // Legend beneath keyboard in a clean 2x2 grid so labels stay clear of the spine.
    const legend = this.add.container(LEFT_PAGE_X + 20, TOP_TEXT_Y + 314).setDepth(10);
    const items: Array<[number, string]> = [
      [0x3e8c5c, "Steady (≥94%)"],
      [0xc9922c, "Practice (84–93% / slow)"],
      [0xa83a32, "Needs Focus (<84%)"],
      [0x463d34, "Uncharted"],
    ];
    items.forEach(([color, text], idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const lx = col * 290;
      const ly = row * 28;
      const sw = this.add.graphics();
      sw.fillStyle(0xc9a14a, 0.92);
      sw.fillCircle(lx + 7, ly, 7.5);
      sw.fillStyle(0x1e1610, 0.92);
      sw.fillCircle(lx + 7, ly, 6);
      sw.fillStyle(color, 0.96);
      sw.fillCircle(lx + 7, ly, 5);
      legend.add(sw);
      const t = this.add
        .text(lx + 22, ly, text, {
          fontFamily: SERIF,
          fontSize: "15px",
          color: PAGE_INK_DIM,
        })
        .setOrigin(0, 0.5);
      legend.add(t);
    });
    this.pageTexts.push(legend);
    this.stagePageObject(legend, this.nextPageWakeDelay(), { offsetY: 4 });

    // Right page — Focus Keys, Comfort WPM, Total Sealed, Codex
    this.addPageText(RIGHT_PAGE_X, TOP_TEXT_Y, "Mastery & Codex", {
      fontSize: "40px",
      color: PAGE_INK,
    });

    practiced.sort((a, b) => a.acc - b.acc || b.avgMs - a.avgMs);
    const focus = practiced.slice(0, 3);
    const focusText =
      focus.length === 0
        ? "Type through Winter Mountain to map your first keys."
        : focus
            .map(
              (f) =>
                `${f.key}  —  ${Math.round(f.acc * 100)}%` +
                (f.avgMs > 0 ? `  (${Math.round(f.avgMs)}ms avg)` : ""),
            )
            .join("\n");
    this.addPageText(RIGHT_PAGE_X, TOP_TEXT_Y + 64, "Top 3 Focus Keys", {
      fontSize: "24px",
      fontStyle: "italic",
      color: PAGE_INK_DIM,
    });
    this.addPageText(RIGHT_PAGE_X, TOP_TEXT_Y + 100, focusText, {
      fontSize: "23px",
      color: PAGE_INK,
      lineSpacing: 8,
      wordWrap: { width: PAGE_TEXT_WIDTH },
    });

    const comfortWpm = sumSamples > 0 ? Math.round(12000 / (sumMs / sumSamples)) : null;
    this.addPageText(
      RIGHT_PAGE_X,
      TOP_TEXT_Y + 230,
      `Comfort WPM:  ${comfortWpm ?? "—"}\nTotal Keys Sealed:  ${totalSealed}`,
      {
        fontSize: "25px",
        color: PAGE_INK,
        lineSpacing: 10,
      },
    );

    const allRelics = new Set([...state.codex.discoveredRelics, ...state.satchel]);
    const allCompanions = new Set([
      ...state.codex.discoveredCompanions,
      ...state.satchel.filter((id) => COMPANION_IDS.includes(id)),
    ]);
    const allLore = new Set([...state.codex.discoveredLore, ...state.almanacLore]);
    const totalRelics = Object.keys(RELICS).filter((id) => !COMPANION_IDS.includes(id)).length;
    this.addPageText(RIGHT_PAGE_X, TOP_TEXT_Y + 328, "Almanac Codex", {
      fontSize: "24px",
      fontStyle: "italic",
      color: PAGE_INK_DIM,
    });
    this.addPageText(
      RIGHT_PAGE_X,
      TOP_TEXT_Y + 364,
      [
        `Relics Discovered:  ${[...allRelics].filter((id) => !COMPANION_IDS.includes(id)).length} / ${totalRelics}`,
        `Companions Befriended:  ${allCompanions.size} / ${COMPANION_IDS.length}`,
        `Lore Pages Stamped:  ${allLore.size}`,
        `Journeys Completed:  ${state.codex.runsCompleted}`,
      ].join("\n"),
      {
        fontSize: "23px",
        color: PAGE_INK,
        lineSpacing: 9,
      },
    );

    this.renderPageFooter();
  }

  private renderOverviewPage(): void {
    const state = this.store.get();
    const cleared = this.clearedRealms.length;

    // ─── Left page — title + realm strip ────────────────────────────────────

    this.addPageText(LEFT_PAGE_X, TOP_TEXT_Y, `${state.profileName}'s Almanac`, {
      fontSize: "44px",
      color: PAGE_INK,
    });
    this.addPageText(
      LEFT_PAGE_X,
      TOP_TEXT_Y + 64,
      `${cleared} of ${REALM_ORDER.length} realms beyond Holdfast`,
      {
        fontSize: "22px",
        fontStyle: "italic",
        color: PAGE_INK_DIM,
      },
    );

    this.addPageText(LEFT_PAGE_X, TOP_TEXT_Y + 170, "Realms Beyond", {
      fontSize: "28px",
      fontStyle: "italic",
      color: PAGE_INK_DIM,
    });

    REALM_ORDER.forEach((realmId, i) => {
      const lore = REALM_LORE[realmId];
      const isCleared = state.realms[realmId]?.cleared === true;
      const y = TOP_TEXT_Y + 230 + i * 46;
      this.addOverviewRealmMark(
        LEFT_PAGE_X,
        y + 6,
        lore?.title ?? realmId,
        isCleared,
      );
    });

    // ─── Right page — companions + Quiet Lord fragment + tally ──────────────

    this.addPageText(RIGHT_PAGE_X, TOP_TEXT_Y, "Companions", {
      fontSize: "30px",
      fontStyle: "italic",
      color: PAGE_INK_DIM,
    });

    const collectedCompanions = COMPANION_IDS.map((id) => RELICS[id]).filter(
      (r): r is NonNullable<typeof r> => !!r && state.satchel.includes(r.id),
    );

    if (collectedCompanions.length === 0) {
      this.addEmptyCompanionRack(RIGHT_PAGE_X, TOP_TEXT_Y + 82);
    } else {
      collectedCompanions.forEach((c, i) => {
        this.addOverviewCompanionChip(
          RIGHT_PAGE_X + (i % 2) * 294,
          TOP_TEXT_Y + 82 + Math.floor(i / 2) * 78,
          c.id,
          c.name,
        );
      });
    }

    // Quiet Lord fragment — recorded as an in-page omen, not as the global
    // full-screen intrusion treatment. The old cream-on-ink scratch effect
    // reads like stray overlay chrome when it sits on parchment.
    this.addPageText(
      RIGHT_PAGE_X,
      TOP_TEXT_Y + 360,
      "The Quiet Lord whispers",
      {
        fontSize: "26px",
        fontStyle: "italic",
        color: PAGE_INK_DIM,
      },
    );
    const fragment = QUIET_LORD_FRAGMENTS[cleared] ?? "";
    if (fragment) {
      this.addOverviewQuietLordRecord(RIGHT_PAGE_X, TOP_TEXT_Y + 402, fragment);
    } else {
      this.addPageText(RIGHT_PAGE_X, TOP_TEXT_Y + 410, "...quiet, for now", {
        fontSize: "26px",
        fontStyle: "italic",
        color: PAGE_INK_DIM,
      });
    }

    // Tally — relics carried + lore pages stamped. Small, painterly-italic.
    const realmRelicCount = state.satchel.filter(
      (id) => !COMPANION_IDS.includes(id),
    ).length;
    this.addOverviewTallyPlaque(
      RIGHT_PAGE_X,
      TOP_TEXT_Y + 530,
      realmRelicCount,
      state.almanacLore.length,
    );

    this.renderPageFooter();
  }

  private addOverviewQuietLordRecord(x: number, y: number, fragment: string): void {
    const c = this.add.container(x, y).setDepth(10);
    const width = 254;
    const height = 74;
    const g = this.add.graphics();

    g.fillStyle(UI_HEX.parchmentDark, 0.28);
    g.fillRoundedRect(0, 0, width, height, 9);
    g.lineStyle(1.5, UI_HEX.brass, 0.28);
    g.strokeRoundedRect(0, 0, width, height, 9);
    g.lineStyle(1, UI_HEX.brass, 0.15);
    g.lineBetween(18, height - 15, width - 18, height - 15);
    c.add(g);

    const label = this.add.text(22, 10, "recorded fragment", {
      fontFamily: SERIF,
      fontSize: "15px",
      fontStyle: "italic",
      color: PAGE_INK_DIM,
    });
    c.add(label);

    const text = this.add.text(22, 30, fragment, {
      fontFamily: SERIF,
      fontSize: "32px",
      color: PAGE_INK,
    });
    c.add(text);

    const slash = this.add.graphics();
    slash.lineStyle(4, 0x21172a, 0.8);
    slash.lineBetween(18, 48, Math.min(width - 18, 30 + text.width), 48);
    c.add(slash);

    this.pageTexts.push(c);
    this.stagePageObject(c, this.nextPageWakeDelay());
  }

  private addOverviewRealmMark(
    x: number,
    y: number,
    title: string,
    stamped: boolean,
  ): void {
    const c = this.add.container(x, y).setDepth(10);
    const width = 540;
    const height = 42;
    const g = this.add.graphics();

    g.fillStyle(stamped ? UI_HEX.parchmentDark : UI_HEX.parchment, stamped ? 0.18 : 0.08);
    g.fillRoundedRect(0, -height / 2, width, height, 8);
    g.lineStyle(1.5, UI_HEX.brass, stamped ? 0.34 : 0.16);
    g.strokeRoundedRect(0, -height / 2, width, height, 8);
    g.lineStyle(1, UI_HEX.brass, stamped ? 0.18 : 0.08);
    g.lineBetween(48, -height / 2 + 7, 48, height / 2 - 7);

    if (stamped) {
      if (this.textures.exists(UI_TEXTURES.waxSeal)) {
        c.add(
          this.add
            .image(24, 0, UI_TEXTURES.waxSeal)
            .setDisplaySize(28, 28)
            .setAlpha(0.95),
        );
      } else {
        g.fillStyle(UI_HEX.brass, 0.18);
        g.fillCircle(24, 0, 14);
        g.lineStyle(2, UI_HEX.brass, 0.62);
        g.strokeCircle(24, 0, 14);
        g.beginPath();
        g.moveTo(16, 0);
        g.lineTo(22, 7);
        g.lineTo(33, -8);
        g.strokePath();
      }

      g.fillStyle(UI_HEX.brass, 0.12);
      g.fillRoundedRect(width - 118, -14, 96, 28, 7);
      g.lineStyle(1, UI_HEX.brass, 0.3);
      g.strokeRoundedRect(width - 118, -14, 96, 28, 7);
    } else {
      g.lineStyle(1.5, PAGE_INK_DIM_HEX, 0.22);
      g.strokeCircle(24, 0, 11);
      g.lineStyle(1, PAGE_INK_DIM_HEX, 0.16);
      g.lineBetween(17, 0, 31, 0);
    }

    const titleText = this.add
      .text(64, 0, title, {
        fontFamily: SERIF,
        fontSize: "23px",
        fontStyle: stamped ? "normal" : "italic",
        color: stamped ? PAGE_INK : PAGE_INK_DIM,
      })
      .setOrigin(0, 0.5);
    c.add([g, titleText]);

    if (stamped) {
      c.add(
        this.add
          .text(width - 70, 0, "stamped", {
            fontFamily: SERIF,
            fontSize: "17px",
            fontStyle: "italic",
            color: PAGE_INK_DIM,
          })
          .setOrigin(0.5),
      );
    }

    this.pageTexts.push(c);
    this.stagePageObject(c, this.nextPageWakeDelay(), { offsetY: 6 });
  }

  private addEmptyCompanionRack(x: number, y: number): void {
    const c = this.add.container(x, y).setDepth(10);
    const g = this.add.graphics();
    g.fillStyle(UI_HEX.parchmentDark, 0.08);
    g.fillRoundedRect(0, -18, 520, 86, 10);
    g.lineStyle(1.5, UI_HEX.brass, 0.18);
    g.strokeRoundedRect(0, -18, 520, 86, 10);
    for (let i = 0; i < COMPANION_IDS.length; i++) {
      const sx = 40 + i * 72;
      g.fillStyle(UI_HEX.panel, 0.07);
      g.fillRoundedRect(sx, 12, 44, 34, 8);
      g.lineStyle(1, UI_HEX.brass, 0.16);
      g.strokeRoundedRect(sx, 12, 44, 34, 8);
      g.fillStyle(UI_HEX.brass, 0.12);
      g.fillCircle(sx + 22, 29, 3.5);
    }
    c.add(g);
    c.add(
      this.add
        .text(22, -2, "no companions tucked into the satchel yet", {
          fontFamily: SERIF,
          fontSize: "21px",
          fontStyle: "italic",
          color: PAGE_INK_DIM,
        })
        .setOrigin(0, 0.5),
    );

    this.pageTexts.push(c);
    this.stagePageObject(c, this.nextPageWakeDelay(), { offsetY: 6 });
  }

  private addOverviewCompanionChip(
    x: number,
    y: number,
    id: string,
    name: string,
  ): void {
    const c = this.add.container(x, y).setDepth(10);
    const width = 270;
    const height = 58;
    const g = this.add.graphics();
    g.fillStyle(UI_HEX.parchmentDark, 0.16);
    g.fillRoundedRect(0, -height / 2, width, height, 10);
    g.lineStyle(1.5, UI_HEX.brass, 0.32);
    g.strokeRoundedRect(0, -height / 2, width, height, 10);
    g.lineStyle(1, UI_HEX.brass, 0.16);
    g.lineBetween(58, -height / 2 + 8, 58, height / 2 - 8);
    c.add(g);

    const icon = satchelIconFor(id);
    if (icon && this.textures.exists(icon.key)) {
      const img = this.add.image(30, 0, icon.key).setOrigin(0.5);
      img.setScale(38 / Math.max(1, img.height));
      c.add(img);
    } else {
      const fallback = this.add.graphics();
      fallback.fillStyle(UI_HEX.brass, 0.18);
      fallback.fillCircle(30, 0, 14);
      fallback.lineStyle(1.5, UI_HEX.brass, 0.45);
      fallback.strokeCircle(30, 0, 14);
      c.add(fallback);
    }

    c.add(
      this.add
        .text(72, 0, name, {
          fontFamily: SERIF,
          fontSize: "21px",
          color: PAGE_INK,
          wordWrap: { width: width - 88 },
        })
        .setOrigin(0, 0.5),
    );

    const hoverZone = this.add
      .rectangle(width / 2, 0, width, height, 0, 0)
      .setInteractive({ useHandCursor: true });
    c.add(hoverZone);
    attachRelicTooltip(this, hoverZone, id, x + width / 2, y - 8, { align: "top" });

    this.pageTexts.push(c);
    this.stagePageObject(c, this.nextPageWakeDelay(), { offsetY: 6 });
  }

  private addOverviewTallyPlaque(
    x: number,
    y: number,
    relicCount: number,
    loreCount: number,
  ): void {
    const c = this.add.container(x, y).setDepth(10);
    const width = 520;
    const height = 82;
    const g = this.add.graphics();
    g.fillStyle(UI_HEX.parchmentDark, 0.12);
    g.fillRoundedRect(0, -height / 2, width, height, 12);
    g.lineStyle(1.5, UI_HEX.brass, 0.28);
    g.strokeRoundedRect(0, -height / 2, width, height, 12);
    g.lineStyle(1, UI_HEX.brass, 0.18);
    g.lineBetween(width / 2, -height / 2 + 12, width / 2, height / 2 - 12);
    c.add(g);

    this.addTallyCell(c, 38, relicCount, "relics carried");
    this.addTallyCell(c, width / 2 + 38, loreCount, "lore pages");

    this.pageTexts.push(c);
    this.stagePageObject(c, this.nextPageWakeDelay(), { offsetY: 6 });
  }

  private addTallyCell(
    container: Phaser.GameObjects.Container,
    x: number,
    count: number,
    label: string,
  ): void {
    const seal = this.add.graphics();
    seal.fillStyle(UI_HEX.brass, 0.14);
    seal.fillCircle(x + 16, 0, 18);
    seal.lineStyle(1.5, UI_HEX.brass, 0.36);
    seal.strokeCircle(x + 16, 0, 18);
    container.add(seal);
    container.add(
      this.add
        .text(x + 16, 0, String(count), {
          fontFamily: SERIF,
          fontSize: "24px",
          color: PAGE_INK,
        })
        .setOrigin(0.5),
    );
    container.add(
      this.add
        .text(x + 48, 0, label, {
          fontFamily: SERIF,
          fontSize: "20px",
          fontStyle: "italic",
          color: PAGE_INK_DIM,
        })
        .setOrigin(0, 0.5),
    );
  }

  /** A satchel collection row: the painted icon on the left, the name beside it.
   *  Falls back to a text bullet when the id has no art yet. Both objects join
   *  pageTexts so they're cleared on page turn. */
  private addSatchelRow(
    x: number,
    y: number,
    id: string,
    name: string,
    maxW?: number,
  ): void {
    const compact = maxW !== undefined && maxW < 340;
    const fontSize = compact ? "19px" : "26px";
    const icon = satchelIconFor(id);
    if (icon && this.textures.exists(icon.key)) {
      const img = this.add.image(x + 17, y + 14, icon.key).setOrigin(0.5, 0.5);
      img.setScale((compact ? 28 : 34) / Math.max(1, img.height));
      this.pageTexts.push(img);
      this.stagePageObject(img, this.nextPageWakeDelay(), { offsetY: 5 });
      this.addPageText(x + (compact ? 38 : 46), y, name, {
        fontSize,
        color: PAGE_INK,
        wordWrap: maxW ? { width: Math.max(80, maxW - (compact ? 42 : 48)) } : undefined,
      });
    } else {
      this.addPageText(x, y, `•  ${name}`, {
        fontSize,
        color: PAGE_INK,
        wordWrap: maxW ? { width: Math.max(80, maxW - 8) } : undefined,
      });
    }
    const zoneW = maxW ?? 320;
    const hoverZone = this.add
      .rectangle(x + zoneW / 2, y + 14, zoneW, 34, 0, 0)
      .setDepth(12)
      .setInteractive({ useHandCursor: true });
    attachRelicTooltip(this, hoverZone, id, x + zoneW / 2, y + 14, { align: "top" });
    this.pageTexts.push(hoverZone);
  }

  private addPageText(
    x: number,
    y: number,
    text: string,
    style: Phaser.Types.GameObjects.Text.TextStyle,
    opts: { centerX?: boolean } = {},
  ): Phaser.GameObjects.Text {
    const t = this.add.text(x, y, text, {
      fontFamily: SERIF,
      ...style,
    });
    if (opts.centerX) {
      t.setOrigin(0.5, 0);
    }
    this.pageTexts.push(t);
    this.stagePageObject(t, this.nextPageWakeDelay());
    return t;
  }

  private nextPageWakeDelay(): number {
    const delay = 35 + Math.min(this.pageWakeIndex, 14) * 18;
    this.pageWakeIndex += 1;
    return delay;
  }

  private stagePageObject(
    object: Phaser.GameObjects.GameObject,
    delayMs: number,
    opts: { offsetY?: number } = {},
  ): void {
    const item = object as Phaser.GameObjects.GameObject & {
      y: number;
      setAlpha: (value: number) => typeof object;
      setY: (value: number) => typeof object;
    };
    if (typeof item.y !== "number" || !item.setAlpha || !item.setY) return;

    const baseY = item.y;
    item.setAlpha(0);
    item.setY(baseY + (opts.offsetY ?? 8));
    this.time.delayedCall(delayMs, () => {
      if (!object.scene) return;
      this.tweens.add({
        targets: item,
        alpha: 1,
        y: baseY,
        duration: 220,
        ease: "Sine.easeOut",
      });
    });
  }

  private placeNavigationTargets(): void {
    this.clearNavigationTargets();
    const hasPrev = this.currentPage > 0;
    const hasNext = this.currentPage < this.pageStack.length - 1;

    if (hasPrev) {
      this.prevTarget = new TextWordTarget({
        scene: this,
        word: "previous page",
        x: LEFT_PAGE_X + 210,
        y: PAGE_BOTTOM_Y - 46,
        fontSize: 24,
        outline: true,
        frame: "banner",
        onClaim: () => this.playPageFocus(-1),
        onAdvance: () => this.playPageTypingPulse(-1),
        onComplete: () => this.turnPage(-1),
      });
      this.attachNavigationAnchor(this.prevTarget, -1);
      this.typingInput.register(this.prevTarget);
      this.prevTarget.playEntryWake({ delayMs: 70, durationMs: 230, offsetY: 10 });
      this.prevTarget.playIdleFloat({ delayMs: 420, dy: -2, durationMs: 1850 });
    }

    if (hasNext) {
      this.nextTarget = new TextWordTarget({
        scene: this,
        word: "next page",
        x: RIGHT_PAGE_X + PAGE_TEXT_WIDTH - 190,
        y: PAGE_BOTTOM_Y - 46,
        fontSize: 24,
        outline: true,
        frame: "banner",
        onClaim: () => this.playPageFocus(1),
        onAdvance: () => this.playPageTypingPulse(1),
        onComplete: () => this.turnPage(1),
      });
      this.attachNavigationAnchor(this.nextTarget, 1);
      this.typingInput.register(this.nextTarget);
      this.nextTarget.playEntryWake({ delayMs: 105, durationMs: 230, offsetY: 10 });
      this.nextTarget.playIdleFloat({ delayMs: 485, dy: -2, durationMs: 1940 });
    }

    this.closeTarget = new TextWordTarget({
      scene: this,
      word: "close the almanac",
      x: this.scale.width / 2,
      y: PAGE_BOTTOM_Y - 46,
      fontSize: 24,
      outline: true,
      frame: "banner",
      onClaim: () => this.playCloseFocus(),
      onAdvance: () => this.playCloseTypingPulse(),
      onComplete: () => this.closeBook(),
    });
    this.attachNavigationAnchor(this.closeTarget, 0);
    this.typingInput.register(this.closeTarget);
    this.closeTarget.playEntryWake({ delayMs: 140, durationMs: 230, offsetY: 10 });
    this.closeTarget.playIdleFloat({ delayMs: 550, dy: -2, durationMs: 2030 });
  }

  private attachNavigationAnchor(
    target: TextWordTarget,
    kind: -1 | 0 | 1,
  ): void {
    const source =
      kind === 0
        ? {
            x: BOOK_X + BOOK_WIDTH / 2,
            y: BOOK_Y + BOOK_HEIGHT - 46,
          }
        : {
            x: kind > 0 ? BOOK_X + BOOK_WIDTH - 58 : BOOK_X + 58,
            y: BOOK_Y + BOOK_HEIGHT - 84,
          };
    const body = this.add.zone(source.x, source.y, 1, 1);
    const handle: WordBodyAnchorHandle = attachWordBodyAnchor(
      this,
      body,
      () => ({ x: target.getAnchorX(), y: target.getAnchorY() }),
      {
        color: UI_HEX.brass,
        alpha: 0.12,
        depth: 24,
        sourceOffsetY: 0,
        targetOffsetY: kind === 0 ? -24 : -18,
      },
    );

    let released = false;
    const release = (): void => {
      if (released) return;
      released = true;
      handle.destroy();
      body.destroy();
      const idx = this.navAnchorReleases.indexOf(release);
      if (idx >= 0) this.navAnchorReleases.splice(idx, 1);
    };
    this.navAnchorReleases.push(release);
  }

  private turnPage(delta: -1 | 1): void {
    const nextPage = this.currentPage + delta;
    if (nextPage < 0 || nextPage >= this.pageStack.length) return;

    this.currentPage = nextPage;
    this.renderCurrentPage();
    this.placeNavigationTargets();
    playPageTurnSfx();
    this.playPageTurn(delta);
  }

  private playPageTurn(direction: -1 | 1): void {
    const pageTop = BOOK_Y + 34;
    const pageHeight = BOOK_HEIGHT - 68;
    const outerX =
      direction > 0 ? BOOK_X + BOOK_WIDTH - 68 : BOOK_X + 68;
    const spineX =
      direction > 0
        ? BOOK_X + BOOK_WIDTH / 2 + 18
        : BOOK_X + BOOK_WIDTH / 2 - 18;

    const shimmer = this.add.graphics().setDepth(30).setAlpha(0.62);
    shimmer.fillStyle(UI_HEX.parchment, 0.42);
    shimmer.fillRoundedRect(-24, 0, 48, pageHeight, 18);
    shimmer.lineStyle(2, UI_HEX.brass, 0.35);
    shimmer.lineBetween(0, 18, 0, pageHeight - 18);
    shimmer.setPosition(outerX, pageTop);

    this.tweens.add({
      targets: shimmer,
      x: spineX,
      alpha: 0,
      duration: 420,
      ease: "Sine.easeOut",
      onComplete: () => shimmer.destroy(),
    });
  }

  private playPageFocus(direction: -1 | 1): void {
    const pageTop = BOOK_Y + 42;
    const pageHeight = BOOK_HEIGHT - 84;
    const edgeX =
      direction > 0 ? BOOK_X + BOOK_WIDTH - 58 : BOOK_X + 58;

    const focus = this.add.graphics().setDepth(29).setAlpha(0.76);
    focus.lineStyle(3, UI_HEX.brass, 0.8);
    focus.strokeRoundedRect(-18, 0, 36, pageHeight, 15);
    focus.lineStyle(1, UI_HEX.brass, 0.42);
    focus.lineBetween(0, 22, 0, pageHeight - 22);
    focus.setPosition(edgeX, pageTop);

    this.tweens.add({
      targets: focus,
      alpha: 0,
      scaleX: 1.18,
      duration: 360,
      ease: "Sine.easeOut",
      onComplete: () => focus.destroy(),
    });
  }

  private playPageTypingPulse(direction: -1 | 1): void {
    if (!this.shouldPlayNavigationPulse(`page-${direction}`)) return;

    const pageTop = BOOK_Y + 52;
    const pageHeight = BOOK_HEIGHT - 104;
    const edgeX =
      direction > 0 ? BOOK_X + BOOK_WIDTH - 58 : BOOK_X + 58;

    const pulse = this.add.graphics().setDepth(28).setAlpha(0.42);
    pulse.lineStyle(2, UI_HEX.brass, 0.42);
    pulse.strokeRoundedRect(-13, 0, 26, pageHeight, 12);
    pulse.lineStyle(1, UI_HEX.brass, 0.24);
    pulse.lineBetween(0, 28, 0, pageHeight - 28);
    pulse.setPosition(edgeX, pageTop);

    this.tweens.add({
      targets: pulse,
      alpha: 0,
      scaleX: 1.08,
      duration: 170,
      ease: "Sine.easeOut",
      onComplete: () => pulse.destroy(),
    });
  }

  private playCloseFocus(): void {
    const focus = this.add
      .graphics()
      .setDepth(29)
      .setAlpha(0.72)
      .setPosition(BOOK_X + BOOK_WIDTH / 2, BOOK_Y + BOOK_HEIGHT / 2);
    focus.lineStyle(3, UI_HEX.brass, 0.7);
    focus.strokeRoundedRect(
      -BOOK_WIDTH / 2 - 16,
      -BOOK_HEIGHT / 2 - 16,
      BOOK_WIDTH + 32,
      BOOK_HEIGHT + 32,
      24,
    );
    focus.lineStyle(2, UI_HEX.brass, 0.55);
    focus.lineBetween(0, -BOOK_HEIGHT / 2 + 32, 0, BOOK_HEIGHT / 2 - 32);

    this.tweens.add({
      targets: focus,
      alpha: 0,
      scaleX: 1.025,
      scaleY: 1.025,
      duration: 420,
      ease: "Sine.easeOut",
      onComplete: () => focus.destroy(),
    });
  }

  private playCloseTypingPulse(): void {
    if (!this.shouldPlayNavigationPulse("close")) return;

    const pulse = this.add
      .graphics()
      .setDepth(28)
      .setAlpha(0.42)
      .setPosition(this.scale.width / 2, PAGE_BOTTOM_Y - 46);
    pulse.fillStyle(UI_HEX.brass, 0.035);
    pulse.fillRoundedRect(-280, -30, 560, 60, 10);
    pulse.lineStyle(1, UI_HEX.brass, 0.32);
    pulse.strokeRoundedRect(-280, -30, 560, 60, 10);

    this.tweens.add({
      targets: pulse,
      alpha: 0,
      scaleX: 1.02,
      scaleY: 1.08,
      duration: 170,
      ease: "Sine.easeOut",
      onComplete: () => pulse.destroy(),
    });
  }

  private shouldPlayNavigationPulse(key: string): boolean {
    const now = this.time.now;
    const last = this.navTypingPulseTimes.get(key) ?? -Infinity;
    if (now - last < 90) return false;
    this.navTypingPulseTimes.set(key, now);
    return true;
  }

  private playBookEntryWake(): void {
    this.time.delayedCall(160, () => {
      const pageTop = BOOK_Y + 42;
      const pageHeight = BOOK_HEIGHT - 84;
      const spineX = BOOK_X + BOOK_WIDTH / 2;
      const outline = this.add
        .graphics()
        .setDepth(29)
        .setAlpha(0.46)
        .setPosition(spineX, BOOK_Y + BOOK_HEIGHT / 2);
      outline.lineStyle(2, UI_HEX.brass, 0.54);
      outline.strokeRoundedRect(
        -BOOK_WIDTH / 2 - 10,
        -BOOK_HEIGHT / 2 - 10,
        BOOK_WIDTH + 20,
        BOOK_HEIGHT + 20,
        22,
      );
      outline.lineStyle(2, UI_HEX.brass, 0.32);
      outline.lineBetween(0, -BOOK_HEIGHT / 2 + 32, 0, BOOK_HEIGHT / 2 - 32);

      this.tweens.add({
        targets: outline,
        alpha: 0,
        scaleX: 1.018,
        scaleY: 1.024,
        duration: 680,
        ease: "Sine.easeOut",
        onComplete: () => outline.destroy(),
      });

      for (const edgeX of [BOOK_X + 58, BOOK_X + BOOK_WIDTH - 58]) {
        const edge = this.add.graphics().setDepth(30).setAlpha(0.5);
        edge.lineStyle(3, UI_HEX.brass, 0.48);
        edge.lineBetween(0, 0, 0, pageHeight);
        edge.lineStyle(1, UI_HEX.parchment, 0.38);
        const innerOffsetX = edgeX < spineX ? 12 : -12;
        edge.lineBetween(innerOffsetX, 18, innerOffsetX, pageHeight - 18);
        edge.setPosition(edgeX, pageTop);
        this.tweens.add({
          targets: edge,
          x: edgeX + (edgeX < spineX ? 16 : -16),
          alpha: 0,
          duration: 560,
          delay: edgeX < spineX ? 40 : 100,
          ease: "Sine.easeOut",
          onComplete: () => edge.destroy(),
        });
      }
    });
  }

  private playBookCloseWake(): void {
    const pageTop = BOOK_Y + 42;
    const pageHeight = BOOK_HEIGHT - 84;
    const spineX = BOOK_X + BOOK_WIDTH / 2;
    const centerY = BOOK_Y + BOOK_HEIGHT / 2;

    const cover = this.add.graphics().setDepth(31).setAlpha(0.46).setPosition(spineX, centerY);
    cover.fillStyle(UI_HEX.panel, 0.12);
    cover.fillRoundedRect(-BOOK_WIDTH / 2 - 8, -BOOK_HEIGHT / 2 - 8, BOOK_WIDTH + 16, BOOK_HEIGHT + 16, 18);
    cover.lineStyle(2, UI_HEX.brass, 0.5);
    cover.strokeRoundedRect(-BOOK_WIDTH / 2 - 8, -BOOK_HEIGHT / 2 - 8, BOOK_WIDTH + 16, BOOK_HEIGHT + 16, 18);
    cover.lineStyle(2, UI_HEX.brass, 0.34);
    cover.lineBetween(0, -BOOK_HEIGHT / 2 + 28, 0, BOOK_HEIGHT / 2 - 28);

    this.tweens.add({
      targets: cover,
      alpha: 0,
      scaleX: 0.965,
      scaleY: 1.012,
      duration: 420,
      ease: "Sine.easeInOut",
      onComplete: () => cover.destroy(),
    });

    for (const edgeX of [BOOK_X + 62, BOOK_X + BOOK_WIDTH - 62]) {
      const leftSide = edgeX < spineX;
      const edge = this.add.graphics().setDepth(32).setAlpha(0.58).setPosition(edgeX, pageTop);
      edge.fillStyle(UI_HEX.parchment, 0.045);
      edge.fillRoundedRect(leftSide ? -8 : -30, 0, 38, pageHeight, 10);
      edge.lineStyle(3, UI_HEX.brass, 0.52);
      edge.lineBetween(0, 0, 0, pageHeight);
      edge.lineStyle(1, UI_HEX.parchment, 0.34);
      edge.lineBetween(leftSide ? 12 : -12, 20, leftSide ? 12 : -12, pageHeight - 20);
      this.tweens.add({
        targets: edge,
        x: spineX + (leftSide ? -36 : 36),
        alpha: 0,
        scaleX: 0.55,
        duration: 360,
        ease: "Sine.easeIn",
        onComplete: () => edge.destroy(),
      });
    }
  }

  private clearNavigationTargets(): void {
    for (const release of [...this.navAnchorReleases]) {
      release();
    }
    this.navAnchorReleases = [];
    for (const t of [this.prevTarget, this.nextTarget, this.closeTarget]) {
      if (t) {
        this.typingInput.unregister(t);
        t.destroy();
      }
    }
    this.prevTarget = undefined;
    this.nextTarget = undefined;
    this.closeTarget = undefined;
  }

  private closeBook(): void {
    if (this.closing) return;
    this.closing = true;
    playChime();
    this.clearNavigationTargets();
    this.playBookCloseWake();
    this.time.delayedCall(220, () => {
      this.cameras.main.fadeOut(430, 11, 10, 15);
      this.cameras.main.once(
        Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE,
        () => {
          if (this.overlay) {
            this.scene.stop();
            this.scene.resume("PortalChamberScene");
            return;
          }
          const dest =
            this.returnTo && this.returnTo !== "PortalChamberScene"
              ? this.returnTo
              : "PortalChamberScene";
          this.scene.start(dest, { store: this.store });
        },
      );
    });
  }

  private onKeyDown(event: KeyboardEvent): void {
    if (event.key.length === 1 || event.key === " ") {
      playClack();
    }
    this.typingInput.handleChar(event.key);
  }

  private drawBook(): void {
    const g = this.bookGraphics;
    g.clear();

    if (this.textures.exists(UI_TEXTURES.almanacSpread)) {
      if (!this.children.getByName("almanac-ui-art")) {
        this.add
          .image(
            BOOK_X + BOOK_WIDTH / 2,
            BOOK_Y + BOOK_HEIGHT / 2 + 28,
            UI_TEXTURES.almanacSpread,
          )
          .setName("almanac-ui-art")
          .setDisplaySize(1620, 990)
          .setAlpha(1)
          .setDepth(-12);
      }
      // Subtle top-page hairline divider that echoes the manuscript layout.
      g.fillStyle(0xa8926d, 0.28);
      g.fillRect(BOOK_X + 74, BOOK_Y + 66, BOOK_WIDTH / 2 - 124, 1.5);
      g.fillRect(
        BOOK_X + BOOK_WIDTH / 2 + 52,
        BOOK_Y + 66,
        BOOK_WIDTH / 2 - 124,
        1.5,
      );
      void PALETTE.cream;
      return;
    }

    // Soft shadow under the book (fallback when painted spread is unavailable).
    g.fillStyle(0x000000, 0.4);
    g.fillRoundedRect(
      BOOK_X + 12,
      BOOK_Y + 16,
      BOOK_WIDTH,
      BOOK_HEIGHT,
      18,
    );

    // Leather cover, peeking around the page edges.
    g.fillStyle(0x3a2418, 1);
    g.fillRoundedRect(
      BOOK_X - 14,
      BOOK_Y - 14,
      BOOK_WIDTH + 28,
      BOOK_HEIGHT + 28,
      22,
    );

    // Page surface, two halves separated by a darker spine.
    g.fillStyle(PALETTE_HEX.cream, 1);
    g.fillRoundedRect(BOOK_X, BOOK_Y, BOOK_WIDTH, BOOK_HEIGHT, 14);
    g.fillStyle(UI_HEX.parchment, 1);
    // A faint "page is paper" wash on each side.
    g.fillRect(BOOK_X + 10, BOOK_Y + 10, BOOK_WIDTH / 2 - 30, BOOK_HEIGHT - 20);
    g.fillRect(
      BOOK_X + BOOK_WIDTH / 2 + 20,
      BOOK_Y + 10,
      BOOK_WIDTH / 2 - 30,
      BOOK_HEIGHT - 20,
    );
    // Spine
    g.fillStyle(0x8a6a4a, 1);
    g.fillRect(BOOK_X + BOOK_WIDTH / 2 - 4, BOOK_Y, 8, BOOK_HEIGHT);

    // Brass corner accents.
    g.fillStyle(PALETTE_HEX.brass, 0.9);
    const cornerSize = 24;
    for (const [cx, cy] of [
      [BOOK_X - 4, BOOK_Y - 4],
      [BOOK_X + BOOK_WIDTH - cornerSize + 4, BOOK_Y - 4],
      [BOOK_X - 4, BOOK_Y + BOOK_HEIGHT - cornerSize + 4],
      [BOOK_X + BOOK_WIDTH - cornerSize + 4, BOOK_Y + BOOK_HEIGHT - cornerSize + 4],
    ]) {
      g.fillRect(cx, cy, cornerSize, cornerSize);
    }

    // Faint header bar on each page.
    g.fillStyle(0xc0b394, 0.4);
    g.fillRect(BOOK_X + 40, BOOK_Y + 60, BOOK_WIDTH / 2 - 80, 2);
    g.fillRect(
      BOOK_X + BOOK_WIDTH / 2 + 40,
      BOOK_Y + 60,
      BOOK_WIDTH / 2 - 80,
      2,
    );

    void PALETTE.cream; // ensure import retained for future styling
  }
}

// Layout constants. The book fills the middle of a 1920x1080 canvas with
// generous margins so text is comfortably readable.
const BOOK_X = 200;
const BOOK_Y = 110;
const BOOK_WIDTH = 1520;
const BOOK_HEIGHT = 800;

const LEFT_PAGE_X = BOOK_X + 106;
const RIGHT_PAGE_X = BOOK_X + BOOK_WIDTH / 2 + 60;
const TOP_TEXT_Y = BOOK_Y + 90;
const PAGE_BOTTOM_Y = BOOK_Y + BOOK_HEIGHT;
const PAGE_TEXT_WIDTH = BOOK_WIDTH / 2 - 166;
