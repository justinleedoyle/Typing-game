import type Phaser from "phaser";

/** Only during an untimed word's existing 320 ms fade. The two rectangles
 * include the safe area, canvas letterboxing and a side-by-side keyboard.
 * This is cosmetic and never owns input or waits for the flight to end. */
export function makeInkTrail(panel: HTMLElement, game: Phaser.Game) {
  const sparks = new Set<HTMLElement>();
  function clear() {
    for (const spark of sparks) spark.remove();
    sparks.clear();
  }

  function play(x: number, y: number) {
    clear();
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const choices = panel.querySelectorAll<HTMLElement>(".inscriptions > .inscription");
    const word = choices.length === 1 ? choices[0] :
      Array.from(choices).find(choice => choice.querySelector(".struck"));
    if (!word?.animate) return;
    const from = word.getBoundingClientRect();
    const canvas = game.canvas.getBoundingClientRect();
    if (!from.width || !canvas.width || !canvas.height) return;
    const dx = canvas.left + canvas.width * x / game.scale.width - (from.left + from.width / 2);
    const dy = canvas.top + canvas.height * y / game.scale.height - from.top;
    const distance = Math.hypot(dx, dy);
    if (!Number.isFinite(distance) || distance < 20) return;
    const bend = Math.min(32, distance * .09);
    const arc = (t: number, scale: number) => {
      const drift = bend * Math.sin(Math.PI * t) / distance;
      return `translate(${dx * t - dy * drift}px,${dy * t + dx * drift}px) scale(${scale})`;
    };
    // Each mote travels the same arc. No line drawn over the text, no
    // extra wording, and no document reflow while the next page arrives.
    for (let i = 0; i < 3; i++) {
      const spark = document.createElement("i");
      spark.className = "ink-spark";
      spark.setAttribute("aria-hidden", "true");
      spark.style.left = (from.left + from.width / 2) + "px";
      spark.style.top = from.top + "px";
      document.body.append(spark);
      sparks.add(spark);
      const size = 1 - i * .23;
      const flight = spark.animate([
        { transform: arc(0, .45), opacity: 0 },
        { transform: arc(.09, size), opacity: .94, offset: .12 },
        { transform: arc(.54, size), opacity: .78, offset: .48 },
        { transform: arc(.95, size), opacity: .88, offset: .78 },
        { transform: arc(1, size * 1.8), opacity: 0 },
      ], { duration: 265, delay: i * 23, fill: "both" });
      flight.onfinish = flight.oncancel = () => {
        sparks.delete(spark);
        spark.remove();
      };
    }
  }
  return { play, clear };
}
