import test from "node:test";
import assert from "node:assert/strict";
import {
  REGULAR_ENDING_CARD_IDS,
  matchesEndingClaim,
  pendingEnding,
  endingProgress,
  normalizeEndings,
} from "./endings.js";
import { createEmptyBookState } from "../book-engine.js";
import { applyAdventureAction } from "../adventure-actions.js";
import { CARD_CATALOG, CARD_CATALOG_BY_ID, GM_CARD_IDS } from "./cards-catalog.ts";
import { REGISTERED_STEREO_CARD_IDS, REGISTERED_STEREO_CARD_ID_SET } from "../utils/stereo-collection.js";
import { encodeFullMemoryCode, decodeMemoryCode } from "../storage/memory-code.js";

function finishedBook() {
  const book = createEmptyBookState() as Record<string, any>;
  book.catalogUnlocked = [...REGULAR_ENDING_CARD_IDS];
  book.catalogAltUnlocked = [...REGULAR_ENDING_CARD_IDS];
  book.catalogStereoUnlocked = [...REGISTERED_STEREO_CARD_IDS];
  book.gmUnlocked = [...GM_CARD_IDS];
  return book;
}

function action(bookState: Record<string, any>, body: Record<string, any>, now = 1_700_000_000_000) {
  return applyAdventureAction("book/ending", body, {
    bookState,
    collection: {},
    catalog: CARD_CATALOG,
    catalogById: CARD_CATALOG_BY_ID,
    coins: 0,
    luck: 0,
    now,
  });
}

test("endingProgress uses canonical totals and ignores unregistered stereo IDs", () => {
  const nonStereo = REGULAR_ENDING_CARD_IDS.find((id) => !REGISTERED_STEREO_CARD_ID_SET.has(id))!;
  const book = createEmptyBookState() as Record<string, any>;
  book.catalogStereoUnlocked = [nonStereo, "not-a-card"];
  const progress = endingProgress(book);
  assert.equal(progress.regular, 0);
  assert.equal(progress.alt, 0);
  assert.equal(progress.stereo, 0);
  assert.equal(progress.regularTotal, 166);
  assert.equal(progress.stereoTotal, REGISTERED_STEREO_CARD_IDS.length);
  assert.equal(progress.gmTotal, GM_CARD_IDS.length);
  assert.equal(progress.firstReady, false);
  assert.equal(progress.trueReady, false);
});

test("book/ending records an immutable first choice, then an uncounted true-ending card", () => {
  const book = finishedBook();
  const cardId = REGULAR_ENDING_CARD_IDS[0];
  const first = action(book, { kind: "first", cardId, variant: "normal" }, 1234);
  const firstResponse = first.response as any;
  assert.equal(firstResponse.ending.first.cardId, cardId);
  assert.equal(firstResponse.ending.first.at, 1234);
  assert.equal(firstResponse.ending.first.alt, 166);
  assert.equal(firstResponse.ending.first.stereo, REGISTERED_STEREO_CARD_IDS.length);
  assert.equal(firstResponse.ending.first.gm, GM_CARD_IDS.length);
  assert.deepEqual(first.collectionDelta, []);
  assert.throws(
    () => action(book, { kind: "first", cardId: REGULAR_ENDING_CARD_IDS[1], variant: "normal" }, 5678),
    (error: any) => error.code === "ENDING_ALREADY_CHOSEN",
  );

  const final = action(book, { kind: "true" }, 2345);
  const finalResponse = final.response as any;
  assert.equal(finalResponse.ending.trueAt, 2345);
  assert.deepEqual(finalResponse.bonusCard, { id: "island-owner", variant: "alt", uncounted: true });
  assert.deepEqual(final.collectionDelta, []);
  const retry = action(book, { kind: "true" }, 9999);
  const retryResponse = retry.response as any;
  assert.equal(retryResponse.ending.trueAt, 2345);
  assert.equal(retryResponse.idempotent, true);
});

test("first ending requires an unlocked canonical finish and true ending requires first", () => {
  const empty = createEmptyBookState() as Record<string, any>;
  assert.throws(
    () => action(empty, { kind: "true" }),
    (error: any) => error.code === "ENDING_FIRST_REQUIRED",
  );

  const notReady = finishedBook();
  notReady.catalogUnlocked = [];
  notReady.catalogAltUnlocked = [];
  notReady.catalogStereoUnlocked = [];
  assert.throws(
    () => action(notReady, { kind: "first", cardId: REGULAR_ENDING_CARD_IDS[0], variant: "normal" }),
    (error: any) => error.code === "ENDING_NOT_READY",
  );

  const noStereo = finishedBook();
  noStereo.catalogStereoUnlocked = [];
  assert.throws(
    () => action(noStereo, { kind: "first", cardId: REGISTERED_STEREO_CARD_IDS[0], variant: "stereo" }),
    (error: any) => error.code === "ENDING_FINISH_LOCKED",
  );
});

test("ending records survive GI2 memory-code residual persistence", () => {
  const book = finishedBook();
  book.endings = {
    first: {
      cardId: REGISTERED_STEREO_CARD_IDS[7],
      variant: "stereo",
      at: 1_700_000_000_123,
      alt: 166,
      stereo: REGISTERED_STEREO_CARD_IDS.length,
      gm: GM_CARD_IDS.length,
    },
    trueAt: 1_700_000_001_234,
  };
  const code = encodeFullMemoryCode({
    bookState: book as any,
    collection: {},
    starterClaimed: true,
  });
  const decoded = decodeMemoryCode(code) as any;
  assert.deepEqual(normalizeEndings(decoded.progress.bookState.endings), book.endings);
});

test("one missing GM, full art, or stereo still blocks the true ending", () => {
  const plain = REGULAR_ENDING_CARD_IDS.find(id => !REGISTERED_STEREO_CARD_ID_SET.has(id))!;
  const stereo = REGISTERED_STEREO_CARD_IDS[0];
  for (const [key, missing] of [
    ["gmUnlocked", GM_CARD_IDS[0]],
    ["catalogAltUnlocked", plain],
    ["catalogStereoUnlocked", stereo],
  ] as const) {
    const book = finishedBook();
    book[key] = [...book[key].filter((id: string) => id !== missing), "island-owner", "bad-id", book[key][1]];
    const progress = endingProgress(book);
    assert.equal(progress.firstReady, true);
    assert.equal(progress.trueReady, false, key);
    action(book, { kind: "first", cardId: plain, variant: "normal" });
    assert.throws(() => action(book, { kind: "true" }), { code: "TRUE_ENDING_NOT_READY" });
    book[key].push(missing);
    assert.equal(endingProgress(book).trueReady, true, key);
  }
});

test("a stereo finish fills lower registers and malformed dates never issue the gift", () => {
  const book = finishedBook();
  const cardId = REGISTERED_STEREO_CARD_IDS[0];
  book.catalogUnlocked = book.catalogUnlocked.filter((id: string) => id !== cardId);
  book.catalogAltUnlocked = book.catalogAltUnlocked.filter((id: string) => id !== cardId);
  assert.equal(endingProgress(book).trueReady, true);
  action(book, { kind: "first", cardId, variant: "stereo" });
  const first = book.endings.first;
  for (const badDate of [null, false, 9e15, -1, ""]) {
    assert.deepEqual(normalizeEndings({ first, trueAt: badDate }), { first });
    assert.equal(normalizeEndings({ first: { ...first, at: badDate } }), undefined);
  }
});

test("a full legacy save stays pending until the corresponding reward is issued", () => {
  const book = finishedBook();
  const progress = endingProgress(book);
  const first = { kind: "first", cardId: "017", variant: "alt" };
  const final = { kind: "true" };
  assert.equal(pendingEnding(progress, undefined), "first");
  assert.equal(pendingEnding(progress, normalizeEndings({ firstShown: true, trueShown: true })), "first");
  assert.equal(pendingEnding(progress, normalizeEndings({ first: { ...first } })), "first");
  assert.equal(matchesEndingClaim(undefined, first), false);
  action(book, first, 0);
  assert.equal(matchesEndingClaim(book.endings, first), true);
  assert.equal(matchesEndingClaim(book.endings, { ...first, variant: "normal" }), false);
  assert.equal(matchesEndingClaim(book.endings, { ...first, cardId: "022" }), false);
  assert.equal(matchesEndingClaim(book.endings, final), false);
  assert.equal(pendingEnding(progress, book.endings), "true");
  action(book, final, 15);
  assert.equal(matchesEndingClaim(book.endings, final), true);
  assert.equal(pendingEnding(progress, book.endings), null);
  assert.equal(book.endings.first.at, 0);
  assert.equal(book.endings.trueAt, 15);
});
