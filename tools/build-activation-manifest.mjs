#!/usr/bin/env node
/* Build the browser-mode activation manifest (shared/data/activation-codes.json)
 * from one or more admin code sheets produced by seed-recovery-codes.mjs.
 *
 *   node tools/build-activation-manifest.mjs --sheet=../管理员补偿恢复码清单.txt [--sheet=...] [--out=shared/data/activation-codes.json]
 *
 * The manifest only holds slow salted hashes + coin amounts. Plaintext codes
 * and last-4 hints never enter the repository or the client bundle.
 * Existing manifest entries are kept (merge), so batches can be added over time.
 */

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import {
  LOCAL_ACTIVATION_ITERATIONS,
  LOCAL_ACTIVATION_SALT,
  localActivationHash,
  normalizeActivationCode,
} from "../src/storage/activation-codes.js";

const args = process.argv.slice(2);
const sheets = args.filter((a) => a.startsWith("--sheet=")).map((a) => a.slice("--sheet=".length));
const out = (args.find((a) => a.startsWith("--out=")) ?? "--out=shared/data/activation-codes.json").slice("--out=".length);

if (sheets.length === 0) {
  console.error("Usage: node tools/build-activation-manifest.mjs --sheet=<admin sheet.txt> [--sheet=...] [--out=shared/data/activation-codes.json]");
  process.exit(1);
}

export function parseSheet(text) {
  const rows = [];
  let sectionCoins = null;
  for (const line of text.split(/\r?\n/u)) {
    const header = line.match(/^##\s*【(\d+)\s*金币档】/u);
    if (header) {
      sectionCoins = Number(header[1]);
      continue;
    }
    const m = line.match(/(GIR-[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{4})(?:.*?·\s*(\d+)\s*J)?/u);
    if (!m) continue;
    const norm = normalizeActivationCode(m[1]);
    const coins = Number(m[2] ?? sectionCoins);
    if (!norm || !Number.isSafeInteger(coins) || coins <= 0) continue;
    rows.push({ norm, coins });
  }
  return rows;
}

const existing = existsSync(out) ? JSON.parse(readFileSync(out, "utf8")) : null;
const byHash = new Map((existing?.codes ?? []).map((e) => [e.h, e]));
let added = 0;
for (const sheet of sheets) {
  for (const { norm, coins } of parseSheet(readFileSync(sheet, "utf8"))) {
    const h = localActivationHash(norm);
    if (!byHash.has(h)) added += 1;
    byHash.set(h, { h, coins });
  }
}

// Sort by hash so file order leaks nothing about sheet order or tiers.
const codes = [...byHash.values()].sort((a, b) => (a.h < b.h ? -1 : 1));
writeFileSync(
  out,
  `${JSON.stringify({ salt: LOCAL_ACTIVATION_SALT, iterations: LOCAL_ACTIVATION_ITERATIONS, codes }, null, 2)}\n`,
  "utf8",
);
console.log(JSON.stringify({ ok: true, out, total: codes.length, added }));
