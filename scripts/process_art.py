#!/usr/bin/env python3
"""Pure-Pillow art processing & WebP optimization pipeline for The Portalwright's Almanac.

- Chroma-keys newly generated magenta (#FF00FF) sprites with edge-only despill.
- Cleans halo/ground-shadow specks from quiet-lord.png and adds a subtle cold-blue eye slit.
- Exports sibling .webp files for all runtime backdrops (q=86, max 1920x1080),
  sprites (q=90, alpha preserved, max height 1024px), and relic/companion icons.
- Generates tight 144x208 .webp bust crops under art/portraits/ for ConsoleBand speakers.
"""

from __future__ import annotations

import os
from pathlib import Path
from collections import deque
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
ART = ROOT / "art"
ARTIFACT_DIR = Path(
    "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/bf23424d-087a-426a-8d50-9c7088e28d4f"
)

GENERATED_SPRITES: dict[str, Path] = {
    "sprite_gregor_1798402654324.jpg": ART / "forge" / "gregor.png",
    "sprite_magnus_front_1798402659301.jpg": ART / "sibling" / "magnus-front.png",
    "sprite_bell_warden_awake_1798402663747.jpg": ART / "bell" / "bell-warden-awake.png",
    "sprite_inga_1798402648439.jpg": ART / "wood" / "inga.png",
    "sprite_lantern_lighter_1798402683854.jpg": ART / "sky" / "lantern-lighter.png",
}

BACKDROP_FILES = [
    "opening-typewriter-study-clean.png",
    "hub-portal-chamber-clean.png",
    "winter-mountain-clean.png",
    "sunken-bell-clean.png",
    "clockwork-forge-clean.png",
    "sky-island-clean.png",
    "haunted-wood-clean.png",
    "great-battle-clean.png",
    "almanac-ui.png",
]

SPRITE_DIRS = [
    "bell",
    "companions",
    "forge",
    "portal",
    "quiet-lord",
    "relics",
    "runa",
    "sibling",
    "sky",
    "winter",
    "wolf",
    "wood",
    "wren",
]

# Tight head-and-shoulders bust crops (y_start_frac, height_frac, x_center_frac)
PORTRAIT_SPECS: dict[str, tuple[Path, float, float, float]] = {
    "runa": (ART / "runa" / "runa-front.png", 0.0, 0.36, 0.50),
    "heldur": (ART / "winter" / "heldur.png", 0.02, 0.38, 0.50),
    "huntress": (ART / "winter" / "huntress.png", 0.0, 0.34, 0.50),
    "olin": (ART / "bell" / "olin.png", 0.0, 0.36, 0.50),
    "aurland": (ART / "bell" / "aurland.png", 0.0, 0.38, 0.50),
    "forn": (ART / "forge" / "forn.png", 0.0, 0.38, 0.50),
    "gregor": (ART / "forge" / "gregor.png", 0.0, 0.42, 0.52),
    "etta": (ART / "sky" / "etta.png", 0.02, 0.40, 0.50),
    "ghost-king": (ART / "wood" / "ghost-king.png", 0.0, 0.40, 0.50),
    "inga": (ART / "wood" / "inga.png", 0.02, 0.42, 0.50),
    "quiet-lord": (ART / "quiet-lord" / "quiet-lord.png", 0.02, 0.32, 0.44),
    "sibling": (ART / "sibling" / "sibling-front.png", 0.0, 0.36, 0.50),
    "magnus": (ART / "sibling" / "magnus-front.png", 0.0, 0.34, 0.50),
}


def is_magenta_dist(r: int, g: int, b: int) -> float:
    return ((r - 255) ** 2 + g ** 2 + (b - 255) ** 2) ** 0.5


def key_magenta_sprite(img: Image.Image) -> Image.Image:
    rgba = img.convert("RGBA")
    w, h = rgba.size
    px = rgba.load()
    assert px is not None

    # Flood-fill exterior magenta background from image borders so interior pinks/purples stay safe.
    visited = [[False] * w for _ in range(h)]
    is_bg = [[False] * w for _ in range(h)]
    q: deque[tuple[int, int]] = deque()

    def seed(x: int, y: int) -> None:
        if not visited[y][x]:
            r, g, b, _ = px[x, y]
            if r > 175 and b > 175 and g < 110:
                visited[y][x] = True
                is_bg[y][x] = True
                q.append((x, y))

    for x in range(w):
        seed(x, 0)
        seed(x, h - 1)
    for y in range(h):
        seed(0, y)
        seed(w - 1, y)

    while q:
        x, y = q.popleft()
        for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
            if 0 <= nx < w and 0 <= ny < h and not visited[ny][nx]:
                visited[ny][nx] = True
                r, g, b, _ = px[nx, ny]
                # Tolerate mild JPEG compression drift near #FF00FF
                if is_magenta_dist(r, g, b) < 135 or (r > 180 and b > 175 and g < min(r, b) * 0.52):
                    is_bg[ny][nx] = True
                    q.append((nx, ny))

    # Also catch enclosed magenta pockets (e.g., between lantern handle/arms/staff)
    for y in range(h):
        for x in range(w):
            if not is_bg[y][x]:
                r, g, b, _ = px[x, y]
                if r > 210 and b > 205 and g < 65:
                    is_bg[y][x] = True

    # Zero background alpha and compute 2px edge despill ring.
    for y in range(h):
        for x in range(w):
            if is_bg[y][x]:
                px[x, y] = (0, 0, 0, 0)

    # Edge-only despill + soft fringe alpha falloff
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a == 0:
                continue
            near_bg = False
            for dy in (-2, -1, 0, 1, 2):
                ny = y + dy
                if ny < 0 or ny >= h:
                    continue
                for dx in (-2, -1, 0, 1, 2):
                    nx = x + dx
                    if 0 <= nx < w and is_bg[ny][nx]:
                        near_bg = True
                        break
                if near_bg:
                    break
            if near_bg:
                # Suppress magenta dominance strictly on fringe pixels
                excess = min(r, b) - g
                if excess > 35:
                    dist = is_magenta_dist(r, g, b)
                    if dist < 175:
                        px[x, y] = (0, 0, 0, 0)
                        continue
                    new_r = max(g, r - int(excess * 0.72))
                    new_b = max(g, b - int(excess * 0.72))
                    new_a = max(0, min(255, int(a * (1.0 - max(0.0, (excess - 55) / 140.0)))))
                    px[x, y] = (new_r, g, new_b, new_a)

    return trim_rgba(rgba, pad=6)


def clean_quiet_lord(img: Image.Image) -> Image.Image:
    rgba = img.convert("RGBA")
    w, h = rgba.size
    px = rgba.load()
    assert px is not None

    # Strip plum ground-shadow strip in the bottom 2.2% of pixels & magenta fringe specks.
    shadow_cut_y = int(h * 0.978)
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a == 0:
                continue
            if y >= shadow_cut_y and (r + b) > 2.4 * max(g, 1) and a < 210:
                px[x, y] = (0, 0, 0, 0)
                continue
            # Edge magenta despill for floating tatters
            if (r - g > 28 and b - g > 20) and a < 245:
                avg = (r + g + b) // 3
                nr = int(avg * 0.85)
                ng = int(avg * 0.85)
                nb = int(min(255, avg * 0.95))
                px[x, y] = (nr, ng, nb, a)

    # Remove tiny ground shadow under boots
    for y in range(int(h * 0.982), h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a > 0 and r > g + 8 and b > g + 4:
                px[x, y] = (0, 0, 0, 0)

    # Add subtle cold pale-blue eye slits inside the dark hood cavity
    overlay = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    od = ImageDraw.Draw(overlay)
    cx = int(w * 0.36)
    ey = int(h * 0.21)
    od.ellipse((cx - int(w * 0.055), ey - 4, cx - int(w * 0.015), ey + 4), fill=(127, 212, 255, 225))
    od.ellipse((cx + int(w * 0.015), ey - 4, cx + int(w * 0.055), ey + 4), fill=(127, 212, 255, 225))
    glow = overlay.filter(ImageFilter.GaussianBlur(radius=4))
    rgba = Image.alpha_composite(rgba, glow)
    rgba = Image.alpha_composite(rgba, overlay)
    return trim_rgba(rgba, pad=6)


def trim_rgba(img: Image.Image, pad: int = 4) -> Image.Image:
    alpha = img.getchannel("A")
    bbox = alpha.getbbox()
    if not bbox:
        return img
    x0, y0, x1, y1 = bbox
    x0 = max(0, x0 - pad)
    y0 = max(0, y0 - pad)
    x1 = min(img.width, x1 + pad)
    y1 = min(img.height, y1 + pad)
    return img.crop((x0, y0, x1, y1))


def save_webp(img: Image.Image, out_path: Path, quality: int, max_w: int = 1920, max_h: int = 1080, skip_resize: bool = False) -> None:
    if not skip_resize and (img.width > max_w or img.height > max_h):
        scale = min(max_w / img.width, max_h / img.height)
        nw = max(1, int(round(img.width * scale)))
        nh = max(1, int(round(img.height * scale)))
        img = img.resize((nw, nh), Image.Resampling.LANCZOS)
    img.save(out_path, "WEBP", quality=quality, method=6)


def make_bust_portrait(src: Path, y_start: float, h_frac: float, x_center: float, out_path: Path) -> None:
    img = Image.open(src).convert("RGBA")
    img = trim_rgba(img, pad=2)
    tw, th = 144, 208
    crop_h = max(1, int(img.height * h_frac))
    crop_w = max(1, int(crop_h * (tw / th)))
    y0 = max(0, min(img.height - crop_h, int(img.height * y_start)))
    cx = int(img.width * x_center)
    x0 = max(0, min(img.width - crop_w, cx - crop_w // 2))
    if crop_w > img.width:
        # Center on transparent canvas of desired aspect
        cw = int(img.width)
        ch = crop_h
        cropped = img.crop((0, y0, cw, min(img.height, y0 + ch)))
        scale = min(tw / cropped.width, th / cropped.height)
        resized = cropped.resize((max(1, int(cropped.width * scale)), max(1, int(cropped.height * scale))), Image.Resampling.LANCZOS)
        canvas = Image.new("RGBA", (tw, th), (0, 0, 0, 0))
        canvas.paste(resized, ((tw - resized.width) // 2, th - resized.height))
    else:
        cropped = img.crop((x0, y0, x0 + crop_w, y0 + crop_h))
        canvas = cropped.resize((tw, th), Image.Resampling.LANCZOS)
    canvas.save(out_path, "WEBP", quality=88, method=6)


def main() -> None:
    # 1. Key newly generated sprites
    for src_name, dst_png in GENERATED_SPRITES.items():
        src_path = ARTIFACT_DIR / src_name
        if not src_path.exists():
            print(f"[SKIP] missing generated sprite: {src_path}")
            continue
        dst_png.parent.mkdir(parents=True, exist_ok=True)
        keyed = key_magenta_sprite(Image.open(src_path))
        keyed.save(dst_png, "PNG")
        print(f"[KEYED] {src_name} -> {dst_png.relative_to(ROOT)} ({keyed.width}x{keyed.height})")

    # 2. Clean quiet-lord.png
    ql_path = ART / "quiet-lord" / "quiet-lord.png"
    if ql_path.exists():
        cleaned = clean_quiet_lord(Image.open(ql_path))
        cleaned.save(ql_path, "PNG")
        print(f"[CLEANED] quiet-lord.png ({cleaned.width}x{cleaned.height})")

    # 3. Export backdrops -> sibling .webp (q=86, max 1920x1080)
    png_bytes = 0
    webp_bytes = 0
    for name in BACKDROP_FILES:
        src = ART / "references" / name
        if not src.exists():
            continue
        out = src.with_suffix(".webp")
        img = Image.open(src)
        save_webp(img, out, quality=86, max_w=1920, max_h=1080)
        png_bytes += src.stat().st_size
        webp_bytes += out.stat().st_size
        print(f"[BD] {name}: {src.stat().st_size/1024:.0f}KB -> {out.stat().st_size/1024:.0f}KB")

    # 4. Export all runtime sprites/relics/companions -> sibling .webp
    for dname in SPRITE_DIRS:
        ddir = ART / dname
        if not ddir.exists():
            continue
        for src in sorted(ddir.glob("*.png")):
            out = src.with_suffix(".webp")
            img = Image.open(src).convert("RGBA")
            is_sheet = "sheet" in src.name
            is_relic = dname == "relics"
            max_h = 256 if is_relic else 1024
            max_w = 256 if is_relic else 1400
            save_webp(img, out, quality=88 if is_relic else 88, max_w=max_w, max_h=max_h, skip_resize=is_sheet)
            png_bytes += src.stat().st_size
            webp_bytes += out.stat().st_size

    # 5. Generate tight 144x208 bust portraits under art/portraits/
    pdir = ART / "portraits"
    pdir.mkdir(parents=True, exist_ok=True)
    for key, (src, ys, hf, xc) in PORTRAIT_SPECS.items():
        if src.exists():
            out = pdir / f"{key}.webp"
            make_bust_portrait(src, ys, hf, xc, out)
            print(f"[PORTRAIT] {out.relative_to(ROOT)} ({out.stat().st_size/1024:.1f}KB)")

    print(f"\nTOTAL runtime art: {png_bytes/1024/1024:.2f} MB PNG -> {webp_bytes/1024/1024:.2f} MB WebP ({100*(1-webp_bytes/max(1,png_bytes)):.1f}% smaller)")


if __name__ == "__main__":
    main()
