import type Phaser from "phaser";
import { touchInstructions, chooseScreenKeys, LETTER_ROWS, NUMBER_ROWS, screenKeysChosen, sendStroke, standaloneKeyActivation, suggestScreenKeys, TypewriterKeys } from "../../mobileInput";
import { touchLayout, type PauseActions, type PlayReadout, type ReadableScene, type TouchLayout } from "./playReadout";
import { reducedFlashes, reducedMotion } from "../presentation";
import { makeInkTrail } from "./inkTrail";
import { WOOD_DIRECTION_PUNCTUATION } from "../wordBank";
import type { VisibleWord } from "../typingInput";
import { setKeyText } from "./keyMarks";

const CHAPTERS: Record<string, string> = {
  OpeningScene: "The study", PortalChamberScene: "The portal library",
  WinterMountainScene: "Winter Mountain", SunkenBellScene: "Sunken Bell",
  ClockworkForgeScene: "Clockwork Forge", SkyIslandScene: "Sky Island",
  HauntedWoodScene: "Haunted Wood", GreatBattleScene: "Holdfast",
  HomecomingScene: "Homecoming", SettingsScene: "Settings",
  ChapterPauseMenu: "Paused", AlmanacScene: "Your Almanac",
};
const KEY_NAMES: Record<string, string> = {
  ArrowUp: "↑", ArrowDown: "↓", ArrowLeft: "←", ArrowRight: "→", Escape: "Esc",
  Backspace: "⌫", Shift: "⇧", Caps: "⇪", Enter: "Enter", Alt: "Alt",
};
const directions: Record<string, string> = { north: "↑", south: "↓", west: "←", east: "→" };
function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = "") {
  const node = document.createElement(tag);
  node.className = cls;
  if (text) setKeyText(node, text);
  return node;
}

function wordLabel(word: VisibleWord) {
  const node = el("span", "inscription");
  if (!word.relic) node.dataset.word = word.typed + word.remaining;
  if (word.direction) node.append(el("small", "", directions[word.direction] ?? word.direction));
  if (word.typed) node.append(el("span", "struck", word.typed));
  if (word.remaining.startsWith(" ")) {
    node.append(el("span", "space-mark", "␣"), document.createTextNode(word.remaining.slice(1)));
  } else node.append(document.createTextNode(word.remaining));
  return node;
}

// The pause scene owns every action, including save retries. Keep the
// same buttons mounted while a setting changes so focus stays in place.
function makePauseOptions(hint: HTMLElement) {
  const list = el("div", "pause-options");
  const review = el("button", "pause-review", "Review saved journeys");
  const title = el("h2", "", "A moment by the fire");
  list.append(review, title);
  let previous: PauseActions | undefined;
  const rows: HTMLButtonElement[] = [];
  function update(menu?: PauseActions) {
    if (previous === menu || (menu && previous?.labels === menu.labels && previous.busy === menu.busy &&
        previous.reviewSaves === menu.reviewSaves)) return;
    const moved = previous && menu && previous.selected !== menu.selected;
    previous = menu;
    if (!menu) {
      review.onclick = null;
      if (list.contains(hint)) list.before(hint);
      return;
    }
    review.hidden = !menu.reviewSaves;
    review.disabled = menu.busy;
    review.onclick = menu.reviewSaves ?? null;
    // The first action, Resume, is always pinned below the scrolling list.
    for (let i = 1; i < menu.labels.length; i++) {
      const row = rows[i] ??= el("button", "pause-row");
      if (!row.parentNode) {
        row.type = "button";
        row.append(el("span"), el("strong"));
        row.onclick = () => previous?.choose(i);
        list.append(row);
      }
      const [name, value] = menu.labels[i].split(": ");
      row.setAttribute("aria-label", menu.labels[i]);
      setKeyText(row.children[0] as HTMLElement, name);
      setKeyText(row.children[1] as HTMLElement, value);
      row.disabled = menu.busy;
      row.classList.toggle("chosen", i === menu.selected);
      if (i === 1) {
        row.classList.add("leave");
        if (row.nextSibling !== hint) row.after(hint);
      }
    }
    if (moved && menu.selected) rows[menu.selected].scrollIntoView({ block: "nearest" });
  }
  return { list, update };
}

function makeReadout(toggle: HTMLButtonElement) {
  const panel = el("section", "prompt-desk");
  panel.setAttribute("aria-label", "Current page");
  const top = el("div", "prompt-top");
  const where = el("span", "chapter-name");
  const status = el("span", "chapter-status");
  top.append(where, status, toggle);
  const copy = el("div", "reader-copy");
  const speaker = el("span", "byline");
  const caption = el("p", "line");
  const task = el("p", "instruction");
  const help = el("div", "typing-help");
  const inlineHelp = el("span", "inline-help");
  inlineHelp.setAttribute("role", "status");
  top.insertBefore(inlineHelp, status);
  help.setAttribute("role", "status");
  const selected = el("strong", "current");
  const timing = el("div", "bell-light");
  const marks = el("div", "ward-marks");
  marks.setAttribute("aria-label", "Spirit directions and punctuation");
  for (const direction of ["north", "south", "west", "east"] as const) {
    const mark = WOOD_DIRECTION_PUNCTUATION[direction];
    marks.append(el("span", "", directions[direction] + " " + mark));
  }
  const words = el("div", "inscriptions");
  // Announce the opening choices and library destination without reading
  // the changing ink back to the player on each keystroke.
  const destination = el("span", "destination-announcement");
  destination.setAttribute("role", "status");
  copy.setAttribute("aria-live", "polite");
  copy.setAttribute("aria-atomic", "true");
  const options = makePauseOptions(task);
  copy.append(speaker, caption, task, options.list);
  for (const scroll of [copy, words]) {
    scroll.addEventListener("scroll", () =>
      scroll.classList.toggle("more", scroll.scrollHeight > scroll.clientHeight + scroll.scrollTop + 4), { passive: true });
  }
  panel.append(top, copy, selected, timing, marks, help, destination, words);
  const refreshOverflow = (node: HTMLElement) => {
    const extra = node.scrollHeight - node.clientHeight;
    node.classList.toggle("more", extra > node.scrollTop + 4);
  };
  const overflow = new ResizeObserver(() => { refreshOverflow(copy); refreshOverflow(words); });
  overflow.observe(copy); overflow.observe(words);
  let lastWords = "", lastCopy = "", lastFill = "";
  // A keyboard changes both the line wrapping and the height of the page.
  // Measure before changing the layout and restore after the key rows settle.
  const bookmark = () => {
    const distance = copy.scrollHeight - copy.clientHeight;
    const fraction = distance > 0 ? copy.scrollTop / distance : 0;
    return () => {
      copy.scrollTop = fraction * (copy.scrollHeight - copy.clientHeight);
      refreshOverflow(copy);
    };
  };
  const replay = () => {
    copy.scrollTop = 0;
    // A replay repeats identical text. Give it a visible response even in
    // a short paragraph where there's nothing to scroll back.
    caption.replaceChildren(...caption.childNodes);
    if (!document.body.classList.contains("still-page") && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      copy.animate([{ opacity: .65, transform: "translateY(3px)" }, { opacity: 1, transform: "none" }], 220);
    }
  };
  return { panel, replay, bookmark, destroy: () => overflow.disconnect(), update(scene: string, display: PlayReadout, keys: TypewriterKeys, mode: TouchLayout) {
    setKeyText(where, CHAPTERS[scene]);
    options.update(display.pause);
    if (copy.getAttribute("aria-live") !== (display.pause ? "off" : "polite")) {
      copy.setAttribute("aria-live", display.pause ? "off" : "polite");
      if (display.pause) caption.setAttribute("role", "status");
      else caption.removeAttribute("role");
    }
    setKeyText(status, display.status);
    const tip = mode === "keys" && display.guide?.text;
    const advice = tip ? tip.replace("Press Esc", "Tap Release").replace("Press Space", "Tap Space") : "";
    setKeyText(help, advice ? "Runa · " + advice : "");
    setKeyText(inlineHelp, advice);
    panel.classList.toggle("large", Boolean(display.large));
    panel.classList.toggle("book", scene === "AlmanacScene");
    panel.classList.toggle("study", scene === "OpeningScene");
    panel.classList.toggle("encounter", scene === "WinterMountainScene" || scene === "SunkenBellScene" ||
      scene === "ClockworkForgeScene" || scene === "SkyIslandScene" || scene === "HauntedWoodScene" ||
      scene === "GreatBattleScene" || scene === "HomecomingScene");
    panel.classList.toggle("whisper", !!display.whisper);
    panel.classList.toggle("moving-scrolls", !!display.movingScrolls);
    const browsing = mode === "browse";
    const copyText = touchInstructions(display.caption ?? "", !!display.reading, browsing && scene === "AlmanacScene");
    const turn = caption.textContent !== copyText;
    setKeyText(speaker, display.speaker);
    setKeyText(caption, copyText);
    const instruction = touchInstructions(display.task ?? "", !!display.reading);
    setKeyText(task, instruction);
    const copyKey = [scene, display.speaker, copyText, instruction, display.reading, display.large].join("|");
    if (lastCopy !== copyKey) {
      if (turn || (!copyText && !display.pause)) copy.scrollTop = 0;
      lastCopy = copyKey;
      refreshOverflow(copy);
    }
    // Keep the pairs at the word even while a relic announces itself.
    marks.hidden = !display.words?.some(w => w.direction);
    setKeyText(selected, display.selected);
    const cue = display.timing;
    timing.classList.toggle("ready", Boolean(cue?.ready));
    timing.classList.toggle("amber", cue?.color === "amber");
    // A thin, quiet approach line helps anticipate the pulse. Only the
    // actual acceptance window lights the full bar and key.
    const fill = cue?.until !== undefined && !cue.ready ? Math.round((1 - cue.until) * 100) + "%" : "";
    if (fill !== lastFill) {
      timing.style.setProperty("--approach", fill);
      lastFill = fill;
    }
    const ring = cue?.color === "amber" ? "Orange" : "Blue";
    setKeyText(timing, cue ? (cue.ready ? ring + (cue.boundary ? " · hyphen now" : " · start now")
      : "Wait for " + ring.toLowerCase() + (cue.boundary ? " · hyphen" : "")) : "");
    const caseCue = keys.caseCue(display.words ?? []);
    const nextWords = JSON.stringify([scene, browsing, display.reading, display.words, display.revisits, display.travel, display.movingScrolls, caseCue, cue?.ready]);
    if (lastWords === nextWords) return;
    lastWords = nextWords;
    const position = words.scrollTop;
    // In the library the new destination comes first, followed by the
    // room's other commands. Keep their typeable text and order intact.
    words.classList.toggle("portal-choices", display.revisits !== undefined);
    words.classList.remove("story-choices");
    words.replaceChildren();
    const target = display.travel && display.words?.[0];
    let announcement = "";
    if (target) {
      announcement = (browsing ? "Show keys, then type " : "Type ") + target.remaining +
        (display.travel === "defend" ? "." : " to " + display.travel + ".");
    } else if (scene === "OpeningScene" && display.words?.length && !display.words.some(word => word.typed)) {
      announcement = "Type " + display.words.map(word => word.remaining).join(" or ") + ".";
    }
    setKeyText(destination, announcement);
    if (!display.reading && display.words?.length) {
      const isRevisit = (word: VisibleWord) => display.revisits?.includes(word.typed + word.remaining);
      const revisits = display.words.filter(isRevisit);
      const actions = display.words.filter(w => !w.relic && !isRevisit(w));
      const relics = display.words.filter(w => w.relic);
      if (actions.length) {
        const choosing = actions.length > 1 && actions.every(w => w.choice);
        words.classList.toggle("story-choices", choosing);
        const prompt = browsing ? (display.travel === "resume" ? "Show keys, then type to resume" : "Show keys, then type")
          : display.travel === "enter" || display.travel === "resume" ? "Type to " + display.travel
          : display.travel === "defend" ? "Type"
          : cue && !cue.ready ? "Next" : caseCue || (choosing ? "Type one" : "Type");
        // A long single passage already has its own typing instruction.
        // Reserve the full line for its first letters on short phones.
        if (!display.movingScrolls && (actions.length > 1 || actions[0].matchCase || actions[0].typed.length + actions[0].remaining.length < 44)) {
          words.append(el("span", "cue", prompt));
        }
        words.append(...actions.map(wordLabel));
      }
      if (revisits.length) {
        const group = el("div", "return-paths");
        group.append(el("span", "cue", "Visit again"), ...revisits.map(wordLabel));
        words.append(group);
      }
      if (relics.length) {
        const group = el("div", "optional-relics");
        group.append(el("span", "cue", "Optional relics"), ...relics.map(wordLabel));
        words.append(group);
      }
    }
    // Keep the next letter in view even on a landscape phone. Never move
    // the game canvas or force the list back up as scroll masks change.
    const struck = words.querySelector(".struck");
    if (struck?.nextSibling) {
      const range = document.createRange();
      range.selectNodeContents(struck.nextSibling);
      words.scrollTop = 0;
      const cursor = range.getClientRects()[0];
      if (cursor) {
        const area = words.getBoundingClientRect();
        words.scrollTop = position;
        const offset = cursor.top - area.top;
        if (offset < position || offset + cursor.height > position + words.clientHeight) {
          words.scrollTop = Math.max(0, offset - 8);
        }
      }
    } else {
      words.scrollTop = turn || display.reading || display.revisits ? 0 : position;
    }
    refreshOverflow(words);
  }};
}

/** Independent, always reachable controls. A press is a single key, never
 * the entire displayed word. No native input or browser keyboard can cover
 * a battle and no part of the image needs to be tapped to progress. */
export function installScreenKeyboard(game: Phaser.Game) {
  const area = document.getElementById("app")!;
  const strip = el("section", "typewriter");
  strip.setAttribute("aria-label", "On-screen keyboard");
  const hide = el("button", "keyboard-switch", "Hide keys");
  hide.type = "button";
  const show = el("button", "keyboard-switch open-keys", "Show keys");
  show.type = "button";
  const readout = makeReadout(hide);
  const trail = makeInkTrail(readout.panel, game);
  const state = new TypewriterKeys();
  let enabled = false, current = "", lastLayout = "";
  let data: PlayReadout = {};
  let mode: TouchLayout = "keys";
  let showBrowseKeys = false;
  let readerScene: Phaser.Scene | undefined;
  const landed = (x: number, y: number) => {
    if (!enabled || mode !== "keys" || !readerScene || !data.storyAction || data.automatic ||
        data.status || data.timing || data.movingScrolls || !data.words?.length || document.hidden ||
        reducedMotion(readerScene) || reducedFlashes(readerScene)) return;
    trail.play(x, y);
  };
  const reset = () => { state.reset(); if (enabled) renderKeys(); };
  const change = (value: boolean) => {
    (document.activeElement as HTMLElement | null)?.blur?.();
    chooseScreenKeys(value);
  };
  show.onclick = () => change(true);
  hide.onclick = () => {
    if (data.presentation !== "browse") return change(false);
    // Opening a keyboard for a chapter name is local to this page. Do
    // not overwrite the player's preference for the rest of the game.
    hide.blur();
    showBrowseKeys = mode === "browse";
    draw();
  };
  const sections: HTMLDivElement[] = [];
  for (let i = 0; i < 6; i++) {
    const line = el("div", "key-line");
    sections.push(line);
    strip.append(line);
  }
  const buttonFor = (label: string) => {
    const node = el("button", "type-key");
    node.type = "button";
    node.dataset.key = label;
    // A single tab stop in the page suffices: these keys mirror physical
    // controls. Screen readers can still activate each button by name.
    node.tabIndex = -1;
    node.setAttribute("aria-label", label.replace("Arrow", "Arrow "));
    return node;
  };
  function renderKeys() {
    const confirm = current === "SettingsScene" && !!data.selected;
    const turns = data.pageTurns;
    const guided = mode === "keys" && !data.automatic && !data.timing
      ? state.guidedKeys(data.guide?.keys ?? [], data.words ?? []) : [];
    const layout = [mode, data.presentation, data.automatic, confirm, data.arrows, turns?.previous, turns?.next,
      state.numbers, state.shift, state.caps, state.alt, data.reading, data.back, guided].join("|");
    if (lastLayout === layout) return;
    lastLayout = layout;
    const reader = mode !== "keys";
    strip.setAttribute("aria-label", reader ? "Reading controls" : "On-screen keyboard");
    hide.hidden = mode === "story" || (data.presentation === "browse" && data.back === "Release");
    setKeyText(hide, mode === "browse" ? "Show keys" : mode === "pause" ? "Use physical keys" : "Hide keys");
    const nav = data.arrows ? ["ArrowLeft", "ArrowRight"] : [];
    strip.classList.toggle("page-turns", !!turns);
    strip.classList.toggle("with-nav", !!nav.length);
    const controls: string[] = [];
    if (reader && !data.automatic) {
      controls.push("Escape");
      // A one-page Almanac only needs Close. Keep the arrows in place
      // at either end of a longer book so the other direction stays put.
      if (mode === "browse" && (!turns || turns.previous || turns.next)) controls.push(...nav);
      if (data.reading === "replay") controls.push("r");
      if (data.reading) controls.push("Enter");
    }
    const rows: readonly (readonly string[])[] = reader
      ? [[], [], [], [], [], controls]
      : [nav, ...(state.numbers ? NUMBER_ROWS : LETTER_ROWS), ["Escape", "Space", "Enter"]];
    rows.forEach((row, i) => {
      const section = sections[i];
      section.hidden = !row.length;
      if (section.children.length !== row.length) section.replaceChildren(...row.map(buttonFor));
      row.forEach((name, j) => {
        let key = section.children.item(j) as HTMLButtonElement;
        if (key.dataset.key !== name) {
          const next = buttonFor(name);
          key.replaceWith(next);
          key = next;
        }
        key.tabIndex = reader ? 0 : -1;
        let label = KEY_NAMES[name] ?? state.legend(name);
        const pageKey = turns && (name === "ArrowLeft" || name === "ArrowRight");
        const shelfKey = data.arrows === "shelf" && (name === "ArrowLeft" || name === "ArrowRight");
        key.disabled = pageKey ? !(name === "ArrowLeft" ? turns.previous : turns.next)
          : shelfKey && data.back === "Release";
        if (reader && (pageKey || shelfKey)) label = name === "ArrowLeft" ? "Previous" : "Next";
        else if (pageKey) label = name === "ArrowLeft" ? "← Previous" : "Next →";
        if (name === "r" && data.reading === "replay") label = "Read again";
        if (name === "Escape" && data.back) label = data.back;
        if (name === "Enter" && data.reading) label = "Continue";
        key.classList.toggle("guided-key", !reader && guided.includes(name));
        key.classList.toggle("lit", name === "Enter" && (!!data.reading || confirm));
        if (name === "Shift" || name === "Caps" || name === "Alt") {
          const held = name === "Shift" ? state.shift : name === "Caps" ? state.caps : state.alt;
          key.setAttribute("aria-pressed", String(held));
        }
        setKeyText(key, label);
        const accessible = pageKey ? (name === "ArrowLeft" ? "Previous page" : "Next page")
          : shelfKey ? (name === "ArrowLeft" ? "Previous keepsake" : "Next keepsake")
          : reader || name === "Escape" || name === "Enter" ? label : name.replace("Arrow", "Arrow ");
        if (key.getAttribute("aria-label") !== accessible) key.setAttribute("aria-label", accessible);
      });
    });
  }

  const press = (key: HTMLButtonElement) => {
    if (key.disabled || data.automatic || !enabled || document.hidden || document.querySelector("[data-recovery-dialog]")) return;
    const stroke = state.press(key.dataset.key!);
    if (stroke) sendStroke(stroke);
    renderKeys();
  };
  const keyFrom = (event: Event) => (event.target as HTMLElement).closest<HTMLButtonElement>("[data-key]");
  // When a reader tabs to a control, the browser should activate that
  // button once. The game's hardware shortcuts still work everywhere else.
  const keyboardButton = (event: KeyboardEvent) => {
    // After switching from Tab to the game's arrow navigation, Enter
    // must follow the highlighted row, even if a different button had focus.
    if (mode === "pause" && event.key.startsWith("Arrow") && event.target instanceof HTMLButtonElement) {
      event.target.blur();
    }
    if (event.key !== " " && event.key !== "Enter") return;
    event.stopPropagation();
    if (event.repeat) event.preventDefault();
  };
  strip.addEventListener("keydown", keyboardButton);
  readout.panel.addEventListener("keydown", keyboardButton);
  show.addEventListener("keydown", keyboardButton);
  readout.panel.addEventListener("click", event => {
    if (!enabled || data.automatic) return;
    const word = (event.target as Element).closest<HTMLElement>(".inscription")?.dataset.word;
    if (!word) return;
    if (mode === "browse" && current === "PortalChamberScene") {
      showBrowseKeys = true;
      draw();
    }
    if (mode === "keys") readerScene?.events.emit("almanac-word-help", word);
  });
  const pressed = new Map<number, HTMLButtonElement>();
  // Touch compatibility clicks can report detail 0 even after a matched
  // pointerdown. Remember the button through its click, including when a
  // pause immediately relabels it Resume. Each new pointer still plays.
  const tapped = new WeakMap<HTMLButtonElement, number>();
  strip.addEventListener("pointerdown", event => {
    const key = keyFrom(event);
    if (!key || event.button !== 0) return;
    event.preventDefault();
    tapped.set(key, event.timeStamp);
    key.setPointerCapture?.(event.pointerId);
    pressed.set(event.pointerId, key);
    key.classList.add("pressed");
    press(key);
  });
  const release = (event: PointerEvent) => {
    pressed.get(event.pointerId)?.classList.remove("pressed");
    pressed.delete(event.pointerId);
  };
  strip.addEventListener("pointerup", release);
  strip.addEventListener("pointercancel", release);
  strip.addEventListener("lostpointercapture", release);
  strip.addEventListener("click", event => {
    // Switch control / assistive activation without a preceding pointerdown.
    const key = keyFrom(event);
    if (!key) return;
    const down = tapped.get(key);
    tapped.delete(key);
    if (standaloneKeyActivation(event, down)) press(key);
  });

  let useKeys = screenKeysChosen(), suggested = suggestScreenKeys();
  const observer = new ResizeObserver(([entry]) => {
    if (!game.scale?.canvas || !entry) return;
    const { width, height } = entry.contentRect;
    // Phaser FIT sizes the painting before it remeasures the parent.
    // Supply the new slot first, including fractional sizes in split view.
    if (width > 0 && height > 0) game.scale.setParentSize(width, height);
  });
  const modal = () => Boolean(document.querySelector("[data-recovery-dialog]"));
  const draw = () => {
    const active = game.scene.getScenes(true).at(-1) as (Phaser.Scene & Partial<ReadableScene>) | undefined;
    const name = active?.scene.key ?? "";
    const available = !!active?.playReadout && active.sys.isActive() && !modal();
    const want = available && useKeys;
    show.hidden = !available || want || !(suggested || name === "ChapterPauseMenu");
    const changed = current !== name || enabled !== want;
    if (changed) {
      trail.clear();
      readerScene?.events.off("almanac-word-landed", landed);
      if (want) active.events.on("almanac-word-landed", landed);
      readerScene?.events.off("almanac-read-again", readout.replay);
      if (mode === "story" || current === "WinterMountainScene") readerScene?.events.emit("almanac-story-view", false);
      readerScene = want ? active : undefined;
      readerScene?.events.on("almanac-read-again", readout.replay);
      current = name;
      enabled = want;
      state.reset();
      active?.events.emit("almanac-screen-keys", enabled);
      readout.panel.hidden = strip.hidden = !enabled;
      document.body.classList.toggle("with-keys", enabled);
    }
    if (!enabled || !active?.playReadout) {
      if (changed) {
        delete document.body.dataset.reader;
        delete area.dataset.painting;
        document.body.classList.remove("still-page");
      }
      return;
    }
    const next = active.playReadout();
    if (changed || next.presentation !== "browse" || data.back === "Release" ||
        next.status !== data.status || next.speaker !== data.speaker) showBrowseKeys = false;
    const nextMode = touchLayout(next, !changed && mode === "story", showBrowseKeys);
    const restorePlace = !changed && nextMode !== mode && next.presentation === "browse"
      && next.status === data.status && next.speaker === data.speaker && next.caption === data.caption
      ? readout.bookmark() : undefined;
    if (changed || nextMode !== mode) {
      trail.clear();
      // The last row reuses Enter and Escape. Do not leave focus on a
      // repurposed reading button that could consume the next typed space.
      if (strip.contains(document.activeElement) || readout.panel.contains(document.activeElement)) {
        (document.activeElement as HTMLElement).blur();
      }
      mode = nextMode;
      // Winter has no usable satchel. Its candles and battle meters are
      // already beside the words, so let the snow reach the page edge.
      active.events.emit("almanac-story-view", mode === "story" || name === "WinterMountainScene");
      state.reset();
      if (mode === "keys") delete document.body.dataset.reader;
      else document.body.dataset.reader = mode;
      area.dataset.painting = name;
      document.body.classList.toggle("still-page", reducedMotion(active) || reducedFlashes(active));
    }
    if (mode === "story" && next.words?.length) next.words = [];
    // OPEN gives way to 'crash', and the duel ends on a capital run.
    // Return to ordinary typing without toggling Caps mid-command.
    const counterEnded = (name === "GreatBattleScene" || name === "SunkenBellScene") && data.words?.some(w => w.matchCase)
      && !next.words?.some(w => w.matchCase);
    if (counterEnded) state.reset();
    data = next;
    strip.classList.toggle("hyphen-boundary", Boolean(data.timing?.boundary));
    strip.classList.toggle("hyphen-ready", Boolean(data.timing?.boundary && data.timing.ready));
    if (strip.inert !== !!data.automatic) strip.inert = !!data.automatic;
    renderKeys();
    readout.update(name, data, state, mode);
    restorePlace?.();
  };
  const resize = () => { trail.clear(); suggested = suggestScreenKeys(); useKeys = screenKeysChosen(); draw(); };
  show.hidden = readout.panel.hidden = strip.hidden = true;
  document.body.append(readout.panel, strip, show);
  observer.observe(area);
  window.addEventListener("resize", resize);
  window.addEventListener("almanac-keyboard", resize);
  window.addEventListener("blur", reset);
  window.addEventListener("blur", trail.clear);
  game.events.on("poststep", draw);
  game.events.once("destroy", () => {
    observer.disconnect();
    window.removeEventListener("resize", resize);
    window.removeEventListener("almanac-keyboard", resize);
    window.removeEventListener("blur", reset);
    window.removeEventListener("blur", trail.clear);
    readerScene?.events.off("almanac-word-landed", landed);
    trail.clear();
    game.events.off("poststep", draw);
    readerScene?.events.off("almanac-read-again", readout.replay);
    delete document.body.dataset.reader;
    delete area.dataset.painting;
    document.body.classList.remove("with-keys", "still-page");
    readout.destroy(); readout.panel.remove(); strip.remove(); show.remove();
  });
}
