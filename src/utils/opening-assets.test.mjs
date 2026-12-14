import assert from "node:assert/strict";
import test from "node:test";
import {
  getPackImageUrl,
  getOpeningAssetUrls,
  getOpeningAssetKey,
  isOpeningAssetWarm,
  decodeOpeningImage,
  openingAssetAbortCode,
  openingAssetErrorCode,
  preloadOpeningAssets,
  releaseOpeningAssetRefs,
} from "./opening-assets.js";

const opening = {
  openingId: "opening-test",
  pack: { id: "spell" },
  cards: [
    { id: "spell-1", variant: "normal", type: "spell" },
    { id: "spell-1", variant: "normal", type: "spell" },
    { id: "spell-1", variant: "alt", type: "spell" },
  ],
};

test("formal pack IDs resolve to their own responsive wrapper artwork", () => {
  for (const id of [
    "starter",
    "relic",
    "adventure",
    "dorias",
    "rare",
    "spell",
    "pure_slot",
    "slot_trio",
    "full_art",
    "stereo_art",
    "milestone-passbook",
    "milestone-dice",
  ]) {
    assert.equal(getPackImageUrl(id, 128), `/art/shop-v3/${id}-128.webp`);
    assert.equal(getPackImageUrl(id, 640), `/art/shop-v3/${id}-640.webp`);
  }
});

function fakeImageFactory({ delays = {}, failures = new Set() } = {}) {
  const images = [];
  return {
    images,
    factory() {
      const image = {
        src: "",
        decoding: "",
        loading: "",
        fetchPriority: "",
        decodeCalls: 0,
        decode() {
          this.decodeCalls += 1;
          const url = this.src;
          return new Promise((resolve, reject) => {
            setTimeout(() => {
              if (failures.has(url)) reject(new Error("simulated slow-network failure"));
              else resolve();
            }, delays[url] ?? 0);
          });
        },
      };
      images.push(image);
      return image;
    },
  };
}

test("opening asset URLs dedupe repeated draws but keep both variants", () => {
  const urls = getOpeningAssetUrls(opening, { frame: "ui" });
  assert.ok(urls.includes("/art/shop-v3/spell-640.webp"));
  assert.equal(urls.filter((url) => url.endsWith("spell-1-normal.webp")).length, 1);
  assert.equal(urls.filter((url) => url.endsWith("spell-1-full.webp")).length, 1);
  assert.ok(urls.includes("/art/island-display/spell-1-normal.webp"));
  assert.ok(!urls.includes("/art/island/spell-1-normal.webp"));
  assert.ok(urls.includes("/art/brand/island-mark-180.png"));
  assert.ok(!urls.includes("/art/book/card-back.webp"));

  const illustrated = getOpeningAssetUrls(opening, { frame: "illustrated" });
  assert.ok(illustrated.includes("/art/book/card-back.webp"));
  assert.ok(illustrated.includes("/art/templates/spell.webp"));
  assert.ok(illustrated.includes("/art/templates/full-v2.webp"));
  assert.ok(!illustrated.includes("/art/templates/full.webp"));
  assert.ok(!illustrated.includes("/art/brand/island-mark-180.png"));
});

test("opening preloads the formal artwork for milestone packs instead of a legacy fallback", () => {
  const urls = getOpeningAssetUrls({
    openingId: "milestone-art-test",
    pack: { id: "milestone-dice" },
    cards: [{ id: "025", variant: "normal", type: "slot" }],
  }, { frame: "ui" });
  assert.ok(urls.includes("/art/shop-v3/milestone-dice-640.webp"));
  assert.ok(!urls.includes("/art/shop-v3/rare-640.webp"));
});

test("preload waits for slow decode before resolving", async () => {
  const urls = getOpeningAssetUrls(opening);
  const slowUrl = urls.find((url) => url.endsWith("spell-1-full.webp"));
  const fake = fakeImageFactory({ delays: { [slowUrl]: 35 } });
  let settled = false;
  const pending = preloadOpeningAssets(opening, { imageFactory: fake.factory });
  pending.then(() => { settled = true; });

  await new Promise((resolve) => setTimeout(resolve, 8));
  assert.equal(settled, false);
  const result = await pending;
  assert.equal(settled, true);
  assert.equal(fake.images.length, urls.length);
  assert.ok(fake.images.every((image) => image.decodeCalls === 1));
  assert.equal(result.images.length, urls.length);
  assert.equal(getOpeningAssetKey(opening), "opening-test");
  releaseOpeningAssetRefs(opening);
});

test("onload cannot bypass an outstanding decode promise", async () => {
  let resolveDecode;
  let decodeCalls = 0;
  const decoded = new Promise((resolve) => { resolveDecode = resolve; });
  const image = {
    onload: null,
    onerror: null,
    decoding: "",
    loading: "",
    decode() {
      decodeCalls += 1;
      return decoded;
    },
    set src(value) {
      this.url = value;
      // Simulate a browser delivering onload before decode() settles.
      this.onload?.();
    },
  };
  let settled = false;
  const pending = decodeOpeningImage("/art/island/slow-normal.webp", {
    imageFactory: () => image,
  }).then(() => { settled = true; });

  await Promise.resolve();
  assert.equal(settled, false);
  assert.equal(decodeCalls, 1);
  resolveDecode();
  await pending;
  assert.equal(settled, true);
});

test("failed decode reports retryable URLs and a second attempt can succeed", async () => {
  const urls = getOpeningAssetUrls(opening);
  const failedUrl = urls.find((url) => url.endsWith("spell-1-normal.webp"));
  const failures = new Set([failedUrl]);
  const fake = fakeImageFactory({ failures });

  await assert.rejects(
    preloadOpeningAssets(opening, { imageFactory: fake.factory }),
    (error) => {
      assert.equal(error.code, openingAssetErrorCode);
      assert.deepEqual(error.failedUrls, [failedUrl]);
      return true;
    },
  );

  // The retry is a decode-only operation on the same opening; no API or draw
  // function is involved. Remove the simulated network failure and retry.
  failures.delete(failedUrl);
  fake.images.length = 0;
  const retry = await preloadOpeningAssets(opening, {
    imageFactory: fake.factory,
  });
  assert.deepEqual(retry.urls, urls);
  assert.deepEqual(fake.images.map(image => image.src), [failedUrl]);
  assert.equal(retry.images.length, urls.length);
  releaseOpeningAssetRefs(opening);
});

test("aborting a closed opening rejects without treating it as a new purchase", async () => {
  const controller = new AbortController();
  const fake = fakeImageFactory({ delays: { "/art/book/card-back.webp": 40 } });
  const pending = preloadOpeningAssets(opening, {
    imageFactory: fake.factory,
    signal: controller.signal,
  });
  controller.abort();
  await assert.rejects(pending, (error) => {
    assert.equal(error.code, openingAssetAbortCode);
    return true;
  });
});

test("a decode() that never settles after load does not stall the opening (iOS Safari)", async () => {
  const image = {
    src: "", decoding: "", loading: "", fetchPriority: "",
    decode() { return new Promise(() => {}); },
  };
  const pending = decodeOpeningImage("/art/island/hang-normal.webp", {
    imageFactory: () => image,
    decodeGraceMs: 20,
    loadTimeoutMs: 1000,
  });
  setTimeout(() => image.onload?.(), 5);
  assert.equal(await pending, image);
});

test("an image that never loads fails as a retryable preload error instead of hanging", async () => {
  const image = {
    src: "", decoding: "", loading: "", fetchPriority: "",
    decode() { return new Promise(() => {}); },
  };
  await assert.rejects(
    decodeOpeningImage("/art/island/never-normal.webp", { imageFactory: () => image, decodeGraceMs: 20, loadTimeoutMs: 40 }),
    (err) => err.code === openingAssetErrorCode && /超时/u.test(err.message),
  );
});

test("only a marked draw from the stereo pack preloads all three depth planes", () => {
  const layers = (packId, stereo) => getOpeningAssetUrls({
    pack: { id: packId }, cards: [{ id: "012", type: "slot", variant: "alt", stereo }],
  }).filter(url => url.includes("/art/parallax/"));
  assert.deepEqual(layers("full_art", true), []);
  assert.deepEqual(layers("stereo_art", false), []);
  assert.deepEqual(layers("stereo_art", true).sort(), ["far", "mid", "near"].map(z => `/art/parallax/012-${z}.webp`));
});

test("stereo decode skips the flat print and frame, retries just one missing plane and releases all refs", async () => {
  const product = { openingId: "stereo-retry", pack: { id: "stereo_art" },
    cards: [{ id: "085", type: "slot", variant: "alt", stereo: true }] };
  const urls = getOpeningAssetUrls(product);
  assert.equal(urls.length, 5);
  assert.equal(urls.filter(url => url.includes("/parallax/")).length, 3);
  assert.ok(!urls.some(url => url.includes("/templates/") || url.includes("/island-display/")));
  const mid = urls.find(url => url.endsWith("-mid.webp"));
  const failures = new Set([mid]);
  const fake = fakeImageFactory({ failures });
  await assert.rejects(preloadOpeningAssets(product, { imageFactory: fake.factory }),
    error => error.failedUrls.length === 1 && error.failedUrls[0] === mid);
  failures.clear();
  fake.images.length = 0;
  await preloadOpeningAssets(product, { imageFactory: fake.factory });
  assert.deepEqual(fake.images.map(img => img.src), [mid]);
  assert.ok(urls.every(isOpeningAssetWarm));
  releaseOpeningAssetRefs(product);
  assert.ok(urls.every(url => !isOpeningAssetWarm(url)));
});
