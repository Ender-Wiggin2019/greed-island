import assert from "node:assert/strict";
import test from "node:test";
import {
  buildCardGrowthLadder, computeCardLevelById, GROWABLE_CARD_IDS,
} from "../../src/cards/core/growth-curves.ts";
import { evaluateBookDeck } from "../../src/book-engine.js";
import { quoteProduction } from "../../src/domain/production-preview.ts";
import { evaluateActiveBuffs, evaluateWidgetViews, interactWithWidget } from "../../src/domain/widgets-engine.ts";

const now = 1_800_000_000_000;
const ctx = { now, basePages: 24, random: () => 0.99999 };
const producers = ["006", "008", "009", "022", "046", "060", "069", "078", "093", "673"];

test("every natural level produces readable card text and the matching active effect level", () => {
  assert.equal(GROWABLE_CARD_IDS.length, 114);
  for (const id of GROWABLE_CARD_IDS) {
    for (const { level, totalExp, valueText, effectLine } of buildCardGrowthLadder(id)) {
      const tag = id + " Lv." + level;
      const earned = computeCardLevelById(id, totalExp);
      assert.equal(earned.level, level, tag);
      assert.ok(valueText && effectLine, tag);
      assert.doesNotMatch(valueText + effectLine, /NaN|undefined|Infinity/, tag);
      const book = {
        deck: [id], cardExp: { [id]: totalExp },
        widgets: { [id]: { cardId: id, accrualAt: now } },
      };
      const context = { ...ctx, ownedCardIds: new Set(book.deck) };
      const slot = evaluateActiveBuffs(book, context).pipeline.byCardId.get(id);
      assert.ok(slot.active && Number.isFinite(slot.effectiveMult), tag);
      assert.equal(slot.effectiveLevel, level, tag);
      const view = evaluateBookDeck({ ...context, bookState: { ...book, schemaVersion: 6 } });
      const dock = view.slots[0];
      assert.equal(dock.level, level, tag);
      assert.equal(dock.growth.maxLevel, earned.maxLevel, tag);
      assert.equal(dock.growth.nextExp, earned.nextExp, tag);
      assert.equal(dock.exclusiveAffix?.text, effectLine, tag);
      assert.equal(dock.exclusive?.summary, effectLine, tag);
      assert.equal(view.growth[0].level, level, tag);
      const views = evaluateWidgetViews(book, context);
      for (const view of views) {
        assert.doesNotMatch(view.statusText || "", /NaN|undefined|Infinity/, tag);
        if (view.previewCoins != null) assert.ok(Number.isFinite(view.previewCoins), tag);
      }
    }
  }
});

test("draft, live preview and wallet agree across levels, position, foil and a real 068 burst", () => {
  for (const id of producers) {
    const others = producers.filter(other => other !== id);
    for (const { level, totalExp } of buildCardGrowthLadder(id)) {
      for (const rank of [1, 2, 3, producers.length]) {
        for (const boosted of [false, true]) {
          for (const foil of [false, true]) {
            const tag = [id, level, rank, boosted, foil].join(" / ");
            const deck = [...others.slice(0, rank - 1), "049", "048", id];
            const owned = new Set([...deck, "1217"]);
            const alts = new Set(foil ? deck : []);
            const book = {
              deck, cardExp: { [id]: totalExp },
              widgets: { [id]: { cardId: id, accrualAt: now, custom: id === "008" ? { fishCount: 2 } : {} } },
              activeOverlays: boosted
                ? [{ id: "elder-vigor-burst", cardId: "068", kind: "vigor_double_trigger", expiresAt: now + 600_000 }]
                : [],
            };
            const context = { ...ctx, ownedCardIds: owned, altCardIds: alts };
            const buffs = evaluateActiveBuffs(book, context);
            assert.equal(buffs.pipeline.byCardId.get(id).isTimedProducer, true, tag);
            const activeProducers = buffs.pipeline.slots.filter(s => s.active && s.isTimedProducer);
            assert.equal(activeProducers.length, rank, tag);
            assert.equal(activeProducers.at(-1).cardId, id, tag);
            const draft = quoteProduction(book, id, buffs, owned, alts);
            assert.ok(draft?.intervalMs > 0, tag);
            assert.equal(draft.doubleChance === 1, boosted, tag);
            const after = { ...context, now: now + draft.intervalMs };
            const view = evaluateWidgetViews(book, after).find(v => v.cardId === id);
            assert.equal(view?.previewCoins, draft.coins, tag);
            const receipt = interactWithWidget(book, {
              cardId: id, action: id === "008" ? "pond_harvest" : "primary", choice: "coins",
            }, after);
            assert.equal(receipt.coinsDelta, draft.coins, tag);
          }
        }
      }
    }
  }
});
