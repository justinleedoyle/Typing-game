import { readFileSync } from "node:fs";
import ts from "typescript";
import { renderInteraction, type Interaction } from "../src/audio/interactionSamples";
import { assert, assertEqual, suite } from "./_assert";

await suite("Interaction samples: short, distinct gestures settle quietly at common output rates", () => {
  const kinds: Interaction[] = [
    "key", "space", "erase", "catch", "word", "arch", "page", "open", "close", "shelf", "step", "trill",
  ];
  for (const rate of [44100, 48000, 96000]) {
    const clips: Float32Array[] = [];
    for (const kind of kinds) {
      const clip = renderInteraction(kind, rate);
      const peak = clip.reduce((result, sample) => Math.max(result, Math.abs(sample)), 0);
      assert(clip.length < rate && peak > .01 && peak < .35, kind + " leaves room for the score and overlapping keys");
      assertEqual([clip[0], clip.at(-1)], [0, 0], kind + " starts and ends at zero");
      assert(!clips.some(other => other.length === clip.length && other.every((v, i) => v === clip[i])),
        kind + " has its own gesture");
      clips.push(clip);
    }
  }
});

// Run the actual playback code against a controllable Web Audio clock,
// without installing browser globals for the rest of the test process.
function playback() {
  const file = new URL("../src/audio/interactions.ts", import.meta.url);
  const source = ts.createSourceFile(file.pathname, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true);
  const body = source.statements.filter(statement => !ts.isImportDeclaration(statement))
    .map(statement => statement.getText(source).replace(/^export\s+/, "")).join("\n");
  const code = ts.transpileModule(body, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const page = { hidden: false, muted: false };
  const master = {};
  const starts: any[] = [], renders: string[] = [];
  const context = {
    currentTime: 1, state: "running", sampleRate: 48000,
    createBuffer: (_channels: number, length: number) => ({ length, getChannelData: () => new Float32Array(length) }),
    createBufferSource: () => ({
      playbackRate: { value: 1 }, stopped: 0, disconnected: false, onended: () => {},
      connect(output: object) { assert(output === master, "the sound never bypasses player volume"); },
      start() { starts.push(this); },
      stop() { this.stopped++; this.onended(); },
      disconnect() { this.disconnected = true; },
    }),
  };
  const api = new Function("document", "getAudioContext", "getMasterGain", "audioMuted", "renderInteraction",
    code + "; return {playClack, playChime, playClaim, playInteraction, playBrassTrill, stopInteractions};")(
    page, () => context, () => master, () => page.muted,
    (kind: Interaction, rate: number) => { renders.push(kind); return renderInteraction(kind, rate); });
  return { page, context, starts, renders, ...api };
}

await suite("Interaction audio: a shared chord for simultaneous wins, a distinct sound for every physical contact", () => {
  const f = playback();
  f.playClack("a"); f.playClack("b"); f.playClack(" "); f.playClack("Backspace"); f.playClaim();
  f.playChime(); f.playChime(); f.playInteraction("page"); f.playBrassTrill();
  assertEqual(f.renders, ["key", "space", "erase", "catch", "word", "page", "trill"], "one render per material");
  assertEqual(f.starts.length, 8, "the only merged sound is a duplicate success in the same frame");
  assert(f.starts[0].buffer === f.starts[1].buffer && f.starts[0].playbackRate.value !== f.starts[1].playbackRate.value,
    "successive keys vary slightly while reusing the same memory");
  f.context.currentTime += .09; f.playChime();
  assertEqual(f.starts.length, 9, "the next real word has its own answer");
  f.starts[0].onended();
  f.stopInteractions(); f.stopInteractions();
  assert(f.starts.every((source: any, i: number) => source.disconnected && source.stopped === (i === 0 ? 0 : 1)),
    "a pause releases every live tail once and leaves retired sounds alone");
  f.page.hidden = true; f.playClack("e"); f.page.hidden = false;
  f.context.state = "suspended"; f.playChime(); f.context.state = "running";
  f.page.muted = true; f.playInteraction("arch"); f.page.muted = false;
  assertEqual(f.starts.length, 9, "hidden, suspended and muted actions never wait to sound later");
  f.playChime();
  assertEqual(f.starts.length, 10, "a fresh response is immediate after a pause");
});
