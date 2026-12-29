#!/usr/bin/env node
/* ============================================================================
 * BILIBILI TOY COMPLIANCE VERIFIER (7 Hard Gates)
 *
 * Checks locally verifiable packaging rules. Platform permissions, content
 * clearance and in-app SDK behavior still require separate review.
 *   Gate 1: Root `index.html` exists and loads `toy-sdk.js`
 *   Gate 2: Extension allowlist (zero .map, .mjs, _headers, .DS_Store, etc.)
 *   Gate 3: File count budget (warn > 1,800, fail > 2,000)
 *   Gate 4: Zero root-relative `/` static asset refs + every `./h/` & `../h/` ref resolves
 *   Gate 5: Zero forbidden external domains / tracking / SW code in emitted output
 *   Gate 6: Standard ZIP archive exists and passes integrity check
 *   Gate 7: Store assets have the right dimensions and the upload copies match
 * ============================================================================ */

import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { TOY_SENSITIVE_AUDIT_TERMS } from "../toy-copy-sanitize.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP_DIR = path.resolve(HERE, "..");
const ROOT = path.resolve(APP_DIR, "..", "..");
const SITE_DIR = path.join(ROOT, "dist", "bilibili-toy", "site");
const ZIP_PATH = path.join(ROOT, "dist", "bilibili-toy", "greed-island-bilibili-toy.zip");
const UPLOAD_DIR = path.join(ROOT, "dist", "bilibili-toy", "upload-ready");
const SUBMIT_DIR = path.join(ROOT, "dist", "bilibili-toy", "submit");
const STORE_ASSETS_DIR = path.join(APP_DIR, "store-assets");

const ALLOWED_EXTENSIONS = new Set([
  ".html", ".htm", ".css", ".js", ".json", ".wasm", ".webmanifest",
  ".txt", ".data", ".md", ".csv", ".tsv", ".xml", ".lrc", ".ini", ".pdf",
  ".png", ".jpg", ".jpeg", ".gif", ".svg", ".webp", ".avif", ".ico",
  ".woff2", ".woff", ".ttf", ".eot", ".otf",
  ".mp3", ".wav", ".ogg", ".m4a", ".mp4", ".webm", ".mov",
  ".atlas", ".ani", ".part", ".nani", ".unityweb", ".pck", ".sog", ".bin", ".dat",
  ".glb", ".hdr", ".cconb", ".skel", ".dbbin", ".resj", ".resjson", ".csf", ".mix", ".hva", ".vxl",
]);

const FORBIDDEN_STRINGS = [
  "umami.ender-wiggin.com",
  "hxh.ender-wiggin.com",
  "github.com/Ender-Wiggin2019",
  "https://x.com/intent/tweet",
  "hunterxhunter.fandom.com",
  "xiaohongshu.com",
  "bilibili.com/video/",
  "BV1xx411c7mD",
  "629987285",
  "209926937",
  "spshuxue2015",
  "fonts.gstatic.com/",
  "/api/t/beacon",
  "manifest.webmanifest",
  "gi-prefetch.json",
  // The Toy intentionally has no AI shopkeeper surface or runtime call.
  "AI 店长",
  "玛莎多拉店长",
  "toy.llmChat",
  "gi-ai-",
];

const STANDALONE_TEXT_CONTROLS = [
  /placeholder:\s*\w+\(["']输入你的名字["']\)/u,
  /type:\s*["'](?:search|password|url)["']/u,
  /className:\s*["'](?:gi-ai-form|gb-preset-rename|server-field|passport|edition-gate)["']/u,
];

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const abs = path.join(dir, name);
    if (statSync(abs).isDirectory()) walk(abs, out);
    else out.push(abs);
  }
  return out;
}

const failures = [];
const warnings = [];

if (!existsSync(SITE_DIR)) {
  console.error("Missing dist/bilibili-toy/site. Run `npm run build:toy` first.");
  process.exit(1);
}

// Gate 1: Entry index.html + Toy SDK tag
const indexPath = path.join(SITE_DIR, "index.html");
if (!existsSync(indexPath)) {
  failures.push("Missing root index.html");
} else {
  const html = readFileSync(indexPath, "utf8");
  if (statSync(indexPath).size > 1024 * 1024) failures.push("Root index.html exceeds 1 MiB");
  if (!html.includes("//s1.hdslb.com/bfs/seed/toy/app/sdk/toy-sdk.js")) {
    failures.push("index.html does not include the official Bilibili Toy SDK script");
  }
  if (/["']\/assets\//.test(html) || /["']\/art\//.test(html)) {
    failures.push("index.html contains root-relative `/` asset paths (must use `./`)");
  }
}

// Gate 2 & 3: File count + extension allowlist
const allFiles = walk(SITE_DIR);
let totalBytes = 0;
for (const abs of allFiles) {
  const rel = path.relative(SITE_DIR, abs).split(path.sep).join("/");
  totalBytes += statSync(abs).size;
  const base = path.basename(abs);
  if (base === ".DS_Store" || base.endsWith(".map")) {
    failures.push(`Forbidden file in bundle: ${rel}`);
    continue;
  }
  const ext = path.extname(base).toLowerCase();
  if (!ext || !ALLOWED_EXTENSIONS.has(ext)) {
    failures.push(`Disallowed file extension (${ext || "none"}): ${rel}`);
  }
}

if (allFiles.length > 2_000) {
  failures.push(`File count ${allFiles.length} exceeds project file budget (2,000)`);
} else if (allFiles.length > 1_800) {
  warnings.push(`File count ${allFiles.length} is approaching 2,000`);
}

// Gate 4 & 5: Relative paths, physical resolution, and forbidden strings
const textFiles = allFiles.filter((f) => /\.(html|js|css)$/.test(f));
let verifiedRefs = 0;

for (const abs of textFiles) {
  const rel = path.relative(SITE_DIR, abs).split(path.sep).join("/");
  const text = readFileSync(abs, "utf8");

  for (const needle of FORBIDDEN_STRINGS) {
    if (text.includes(needle)) {
      failures.push(`${rel} still contains forbidden external/PWA reference "${needle}"`);
    }
  }
  for (const needle of TOY_SENSITIVE_AUDIT_TERMS) {
    if (text.includes(needle)) {
      failures.push(`${rel} still contains unsanitized moderation-risk term "${needle}"`);
    }
  }
  if (abs.endsWith(".js")) {
    for (const pattern of STANDALONE_TEXT_CONTROLS) {
      if (pattern.test(text)) failures.push(`${rel} includes a standalone text control (${pattern.source})`);
    }
  }

  // Check CSS url() references resolve physically from the CSS file's directory
  if (abs.endsWith(".css")) {
    const rootCssUrl = text.match(/url\(\s*["']?\/(?:art|audio|h|assets)\/[^)"']+/);
    if (rootCssUrl) {
      failures.push(`${rel} contains root-relative CSS url: ${rootCssUrl[0]}`);
    }
    const cssRelRefs = text.matchAll(/url\(\s*["']?(\.\.?\/[^)"'\s]+)["']?\s*\)/g);
    for (const m of cssRelRefs) {
      const targetRel = m[1].split(/[?#]/)[0];
      const resolved = path.resolve(path.dirname(abs), targetRel);
      verifiedRefs += 1;
      if (!existsSync(resolved)) {
        failures.push(`${rel} references missing CSS asset: ${targetRel}`);
      }
    }
  } else {
    // Check JS/HTML `./h/<hash>/<file>` references physically exist
    const jsRefs = text.matchAll(/\.\/h\/([0-9a-f]{10})\/([A-Za-z0-9_.%-]+)/g);
    for (const m of jsRefs) {
      const target = path.join(SITE_DIR, "h", m[1], decodeURIComponent(m[2]));
      verifiedRefs += 1;
      if (!existsSync(target)) {
        failures.push(`${rel} references missing hashed asset: ./h/${m[1]}/${m[2]}`);
      }
    }
  }
}

// Gate 6: ZIP integrity + strictly under 50 MB default Bilibili Toy upload limit
const maxZipMb = Number(process.env.GI_TOY_MAX_ZIP_MB || 50);
let zipSizeMb = 0;
if (!existsSync(ZIP_PATH)) {
  failures.push("Missing packaged archive: dist/bilibili-toy/greed-island-bilibili-toy.zip");
} else {
  zipSizeMb = statSync(ZIP_PATH).size / 1024 / 1024;
  if (zipSizeMb > maxZipMb) {
    failures.push(`ZIP size ${zipSizeMb.toFixed(2)} MiB exceeds Bilibili Toy upload cap (${maxZipMb} MiB)`);
  }
  try {
    // Compare every archived byte to the checked site without extracting paths.
    execFileSync("python3", ["-c", `
import sys, zipfile
from pathlib import Path
from PIL import Image
root = Path(sys.argv[2])
expected = {p.relative_to(root).as_posix() for p in root.rglob("*") if p.is_file()}
with zipfile.ZipFile(sys.argv[1]) as archive:
    files = [i for i in archive.infolist() if not i.is_dir()]
    if len(files) != len(expected) or {i.filename for i in files} != expected:
        sys.exit("ZIP and site have different file lists or duplicate entries")
    for entry in files:
        path = root / entry.filename
        if path.suffix.lower() in (".png", ".webp", ".jpg", ".jpeg", ".gif", ".avif"):
            with Image.open(path) as image:
                if max(image.size) >= 10000:
                    sys.exit("Image side must be below 10,000 px: " + entry.filename)
        if archive.read(entry) != path.read_bytes():
            sys.exit("Stale ZIP entry: " + entry.filename)
`, ZIP_PATH, SITE_DIR], { stdio: "pipe" });
  } catch (error) {
    failures.push("ZIP integrity or content mismatch: " + (error.stderr || error.message));
  }
}

// Gate 7: Store cover (4:3 1200x900) & icon (1:1 500x500) + upload-ready folder
function readPngSize(filePath) {
  const buf = readFileSync(filePath);
  if (buf.length < 24 || buf.toString("ascii", 1, 4) !== "PNG") return null;
  return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
}

function readJpegSize(filePath) {
  const buf = readFileSync(filePath);
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let i = 2;
  while (i + 9 < buf.length) {
    if (buf[i] !== 0xff) { i += 1; continue; }
    const marker = buf[i + 1];
    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
      return { h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7) };
    }
    const len = buf.readUInt16BE(i + 2);
    if (len < 2) break;
    i += 2 + len;
  }
  return null;
}

const requiredStoreAssets = [
  { name: "icon-500x500.png", w: 500, h: 500, kind: "png" },
  { name: "icon-alt-foil-500x500.png", w: 500, h: 500, kind: "png" },
  { name: "icon-alt-cloth-500x500.png", w: 500, h: 500, kind: "png" },
  { name: "icon-alt-summit-500x500.png", w: 500, h: 500, kind: "png" },
  { name: "icon-alt-northstar-500x500.png", w: 500, h: 500, kind: "png" },
  { name: "icon-alt-breaker-500x500.png", w: 500, h: 500, kind: "png" },
  { name: "icon-alt-album-500x500.png", w: 500, h: 500, kind: "png" },
  { name: "icon-alt-grove-500x500.png", w: 500, h: 500, kind: "png" },
  { name: "icon-alt-reef-500x500.png", w: 500, h: 500, kind: "png" },
  { name: "icon-alt-sky-500x500.png", w: 500, h: 500, kind: "png" },
  { name: "icon-alt-night-500x500.png", w: 500, h: 500, kind: "png" },
  { name: "icon-alt-sunset-500x500.png", w: 500, h: 500, kind: "png" },
  { name: "icon-alt-elena-500x500.png", w: 500, h: 500, kind: "png" },
  { name: "icon-alt-pack-500x500.png", w: 500, h: 500, kind: "png" },
  { name: "cover-1200x900.jpg", w: 1200, h: 900, kind: "jpg" },
  { name: "cover-alt-elena-1200x900.jpg", w: 1200, h: 900, kind: "jpg" },
  { name: "cover-1200x900.png", w: 1200, h: 900, kind: "png" },
];
let verifiedStoreAssets = 0;
for (const spec of requiredStoreAssets) {
  const src = path.join(STORE_ASSETS_DIR, spec.name);
  const staged = path.join(UPLOAD_DIR, spec.name);
  if (!existsSync(src)) {
    failures.push(`Missing store asset: apps/bilibili-toy/store-assets/${spec.name}`);
    continue;
  }
  const dims = spec.kind === "png" ? readPngSize(src) : readJpegSize(src);
  if (spec.name.startsWith("icon-") && statSync(src).size > 512 * 1024) {
    failures.push("Toy icon exceeds 512 KiB: " + spec.name);
    continue;
  }
  if (!dims || dims.w !== spec.w || dims.h !== spec.h) {
    failures.push(`Store asset ${spec.name} has wrong dimensions (${dims ? `${dims.w}x${dims.h}` : "unreadable"}, expected ${spec.w}x${spec.h})`);
    continue;
  }
  if (!existsSync(staged)) {
    failures.push(`Missing staged upload asset: dist/bilibili-toy/upload-ready/${spec.name}`);
    continue;
  }
  if (!readFileSync(src).equals(readFileSync(staged))) {
    failures.push(`Staged store asset differs from source: ${spec.name}. Run npm run build:toy again.`);
    continue;
  }
  verifiedStoreAssets += 1;
}
for (const name of [path.basename(ZIP_PATH), "cover-1200x900.jpg", "icon-500x500.png"]) {
  const source = name.endsWith(".zip") ? ZIP_PATH : path.join(STORE_ASSETS_DIR, name);
  for (const dir of [UPLOAD_DIR, SUBMIT_DIR]) {
    const file = path.join(dir, name);
    if (!existsSync(source) || !existsSync(file) || !readFileSync(source).equals(readFileSync(file))) {
      failures.push("Missing or stale upload file: " + path.relative(ROOT, file));
    }
  }
}

console.log("\nBilibili Toy Bundle Verification");
console.log(`  Files        ${allFiles.length} (project budget <= 2,000)`);
console.log(`  Raw size     ${(totalBytes / 1024 / 1024).toFixed(2)} MiB`);
console.log(`  ZIP size     ${zipSizeMb.toFixed(2)} MiB (limit <= ${maxZipMb} MiB)`);
console.log(`  Refs checked ${verifiedRefs}`);
console.log(`  Store assets ${verifiedStoreAssets}/${requiredStoreAssets.length} verified (1200x900 cover + 500x500 icon)`);
for (const w of warnings) console.warn(`  [WARN] ${w}`);

if (failures.length > 0) {
  console.error(`\nBilibili Toy verification FAILED (${failures.length}):`);
  for (const f of failures.slice(0, 30)) console.error(`  - ${f}`);
  process.exit(1);
}

console.log("\nBilibili Toy verification PASSED.");
