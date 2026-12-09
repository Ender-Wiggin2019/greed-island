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

const slots = catalog.filter((c) => c.type === "slot");
const [mine, theirs] = slots;
const owned = new Map([[`${mine.id}-normal`, 2]]);
const entries = buildBinderEntries({ cards: catalog, owned, deck: [mine.id] });
const byId = (id) => entries.find((e) => e.id === String(id));

test("binder: one sleeve per card, ownership and deck flags come from the save", () => {
  assert.equal(entries.length, catalog.length);
  assert.equal(byId(mine.id).owned, true);
  assert.equal(byId(mine.id).copies, 2);
  assert.equal(byId(mine.id).inDeck, true);
  assert.equal(byId(theirs.id).owned, false);
  assert.equal(byId(theirs.id).discovered, false);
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
  assert.equal(stats.gm.total, catalog.filter((c) => c.type === "gm").length);
  assert.equal(stats.slot.owned, 1);
  assert.deepEqual(filterBinderEntries(entries, { status: "owned", tab: "slot" }).map((e) => e.id), [String(mine.id)]);
  assert.ok(filterBinderEntries(entries, { tab: "spell" }).every((e) => e.card.type === "spell"));
  const pages = paginate(entries);
  assert.equal(pages.length, Math.ceil(catalog.length / PER_PAGE));
  assert.deepEqual(paginate([]), [[]]);
});

test("binder: owned growth cards carry their level (cardExp), unowned ones never do", () => {
  const shears = catalog.find((c) => String(c.id) === "014");
  const egg = catalog.find((c) => String(c.id) === "037");
  const own = new Map([["014-normal", 1]]);
  const list = buildBinderEntries({ cards: catalog, owned: own, deck: [], cardExp: { "014": 16, "037": 3 } });
  const s = list.find((e) => e.id === "014");
  assert.equal(s.growth.level, 3);
  assert.equal(s.growth.nextExp, 30);
  assert.equal(s.exclusive.level, 3);
  assert.equal(list.find((e) => e.id === String(egg.id)).growth, null);
  assert.ok(filterBinderEntries(list, { affix: "growth" }).some((e) => e.id === String(shears.id)));
});
