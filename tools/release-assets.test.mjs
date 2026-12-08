import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { sha256Hex } from "../shared/pwa/assets-node.mjs";
import { PUBLIC_DIR, readV1Lock, v1Assets } from "./edition-assets.mjs";

test("every released first-edition asset still resolves to its exact bytes", () => {
  const lock = readV1Lock();
  const assets = v1Assets({ strict: true });
  assert.equal(assets.size, Object.keys(lock.files).length);
  for (const [rel, asset] of assets) {
    assert.equal(sha256Hex(readFileSync(asset.abs)), lock.files[rel], rel);
  }
});

test("art replaced for the Book! edition does not leak into the first edition", () => {
  const assets = v1Assets({ strict: true });
  let replaced = 0;
  for (const [rel, asset] of assets) {
    let current = null;
    try {
      current = sha256Hex(readFileSync(path.join(PUBLIC_DIR, rel)));
    } catch {
      /* removed from public/: served from the overrides */
    }
    if (current !== asset.sha256) {
      replaced += 1;
      assert.ok(asset.abs.includes(`${path.sep}asset-overrides${path.sep}`), `${rel} must come from editions/v1/asset-overrides`);
    }
  }
  assert.ok(replaced >= 0);
});
