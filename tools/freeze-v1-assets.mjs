#!/usr/bin/env node
/* Keep the first edition's public assets frozen at its release commit.
 *
 *   node tools/freeze-v1-assets.mjs --init     write editions/v1/asset-lock.json from the release commit
 *   node tools/freeze-v1-assets.mjs            restore every locked file whose bytes in public/ changed
 *                                              into editions/v1/asset-overrides/ (from git)
 *
 * Run it after replacing or deleting art in public/ for the Book! edition, then
 * commit the new overrides. The release build refuses to run while a locked
 * first-edition file has no matching bytes.
 */

import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { HASHABLE_EXT, sha256Hex } from "../shared/pwa/assets-node.mjs";
import { PUBLIC_DIR, ROOT, V1_LOCK, V1_OVERRIDES } from "./edition-assets.mjs";

const RELEASE_COMMIT = "dc21f35397cceafec860a67c49b192ed8c052e2f"; // production first edition (2026-12-07)

function gitBlob(commit, rel) {
  const res = spawnSync("git", ["cat-file", "blob", `${commit}:public/${rel}`], { cwd: ROOT, maxBuffer: 64 * 1024 * 1024 });
  if (res.status !== 0) throw new Error(`git cannot read public/${rel} at ${commit}: ${String(res.stderr).trim()}`);
  return res.stdout;
}

function listCommitFiles(commit) {
  return execFileSync("git", ["ls-tree", "-r", "--name-only", commit, "public"], { cwd: ROOT, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 })
    .split("\n")
    .filter(Boolean)
    .map((p) => p.replace(/^public\//, ""))
    .filter((rel) => HASHABLE_EXT.test(rel));
}

if (process.argv.includes("--init")) {
  const files = {};
  for (const rel of listCommitFiles(RELEASE_COMMIT)) files[rel] = sha256Hex(gitBlob(RELEASE_COMMIT, rel));
  writeFileSync(V1_LOCK, JSON.stringify({ commit: RELEASE_COMMIT, files }, null, 1) + "\n");
  console.log(`locked ${Object.keys(files).length} first-edition assets at ${RELEASE_COMMIT.slice(0, 7)}`);
}

const lock = JSON.parse(readFileSync(V1_LOCK, "utf8"));
let restored = 0;
for (const [rel, sha256] of Object.entries(lock.files)) {
  const current = path.join(PUBLIC_DIR, rel);
  if (existsSync(current) && sha256Hex(readFileSync(current)) === sha256) continue;
  const override = path.join(V1_OVERRIDES, rel);
  if (existsSync(override) && sha256Hex(readFileSync(override)) === sha256) continue;
  const blob = gitBlob(lock.commit, rel);
  if (sha256Hex(blob) !== sha256) throw new Error(`git blob for ${rel} does not match the lock`);
  mkdirSync(path.dirname(override), { recursive: true });
  writeFileSync(override, blob);
  restored += 1;
  console.log(`override  ${rel}`);
}
console.log(`first-edition assets: ${Object.keys(lock.files).length} locked, ${restored} override(s) written`);
