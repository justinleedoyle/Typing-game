import { assert, assertEqual, suite } from "./_assert.ts";
import {
  CONSOLE_BAND_H,
  REALM_STAGES,
  SAFE_ZONES,
  STAGE_BOTTOM_Y,
  STAGE_HEIGHT,
  clampWordPosition,
  resolveNonOverlappingWords,
} from "../src/game/stageLayout.ts";

await suite("stageLayout — constants & backdrop bleed", () => {
  assertEqual(CONSOLE_BAND_H, 148, "console band height");
  assertEqual(STAGE_BOTTOM_Y, STAGE_HEIGHT - 148, "stage bottom Y");
  assert(SAFE_ZONES.playfieldTopY > SAFE_ZONES.narrationMaxY, "playfield clears narration");
  assert(SAFE_ZONES.playfieldBottomY < STAGE_BOTTOM_Y, "playfield clears console rail");
  assert(SAFE_ZONES.modalDepth > SAFE_ZONES.consoleDepth, "modals above console");
  assert(SAFE_ZONES.consoleDepth > SAFE_ZONES.narrationDepth, "console above narration");

  const bleedH = Math.round(STAGE_HEIGHT * 1.03);
  for (const [id, spec] of Object.entries(REALM_STAGES)) {
    assert(bleedH - spec.backdropOffsetY >= STAGE_BOTTOM_Y + 30, `${id} has bottom bleed`);
    assert(spec.groundY >= SAFE_ZONES.playfieldTopY && spec.groundY < STAGE_BOTTOM_Y, `${id} groundY visible`);
  }
});

await suite("stageLayout — clampWordPosition", () => {
  const top = clampWordPosition(960, 40, 90, 26);
  assert(top.y >= SAFE_ZONES.wordMinY, "clamped below narration band");

  const bottom = clampWordPosition(960, 1060, 90, 26);
  assert(bottom.y <= STAGE_BOTTOM_Y - 42, "clamped above console rail");

  const left = clampWordPosition(-20, 500, 100, 26);
  assert(left.x >= SAFE_ZONES.wordMinX, "clamped inside left edge");

  const right = clampWordPosition(1950, 500, 100, 26);
  assert(right.x <= SAFE_ZONES.wordMaxX, "clamped inside right edge");
});

await suite("stageLayout — resolveNonOverlappingWords", () => {
  const separated = resolveNonOverlappingWords([
    { x: 960, y: 500, w: 200, h: 48 },
    { x: 960, y: 510, w: 200, h: 48 },
  ]);
  assert(Math.abs(separated[1]!.y - separated[0]!.y) >= 60, "stacked words pushed apart");

  const horizontal = resolveNonOverlappingWords([
    { x: 400, y: 500, w: 180, h: 48 },
    { x: 900, y: 500, w: 180, h: 48 },
  ]);
  assertEqual(horizontal[0]!.y, 500, "far left unchanged");
  assertEqual(horizontal[1]!.y, 500, "far right unchanged");
});
