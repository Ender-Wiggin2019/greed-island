import test from "node:test";
import assert from "node:assert/strict";
import type { BookPipelineResult } from "./book-pipeline.ts";
import { normalizeEconomy, fundReturns, payReturn, payProduction, previewWidgetCoins, productionDepth, stampRuby } from "./economy.ts";
import { prepareBookState } from "../adventure-actions.js";

function pipe(ids: string[], disabled = "") {
  return {
    slots: ids.map(cardId => ({ cardId, active: cardId !== disabled })),
    auraLinks: ids.slice(1).map((toCardId, i) => ({ fromCardId: ids[i], toCardId })),
  } as unknown as BookPipelineResult;
}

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

test("only active chains that reach a producer earn the threshold bonus", () => {
  assert.equal(productionDepth(pipe(["048", "001", "022"])), 2);
  assert.equal(productionDepth(pipe(["048", "001", "022"], "001")), 0);
  assert.equal(productionDepth(pipe(["048", "001", "076"])), 0);
  assert.equal(productionDepth(pipe(["081", "048", "001", "074", "022"])), 3);
});

test("the production curve is shared, split-neutral and recovers over time", () => {
  const plain = pipe(["022"]), linked = pipe(["048", "001", "022"]);
  const a = { economy: normalizeEconomy() }, b = { economy: normalizeEconomy() };
  const now = 100000;
  const total = payProduction(a, 1200, now, plain);
  assert.ok(total < 1200 && total > 165);
  assert.ok(payProduction({}, 1200, now, linked) > total);
  const split = [13, 165, 490, 532].reduce((n, v) => n + payProduction(b, v, now, plain), 0);
  assert.equal(split, total);
  const snapshot = structuredClone(a);
  assert.ok(previewWidgetCoins(a, "022", 100, now, plain) < 100);
  assert.equal(previewWidgetCoins(a, "089", 100, now, plain), 25);
  assert.deepEqual(a, snapshot);
  assert.equal(payProduction(a, 100, now + 3600000, plain), 100);
});

test("035 mimicked amplifiers and 030 cushion earn depth credit, vigor doubleProc pays true 2x, and 056/015/020/060 bypass production taper", () => {
  const mimicPipe = {
    slots: [
      { cardId: "035", active: true, mimicCardId: "081" },
      { cardId: "074", active: true },
      { cardId: "022", active: true },
    ],
    auraLinks: [
      { fromCardId: "035", toCardId: "074" },
      { fromCardId: "074", toCardId: "022" },
    ],
  } as unknown as BookPipelineResult;
  assert.equal(productionDepth(mimicPipe), 2);

  // Even under heavy recentOutput, doubleProc pays exact 2x of the settled single harvest
  const hot = { economy: { ...normalizeEconomy(), recentOutput: 1500, lastOutputAt: 100_000 } };
  const single = previewWidgetCoins(hot, "022", 200, 100_000, mimicPipe);
  const doubled = previewWidgetCoins(hot, "022", 400, 100_000, mimicPipe, { doubleProc: true });
  assert.equal(doubled, single * 2);

  // Long-CD / capped widgets (056, 015, 020, 060) are never crushed by recentOutput
  assert.equal(previewWidgetCoins(hot, "056", 90, 100_000, mimicPipe), 90);
  assert.equal(previewWidgetCoins(hot, "015", 160, 100_000, mimicPipe), 160);
  assert.equal(previewWidgetCoins(hot, "020", 120, 100_000, mimicPipe), 120);
  assert.equal(previewWidgetCoins(hot, "060", 45, 100_000, mimicPipe), 45);
});
