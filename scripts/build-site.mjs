import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { build } from "vite";

const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();
const sourceCommit = git("rev-parse", "HEAD");
function requireCleanSource() {
  if (git("status", "--porcelain", "--untracked-files=normal") || git("rev-parse", "HEAD") !== sourceCommit) {
    throw new Error("The public site must be built from a clean, committed revision.");
  }
}

requireCleanSource();
const outDir = "web-dist";
await build({ base: "/", build: { outDir, emptyOutDir: true, sourcemap: false } });
const index = readFileSync(join(outDir, "index.html"), "utf8");
if (index.includes("/Typing-game/") || !index.includes('src="/assets/index-')) throw new Error("Incorrect game base path");
const files = readdirSync(outDir, { recursive: true }).filter(file => statSync(join(outDir, file)).isFile());
for (const file of files) {
  const path = file.replaceAll("\\", "/");
  if (!/^(index\.html|almanac\.svg|assets\/[\w.-]+-[\w-]{8}\.(?:png|webp|mp3|js|css)|fonts\/source-serif-4\/(?:LICENSE\.md|SOURCE\.json|[\w.-]+\.woff2))$/.test(path)) {
    throw new Error("Unexpected browser output: " + path);
  }
  if (statSync(join(outDir, file)).size > 25 * 1024 * 1024) throw new Error("Oversize file: " + path);
}
requireCleanSource();
writeFileSync(join(outDir, "_headers"), [
  "/*",
  "  Referrer-Policy: strict-origin-when-cross-origin",
  "  X-Content-Type-Options: nosniff",
  "  X-Frame-Options: DENY",
  "  Permissions-Policy: camera=(), microphone=(), geolocation=()",
  "/assets/*",
  "  Cache-Control: public, max-age=31536000, immutable",
  // Serve the game and sign-in return page exactly as built, without
  // automatic analytics injection from the parent site's provider.
  "/",
  "  Cache-Control: public, no-transform, no-cache",
  "/index.html",
  "  Cache-Control: public, no-transform, no-cache",
  "/build-info.json",
  "  Cache-Control: no-store",
  "",
].join("\n"));
writeFileSync(join(outDir, "build-info.json"), JSON.stringify({
  sourceCommit, builtAtUTC: new Date().toISOString(),
}, null, 2) + "\n");
console.log("Game build", sourceCommit, files.length, "public files before metadata");
