#!/usr/bin/env node
/* ============================================================================
 * BILIBILI TOY PRODUCTION PACKAGER
 *
 * Usage:
 *   npm run build:toy
 *   GI_TOY_PROFILE=cdn GI_TOY_CDN_URL=https://cdn.example.com npm run build:toy
 *
 * Outputs:
 *   dist/bilibili-toy/site/                        Upload-ready static directory
 *   dist/bilibili-toy/greed-island-bilibili-toy.zip  Standard .zip archive
 * ============================================================================ */

import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, rmSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP_DIR = path.resolve(HERE, "..");
const ROOT = path.resolve(APP_DIR, "..", "..");
const VITE = path.join(ROOT, "node_modules", "vite", "bin", "vite.js");
const SITE_DIR = path.join(ROOT, "dist", "bilibili-toy", "site");
const OPT_PUBLIC_DIR = path.join(ROOT, "dist", "bilibili-toy", ".opt-public");
const ZIP_PATH = path.join(ROOT, "dist", "bilibili-toy", "greed-island-bilibili-toy.zip");
const UPLOAD_DIR = path.join(ROOT, "dist", "bilibili-toy", "upload-ready");
const SUBMIT_DIR = path.join(ROOT, "dist", "bilibili-toy", "submit");
const STORE_ASSETS_DIR = path.join(APP_DIR, "store-assets");

const profile = process.env.GI_TOY_PROFILE === "cdn" ? "cdn" : "compact";
const skipOptimize = process.env.GI_TOY_NO_OPTIMIZE === "1";
console.log(`\n[build:toy] Building Bilibili Toy bundle (profile=${profile}, optimize=${!skipOptimize})...`);

rmSync(SITE_DIR, { recursive: true, force: true });
rmSync(ZIP_PATH, { force: true });

if (!skipOptimize && profile === "compact") {
  execFileSync("python3", [path.join(HERE, "optimize-assets.py")], {
    cwd: ROOT,
    stdio: "inherit",
  });
}

execFileSync(process.execPath, [VITE, "build", "--config", path.join(APP_DIR, "vite.config.mjs")], {
  cwd: ROOT,
  stdio: "inherit",
  env: {
    ...process.env,
    VITE_GAME_MODE: "local",
    GI_TOY_PROFILE: profile,
    ...(profile === "compact" && !skipOptimize ? { GI_TOY_OPTIMIZED_PUBLIC: OPT_PUBLIC_DIR } : {}),
  },
});

if (!existsSync(path.join(SITE_DIR, "index.html"))) {
  throw new Error("Build finished without dist/bilibili-toy/site/index.html");
}

mkdirSync(path.dirname(ZIP_PATH), { recursive: true });

// Produce a standard ZIP archive with index.html directly at root (excluding .DS_Store)
execFileSync("zip", ["-rqD", "-9", ZIP_PATH, ".", "-x", "*.DS_Store", "__MACOSX/*"], {
  cwd: SITE_DIR,
  stdio: "inherit",
});

const zipBytes = statSync(ZIP_PATH).size;
console.log(`[build:toy] Created ${path.relative(ROOT, ZIP_PATH)} (${(zipBytes / 1024 / 1024).toFixed(2)} MiB)`);

// Assemble turnkey upload-ready directory (zip + 4:3 cover + 1:1 icon + deploy checklist)
rmSync(UPLOAD_DIR, { recursive: true, force: true });
mkdirSync(UPLOAD_DIR, { recursive: true });
copyFileSync(ZIP_PATH, path.join(UPLOAD_DIR, path.basename(ZIP_PATH)));

const storeFiles = [
  "cover-1200x900.jpg",
  "cover-1200x900.png",
  "cover-alt-elena-1200x900.jpg",
  "icon-500x500.png",
  "icon-alt-foil-500x500.png",
  "icon-alt-cloth-500x500.png",
  "icon-alt-summit-500x500.png",
  "icon-alt-northstar-500x500.png",
  "icon-alt-breaker-500x500.png",
  "icon-alt-album-500x500.png",
  "icon-alt-grove-500x500.png",
  "icon-alt-reef-500x500.png",
  "icon-alt-sky-500x500.png",
  "icon-alt-night-500x500.png",
  "icon-alt-sunset-500x500.png",
  "icon-alt-elena-500x500.png",
  "icon-alt-pack-500x500.png",
];
for (const name of storeFiles) {
  const src = path.join(STORE_ASSETS_DIR, name);
  if (existsSync(src)) {
    copyFileSync(src, path.join(UPLOAD_DIR, name));
  }
}
for (const name of ["DEPLOY_CHECKLIST.md", "HANDOFF.md"]) {
  copyFileSync(path.join(APP_DIR, name), path.join(UPLOAD_DIR, name));
}
// Keep only the three selected files in the folder used in the publish form.
mkdirSync(SUBMIT_DIR, { recursive: true });
for (const name of [path.basename(ZIP_PATH), "cover-1200x900.jpg", "icon-500x500.png"]) {
  copyFileSync(path.join(UPLOAD_DIR, name), path.join(SUBMIT_DIR, name));
}
console.log(`[build:toy] Selected files: ${path.relative(ROOT, SUBMIT_DIR)}/\n`);
