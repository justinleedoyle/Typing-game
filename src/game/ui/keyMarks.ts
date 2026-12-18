/** Some system fonts draw these symbols at half the letter height. Keep
 * the same strokes on each key, in the field guide and in the lessons. */
const marks: Record<string, [string, string]> = {
  "⇧": ["Shift", "M12 3 2.5 13h5.3v8h8.4v-8h5.3Z"],
  "⇪": ["Caps Lock", "M12 2 2.5 11h5.3v5h8.4v-5h5.3Z M7.8 20.5h8.4"],
  "⌫": ["Backspace", "M8 5h14v14H8l-6-7Z M11 9l6 6m0-6-6 6"],
  "␣": ["Space", "M3 11v6h18v-6"],
};

export function setKeyText(node: HTMLElement, text = ""): void {
  if (node.textContent === text) return;
  if (!/[⇧⇪⌫␣]/.test(text)) {
    node.textContent = text;
    return;
  }
  const svg = "http://www.w3.org/2000/svg";
  const parts = text.split(/([⇧⇪⌫␣])/).map(part => {
    if (!Object.hasOwn(marks, part)) return part;
    const [name, path] = marks[part];
    const mark = document.createElement("span");
    mark.className = "key-mark";
    mark.setAttribute("role", "img");
    mark.setAttribute("aria-label", name);
    mark.textContent = part;
    const shape = document.createElementNS(svg, "svg");
    shape.setAttribute("viewBox", "0 0 24 24");
    shape.setAttribute("aria-hidden", "true");
    const line = document.createElementNS(svg, "path");
    line.setAttribute("d", path);
    shape.append(line);
    mark.append(shape);
    return mark;
  });
  node.replaceChildren(...parts);
}
