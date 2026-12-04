import assert from "node:assert/strict";
import test from "node:test";
import {
  CARD_PREVIEW_CACHE_LIMIT,
  clearCardPreviewCache,
  getCardPreviewCacheSize,
  warmCardPreview,
} from "./card-previews.js";

function installFakeImage({ failFirst = false } = {}) {
  const previous = globalThis.Image;
  const images = [];
  let attempts = 0;

  globalThis.Image = class FakeImage {
    constructor() {
      this.src = "";
      this.fetchPriority = "";
      this.decodeCalls = 0;
      images.push(this);
    }

    decode() {
      this.decodeCalls += 1;
      const shouldFail = failFirst && attempts++ === 0;
      return shouldFail ? Promise.reject(new Error("simulated preview failure")) : Promise.resolve();
    }
  };

  return {
    images,
    restore() {
      if (previous === undefined) delete globalThis.Image;
      else globalThis.Image = previous;
    },
  };
}

test("warmCardPreview deduplicates an in-flight URL and uses low priority", async () => {
  clearCardPreviewCache();
  const fake = installFakeImage();
  try {
    const first = warmCardPreview("/art/island-thumbs/001-normal.webp");
    const second = warmCardPreview("/art/island-thumbs/001-normal.webp", "high");
    assert.strictEqual(first, second);
    await first;
    assert.equal(fake.images.length, 1);
    assert.equal(fake.images[0].fetchPriority, "low");
  } finally {
    fake.restore();
    clearCardPreviewCache();
  }
});

test("failed preview warms are removed so the next call retries", async () => {
  clearCardPreviewCache();
  const fake = installFakeImage({ failFirst: true });
  try {
    await assert.rejects(warmCardPreview("/art/island-thumbs/retry-normal.webp"));
    await warmCardPreview("/art/island-thumbs/retry-normal.webp");
    assert.equal(fake.images.length, 2);
  } finally {
    fake.restore();
    clearCardPreviewCache();
  }
});

test("preview cache trims decoded images to its bound", async () => {
  clearCardPreviewCache();
  const fake = installFakeImage();
  try {
    for (let i = 0; i < CARD_PREVIEW_CACHE_LIMIT + 7; i += 1) {
      await warmCardPreview(`/art/island-thumbs/${i}-normal.webp`);
    }
    assert.equal(getCardPreviewCacheSize(), CARD_PREVIEW_CACHE_LIMIT);
  } finally {
    fake.restore();
    clearCardPreviewCache();
  }
});
