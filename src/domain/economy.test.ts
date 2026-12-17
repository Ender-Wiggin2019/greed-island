import test from "node:test";
import assert from "node:assert/strict";
import { normalizeEconomy, fundReturns, payReturn, previewWidgetCoins, settleWidgetCoins, stampRuby } from "./economy.ts";
import { prepareBookState } from "../adventure-actions.js";

test("the starting allowance is granted once and an exhausted book stays exhausted on reload", () => {
  const book = prepareBookState(null).bookState;
  assert.equal(payReturn(book, 999), 25);
  const restored = prepareBookState(JSON.parse(JSON.stringify(book))).bookState;
  assert.equal(payReturn(restored, 1), 0);
  fundReturns(restored, 0);
  assert.equal(payReturn(restored, 1), 0);
  fundReturns(restored, 10);
  assert.equal(payReturn(restored, 10), 7);
  assert.equal(restored.economy.availableCents, 20);
  assert.equal(prepareBookState(restored).bookState.economy.availableCents, 20);
});

test("a premium purchase cannot subsidize hundreds of subsequent basic packs", () => {
  const book = { economy: normalizeEconomy() };
  fundReturns(book, 1480);
  assert.equal(book.economy.availableCents, 48000);
  fundReturns(book, 10);
  assert.equal(book.economy.availableCents, 8720);
  assert.equal(book.economy.rubySpend, 120);
  assert.equal(stampRuby(book, 9)?.added, 4);
  stampRuby(book, 4);
  stampRuby(book, 4);
  assert.equal(stampRuby(book, 4), null);
  fundReturns(book, 40);
  assert.deepEqual(stampRuby(book, 3), { added: 3, voucher: true, stamps: 1 });
});

test("timed producers pay 100% WYSIWYG with zero hidden smoothing while 076/089 honor the return ledger", () => {
  const book = { economy: normalizeEconomy() };
  const snapshot = structuredClone(book);

  // Timed & active producers always receive full face value regardless of payout size
  for (const id of ["022", "006", "008", "009", "046", "069", "078", "093", "097", "099", "585", "056", "015", "020", "060"]) {
    assert.equal(previewWidgetCoins(book, id, 600), 600);
    assert.equal(settleWidgetCoins(book, id, 600), 600);
  }
  assert.deepEqual(book, snapshot);

  // Rebate widgets (076/089) draw from the shared paid-pack return pool (25 initial)
  assert.equal(previewWidgetCoins(book, "089", 100), 25);
  assert.equal(previewWidgetCoins(book, "076", 100), 25);
  assert.deepEqual(book, snapshot);
  assert.equal(settleWidgetCoins(book, "089", 100), 25);
  assert.equal(book.economy.availableCents, 0);
});

test("normalizeEconomy safely ignores legacy recentOutput/lastOutputAt fields from older saves", () => {
  const normalized = normalizeEconomy({
    availableCents: 1200,
    rubySpend: 40,
    stamps: 3,
    recentOutput: 9999,
    lastOutputAt: 123456,
  } as never);
  assert.deepEqual(normalized, { availableCents: 1200, rubySpend: 40, stamps: 3 });
});
