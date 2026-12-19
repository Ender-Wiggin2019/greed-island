import assert from "node:assert/strict";
import test from "node:test";
import {
  CARD_PREVIEW_CACHE_LIMIT,
  clearCardPreviewCache,
  getCardPreviewCacheSize,
  warmCardPreview,
  warmCardPreviews,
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

function installDeferredImage() {
  const previous = globalThis.Image;
  const images = [];
  let activeDecodes = 0;
  let peakDecodes = 0;

  globalThis.Image = class DeferredImage {
    constructor() {
      this.src = "";
      this.fetchPriority = "";
      this.decodeCalls = 0;
      images.push(this);
    }

    decode() {
      this.decodeCalls += 1;
      activeDecodes += 1;
      peakDecodes = Math.max(peakDecodes, activeDecodes);
      return new Promise((resolve) => {
        this.resolveDecode = () => {
          activeDecodes -= 1;
          resolve();
        };
      });
    }
  };

  return {
    images,
    get peakDecodes() {
      return peakDecodes;
    },
    restore() {
      if (previous === undefined) delete globalThis.Image;
      else globalThis.Image = previous;
    },
  };
}

function tick() {
  return new Promise((resolve) => setTimeout(resolve, 0));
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

test("warmCardPreviews deduplicates, limits the batch, and caps active decodes", async () => {
  clearCardPreviewCache();
  const fake = installDeferredImage();
  try {
    const pending = warmCardPreviews([
      "/art/island-thumbs/batch-1.webp",
      "/art/island-thumbs/batch-1.webp",
      "/art/island-thumbs/batch-2.webp",
      "/art/island-thumbs/batch-3.webp",
      "/art/island-thumbs/batch-4.webp",
    ], { limit: 3, concurrency: 2 });
    await tick();
    assert.equal(fake.images.length, 2);
    assert.equal(fake.peakDecodes, 2);

    fake.images[0].resolveDecode();
    fake.images[1].resolveDecode();
    await tick();
    assert.equal(fake.images.length, 3);
    fake.images[2].resolveDecode();
    const warmed = await pending;
    assert.equal(warmed.length, 3);
    assert.ok(warmed.every(Boolean));
  } finally {
    fake.restore();
    clearCardPreviewCache();
  }
});

test("warmCardPreviews aborts stale background work", async () => {
  clearCardPreviewCache();
  const fake = installDeferredImage();
  const controller = new AbortController();
  try {
    const pending = warmCardPreviews([
      "/art/island-thumbs/stale-1.webp",
      "/art/island-thumbs/stale-2.webp",
    ], { concurrency: 1, signal: controller.signal });
    await tick();
    assert.equal(fake.images.length, 1);
    controller.abort();
    await assert.rejects(pending, { name: "AbortError" });
    // The already-issued shared request is deliberately allowed to finish;
    // only queued URLs are skipped after the page turn.
    fake.images[0].resolveDecode();
    await tick();
    assert.equal(getCardPreviewCacheSize(), 1);
  } finally {
    fake.restore();
    clearCardPreviewCache();
  }
});

test("warmCardPreviews can use a smaller mobile retention cap without changing the global bound", async () => {
  clearCardPreviewCache();
  const fake = installFakeImage();
  try {
    await warmCardPreviews(
      ["/art/island-thumbs/cap-1.webp", "/art/island-thumbs/cap-2.webp", "/art/island-thumbs/cap-3.webp"],
      { retainLimit: 2 },
    );
    assert.equal(getCardPreviewCacheSize(), 2);
    assert.ok(CARD_PREVIEW_CACHE_LIMIT > 2);
  } finally {
    fake.restore();
    clearCardPreviewCache();
  }
});
