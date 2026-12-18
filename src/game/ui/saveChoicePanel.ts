import { saveChoiceFocus, saveChoicePresentation, saveJourneySummary } from "../saveChoice";
import type { SaveConflict, SaveSource } from "../saveState";

/** Neither copy starts selected. Taps and arrow keys only preview a choice.
 * Continue is a separate, explicit action, even on a narrow touch screen. */
export function showSaveChoicePanel(conflict: SaveConflict, confirm: (choice: SaveSource) => void, error?: string) {
  const copy = saveChoicePresentation(conflict);
  const dialog = document.createElement("dialog");
  dialog.className = "save-choice";
  dialog.dataset.recoveryDialog = "";
  const heading = document.createElement("h1");
  heading.textContent = "Which journey should continue?";
  dialog.setAttribute("aria-label", heading.textContent);
  heading.tabIndex = -1;
  heading.autofocus = true;
  const explanation = document.createElement("p");
  explanation.textContent = copy.explanation;
  const cards = document.createElement("div");
  const confirmButton = document.createElement("button");
  confirmButton.disabled = true;
  confirmButton.textContent = "Continue";
  const status = document.createElement("p");
  status.setAttribute("role", "status");
  status.textContent = error ?? "Tap a journey or use the arrow keys.";
  dialog.append(heading, explanation, cards, status, confirmButton);
  let selected: SaveSource | null = null, busy = false;
  const options = new Map<SaveSource, HTMLButtonElement>();
  function choose(source: SaveSource) {
    if (busy) return;
    selected = source;
    for (const [id, card] of options) card.setAttribute("aria-pressed", String(id === selected));
    confirmButton.disabled = false;
    confirmButton.textContent = copy.actions[source];
    status.textContent = "Confirm below or press Enter.";
    options.get(source)?.scrollIntoView({ block: "nearest" });
  }
  for (const source of ["local", "cloud"] as const) {
    const card = document.createElement("button");
    const state = conflict[source];
    const time = new Date(state.updatedAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
    const label = document.createElement("strong");
    label.textContent = copy.labels[source];
    const summary = document.createElement("span");
    summary.textContent = saveJourneySummary(state, source === "local" ? conflict.cloud : conflict.local);
    const stamp = document.createElement("time");
    stamp.textContent = time;
    card.append(label, summary, stamp);
    card.setAttribute("aria-pressed", "false");
    card.onclick = () => choose(source);
    options.set(source, card);
    cards.append(card);
  }
  const submit = () => { if (!busy && selected) confirm(selected); };
  confirmButton.onclick = submit;
  const handleKey = (event: KeyboardEvent) => {
    event.stopImmediatePropagation();
    if (event.ctrlKey || event.altKey || event.metaKey || event.key === "Tab") return;
    if (event.repeat || busy) { event.preventDefault(); return; }
    const choice = saveChoiceFocus(event.key, selected);
    if (event.key === "Enter") {
      event.preventDefault();
      const focused = [...options].find(([, button]) => button === document.activeElement)?.[0];
      if (focused && focused !== selected) choose(focused);
      else submit();
    } else if (choice && (event.key.startsWith("Arrow") || /^[cl]$/i.test(event.key))) {
      event.preventDefault();
      options.get(choice)?.focus();
      choose(choice);
    }
  };
  dialog.addEventListener("cancel", e => e.preventDefault());
  window.addEventListener("keydown", handleKey, true);
  document.body.append(dialog);
  dialog.showModal();
  return {
    destroy() { window.removeEventListener("keydown", handleKey, true); dialog.close(); dialog.remove(); },
    message(text: string, waiting: boolean) {
      busy = waiting;
      status.textContent = text;
      for (const card of options.values()) card.disabled = waiting;
      confirmButton.disabled = waiting || !selected;
    },
  };
}
