import test from "node:test";
import assert from "node:assert/strict";
import {
  createAssetResolver,
  createStandardPlatformExtensionInterpreter,
  mergeExtensions,
  readExtensionNamespace,
  sanitizeExtensions,
  writeExtensionNamespace,
} from "./index.ts";

test("sanitizeExtensions returns null when empty and strips prototype pollution keys", () => {
  assert.equal(sanitizeExtensions(null), null);
  assert.equal(sanitizeExtensions({}), null);
  assert.equal(sanitizeExtensions({ bilibili: {} }), null);

  const dirty = JSON.parse('{"__proto__":{"polluted":true},"bilibili":{"v":1,"__proto__":{"x":1},"ok":true},"INVALID NS":{"a":1}}');
  const clean = sanitizeExtensions(dirty);
  assert.deepEqual(clean, { bilibili: { v: 1, ok: true } });
});

test("mergeExtensions preserves unknown backend namespaces opaquely and unions claimedOffers monotonically", () => {
  const local = {
    bilibili: {
      v: 1,
      claimedOffers: { bili_triple_like_pack: { claimedAt: 1000 } },
      vouchers: { pure_slot: 2 },
    },
    web: { v: 1, theme: "classic" },
  };
  const incoming = {
    bilibili: {
      v: 1,
      claimedOffers: { bili_charge_stereo_pack: { claimedAt: 2000 } },
      vouchers: { stereo_art: 1 },
    },
    itch: { v: 1, edition: "supporter" },
  };

  const merged = mergeExtensions(local, incoming, { preserveLocalUnknown: true });
  assert.ok(merged);
  assert.deepEqual(Object.keys(merged).sort(), ["bilibili", "itch", "web"]);
  // Both claimed offers are preserved monotonically so neither can be double-claimed!
  assert.deepEqual(Object.keys(merged.bilibili.claimedOffers as Record<string, unknown>).sort(), [
    "bili_charge_stereo_pack",
    "bili_triple_like_pack",
  ]);
  // Opaque partner namespace survives untouched
  assert.deepEqual(merged.itch, { v: 1, edition: "supporter" });
  assert.deepEqual(merged.web, { v: 1, theme: "classic" });
});

test("standard platform extension interpreter round-trips vouchers, claims, and cosmetics", () => {
  const interp = createStandardPlatformExtensionInterpreter("bilibili");
  let ext = writeExtensionNamespace(null, "bilibili", {
    v: 1,
    claimedOffers: { bili_triple_like_pack: { claimedAt: 123456 } },
    vouchers: { pure_slot: 3, stereo_art: 1 },
    cosmetics: ["bili_gold_frame"],
  }, interp);
  assert.ok(ext);

  const decoded = readExtensionNamespace(ext, "bilibili", interp);
  assert.ok(decoded);
  assert.equal(decoded.vouchers.pure_slot, 3);
  assert.equal(decoded.vouchers.stereo_art, 1);
  assert.deepEqual(decoded.cosmetics, ["bili_gold_frame"]);

  // Emptying a namespace removes it cleanly (zero bytes overhead)
  ext = writeExtensionNamespace(ext, "bilibili", { v: 1, claimedOffers: {}, vouchers: {} }, interp);
  assert.equal(ext, null);
});

test("AssetResolver supports relative Toy paths, compact stereo remap, source fallback, and CDN hybrid", () => {
  const hashTable = {
    "art/island-display/017-full.webp": "1111111111",
    "art/parallax/compact/017-near.webp": "2222222222",
    "art/icons/coin.webp": "3333333333",
  };

  const toyCompact = createAssetResolver({
    mode: "relative-hashed",
    hashedPrefix: "./h",
    hashTable,
    preferCompactStereo: true,
    hasSourceMaster: false,
  });
  assert.equal(toyCompact.resolve("/art/island/017-full.webp"), "./h/1111111111/017-full.webp");
  assert.equal(toyCompact.resolve("/art/parallax/017-near.webp"), "./h/2222222222/017-near.webp");
  assert.equal(toyCompact.resolve("/art/icons/coin.webp"), "./h/3333333333/coin.webp");

  const cdnHybrid = createAssetResolver({
    mode: "cdn-hybrid",
    hashedPrefix: "./h",
    cdnBaseUrl: "https://cdn.example.com",
    cdnPrefixes: ["art/island-display/", "art/parallax/"],
    hashTable,
    preferCompactStereo: true,
    hasSourceMaster: false,
  });
  assert.equal(cdnHybrid.resolve("/art/island-display/017-full.webp"), "https://cdn.example.com/h/1111111111/017-full.webp");
  assert.equal(cdnHybrid.resolve("/art/icons/coin.webp"), "./h/3333333333/coin.webp");
});
