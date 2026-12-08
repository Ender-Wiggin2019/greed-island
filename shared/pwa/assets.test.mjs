import test from "node:test";
import assert from "node:assert/strict";
import { hashedUrl, rewriteAssetLiterals, shortHash, sha256Hex } from "./assets-node.mjs";
import { assetUrl } from "./assets.js";

const assets = new Map([
  ["art/shop-v3/relic-640.webp", { url: "/h/aaaaaaaaaa/relic-640.webp" }],
  ["art/icons/coin.webp", { url: "/h/bbbbbbbbbb/coin.webp" }],
  ["compass.svg", { url: "/h/cccccccccc/compass.svg" }],
]);

test("literal asset paths in JS / CSS / HTML become content-addressed URLs", () => {
  const src = [
    'const a="/art/shop-v3/relic-640.webp";',
    "background:url(/art/icons/coin.webp) no-repeat;",
    '<link rel="icon" href="/compass.svg">',
    "`/art/icons/coin.webp`",
  ].join("\n");
  const { code, hits } = rewriteAssetLiterals(src, assets);
  assert.ok(code.includes('"/h/aaaaaaaaaa/relic-640.webp"'));
  assert.ok(code.includes("url(/h/bbbbbbbbbb/coin.webp)"));
  assert.ok(code.includes('href="/h/cccccccccc/compass.svg"'));
  assert.deepEqual([...hits].sort(), ["art/icons/coin.webp", "art/shop-v3/relic-640.webp", "compass.svg"]);
});

test("paths that are not exact public files are left alone", () => {
  const src = [
    '"/art/shop-v3/"+id+"-640.webp"', // runtime-built: assetUrl() handles it
    '"https://example.com/art/icons/coin.webp"', // other origin
    '"/v2/art/icons/coin.webp"', // other base
    '"/art/icons/coin.webp.map"', // longer name
    '"/art/icons/missing.webp"', // unknown file
  ].join("\n");
  const { code, hits } = rewriteAssetLiterals(src, assets);
  assert.equal(code, src);
  assert.equal(hits.size, 0);
});

test("hashes come from the bytes, so replaced art gets a new URL", () => {
  const a = shortHash(sha256Hex(Buffer.from("old art")));
  const b = shortHash(sha256Hex(Buffer.from("new art")));
  assert.notEqual(a, b);
  assert.equal(hashedUrl("art/book/x.webp", a), `/h/${a}/x.webp`);
});

test("assetUrl is the identity without a build table (dev, tests)", () => {
  assert.equal(assetUrl("/art/island/001-normal.webp"), "/art/island/001-normal.webp");
  assert.equal(assetUrl("relative.webp"), "relative.webp");
});
