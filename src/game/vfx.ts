// Visual effects shared across scenes, backed by 6 tiny procedural soft canvas
// textures (`pt-glow`, `pt-snow`, `pt-spark`, `pt-ink`, `pt-bubble`, `pt-mist`)
// rendered via Phaser GPU ParticleEmitters so bursts and weather stay silky at
// 60 fps while honoring Accessibility Reduced Motion.

import type Phaser from "phaser";
import { getActiveAccessibility } from "./accessibility";

// Matches Phaser.BlendModes.ADD without pulling Phaser into Node unit tests.
const BLEND_MODE_ADD = 1;

export type ParticleTextureKey =
  | "pt-glow"
  | "pt-snow"
  | "pt-spark"
  | "pt-ink"
  | "pt-bubble"
  | "pt-mist";

function makeRadialCanvas(
  size: number,
  stops: Array<[number, string]>,
): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d")!;
  const half = size / 2;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  for (const [offset, color] of stops) {
    grad.addColorStop(offset, color);
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return c;
}

/** Generate the 6 tiny soft procedural particle textures once per game. */
export function ensureParticleTextures(scene: Phaser.Scene): void {
  const addTex = (key: ParticleTextureKey, canvas: HTMLCanvasElement): void => {
    if (!scene.textures.exists(key)) {
      scene.textures.addCanvas(key, canvas);
    }
  };
  addTex(
    "pt-glow",
    makeRadialCanvas(32, [
      [0, "rgba(255,255,255,1)"],
      [0.35, "rgba(255,255,255,0.65)"],
      [1, "rgba(255,255,255,0)"],
    ]),
  );
  addTex(
    "pt-snow",
    makeRadialCanvas(24, [
      [0, "rgba(245,250,255,0.95)"],
      [0.55, "rgba(230,242,255,0.55)"],
      [1, "rgba(230,242,255,0)"],
    ]),
  );
  addTex(
    "pt-spark",
    makeRadialCanvas(24, [
      [0, "rgba(255,250,220,1)"],
      [0.3, "rgba(255,190,90,0.85)"],
      [1, "rgba(255,120,30,0)"],
    ]),
  );
  addTex(
    "pt-ink",
    makeRadialCanvas(24, [
      [0, "rgba(220,210,195,0.85)"],
      [0.5, "rgba(180,165,145,0.45)"],
      [1, "rgba(160,145,125,0)"],
    ]),
  );
  if (!scene.textures.exists("pt-bubble")) {
    const c = document.createElement("canvas");
    c.width = 24;
    c.height = 24;
    const ctx = c.getContext("2d")!;
    ctx.strokeStyle = "rgba(215,245,255,0.85)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(12, 12, 9, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = "rgba(255,255,255,0.65)";
    ctx.beginPath();
    ctx.arc(8.5, 8.5, 2.2, 0, Math.PI * 2);
    ctx.fill();
    scene.textures.addCanvas("pt-bubble", c);
  }
  addTex(
    "pt-mist",
    makeRadialCanvas(64, [
      [0, "rgba(255,255,255,0.45)"],
      [0.55, "rgba(240,246,245,0.18)"],
      [1, "rgba(240,246,245,0)"],
    ]),
  );
}

export interface WordCompleteBurstOptions {
  /** Hex color for the particles. Defaults to brass. */
  color?: number;
  /** Number of particles. Default 12. */
  count?: number;
  /** Distance / speed scale (px). Default 35. */
  radius?: number;
  /** Lifetime (ms). Default 380. */
  duration?: number;
  /** Per-particle scale seed (px-equivalent radius). Default 3. */
  dotRadius?: number;
}

export function playWordCompleteBurst(
  scene: Phaser.Scene,
  x: number,
  y: number,
  opts: WordCompleteBurstOptions = {},
): void {
  ensureParticleTextures(scene);
  const reduced = getActiveAccessibility().reducedMotion;
  const color = opts.color ?? 0xc9a14a;
  const count = reduced ? Math.min(4, opts.count ?? 12) : (opts.count ?? 12);
  const radius = opts.radius ?? 35;
  const duration = opts.duration ?? 380;
  const dotRadius = opts.dotRadius ?? 3;
  const speed = Math.max(45, (radius / Math.max(0.18, duration / 1000)) * 1.15);

  const emitter = scene.add.particles(x, y, "pt-glow", {
    speed: { min: speed * 0.45, max: speed * 1.25 },
    angle: { min: 0, max: 360 },
    scale: { start: Math.max(0.26, dotRadius / 6.5), end: 0 },
    alpha: { start: 0.95, end: 0 },
    lifespan: { min: duration * 0.65, max: duration * 1.1 },
    tint: color,
    blendMode: BLEND_MODE_ADD,
    emitting: false,
  });
  emitter.setDepth(50);
  emitter.explode(count);
  scene.time.delayedCall(duration + 180, () => {
    if (emitter.scene) emitter.destroy();
  });
}

/** GPU shatter burst for enemy defeats. */
export function playEnemyShatter(
  scene: Phaser.Scene,
  x: number,
  y: number,
  color: number = 0xc9a14a,
): void {
  ensureParticleTextures(scene);
  const reduced = getActiveAccessibility().reducedMotion;
  const emitter = scene.add.particles(x, y, "pt-spark", {
    speed: { min: 70, max: reduced ? 120 : 250 },
    angle: { min: 0, max: 360 },
    gravityY: 160,
    scale: { start: 0.65, end: 0.05 },
    alpha: { start: 0.95, end: 0 },
    lifespan: { min: 320, max: 620 },
    tint: color,
    blendMode: BLEND_MODE_ADD,
    emitting: false,
  });
  emitter.setDepth(55);
  emitter.explode(reduced ? 6 : 18);
  scene.time.delayedCall(720, () => {
    if (emitter.scene) emitter.destroy();
  });
}

/** Glowing ink/spark projectile arc from Wren toward a completed target. */
export function playProjectileArc(
  scene: Phaser.Scene,
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  color: number = 0xf5d484,
  opts: { onImpact?: () => void; trail?: boolean } = {},
): void {
  if (getActiveAccessibility().reducedMotion) {
    opts.onImpact?.();
    return;
  }
  ensureParticleTextures(scene);
  const orb = scene.add
    .image(fromX, fromY, "pt-glow")
    .setTint(color)
    .setBlendMode(BLEND_MODE_ADD)
    .setScale(0.95)
    .setDepth(62);
  const midX = (fromX + toX) / 2;
  const midY = Math.min(fromY, toY) - 64;
  const state = { t: 0 };
  const trailPoints = opts.trail === false ? [] : [0.2, 0.4, 0.6, 0.8];
  let nextTrailIdx = 0;
  scene.tweens.add({
    targets: state,
    t: 1,
    duration: 210,
    ease: "Cubic.easeOut",
    onUpdate: () => {
      if (!orb.scene) return;
      const t = state.t;
      const inv = 1 - t;
      const x = inv * inv * fromX + 2 * inv * t * midX + t * t * toX;
      const y = inv * inv * fromY + 2 * inv * t * midY + t * t * toY;
      orb.setPosition(x, y);
      orb.setScale(0.95 - t * 0.4);
      if (nextTrailIdx < trailPoints.length && t >= trailPoints[nextTrailIdx]!) {
        nextTrailIdx += 1;
        const spark = scene.add
          .image(x, y, "pt-glow")
          .setTint(color)
          .setBlendMode(BLEND_MODE_ADD)
          .setScale(0.42)
          .setAlpha(0.75)
          .setDepth(61);
        scene.tweens.add({
          targets: spark,
          alpha: 0,
          scale: 0.08,
          duration: 150,
          ease: "Sine.easeOut",
          onComplete: () => {
            if (spark.scene) spark.destroy();
          },
        });
      }
    },
    onComplete: () => {
      if (orb.scene) orb.destroy();
      playWordCompleteBurst(scene, toX, toY, { color, count: 6, radius: 22, duration: 240 });
      opts.onImpact?.();
    },
  });
}

/** Multi-branch forked lightning strike (Winter Thunderclap). */
export function playForkedLightning(
  scene: Phaser.Scene,
  targetX: number,
  targetY: number,
  color: number = 0xbce6ff,
): void {
  const g = scene.add.graphics().setDepth(75).setBlendMode(BLEND_MODE_ADD);
  const drawBranch = (x0: number, y0: number, x1: number, y1: number, width: number, depth: number): void => {
    const segs = 6;
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = Math.hypot(dx, dy) || 1;
    const px = -dy / len;
    const py = dx / len;
    g.lineStyle(width, color, depth === 0 ? 0.95 : 0.72);
    g.beginPath();
    g.moveTo(x0, y0);
    for (let i = 1; i < segs; i++) {
      const t = i / segs;
      const jitter = (Math.random() - 0.5) * (depth === 0 ? 54 : 28);
      const nx = x0 + dx * t + px * jitter;
      const ny = y0 + dy * t + py * jitter;
      g.lineTo(nx, ny);
      if (depth === 0 && (i === 2 || i === 4) && Math.random() < 0.85) {
        drawBranch(nx, ny, nx + (Math.random() < 0.5 ? -85 : 85), ny + 95, 2, 1);
      }
    }
    g.lineTo(x1, y1);
    g.strokePath();
  };
  drawBranch(targetX + (Math.random() - 0.5) * 80, 0, targetX, targetY, 4.5, 0);
  playEnemyShatter(scene, targetX, targetY, color);
  scene.tweens.add({
    targets: g,
    alpha: 0,
    duration: 280,
    ease: "Cubic.easeOut",
    onComplete: () => g.destroy(),
  });
}

/** Crystalline radial shard burst (Winter Frost-Shatter). */
export function playFrostShatter(
  scene: Phaser.Scene,
  x: number,
  y: number,
  color: number = 0xa4dcff,
): void {
  const reduced = getActiveAccessibility().reducedMotion;
  const count = reduced ? 6 : 12;
  for (let i = 0; i < count; i++) {
    const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.35;
    const shard = scene.add.graphics().setPosition(x, y).setDepth(68);
    shard.fillStyle(color, 0.92);
    shard.fillTriangle(-4, -10, 4, -2, 0, 10);
    shard.setRotation(angle);
    const dist = 55 + Math.random() * 55;
    scene.tweens.add({
      targets: shard,
      x: x + Math.cos(angle) * dist,
      y: y + Math.sin(angle) * dist,
      rotation: angle + (Math.random() - 0.5) * 1.4,
      alpha: 0,
      scale: 0.45,
      duration: 420,
      ease: "Cubic.easeOut",
      onComplete: () => shard.destroy(),
    });
  }
}

const cameraPunchTweens = new WeakMap<object, Phaser.Tweens.Tween>();
const cameraPunchBases = new WeakMap<object, number>();

/** Brief 45ms impact hit-stop pulse for heavy boss/spell hits (skipped in Reduced Motion). */
export function playHitStop(scene: Phaser.Scene, ms = 45): void {
  if (getActiveAccessibility().reducedMotion) return;
  if (scene.tweens.timeScale < 0.5) return;
  scene.tweens.timeScale = 0.08;
  window.setTimeout(() => {
    if (scene.sys?.isActive()) {
      scene.tweens.timeScale = 1;
      scene.time.timeScale = 1;
    }
  }, ms);
}

/** Subtle camera zoom punch for boss phase breaks (skipped in Reduced Motion). */
export function playCameraPunch(
  scene: Phaser.Scene,
  zoom = 1.022,
  durationMs = 180,
): void {
  if (getActiveAccessibility().reducedMotion) return;
  const cam = scene.cameras.main;
  const prev = cameraPunchTweens.get(cam);
  const baseZoom = prev?.isPlaying() ? (cameraPunchBases.get(cam) ?? cam.zoom) : cam.zoom;
  prev?.stop();
  cameraPunchBases.set(cam, baseZoom);
  const tween = scene.tweens.add({
    targets: cam,
    zoom: baseZoom * zoom,
    duration: durationMs * 0.45,
    yoyo: true,
    ease: "Sine.easeOut",
    onComplete: () => {
      if (cameraPunchTweens.get(cam) === tween) {
        cameraPunchTweens.delete(cam);
        cameraPunchBases.delete(cam);
      }
      if (cam.scene) cam.setZoom(baseZoom);
    },
  });
  cameraPunchTweens.set(cam, tween);
}

/** Reduced-motion-safe camera shake wrapper. */
export function playCameraShake(
  scene: Phaser.Scene,
  durationMs = 140,
  intensity = 0.004,
): void {
  if (getActiveAccessibility().reducedMotion) return;
  scene.cameras?.main?.shake(durationMs, intensity);
}

/** Reduced-motion-safe camera flash wrapper. */
export function playCameraFlash(
  scene: Phaser.Scene,
  durationMs = 200,
  r = 255,
  g = 255,
  b = 255,
  force = false,
): void {
  if (getActiveAccessibility().reducedMotion) return;
  scene.cameras?.main?.flash(durationMs, r, g, b, force);
}

/** Subtle low-alpha atmospheric color-grading overlay wash per Act (1/2/3). */
export function applyActColorGrade(
  scene: Phaser.Scene,
  act: 1 | 2 | 3,
): Phaser.GameObjects.Rectangle {
  const specs: Record<1 | 2 | 3, { color: number; alpha: number }> = {
    1: { color: 0xffe4b8, alpha: 0.04 },
    2: { color: 0x5c7ca8, alpha: 0.055 },
    3: { color: 0xd98a52, alpha: 0.06 },
  };
  const { color, alpha } = specs[act];
  return scene.add
    .rectangle(
      scene.scale.width / 2,
      scene.scale.height / 2,
      scene.scale.width,
      scene.scale.height,
      color,
      alpha,
    )
    .setDepth(25)
    .setScrollFactor(0);
}

/** Crackling brass-colored arc between two points — the Alt-spell chain
 *  effect in the Clockwork Forge. */
export function playChainSpark(
  scene: Phaser.Scene,
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  color: number = 0xc9a14a,
): void {
  const segments = 6;
  const lifetime = 360;

  const arc = scene.add.graphics().setDepth(60);

  const draw = (): void => {
    arc.clear();
    arc.lineStyle(3, color, 1);
    const dx = toX - fromX;
    const dy = toY - fromY;
    const length = Math.hypot(dx, dy) || 1;
    const perpX = -dy / length;
    const perpY = dx / length;
    const points: Array<{ x: number; y: number }> = [{ x: fromX, y: fromY }];
    for (let i = 1; i < segments; i++) {
      const t = i / segments;
      const baseX = fromX + dx * t;
      const baseY = fromY + dy * t;
      const jitter = (Math.random() - 0.5) * 28;
      points.push({ x: baseX + perpX * jitter, y: baseY + perpY * jitter });
    }
    points.push({ x: toX, y: toY });
    arc.beginPath();
    arc.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) {
      arc.lineTo(points[i].x, points[i].y);
    }
    arc.strokePath();
  };

  draw();
  scene.time.delayedCall(lifetime / 3, draw);

  scene.tweens.add({
    targets: arc,
    alpha: 0,
    duration: lifetime,
    ease: "Cubic.easeOut",
    onComplete: () => arc.destroy(),
  });
}

/** Red damage vignette — four edge bands that pulse in and fade out fast. */
export function flashDamageVignette(
  scene: Phaser.Scene,
  color: number = 0xc23a2a,
): void {
  const w = scene.scale.width;
  const h = scene.scale.height;
  const band = 160;
  const edgeA = 0.55;

  const g = scene.add
    .graphics()
    .setDepth(900)
    .setScrollFactor(0)
    .setAlpha(0);

  g.fillGradientStyle(color, color, color, color, edgeA, edgeA, 0, 0);
  g.fillRect(0, 0, w, band);
  g.fillGradientStyle(color, color, color, color, 0, 0, edgeA, edgeA);
  g.fillRect(0, h - band, w, band);
  g.fillGradientStyle(color, color, color, color, edgeA, 0, edgeA, 0);
  g.fillRect(0, 0, band, h);
  g.fillGradientStyle(color, color, color, color, 0, edgeA, 0, edgeA);
  g.fillRect(w - band, 0, band, h);

  scene.tweens.add({
    targets: g,
    alpha: 1,
    duration: 90,
    ease: "Quad.easeOut",
    yoyo: true,
    hold: 60,
    onComplete: () => g.destroy(),
  });
}

/** Subtle puff of snow/dust kicked up behind footsteps while walking. */
export function playFootstepPuff(
  scene: Phaser.Scene,
  x: number,
  y: number,
  color: number = 0xdbeeff,
): void {
  if (getActiveAccessibility().reducedMotion) return;
  ensureParticleTextures(scene);
  const emitter = scene.add.particles(x, y, "pt-snow", {
    speedX: { min: -42, max: 42 },
    speedY: { min: -38, max: -8 },
    gravityY: 95,
    scale: { start: 0.48, end: 0.08 },
    alpha: { start: 0.65, end: 0 },
    lifespan: { min: 260, max: 440 },
    tint: color,
    emitting: false,
  });
  emitter.setDepth(24);
  emitter.explode(4);
  scene.time.delayedCall(520, () => {
    if (emitter.scene) emitter.destroy();
  });
}

/** Directional snow spray burst when heaving a pine log or ducking a snowy bough. */
export function playSnowSpray(
  scene: Phaser.Scene,
  x: number,
  y: number,
  count: number = 18,
  dirX: number = 1,
): void {
  ensureParticleTextures(scene);
  const reduced = getActiveAccessibility().reducedMotion;
  const baseAngle = dirX >= 0 ? -35 : 215;
  const emitter = scene.add.particles(x, y, "pt-snow", {
    speed: { min: 85, max: reduced ? 130 : 280 },
    angle: { min: baseAngle - 48, max: baseAngle + 48 },
    gravityY: 360,
    scale: { start: 0.72, end: 0.1 },
    alpha: { start: 0.92, end: 0 },
    lifespan: { min: 380, max: 760 },
    tint: 0xeaf4ff,
    emitting: false,
  });
  emitter.setDepth(34);
  emitter.explode(reduced ? Math.min(6, count) : count);
  scene.time.delayedCall(860, () => {
    if (emitter.scene) emitter.destroy();
  });
}

/** Crisp brief hit-stop pause on heavy impacts (respects Reduced Motion). */
export function playBriefHitStop(scene: Phaser.Scene, durationMs: number = 35): void {
  if (getActiveAccessibility().reducedMotion) return;
  if (scene.tweens.timeScale < 0.5) return;
  scene.tweens.timeScale = 0.08;
  window.setTimeout(() => {
    if (scene.sys?.isActive()) {
      scene.tweens.timeScale = 1;
    }
  }, durationMs);
}

