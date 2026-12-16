import { REALM_GLYPHS, drawRealmGlyph } from "../game/ui/realmGlyph";
import type { PlayReadout } from "../game/ui/playReadout";
import { beginAssetLoad, assetLoadBlocked } from "../game/assetLoadRecovery";
import Phaser from "phaser";
import { playChime } from "../audio/chime";
import { playClack } from "../audio/clack";
import {
  ALMANAC_LORE_PAGES,
  lorePageIdsForRealm,
} from "../game/almanacLorePages";
import { PALETTE, PALETTE_HEX, SERIF } from "../game/palette";
import { UI_CSS, UI_HEX } from "../game/ui/uiTheme";
import {
  REALM_LORE, REALM_ORDER, realmPathSummary, winterRealmSummary, quietLordFragment,
  winterLorePageMatchesChoices, winterLorePageBody,
} from "../game/realmLore";
import { RELICS } from "../game/relics";
import type { SaveStore } from "../game/saveState";
import { TypingInputController, type WordTarget } from "../game/typingInput";
import { TextWordTarget } from "../game/wordTarget";
import { navigationAction } from "../game/ui/navigationPolicy";
import { installPresentation } from "../game/presentation";
import {
  addAmbientDrift,
  addContainerWake,
  addLivingLight,
  attachWordBodyAnchor,
  type WordBodyAnchorHandle,
} from "../game/livingScene";

/** Page-stack entry. The Almanac walks: overview → for each cleared realm,
 *  the realm summary page then each of that realm's stamped lore pages, in
 *  spec sequence. Index 0 is always the overview. */
type AlmanacPageEntry =
  | { kind: "overview" }
  | { kind: "realm"; realmId: string }
  | { kind: "lore"; loreId: string; realmId: string };

type AlmanacPageLink = WordTarget & { destroy(): void };

const REALM_CONTENTS_COMMANDS: Record<string, string> = {
  "winter-mountain": "winter mountain",
  "sunken-bell": "sunken bell",
  "clockwork-forge": "clockwork forge",
  "sky-island": "sky island",
  "haunted-wood": "haunted wood",
};

interface AlmanacSceneData {
  store: SaveStore;
  /** When opened at Runa's desk, the chamber stays paused and visible beneath
   *  this book. The fallback remains for isolated scene use. */
  overlay?: boolean;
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

// Painted satchel icons — bulk-imported so a new relic/companion art file is
// picked up without editing a list here. The relic id IS its icon filename
// (art/relics/<id>.png); companions reuse their creature sprite
// (art/companions/<file>.png), and only the snow-fox's file name differs from its
// id. Missing files just fall back to a text bullet, so partial art is fine.
const RELIC_ICON_URLS = import.meta.glob("../../art/relics/*.png", {
  eager: true,
  query: "?url",
  import: "default",
}) as Record<string, string>;
const COMPANION_ICON_URLS = import.meta.glob("../../art/companions/*.png", {
  eager: true,
  query: "?url",
  import: "default",
}) as Record<string, string>;

const COMPANION_ICON_FILE: Record<string, string> = {
  "snow-fox-cub": "snow-fox",
  "glass-fish": "glass-fish",
  "brass-songbird": "brass-songbird",
  "lantern-moth": "lantern-moth",
  "wisp-cat": "wisp-cat",
};

/** Resolve `<dir>/<name>.png` to its bundled URL from a glob map. */
function globUrl(urls: Record<string, string>, name: string): string | undefined {
  for (const [path, url] of Object.entries(urls)) {
    if (path.endsWith(`/${name}.png`)) return url;
  }
  return undefined;
}

/** The Phaser texture key + source URL for a satchel id's icon, or null if no
 *  art file exists for it yet. */
function iconFor(id: string): { key: string; url: string } | null {
  const file = COMPANION_ICON_FILE[id];
  const url = file
    ? globUrl(COMPANION_ICON_URLS, file)
    : globUrl(RELIC_ICON_URLS, id);
  return url ? { key: `almanac-icon-${id}`, url } : null;
}

export class AlmanacScene extends Phaser.Scene {
  private store!: SaveStore;
  private typingInput!: TypingInputController;
  private bookGraphics!: Phaser.GameObjects.Graphics;
  private pageTexts: Phaser.GameObjects.GameObject[] = [];
  private readingLines: string[] = [];
  private currentPage = 0;
  private clearedRealms: string[] = [];
  /** The full ordered page sequence the player walks. Built in create();
   *  currentPage is an index into this array. */
  private pageStack: AlmanacPageEntry[] = [];
  private nextTarget?: TextWordTarget;
  private prevTarget?: TextWordTarget;
  private closeTarget?: TextWordTarget;
  private contentsTarget?: TextWordTarget;
  private directTargets: AlmanacPageLink[] = [];
  private contentsOpen = false;
  private navigationGeneration = 0;
  private navAnchorReleases: Array<() => void> = [];
  private navTypingPulseTimes = new Map<string, number>();
  private pageWakeIndex = 0;
  private closing = false;
  private overlay = false;

  playReadout(): PlayReadout {
    const overview = !this.contentsOpen && this.currentPage === 0;
    const typing = this.typingInput.hasPendingInput();
    // The page controls already have Previous, Next and Close. Save the reading
    // area for titles, but show the real candidates for any typed command.
    const words = typing ? this.typingInput.visibleWords()
      : [...this.directTargets, this.contentsTarget].flatMap(target => {
        const word = target?.visibleWord?.();
        return word ? [{ ...word, choice: true }] : [];
      });
    // Separate the chapter or discovery title from its prose without
    // maintaining another copy of any saved choices or story text.
    const lines = overview ? this.overviewText().split("\n") : this.readingLines;
    const lore = !this.contentsOpen && this.pageStack[this.currentPage]?.kind === "lore";
    const display: PlayReadout = {
      presentation: "browse",
      speaker: this.contentsOpen ? "" : lines[lore ? 1 : 0],
      caption: this.contentsOpen ? lines.join("\n") : lines.slice(lore ? 2 : 1).join("\n"),
      words,
      status: this.contentsOpen ? "Contents" : `Page ${this.currentPage + 1} of ${this.pageStack.length}`,
      arrows: "page", back: typing ? "Release" : "Close",
      pageTurns: { previous: !typing && !!this.prevTarget, next: !typing && !!this.nextTarget },
    };
    display.large = this.store.get().textScale === "large";
    return display;
  }

  /** Layout labels such as five identical “stamped” captions only make
   * sense beside their printed chapters. Pair the facts in reading order. */
  private overviewText(): string {
    const state = this.store.get();
    const names = this.clearedRealms.map(id => REALM_CONTENTS_COMMANDS[id]);
    const companions = COMPANION_IDS.filter(id => state.satchel.includes(id)).map(id => RELICS[id].name);
    const fragment = quietLordFragment(state.realms);
    const pages = this.pageStack.filter(entry => entry.kind === "lore").length;
    const waiting = this.pendingDiscoveries();
    const lines = [
      state.profileName + "’s Almanac · " + names.length + " of " + REALM_ORDER.length + " realms",
      names.length ? "Turn the page or type a realm name to jump to its chapter." : "Finish a realm to open its chapter.",
      pages + (pages === 1 ? " discovery" : " discoveries") + " · " + state.satchel.length + (state.satchel.length === 1 ? " keepsake" : " keepsakes"),
    ];
    if (waiting) lines.push(waiting + (waiting === 1 ? " discovery awaits its realm’s seal." : " discoveries await their realms’ seals."));
    if (companions.length) lines.push("Companions · " + companions.join(", "));
    if (fragment) lines.push((fragment === "Again." ? "The final mark" : "The Quiet Lord whispers") + " · “" + fragment + "”");
    return lines.join("\n");
  }

  constructor() {
    super("AlmanacScene");
  }

  init(data: AlmanacSceneData): void {
    this.store = data.store;
    this.overlay = data.overlay === true;
    this.currentPage = 0;
    this.pageTexts = [];
    this.pageStack = [];
    this.navAnchorReleases = [];
    this.navTypingPulseTimes.clear();
    this.pageWakeIndex = 0;
    this.closing = false;
    this.contentsOpen = false;
    this.directTargets = [];
    this.navigationGeneration += 1;
  }

  preload(): void {
    beginAssetLoad(this);
    // Load every satchel icon that has art (relics + companions). Keyed by id;
    // ids without a file are simply skipped (the row falls back to a bullet).
    for (const id of Object.keys(RELICS)) {
      const icon = iconFor(id);
      if (icon) this.load.image(icon.key, icon.url);
    }
  }

  create(): void {
    if (assetLoadBlocked(this)) return;
    installPresentation(this, this.store);
    this.cameras.main.fadeIn(350, 11, 10, 15);

    // The paused chamber remains physically behind the book. This is only a
    // reading shadow, not a replacement black screen.
    const g = this.add.graphics();
    g.fillStyle(0x0b0a0f, this.overlay ? 0.64 : 0.92);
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
    this.events.on(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.clearNavigationTargets();
      this.typingInput.reset();
      this.input.keyboard?.off("keydown", this.onKeyDown, this);
    });

    this.refreshBookPage();
    const shortcuts = this.add.text(this.scale.width / 2, 976,
      "Type contents: chapters & discoveries · ← / → or Page Up / Down: pages · Esc: cancel typing, then close", {
        fontFamily: SERIF, fontSize: "22px", color: UI_CSS.cream,
      }).setOrigin(0.5).setDepth(32);
    const showShortcuts = (screenKeys: boolean) => shortcuts.setVisible(!screenKeys);
    this.events.on("almanac-screen-keys", showShortcuts);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.events.off("almanac-screen-keys", showShortcuts));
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
    const stack: AlmanacPageEntry[] = [{ kind: "overview" }];
    const stamped = new Set(stampedLoreIds);
    for (const realmId of this.clearedRealms) {
      stack.push({ kind: "realm", realmId });
      for (const loreId of lorePageIdsForRealm(realmId)) {
        if (stamped.has(loreId) && ALMANAC_LORE_PAGES[loreId] &&
            (realmId !== "winter-mountain" || winterLorePageMatchesChoices(loreId, this.store.get().realms[realmId]?.choices))) {
          stack.push({ kind: "lore", loreId, realmId });
        }
      }
    }
    return stack;
  }

  private renderCurrentPage(): void {
    for (const t of this.pageTexts) t.destroy();
    this.pageTexts = [];
    this.readingLines = [];
    this.pageWakeIndex = 0;

    if (this.contentsOpen) {
      this.renderContentsPage();
      return;
    }

    const entry = this.pageStack[this.currentPage];
    if (!entry || entry.kind === "overview") {
      this.renderOverviewPage();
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
      { printOnly: true },
    );
    this.addPageText(
      LEFT_PAGE_X,
      TOP_TEXT_Y + 160,
      lore.intro,
      {
        fontSize: "26px",
        color: PAGE_INK,
        wordWrap: { width: PAGE_TEXT_WIDTH },
      },
    );

    // Winter records all four decisions, including the earned/declined fox.
    // Later chapters record both forks without inferring choices from relics.
    if (realmId === "winter-mountain") {
      const summary = winterRealmSummary(realmProgress, state.satchel);
      this.addPageText(RIGHT_PAGE_X, TOP_TEXT_Y, summary.pathHeading, {
        fontSize: "30px", fontStyle: "italic", color: PAGE_INK_DIM,
      });
      const bodyY = TOP_TEXT_Y + 60;
      const body = this.addPageText(RIGHT_PAGE_X, bodyY, summary.passages.join("\n\n"), {
        fontSize: "26px", color: PAGE_INK, wordWrap: { width: PAGE_TEXT_WIDTH },
      });
      const reserve = summary.carriedIds.length > 0 ? 64 + summary.carriedIds.length * 44 : 0;
      const maxBodyHeight = PAGE_BOTTOM_Y - 76 - bodyY - reserve;
      for (let size = 25; body.height > maxBodyHeight && size >= 22; size--) body.setFontSize(size);
      if (summary.carriedIds.length > 0) {
        const relicsY = bodyY + body.height + 24;
        this.addPageText(RIGHT_PAGE_X, relicsY, summary.carriedHeading, {
          fontSize: "26px", fontStyle: "italic", color: PAGE_INK_DIM,
        });
        summary.carriedIds.forEach((id, i) => {
          const relic = RELICS[id];
          if (relic) this.addSatchelRow(RIGHT_PAGE_X, relicsY + 40 + i * 44, id, relic.name);
        });
      }
    } else {
      // Right page: ending + satchel
      const summary = realmPathSummary(realmId, realmProgress.choices);
      const primaryText = summary.primary;
      const secondaryText = summary.secondary;

      this.addPageText(RIGHT_PAGE_X, TOP_TEXT_Y, "Wren's path:", {
        fontSize: "30px",
        fontStyle: "italic",
        color: PAGE_INK_DIM,
      });
      const primaryBody = this.addPageText(RIGHT_PAGE_X, TOP_TEXT_Y + 60, primaryText, {
        fontSize: "26px",
        color: PAGE_INK,
        wordWrap: { width: PAGE_TEXT_WIDTH },
      });

      let carriedY = TOP_TEXT_Y + 320;
      if (secondaryText) {
        const secondaryY = Math.max(TOP_TEXT_Y + 180, primaryBody.y + primaryBody.height + 24);
        const secondaryBody = this.addPageText(RIGHT_PAGE_X, secondaryY, secondaryText, {
          fontSize: "26px",
          color: PAGE_INK,
          wordWrap: { width: PAGE_TEXT_WIDTH },
        });
        carriedY = Math.max(TOP_TEXT_Y + 420, secondaryBody.y + secondaryBody.height + 30);
      }

      const relicsY = carriedY;

      const realmRelics = state.satchel
        .map((id) => RELICS[id])
        .filter((r) => r?.realmId === realmId);

      if (realmRelics.length > 0) {
        this.addPageText(
          RIGHT_PAGE_X,
          relicsY,
          "Carried away:",
          {
            fontSize: "26px",
            fontStyle: "italic",
            color: PAGE_INK_DIM,
          },
        );
        realmRelics.forEach((r, i) => {
          this.addSatchelRow(RIGHT_PAGE_X, relicsY + 40 + i * 44, r.id, r.name);
        });
      }

    }

    // Left page bottom — earned titles are printed commands to their original
    // discovery spreads. Sequential page navigation remains available too.
    const stampedLoreIds = lorePageIdsForRealm(realmId).filter((id) =>
      state.almanacLore.includes(id) &&
      (realmId !== "winter-mountain" || winterLorePageMatchesChoices(id, realmProgress.choices)),
    );
    if (stampedLoreIds.length > 0) {
      const loreY = TOP_TEXT_Y + 380;
      this.addPageText(
        LEFT_PAGE_X,
        loreY,
        `Pages stamped (${stampedLoreIds.length}) · type a title:`,
        {
          fontSize: "22px",
          fontStyle: "italic",
          color: PAGE_INK_DIM,
        },
        { printOnly: true },
      );
      stampedLoreIds.forEach((loreId, i) => {
        const page = ALMANAC_LORE_PAGES[loreId];
        if (!page) return;
        const pageIndex = this.pageStack.findIndex(entry => entry.kind === "lore" && entry.loreId === loreId);
        this.addPageLink(page.title, pageIndex, LEFT_PAGE_X, loreY + 40 + i * 36,
          this.store.get().textScale === "large" ? 26 : 22, PAGE_TEXT_WIDTH - 100, 34);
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
      RIGHT_PAGE_X + 205,
      PAGE_BOTTOM_Y - 42,
      `page ${this.currentPage + 1} of ${total}`,
      {
        fontSize: "20px",
        fontStyle: "italic",
        color: PAGE_INK_DIM,
        align: "center",
      },
      { centerX: true, printOnly: true },
    );
  }

  /** An unnumbered index leaves the original overview, realm and discovery
   * page sequence intact. Every destination is an already-readable page. */
  private renderContentsPage(): void {
    const large = this.store.get().textScale === "large";
    const chapters = this.pageStack.flatMap((entry, index) => entry.kind === "realm" && this.canReadPage(index)
      ? [{ realmId: entry.realmId, index }] : []);
    const lines = chapters.length ? ["Type a realm name, then a title."]
      : ["Finish a realm to open its chapter. Type overview to return to the first page."];
    this.addPageText(LEFT_PAGE_X, TOP_TEXT_Y, "Contents", { fontSize: large ? "50px" : "46px", color: PAGE_INK });
    this.addPageText(LEFT_PAGE_X, TOP_TEXT_Y + 76, "Type an underlined realm to open its recorded path.", {
      fontSize: large ? "28px" : "24px", color: PAGE_INK_DIM, wordWrap: { width: PAGE_TEXT_WIDTH },
    });
    chapters.forEach(({ realmId, index }, row) => {
      this.addPageLink(REALM_CONTENTS_COMMANDS[realmId], index, LEFT_PAGE_X, TOP_TEXT_Y + 190 + row * 80,
        large ? 34 : 30, PAGE_TEXT_WIDTH - 24, 44);
      const discoveries = this.pageStack.filter((entry, at) => entry.kind === "lore" && entry.realmId === realmId && this.canReadPage(at)).length;
      const location = `page ${index + 1} · ${discoveries} ${discoveries === 1 ? "discovery" : "discoveries"}`;
      const name = REALM_CONTENTS_COMMANDS[realmId].replace(/\b[a-z]/g, letter => letter.toUpperCase());
      lines.push(`${name} · ${location}`);
      this.addPageText(LEFT_PAGE_X, TOP_TEXT_Y + 238 + row * 80,
        location, {
          fontSize: large ? "22px" : "20px", fontStyle: "italic", color: PAGE_INK_DIM,
        });
    });
    if (chapters.length === 0) {
      this.addPageText(LEFT_PAGE_X, TOP_TEXT_Y + 190, "No realm chapters stamped yet.", {
        fontSize: large ? "30px" : "26px", color: PAGE_INK, wordWrap: { width: PAGE_TEXT_WIDTH },
      });
      this.addPageText(LEFT_PAGE_X, TOP_TEXT_Y + 286, "Complete a realm to record its path here. Your overview is still available.", {
        fontSize: large ? "28px" : "24px", color: PAGE_INK_DIM, wordWrap: { width: PAGE_TEXT_WIDTH },
      });
    }
    this.addPageText(RIGHT_PAGE_X, TOP_TEXT_Y, "Stamped discoveries", {
      fontSize: large ? "36px" : "32px", color: PAGE_INK,
    });
    this.addPageText(RIGHT_PAGE_X, TOP_TEXT_Y + 76,
      "Open a realm, then type an underlined page title to read that discovery. Only pages already stamped in this Almanac are listed.", {
        fontSize: large ? "30px" : "26px", color: PAGE_INK_DIM, wordWrap: { width: PAGE_TEXT_WIDTH },
      });
    const discoveries = this.pageStack.filter((entry, index) => entry.kind === "lore" && this.canReadPage(index)).length;
    this.addPageText(RIGHT_PAGE_X, TOP_TEXT_Y + 300,
      `${chapters.length} realm ${chapters.length === 1 ? "chapter" : "chapters"}\n${discoveries} stamped ${discoveries === 1 ? "discovery" : "discoveries"}`, {
        fontSize: large ? "32px" : "28px", color: PAGE_INK, lineSpacing: 12,
      });
    this.addPageText(RIGHT_PAGE_X, TOP_TEXT_Y + 454,
      "Contents returns to this index from any page. Previous and next still follow the original reading order.", {
        fontSize: large ? "28px" : "24px", color: PAGE_INK_DIM, wordWrap: { width: PAGE_TEXT_WIDTH },
      });
    this.addPageText(RIGHT_PAGE_X + 205, PAGE_BOTTOM_Y - 42, "Contents", {
      fontSize: "20px", fontStyle: "italic", color: PAGE_INK_DIM,
    }, { centerX: true });
    // The printed links and the rows beneath them are separate objects.
    // Keep each chapter attached to its page and count on a small screen.
    this.readingLines = lines;
  }

  /** Ink links belong to the printed page, rather than adding cream combat
   * labels or filled choice buttons over the parchment. Input still runs
   * through the same prefix/correction controller as every typed command. */
  private addPageLink(word: string, pageIndex: number, x: number, y: number,
    fontSize: number, maxWidth: number, maxHeight: number): void {
    if (!word || !this.canReadPage(pageIndex)) return;
    const generation = this.navigationGeneration;
    const typed = this.add.text(x, y, "", { fontFamily: SERIF, fontSize: `${fontSize}px`, color: "#8a5429" }).setDepth(11);
    const remaining = this.add.text(x, y, word, { fontFamily: SERIF, fontSize: `${fontSize}px`, color: PAGE_INK }).setDepth(11);
    while ((remaining.width > maxWidth || remaining.height > maxHeight) && fontSize > 20) {
      fontSize -= 1;
      typed.setFontSize(fontSize); remaining.setFontSize(fontSize);
    }
    const rule = this.add.graphics().setDepth(10);
    rule.lineStyle(1, PAGE_INK_DIM_HEX, 0.45);
    rule.lineBetween(x, y + remaining.height + 1, x + remaining.width, y + remaining.height + 1);
    let cursor = 0, complete = false, claimed = false, dimmed = false, candidate = false, alive = true;
    const render = (): void => {
      if (!alive) return;
      typed.setText(word.slice(0, cursor));
      remaining.setText(word.slice(cursor)).setPosition(x + typed.width, y);
      const alpha = dimmed && !claimed && !candidate ? 0.28 : 1;
      typed.setAlpha(alpha); remaining.setAlpha(alpha);
      rule.setAlpha(alpha * (claimed || candidate ? 1 : 0.65));
    };
    const target: AlmanacPageLink = {
      visibleWord: () => alive && !complete ? { typed: typed.text, remaining: remaining.text } : null,
      remaining: () => word.toLowerCase().slice(cursor), isComplete: () => complete,
      advance: () => { cursor = Math.min(word.length, cursor + 1); complete = cursor === word.length; render(); },
      reverse: () => { if (cursor === 0) return false; cursor -= 1; complete = false; render(); return true; },
      resetCursor: () => { cursor = 0; complete = false; render(); }, miss: () => {},
      onClaim: () => { claimed = true; dimmed = false; render(); },
      onRelease: () => { if (complete) return; cursor = 0; claimed = false; candidate = false; render(); },
      setDimmed: value => { dimmed = value; render(); }, setCandidate: value => { candidate = value; render(); },
      onComplete: () => { if (!this.closing && generation === this.navigationGeneration) this.openPage(pageIndex); },
      destroy: () => { if (!alive) return; alive = false; typed.destroy(); remaining.destroy(); rule.destroy(); },
    };
    render();
    this.directTargets.push(target);
    this.typingInput.register(target);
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
      realmId === "winter-mountain" ? winterLorePageBody(loreId, page.body) : page.body,
      {
        fontSize: "26px",
        color: PAGE_INK,
        wordWrap: { width: PAGE_TEXT_WIDTH },
      },
    );

    this.renderPageFooter();
  }

  private pendingDiscoveries(): number {
    const state = this.store.get();
    return [...new Set(state.almanacLore)].filter(id => {
      const realm = ALMANAC_LORE_PAGES[id]?.realmId;
      return realm && !state.realms[realm]?.cleared &&
        (realm !== "winter-mountain" || winterLorePageMatchesChoices(id, state.realms[realm]?.choices));
    }).length;
  }

  private renderOverviewPage(): void {
    const state = this.store.get();
    const cleared = this.clearedRealms.length;

    // ─── Left page — title + realm strip ────────────────────────────────────

    this.addOverviewTitle(state.profileName);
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

    this.addPageText(LEFT_PAGE_X, TOP_TEXT_Y + 106,
      cleared ? "Type an underlined name to open its chapter." : "Finish a realm to open its chapter.", {
        fontSize: "23px", color: PAGE_INK_DIM,
      });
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
        realmId,
      );
    });

    const pending = this.pendingDiscoveries();
    if (pending) {
      this.addPageText(LEFT_PAGE_X, TOP_TEXT_Y + 482,
        pending + (pending === 1 ? " discovery awaits its realm’s seal." : " discoveries await their realms’ seals."), {
          fontSize: "22px", fontStyle: "italic", color: PAGE_INK_DIM, wordWrap: { width: PAGE_TEXT_WIDTH },
        });
    }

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
    const fragment = quietLordFragment(state.realms);
    this.addPageText(
      RIGHT_PAGE_X,
      TOP_TEXT_Y + 360,
      fragment === "Again." ? "The final mark" : "The Quiet Lord whispers",
      {
        fontSize: "26px",
        fontStyle: "italic",
        color: PAGE_INK_DIM,
      },
    );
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
      this.pageStack.filter(entry => entry.kind === "lore").length,
    );

    this.renderPageFooter();
  }

  private addOverviewTitle(profileName: string): void {
    // Imported and legacy names can be longer than the Settings editor allows.
    // Bound only the displayed prefix before asking Phaser to measure it.
    const name: string[] = [];
    let shortened = false;
    for (const point of profileName) {
      if (name.length === 64) { shortened = true; break; }
      name.push(/\s/u.test(point) ? " " : point);
    }
    const label = (): string => `${name.join("")}${shortened ? "…" : ""}'s Almanac`;
    const title = this.addPageText(LEFT_PAGE_X, TOP_TEXT_Y, label(), {
      fontSize: "44px", color: PAGE_INK,
    });
    // The subtitle begins64px below; leave room for the normal8px page wake.
    const fits = (): boolean => title.width <= PAGE_TEXT_WIDTH && title.height <= 56;
    for (let size = 43; size >= 24 && !fits(); size--) title.setFontSize(size);
    if (fits()) return;
    shortened = true;
    while (name.length > 0 && !fits()) {
      name.pop();
      title.setText(label());
    }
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
    realmId: string,
  ): void {
    const c = this.add.container(x, y).setDepth(10);
    const width = 560;
    const height = 42;
    const g = this.add.graphics();

    g.fillStyle(stamped ? UI_HEX.parchmentDark : UI_HEX.parchment, stamped ? 0.18 : 0.08);
    g.fillRoundedRect(0, -height / 2, width, height, 8);
    g.lineStyle(1.5, UI_HEX.brass, stamped ? 0.34 : 0.16);
    g.strokeRoundedRect(0, -height / 2, width, height, 8);
    g.lineStyle(1, UI_HEX.brass, stamped ? 0.18 : 0.08);
    g.lineBetween(48, -height / 2 + 7, 48, height / 2 - 7);

    if (stamped) {
      g.fillStyle(UI_HEX.brass, 0.18);
      g.fillCircle(24, 0, 14);
      g.lineStyle(2, UI_HEX.brass, 0.62);
      g.strokeCircle(24, 0, 14);
      drawRealmGlyph(g, REALM_GLYPHS[realmId as keyof typeof REALM_GLYPHS], 24, 0, PAGE_INK_DIM_HEX, 0.88);

      g.fillStyle(UI_HEX.brass, 0.12);
      g.fillRoundedRect(width - 118, -14, 96, 28, 7);
      g.lineStyle(1, UI_HEX.brass, 0.3);
      g.strokeRoundedRect(width - 118, -14, 96, 28, 7);
    } else {
      g.lineStyle(1.5, PAGE_INK_DIM_HEX, 0.22);
      g.strokeCircle(24, 0, 11);
      drawRealmGlyph(g, REALM_GLYPHS[realmId as keyof typeof REALM_GLYPHS], 24, 0, PAGE_INK_DIM_HEX, 0.34);
    }
    c.add(g);
    const index = this.pageStack.findIndex(entry => entry.kind === "realm" && entry.realmId === realmId);
    if (!stamped || !this.canReadPage(index)) {
      c.add(this.add.text(64, 0, title, {
        fontFamily: SERIF, fontSize: "23px", fontStyle: "italic", color: PAGE_INK_DIM,
      }).setOrigin(0, 0.5));
    } else {
      this.addPageLink(REALM_CONTENTS_COMMANDS[realmId], index, x + 64, y - 14, 24, 350, 30);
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

    const icon = iconFor(id);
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
  private addSatchelRow(x: number, y: number, id: string, name: string): void {
    const icon = iconFor(id);
    if (icon && this.textures.exists(icon.key)) {
      const img = this.add.image(x + 17, y + 14, icon.key).setOrigin(0.5, 0.5);
      img.setScale(34 / Math.max(1, img.width, img.height));
      this.pageTexts.push(img);
      this.stagePageObject(img, this.nextPageWakeDelay(), { offsetY: 5 });
      this.addPageText(x + 46, y, name, { fontSize: "26px", color: PAGE_INK });
    } else {
      this.addPageText(x, y, `•  ${name}`, {
        fontSize: "26px",
        color: PAGE_INK,
      });
    }
  }

  private addPageText(
    x: number,
    y: number,
    text: string,
    style: Phaser.Types.GameObjects.Text.TextStyle,
    opts: { centerX?: boolean; printOnly?: boolean } = {},
  ): Phaser.GameObjects.Text {
    if (!opts.printOnly) this.readingLines.push(text);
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
    const generation = this.navigationGeneration;
    const active = (): boolean => !this.closing && generation === this.navigationGeneration;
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
        onComplete: () => { if (active()) this.turnPage(-1); },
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
        onComplete: () => { if (active()) this.turnPage(1); },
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
      onComplete: () => { if (active()) this.closeBook(); },
    });
    this.attachNavigationAnchor(this.closeTarget, 0);
    this.typingInput.register(this.closeTarget);
    this.closeTarget.playEntryWake({ delayMs: 140, durationMs: 230, offsetY: 10 });
    this.closeTarget.playIdleFloat({ delayMs: 550, dy: -2, durationMs: 2030 });

    this.contentsTarget = new TextWordTarget({
      scene: this, word: this.contentsOpen ? "overview" : "contents",
      x: LEFT_PAGE_X + 450, y: PAGE_BOTTOM_Y - 46,
      fontSize: this.store.get().textScale === "large" ? 28 : 24,
      outline: true, frame: "banner", burstColor: null,
      onComplete: () => {
        if (!active()) return;
        if (this.contentsOpen) this.openPage(0); else this.openContents();
      },
    });
    this.typingInput.register(this.contentsTarget);
    this.contentsTarget.playEntryWake({ delayMs: 70, durationMs: 230, offsetY: 0 });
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
    this.openPage(nextPage);
  }

  private refreshBookPage(): void {
    this.clearNavigationTargets();
    this.renderCurrentPage();
    this.placeNavigationTargets();
  }

  private openContents(): void {
    if (this.closing) return;
    this.contentsOpen = true;
    this.refreshBookPage();
    this.playPageTurn(-1);
  }

  private canReadPage(index: number): boolean {
    if (!Number.isInteger(index)) return false;
    const entry = this.pageStack[index];
    if (!entry) return false;
    if (entry.kind === "overview") return true;
    const state = this.store.get();
    if (!REALM_LORE[entry.realmId] || !state.realms[entry.realmId]?.cleared) return false;
    if (entry.kind === "realm") return true;
    return ALMANAC_LORE_PAGES[entry.loreId]?.realmId === entry.realmId
      && lorePageIdsForRealm(entry.realmId).includes(entry.loreId)
      && state.almanacLore.includes(entry.loreId)
      && (entry.realmId !== "winter-mountain" || winterLorePageMatchesChoices(entry.loreId, state.realms[entry.realmId]?.choices));
  }

  private openPage(index: number): void {
    if (this.closing || !this.canReadPage(index)) return;
    const direction = index < this.currentPage ? -1 : 1;
    this.currentPage = index;
    this.contentsOpen = false;
    this.refreshBookPage();
    this.playPageTurn(direction);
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
      .setPosition(this.scale.width / 2, this.scale.height - 70);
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
    this.navigationGeneration += 1;
    for (const release of [...this.navAnchorReleases]) {
      release();
    }
    this.navAnchorReleases = [];
    for (const t of [this.prevTarget, this.nextTarget, this.closeTarget, this.contentsTarget, ...this.directTargets]) {
      if (t) {
        this.typingInput.unregister(t);
        t.destroy();
      }
    }
    this.prevTarget = undefined;
    this.nextTarget = undefined;
    this.closeTarget = undefined;
    this.contentsTarget = undefined;
    this.directTargets = [];
  }

  private closeBook(): void {
    if (this.closing) return;
    this.closing = true;
    playChime();
    this.clearNavigationTargets();
    if (this.overlay) {
      // The chamber already exists beneath this book. Return control now so
      // the next typed command cannot disappear into a closing-animation gap.
      this.scene.stop();
      this.scene.resume("PortalChamberScene");
      return;
    }
    this.playBookCloseWake();
    this.time.delayedCall(220, () => {
      this.cameras.main.fadeOut(430, 11, 10, 15);
      this.cameras.main.once(
        Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE,
        () => {
          this.scene.start("PortalChamberScene", { store: this.store });
        },
      );
    });
  }

  private onKeyDown(event: KeyboardEvent): void {
    if (this.closing || event.ctrlKey || event.metaKey || event.altKey) return;
    const typing = this.typingInput.hasClaim() || this.typingInput.getTypingBuffer().length > 0;
    const action = navigationAction(event, "book", typing);
    if (action === "ignore") return;
    if (action !== null) {
      event.preventDefault();
      // Phaser broadcasts keyboard events across scenes. The Esc that closes
      // this overlay must not also send the newly resumed chamber back/pause.
      event.stopPropagation();
      if (action === "cancel-typing") this.typingInput.handleChar("Escape");
      else if (action === "close") this.closeBook();
      else if (action === "previous-page" || action === "next-page") this.turnPage(action === "previous-page" ? -1 : 1);
      return;
    }
    if (event.key.length === 1 || event.key === " ") {
      playClack();
    }
    if (event.key === " " || event.key === "Backspace") event.preventDefault();
    this.typingInput.handleChar(event.key);
  }

  private drawBook(): void {
    const g = this.bookGraphics;
    g.clear();

    // Soft shadow under the book.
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

const LEFT_PAGE_X = BOOK_X + 80;
const RIGHT_PAGE_X = BOOK_X + BOOK_WIDTH / 2 + 60;
const TOP_TEXT_Y = BOOK_Y + 90;
const PAGE_BOTTOM_Y = BOOK_Y + BOOK_HEIGHT;
const PAGE_TEXT_WIDTH = BOOK_WIDTH / 2 - 140;
