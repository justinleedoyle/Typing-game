import { playChime, playClack } from "../../audio/interactions";
import { chooseScreenKeys, screenKeysChosen } from "../../mobileInput";
import { titleAction } from "../titleResume";
import type { SaveState } from "../saveState";
import { showRecoveryDialog, type RecoveryDialog } from "./recoveryDialog";
import { desktopBridge } from "../desktopBridge";
import { setKeyText } from "./keyMarks";
import "./titlePage.css";

function part<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = "") {
  const element = document.createElement(tag);
  element.className = cls;
  if (text) element.textContent = text;
  return element;
}
function button(cls: string, label: string, select: () => void, shortcut?: string) {
  const control = part("button", cls, label);
  control.type = "button";
  control.addEventListener("click", select);
  if (shortcut) {
    control.setAttribute("aria-keyshortcuts", shortcut);
    control.append(part("kbd", "", shortcut));
  }
  return control;
}

/** A five-letter rehearsal that cannot touch progress, stats or combat. */
function guide(close: () => void): RecoveryDialog {
  const content = part("div", "field-guide");
  const hint = part("p", "try-hint", "Try typing light to kindle the lamp.");
  hint.setAttribute("role", "status");
  const sample = part("div", "practice");
  const lamp = part("i", "lamp");
  lamp.setAttribute("aria-hidden", "true");
  const letters = part("div", "sample-word");
  const complete = part("b", "");
  const remaining = part("span", "", "light");
  letters.append(complete, remaining);
  sample.append(lamp, letters);
  let progress = 0;
  const press = (k: string) => {
    if (k === "Backspace") {
      if (progress === 0) return;
      playClack(k);
      progress--;
    } else {
      if (progress === 5) return;
      playClack(k);
      if ("light"[progress] !== k.toLowerCase()) {
        hint.textContent = "That key can wait. Try " + "light"[progress] + " next.";
        return;
      }
      progress++;
      if (progress === 5) playChime();
    }
    complete.textContent = "light".slice(0, progress);
    remaining.textContent = "light".slice(progress);
    sample.classList.toggle("kindled", progress === 5);
    hint.textContent = progress === 5 ? "The lamp is lit. That’s how a word changes the world." : "Type light to kindle the lamp.";
  };
  const keys = part("div", "sample-keys");
  for (const key of "light") keys.append(button("", key, () => press(key)));
  content.append(sample, hint, keys);
  for (const [lead, description] of [
    ["Choose a path", "Type one highlighted word or phrase, including spaces and marks. The last letter makes the choice."],
    ["Read at your pace", "Tap Continue or press Enter or Space. Read again (R) repeats a line. Keys return when it’s time to type."],
    ["Use the keys", "⇧ makes one capital. ⇪ keeps capitals on until you tap it again. ␣ means Space."],
    ["Change your mind", "⌫ undoes a letter. Release or Esc clears the word. With no word started, Pause or Esc opens the menu."],
    ["Meet the pack", "Type one wolf’s word at a time. Heart shows your accuracy. Correct letters fill Soul for optional spells."],
    ["Keep your place", "This browser remembers checkpoints. Use Save & return before leaving. Move a journey copies your save to another browser or site."],
  ]) {
    const row = part("p", "guide-line");
    const copy = document.createElement("span");
    setKeyText(copy, description);
    row.append(part("strong", "", lead + ". "), copy);
    content.append(row);
  }
  const listen = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
    if (event.key === "Backspace" || /^[a-z]$/i.test(event.key)) {
      event.preventDefault();
      event.stopImmediatePropagation();
      press(event.key);
    }
  };
  window.addEventListener("keydown", listen, true);
  const dialog = showRecoveryDialog({
    title: "How to play", message: "Practice here without changing your journey.",
    content, actions: [{ label: screenKeysChosen() ? "Back to the title" : "Back to the title · Esc", shortcut: "Escape", onSelect: close }],
  });
  const body = content.parentElement!;
  const more = part("div", "guide-more", "Scroll for more ↓");
  body.after(more);
  const refresh = () => {
    const distance = body.scrollHeight - body.clientHeight;
    more.hidden = distance <= 4;
    more.style.visibility = distance > body.scrollTop + 4 ? "visible" : "hidden";
  };
  const size = new ResizeObserver(refresh);
  size.observe(body);
  size.observe(content);
  body.addEventListener("scroll", refresh, { passive: true });
  refresh();
  return { ...dialog, destroy() {
    window.removeEventListener("keydown", listen, true);
    size.disconnect();
    body.removeEventListener("scroll", refresh);
    dialog.destroy();
  } };
}

export function showTitlePage(options: { play(): void; transfer?: () => void; cloud?: () => void; }) {
  const root = part("main", "title-page");
  const mast = part("div", "book-heading");
  const heading = part("h1", "book-name");
  heading.append(part("span", "book-top", "The Portalwright’s"), part("span", "book-main", "Almanac"));
  const ornament = part("div", "book-rule");
  ornament.setAttribute("aria-hidden", "true");
  ornament.append(part("span", ""), part("i", ""), part("span", ""));
  mast.append(ornament, heading, part("p", "book-kind", "A typing adventure"));
  const controls = part("nav", "book-actions");
  controls.setAttribute("aria-label", "Journey");
  let help: RecoveryDialog | undefined;
  const displayHelp = () => {
    if (help) return;
    help = guide(() => { help?.destroy(); help = undefined; });
  };
  const status = part("p", "book-status", "Finding your place…");
  status.setAttribute("role", "status");
  const play = button("start-book", "", options.play);
  play.setAttribute("aria-keyshortcuts", "Enter Space");
  const name = part("span", "", "Play");
  play.append(name, part("kbd", "", "Enter"));
  const other = part("div", "book-secondary");
  other.append(button("guide-link", "How to play", displayHelp, "H"));
  if (options.transfer) other.append(button("transfer-link", "Move a journey", options.transfer, "T"));
  controls.append(status, play, other);
  const tools = part("div", "book-tools");
  const keys = button("key-switch", "", () => {
    chooseScreenKeys(!screenKeysChosen());
    renderTools();
  });
  const full = button("full-switch", "", () => {
    const pending = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
    void pending.catch(() => { status.textContent = "Full screen is unavailable in this browser."; });
  });
  function renderTools() {
    keys.textContent = (window.innerWidth < 420 ? "Keys " : "On-screen keys ") + (screenKeysChosen() ? "on" : "off");
    keys.setAttribute("aria-pressed", String(screenKeysChosen()));
    full.textContent = document.fullscreenElement ? "Exit full screen" : "Full screen";
  }
  if (!desktopBridge()) {
    tools.append(keys);
    if (options.cloud) tools.append(button("cloud-link", "Cloud saves", options.cloud));
    if (document.fullscreenEnabled) tools.append(full);
    renderTools();
    window.addEventListener("resize", renderTools);
    document.addEventListener("fullscreenchange", renderTools);
  }
  root.append(mast, controls, tools);
  document.body.append(root);
  return {
    displayHelp,
    ready(state: Readonly<SaveState>) {
      const action = titleAction(state);
      name.textContent = action.action;
      status.textContent = action.detail;
      root.classList.toggle("still", state.reducedMotion);
    },
    message(text: string) { status.textContent = text; },
    pending() { root.inert = true; status.textContent = "Opening the book…"; },
    leave() { root.inert = true; root.classList.add("depart"); },
    destroy() {
      help?.destroy();
      window.removeEventListener("resize", renderTools);
      document.removeEventListener("fullscreenchange", renderTools);
      root.remove();
    },
  };
}
