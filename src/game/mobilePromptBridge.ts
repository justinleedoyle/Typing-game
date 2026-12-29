// Lightweight DOM bridge so portrait mobile players see crisp, full-size
// narration and the active typing target above the bottom keyboard dock.
// Safely no-ops in Node tests or whenever the DOM elements are absent.

function syncPortraitHudVisibility(): void {
  if (typeof document === "undefined" || typeof document.getElementById !== "function") return;
  const hudEl = document.getElementById("mobile-portrait-hud");
  if (!hudEl) return;
  const lineText = (document.getElementById("mobile-portrait-line")?.textContent ?? "").trim();
  const wordText = (document.getElementById("mobile-portrait-word")?.textContent ?? "").trim();
  hudEl.classList.toggle("has-content", lineText.length > 0 || wordText.length > 0);
}

export function setMobileNarration(speaker: string | null, text: string): void {
  if (typeof document === "undefined" || typeof document.getElementById !== "function") return;
  const speakerEl = document.getElementById("mobile-portrait-speaker");
  const lineEl = document.getElementById("mobile-portrait-line");
  if (!speakerEl || !lineEl) return;
  const trimmed = text.trim();
  if (!trimmed) {
    speakerEl.textContent = "";
    speakerEl.style.display = "none";
    lineEl.textContent = "";
    syncPortraitHudVisibility();
    return;
  }
  const speakerName = speaker?.trim() ?? "";
  speakerEl.textContent = speakerName;
  speakerEl.style.display = speakerName ? "inline-block" : "none";
  lineEl.textContent = trimmed;
  syncPortraitHudVisibility();
}

export function setMobileActiveWord(
  typed: string,
  remaining: string,
  hintWords: readonly string[] = [],
): void {
  if (typeof document === "undefined" || typeof document.getElementById !== "function") return;
  const wordEl = document.getElementById("mobile-portrait-word");
  if (!wordEl) return;
  wordEl.textContent = "";
  if (typed.length > 0 || remaining.length > 0) {
    if (typed.length > 0) {
      const tSpan = document.createElement("span");
      tSpan.className = "mob-word-typed";
      tSpan.textContent = typed;
      wordEl.appendChild(tSpan);
    }
    if (remaining.length > 0) {
      const rSpan = document.createElement("span");
      rSpan.className = "mob-word-rem";
      rSpan.textContent = remaining;
      wordEl.appendChild(rSpan);
    }
    syncPortraitHudVisibility();
    return;
  }
  if (hintWords.length > 0) {
    const hints = hintWords
      .map((w) => w.trim())
      .filter(Boolean)
      .slice(0, 3);
    hints.forEach((word, i) => {
      if (i > 0) {
        const sep = document.createElement("span");
        sep.className = "mob-word-sep";
        sep.textContent = " · ";
        wordEl.appendChild(sep);
      }
      const hSpan = document.createElement("span");
      hSpan.className = "mob-word-hint";
      hSpan.textContent = word;
      wordEl.appendChild(hSpan);
    });
  }
  syncPortraitHudVisibility();
}

export function clearMobilePrompt(): void {
  setMobileNarration(null, "");
  setMobileActiveWord("", "", []);
}
