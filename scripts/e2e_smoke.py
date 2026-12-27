"""Reusable Playwright E2E smoke test for The Portalwright's Almanac.

Serves dist/ via `./node_modules/.bin/vite preview --port 4174 --strictPort`,
runs Flow A (Title -> Opening -> Winter Mountain -> Pause -> Hub -> Almanac ->
Settings) and Flow B (Great Battle Phase 1 + Phase 2 with full satchel),
captures fully-settled screenshots for visual review, and fails on any console
error or uncaught page error.
"""

from __future__ import annotations

import io
import os
import signal
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

from PIL import Image
from playwright.sync_api import sync_playwright

REPO_ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = Path(
    os.environ.get(
        "E2E_OUT_DIR",
        "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/bf23424d-087a-426a-8d50-9c7088e28d4f/scratch",
    )
)
PORT = 4174
BASE_URL = f"http://localhost:{PORT}/Typing-game/"


def wait_for_server(url: str, timeout_s: float = 20.0) -> None:
    deadline = time.time() + timeout_s
    last_err: Exception | None = None
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(url, timeout=2.0) as resp:
                if resp.status == 200:
                    return
        except Exception as exc:  # noqa: BLE001
            last_err = exc
            time.sleep(0.25)
    raise RuntimeError(f"Preview server did not become ready at {url}: {last_err}")


def frame_stats(png_bytes: bytes) -> tuple[float, float]:
    """Return (mean_luma, non_dark_fraction) on a downsampled frame."""
    im = Image.open(io.BytesIO(png_bytes)).convert("L").resize((160, 90))
    px = list(im.get_flattened_data() if hasattr(im, "get_flattened_data") else im.getdata())
    mean = sum(px) / len(px)
    lit = sum(1 for v in px if v > 22) / len(px)
    return mean, lit


def wait_for_loaded_scene(
    page,
    out_path: Path | None = None,
    min_wait_s: float = 3.0,
    max_wait_s: float = 32.0,
    min_lit: float = 0.25,
    extra_settle_s: float = 2.0,
) -> None:
    """Wait until fade/loading overlay clears (lit fraction >= min_lit)."""
    time.sleep(min_wait_s)
    deadline = time.time() + (max_wait_s - min_wait_s)
    last_bytes = b""
    while time.time() < deadline:
        last_bytes = page.screenshot()
        mean, lit = frame_stats(last_bytes)
        if lit >= min_lit and mean >= 20:
            break
        page.wait_for_timeout(1200)
    if extra_settle_s > 0:
        page.wait_for_timeout(int(extra_settle_s * 1000))
    if out_path is not None:
        page.screenshot(path=str(out_path))


def type_word(page, word: str, delay_ms: int = 90) -> None:
    page.keyboard.type(word, delay=delay_ms)


def focus_canvas(page) -> None:
    canvas = page.locator("canvas").first
    canvas.wait_for(state="visible", timeout=15000)
    box = canvas.bounding_box()
    if box:
        page.mouse.click(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)


def wait_for_title_ready(page) -> None:
    focus_canvas(page)
    wait_for_loaded_scene(page, min_wait_s=2.0, max_wait_s=12.0, min_lit=0.30, extra_settle_s=2.0)


def main() -> int:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    vite_bin = str(REPO_ROOT / "node_modules/.bin/vite")
    server = subprocess.Popen(
        [vite_bin, "preview", "--port", str(PORT), "--strictPort"],
        cwd=str(REPO_ROOT),
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        start_new_session=True,
    )
    console_errors: list[str] = []
    page_errors: list[str] = []

    try:
        wait_for_server(BASE_URL)
        with sync_playwright() as pw:
            chrome_path = "/usr/bin/google-chrome"
            if not os.path.exists(chrome_path):
                chrome_path = pw.chromium.executable_path
            browser = pw.chromium.launch(
                executable_path=chrome_path,
                headless=True,
                args=[
                    "--use-gl=angle",
                    "--use-angle=swiftshader-webgl",
                    "--enable-unsafe-swiftshader",
                    "--ignore-gpu-blocklist",
                    "--no-sandbox",
                ],
            )
            context = browser.new_context(viewport={"width": 1280, "height": 720})
            page = context.new_page()

            page.on(
                "console",
                lambda msg: console_errors.append(f"[{msg.type}] {msg.text}")
                if msg.type == "error"
                else None,
            )
            page.on("pageerror", lambda err: page_errors.append(str(err)))

            # Shot 1: TitleScene
            page.goto(BASE_URL, wait_until="domcontentloaded")
            wait_for_title_ready(page)
            page.screenshot(path=str(OUT_DIR / "e2e_01_title.png"))
            print("Saved e2e_01_title.png")

            # Shot 2: Winter Mountain + Pause Overlay
            page.goto(f"{BASE_URL}?dev=winter-mountain", wait_until="domcontentloaded")
            wait_for_title_ready(page)
            page.keyboard.press("Space")
            # Wait for Title fadeOut (black dip) to finish, then Winter to fully load
            page.wait_for_timeout(8000)
            wait_for_loaded_scene(
                page,
                out_path=OUT_DIR / "e2e_03_winter.png",
                min_wait_s=2.0,
                max_wait_s=26.0,
                min_lit=0.35,
                extra_settle_s=2.5,
            )
            print("Saved e2e_03_winter.png")

            page.keyboard.press("Escape")
            page.wait_for_timeout(3000)
            page.screenshot(path=str(OUT_DIR / "e2e_04_pause.png"))
            print("Saved e2e_04_pause.png")

            # Shot 3: Hub + Almanac -> Cartographer's Notes
            page.goto(f"{BASE_URL}?dev", wait_until="domcontentloaded")
            wait_for_title_ready(page)
            page.keyboard.press("Space")
            page.wait_for_timeout(8000)
            wait_for_loaded_scene(
                page,
                out_path=OUT_DIR / "e2e_05_hub.png",
                min_wait_s=2.0,
                max_wait_s=30.0,
                min_lit=0.35,
                extra_settle_s=3.0,
            )
            print("Saved e2e_05_hub.png")

            type_word(page, "runa")
            page.wait_for_timeout(3500)
            type_word(page, "almanac")
            page.wait_for_timeout(5500)
            type_word(page, "next page")
            page.wait_for_timeout(4500)
            page.screenshot(path=str(OUT_DIR / "e2e_06_almanac.png"))
            print("Saved e2e_06_almanac.png")

            # Shot 4: SettingsScene (profile -> settings)
            page.goto(f"{BASE_URL}?dev", wait_until="domcontentloaded")
            wait_for_title_ready(page)
            page.keyboard.press("Space")
            page.wait_for_timeout(8000)
            wait_for_loaded_scene(
                page,
                min_wait_s=2.0,
                max_wait_s=30.0,
                min_lit=0.35,
                extra_settle_s=3.0,
            )
            type_word(page, "profile")
            page.wait_for_timeout(3500)
            type_word(page, "settings")
            page.wait_for_timeout(5500)
            page.screenshot(path=str(OUT_DIR / "e2e_07_settings.png"))
            print("Saved e2e_07_settings.png")

            # Shot 5: Great Battle Phase 1 (full satchel allies + companions + candles)
            page.goto(f"{BASE_URL}?dev=great-battle", wait_until="domcontentloaded")
            wait_for_title_ready(page)
            page.keyboard.press("Space")
            page.wait_for_timeout(8000)
            wait_for_loaded_scene(
                page,
                out_path=OUT_DIR / "e2e_08_battle_phase1.png",
                min_wait_s=2.0,
                max_wait_s=34.0,
                min_lit=0.25,
                extra_settle_s=4.0,
            )
            print("Saved e2e_08_battle_phase1.png")

            # Shot 6: Great Battle Phase 2 (Quiet Lord + Resolve bar)
            page.goto(f"{BASE_URL}?dev=great-battle&phase=2", wait_until="domcontentloaded")
            wait_for_title_ready(page)
            page.keyboard.press("Space")
            page.wait_for_timeout(8000)
            wait_for_loaded_scene(
                page,
                out_path=OUT_DIR / "e2e_09_battle_phase2.png",
                min_wait_s=2.0,
                max_wait_s=34.0,
                min_lit=0.20,
                extra_settle_s=4.5,
            )
            print("Saved e2e_09_battle_phase2.png")

            browser.close()
    finally:
        try:
            os.killpg(server.pid, signal.SIGTERM)
            server_out, _ = server.communicate(timeout=5)
        except Exception:  # noqa: BLE001
            try:
                os.killpg(server.pid, signal.SIGKILL)
            except Exception:  # noqa: BLE001
                pass
            server_out, _ = server.communicate()

        print(f"Console errors: {len(console_errors)}")
        for e in console_errors:
            print("  CONSOLE:", e)
        print(f"Page errors: {len(page_errors)}")
        for e in page_errors:
            print("  PAGEERROR:", e)
        if console_errors or page_errors:
            print("--- SERVER LOG ---")
            print((server_out or b"").decode("utf-8", errors="replace"))

    if console_errors or page_errors:
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
