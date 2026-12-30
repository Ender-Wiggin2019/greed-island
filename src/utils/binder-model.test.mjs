import test from "node:test";
import assert from "node:assert/strict";
import catalog from "../../data/cards.json" with { type: "json" };
import {
  BINDER_TABS,
  PER_PAGE,
  binderTabStats,
  buildBinderEntries,
  filterBinderEntries,
  paginate,
} from "../components/book/binder-model.js";
import { LONG_YIELD_CARD_IDS, SHORT_YIELD_CARD_IDS, TIMED_YIELD_CARD_IDS } from "../domain/card-tags.ts";
import { evaluateBookDeck } from "../book-engine.js";
import { evaluateWidgetViews, WIDGET_MANIFESTS } from "../domain/widgets-engine.ts";

const slots = catalog.filter((c) => c.type === "slot");
const [mine, theirs] = slots;
const owned = new Map([[`${mine.id}-normal`, 2]]);
const entries = buildBinderEntries({ cards: catalog, owned, deck: [mine.id] });
const byId = (id) => entries.find((e) => e.id === String(id));

test("binder: hides all 4 GM Easter eggs initially (166 regular sleeves) and reveals them only once unlocked", () => {
  assert.equal(entries.length, catalog.filter((c) => c.type !== "gm").length);
  assert.equal(entries.length, 166);
  assert.equal(byId(mine.id).owned, true);
  assert.equal(byId(mine.id).copies, 2);
  assert.equal(byId(mine.id).inDeck, true);
  assert.equal(byId(theirs.id).owned, false);
  assert.equal(byId(theirs.id).discovered, false);

  const unlockedEntries = buildBinderEntries({
    cards: catalog,
    owned,
    deck: [mine.id],
    gmUnlocked: ["-003", "-000"],
    catalogUnlocked: ["032"],
  });
  assert.equal(unlockedEntries.length, 168);
  assert.equal(binderTabStats(unlockedEntries).gm.total, 2);
  const depleted032 = unlockedEntries.find((e) => e.id === "032");
  assert.equal(depleted032.discovered, true);
  assert.equal(depleted032.owned, false);
  assert.equal(depleted032.depleted, true);
  assert.equal(depleted032.deckCard, false);
});

test("binder: undiscovered cards never match rarity, affix or name search (no spoilers)", () => {
  const unknown = byId(theirs.id);
  const rank = unknown.tier.id;
  assert.ok(!filterBinderEntries(entries, { rank }).some((e) => e.id === unknown.id));
  for (const affix of ["base", "mult", "page", "chain", "growth", "luck"]) {
    assert.ok(!filterBinderEntries(entries, { affix }).some((e) => !e.discovered), affix);
  }
  assert.ok(!filterBinderEntries(entries, { query: theirs.name }).some((e) => e.id === unknown.id));
  // ...but their number still finds the empty sleeve.
  assert.ok(filterBinderEntries(entries, { query: String(theirs.number) }).some((e) => e.id === unknown.id));
});

test("binder: tabs, status filters and pagination", () => {
  const stats = binderTabStats(entries);
  for (const tab of BINDER_TABS) assert.ok(stats[tab.id], tab.id);
  assert.equal(stats.all.total, catalog.filter((c) => c.type !== "gm").length);
  assert.ok(filterBinderEntries(entries, { tab: "all" }).every((e) => e.card.type !== "gm"));
  assert.equal(stats.gm.total, 0);
  assert.equal(stats.slot.owned, 1);
  assert.deepEqual(filterBinderEntries(entries, { status: "owned", tab: "slot" }).map((e) => e.id), [String(mine.id)]);
  assert.ok(filterBinderEntries(entries, { tab: "spell" }).every((e) => e.card.type === "spell"));
  const pages = paginate(entries);
  assert.equal(pages.length, Math.ceil(166 / PER_PAGE));
  assert.deepEqual(paginate([]), [[]]);
});

test("binder: owned growth cards carry their copy-based level (cardExp), unowned ones never do", () => {
  const advisor = catalog.find((c) => String(c.id) === "016");
  const egg = catalog.find((c) => String(c.id) === "037");
  const own = new Map([["016-normal", 1]]);
  const list = buildBinderEntries({ cards: catalog, owned: own, deck: [], cardExp: { "016": 6, "037": 3 } });
  const s = list.find((e) => e.id === "016");
  assert.equal(s.exclusive.level, 3);
  assert.equal(list.find((e) => e.id === String(egg.id)).growth, null);
  assert.ok(filterBinderEntries(list, { affix: "growth" }).some((e) => e.id === String(advisor.id)));
});

test("binder behavior filters expose creature, gem, short/long/timed yield and Book space sources", () => {
  const ids = ["022", "037", "049", "073", "081", "030", "035", "080", "673", "002", "039", "057", "066"];
  const ownedAll = new Map(ids.map((id) => [`${id}-normal`, 1]));
  const list = buildBinderEntries({ cards: catalog, owned: ownedAll, deck: ids, cardExp: { "002": 24 } });
  const filtered = (affix) => filterBinderEntries(list, { tab: "all", status: "owned", affix });

  assert.ok(filtered("creature").some((entry) => entry.id === "049"));
  assert.ok(filtered("gem").some((entry) => entry.id === "081"));
  assert.ok(filtered("yield_short").some((entry) => entry.id === "022"));
  assert.ok(filtered("yield_long").some((entry) => entry.id === "037"));
  assert.ok(filtered("yield_timed").some((entry) => entry.id === "022"));
  assert.ok(filtered("yield_timed").some((entry) => entry.id === "037"));

  const space = filtered("page");
  assert.ok(space.find((entry) => entry.id === "002").spaceSources.includes("使 Book! 书页容量额外增加 6 页"));
  for (const id of ["002", "035", "039", "057", "066", "080", "673"]) assert.ok(space.some((entry) => entry.id === id), id);
  assert.ok(space.find((entry) => entry.id === "035").spaceSources.includes("变色龙猫固定扩容"));
  assert.ok(space.find((entry) => entry.id === "030").spaceSources.includes("不占页卡牌"));
});

test("binder timed-yield tags follow widget manifests and include passive Sleeping Girl support", () => {
  for (const [id, manifest] of Object.entries(WIDGET_MANIFESTS)) {
    if (manifest.isTimedOutput) assert.equal(TIMED_YIELD_CARD_IDS.has(id), true, id);
  }
  assert.equal(TIMED_YIELD_CARD_IDS.has("004"), false, "hot-spring heat is not a yield widget");
  assert.equal(TIMED_YIELD_CARD_IDS.has("047"), true, "047 speeds timed and long-cycle production");
  assert.equal(SHORT_YIELD_CARD_IDS.has("047"), false);
  assert.equal(LONG_YIELD_CARD_IDS.has("047"), false);
});

test("the binder, dock and workbench distinguish fractional warmth, a ready egg and a hatched egg", () => {
  const id = "037";
  const cards = catalog.filter(card => card.id === id);
  const owned = new Map([[id + "-normal", 1]]);
  const ownedCardIds = new Set([id]);
  const catalogById = new Map([[id, cards[0]]]);
  for (const [progress, exp, hatched] of [[10.96, 10, false], [24, 10, false], [24, 24, true]]) {
    const state = {
      schemaVersion: 6, deck: [id], cardExp: { [id]: exp },
      widgets: { [id]: { cardId: id, hatched, progress } },
    };
    const card = buildBinderEntries({ ...state, cards, owned })[0];
    const slot = evaluateBookDeck({ bookState: state, catalogById, ownedCardIds }).slots[0];
    const widget = evaluateWidgetViews(state, { ownedCardIds, now: 1_800_000_000_000 }).find(view => view.cardId === id);
    for (const g of [card.growth, slot.growth]) {
      assert.equal(g.awakened, hatched);
      assert.equal(g.exp, progress);
    }
    if (hatched) {
      assert.match(card.primary.effectLine, /全队提速/);
      assert.match(slot.exclusiveAffix.text, /全队提速/);
      assert.equal(widget.actionLabel, "已觉醒");
    } else {
      assert.doesNotMatch(card.primary.effectLine, /全队提速/);
      assert.doesNotMatch(slot.exclusiveAffix.text, /全队提速/);
      assert.equal(widget.progressLabel, progress + "/24");
      assert.equal(widget.actionLabel, progress === 24 ? "破壳" : "温养");
    }
  }
});
