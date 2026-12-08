#!/usr/bin/env node
/* Build the frozen first edition (v1) into dist/client/v1/ so it keeps
 * running at https://<site>/v1/ next to the Book! edition at the root.
 *
 * Same origin on purpose: browser saves are per-origin, so v1 at /v1/ reads
 * exactly the IndexedDB / localStorage save its players already have.
 * The Book! edition never writes that save (it uses scope "local:v2"), and
 * neither edition ever upgrades the shared database version.
 *
 *   npm run build:static        # or `npm run build` for server mode (cleans dist/client)
 *   npm run build:v1            # then add /v1/ (default ref: legacy-v1 tag, else main)
 *
 * Options: --ref=<git ref>  --out=dist/client/v1
 */

import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const arg = (name, fallback) => (process.argv.find((a) => a.startsWith(`--${name}=`)) ?? `--${name}=${fallback}`).slice(name.length + 3);

function git(...args) {
  return execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
}

function refExists(ref) {
  try {
    git("rev-parse", "--verify", "--quiet", `${ref}^{commit}`);
    return true;
  } catch {
    return false;
  }
}

const ref = arg("ref", refExists("legacy-v1") ? "legacy-v1" : "main");
const out = path.resolve(root, arg("out", "dist/client/v1"));
if (!existsSync(path.join(root, "dist/client/index.html"))) {
  console.error("Build the Book! edition first (npm run build:static or npm run build): dist/client/index.html is missing.");
  process.exit(1);
}

const worktree = mkdtempSync(path.join(tmpdir(), "greed-island-v1-"));
rmSync(worktree, { recursive: true, force: true });
git("worktree", "add", "--detach", worktree, ref);
try {
  symlinkSync(path.join(root, "node_modules"), path.join(worktree, "node_modules"), "dir");
  execFileSync("npx", ["vite", "build", "--base=/v1/", "--outDir", out, "--emptyOutDir"], {
    cwd: worktree,
    stdio: "inherit",
    env: { ...process.env, VITE_GAME_MODE: "local" },
  });
} finally {
  git("worktree", "remove", "--force", worktree);
}

// v1 references its art as absolute /art/... URLs, which the Book! edition
// already serves from the root (same files). Drop the duplicated public/ copy.
for (const entry of readdirSync(out)) {
  if (entry !== "index.html" && entry !== "assets") rmSync(path.join(out, entry), { recursive: true, force: true });
}

// Pin v1 to browser mode (it must never talk to the Book! edition's /api) and
// add a quiet way back to the Book! edition.
const indexPath = path.join(out, "index.html");
let html = readFileSync(indexPath, "utf8");
const pin = `<script>try{var k="greed-island:game-config:v1",c=JSON.parse(localStorage.getItem(k)||"{}");if(c.mode!=="local"){c.mode="local";localStorage.setItem(k,JSON.stringify(c))}}catch(e){}</script>`;
const link = `<a href="/#shop" style="position:fixed;right:12px;bottom:calc(12px + env(safe-area-inset-bottom));z-index:9999;padding:6px 12px;border-radius:999px;border:1px solid rgba(214,182,114,.5);background:rgba(12,19,15,.88);color:#fae0a2;font:13px/1.4 'Songti SC','Noto Serif CJK SC',serif;letter-spacing:.06em;text-decoration:none">第一版 · 前往第二版 Book!</a>`;
html = html.replace("<head>", `<head>\n    ${pin}`).replace("</body>", `  ${link}\n  </body>`);
writeFileSync(indexPath, html, "utf8");
console.log(JSON.stringify({ ok: true, ref, out }));
