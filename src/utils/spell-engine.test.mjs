import test from "node:test";
import assert from "node:assert/strict";
import {
  SPELLS, SPELL_ORDER, NPCS, EVENTS, EVENT_IDS, RELICS, MAX_RELICS, RESERVED_CARD_IDS,
  spellInventory, castSpell, buildTravelRoster, startBattle, battleAction, battleView,
  startEvent, chooseEvent, eventView, relicView,
  relicsOnPackOpen, relicsOnHarvest, relicsOnBattleWin, salvageDuplicates,
  genieWish, genieWishes, buildAdventurePanel,
} from "../spell-engine.js";

/* ---------- fixtures ---------- */

function makeRng(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const RESERVED = [
  ["000", "支配者的祝福", "SS"], ["002", "一坪的海岸线", "SS"], ["017", "大天使的气息", "SS"],
  ["005", "神隐之洞", "S"], ["008", "不可思议之池", "S"], ["015", "任性魔神", "S"],
  ["031", "给死者的往返明信片", "S"], ["035", "变色龙猫", "S"], ["046", "金粉少女", "A"],
  ["053", "国王白大甲虫", "A"], ["054", "千年凤蝶", "A"], ["077", "召唤美的绿宝石", "S"],
  ["079", "彩虹钻石", "A"], ["092", "影武者套票", "S"], ["099", "佣人熊猫", "S"],
].map(([id, name, rank]) => ({ id, name, rank, type: "slot" }));

const REGULAR = [
  ["001", "一坪的密林", "SS", "slot"], ["081", "蓝色行星", "SS", "slot"], ["007", "怀孕之石", "S", "slot"],
  ["085", "替身之铠", "S", "slot"], ["003", "涌水之壶", "A", "slot"], ["006", "产酒之泉", "A", "slot"],
  ["022", "脱拉A梦", "A", "slot"], ["048", "香气少女", "A", "slot"], ["011", "黄金天秤", "B", "slot"],
  ["014", "断缘之剪", "B", "slot"], ["021", "骷髅眼镜", "B", "slot"], ["025", "风险骰子", "B", "slot"],
  ["084", "圣骑士的首饰", "D", "slot"], ["585", "泡泡马", "C", "item"], ["263", "健康的村民", "C", "item"],
  ["163", "生病的村民", "F", "item"], ["21449", "石头", "H", "item"], ["14170", "汽油", "H", "item"],
  ["unnumbered-cursed-statue-of-lady-luck", "幸运女神的诅咒雕像", "—", "item"],
].map(([id, name, rank, type]) => ({ id, name, rank, type }));

const SPELL_CARDS = Object.values(SPELLS).map((s) => ({ id: s.id, name: s.name, rank: s.rank, type: "spell" }));
const GM = [{ id: "-000", name: "秩序", rank: "—", type: "gm" }];
const CATALOG = [...RESERVED, ...REGULAR, ...SPELL_CARDS, ...GM];
const catalogById = new Map(CATALOG.map((c) => [c.id, c]));
// regular = non-gm, non-reserved (spells included on purpose: the engine must filter by type)
const regularCards = [...REGULAR, ...SPELL_CARDS];

const AFFIX_POOL = ["gilt", "radiance", "quest", "crystal", "keen", "ward", "breaker", "foil"];
const AFFIX_RANKS = ["D", "B", "A", "S", "SS"];
const helpers = {
  rollAffixesForPull(card, variant = "normal", random = Math.random) {
    const n = variant === "alt" ? 2 : 1;
    const out = [];
    const used = new Set();
    let guard = 0;
    while (out.length < n && guard < 50) {
      guard += 1;
      const id = AFFIX_POOL[Math.floor(random() * AFFIX_POOL.length)];
      if (used.has(id)) continue;
      used.add(id);
      out.push({ id, rank: AFFIX_RANKS[Math.floor(random() * 3)] });
    }
    return out;
  },
  mergeRolledAffixes(entry, rolled, hasAlt = false) {
    const unlocked = (entry?.unlocked || []).map((a) => ({ ...a }));
    const equipped = [...(entry?.equipped || [])];
    const outcomes = [];
    for (const r of rolled) {
      const hit = unlocked.find((a) => a.id === r.id);
      if (!hit) {
        unlocked.push({ ...r });
        if (equipped.length < (hasAlt ? 2 : 1)) equipped.push(r.id);
        outcomes.push({ ...r, status: "new" });
      } else if (AFFIX_RANKS.indexOf(r.rank) > AFFIX_RANKS.indexOf(hit.rank)) {
        hit.rank = r.rank;
        outcomes.push({ ...r, status: "upgraded" });
      } else outcomes.push({ ...r, status: "duplicate" });
    }
    return { entry: { unlocked, equipped }, outcomes };
  },
  upgradeAffixRank(rank, steps = 1) {
    const i = Math.max(0, AFFIX_RANKS.indexOf(rank));
    return AFFIX_RANKS[Math.min(AFFIX_RANKS.length - 1, i + steps)];
  },
  cardMaxAffixSlots(hasAlt) { return hasAlt ? 2 : 1; },
};

function makeBook(extra = {}) {
  return {
    bookVersion: 2, rulesVersion: 4, deck: [], cardAffixes: {}, spellsUsed: {}, wishesUsed: 0,
    effects: { signpost: null, nextPack: { extraCards: 0, unownedBoost: false }, clue: null },
    adventure: { battle: null, event: null, relics: [], visited: [], met: [], lastNpc: null, goldDust: 0 },
    stats: { harvests: 0, battlesWon: 0, eventsDone: 0, spellsCast: 0, newCards: 0 },
    shatteredLog: [],
    ...extra,
  };
}

function seedPreopenedArena(bookState) {
  bookState.islandMap = {
    ...(bookState.islandMap || {}),
    unlocked: true,
    gateVersion: 2,
    unlockedSites: [...new Set([...(bookState.islandMap?.unlockedSites || []), "nen_arena"])],
  };
  return bookState;
}

function ownedFrom(collection) {
  const s = new Set();
  for (const [k, v] of Object.entries(collection)) if (v > 0) s.add(k.split("|")[0]);
  return s;
}

function makeCtx({ collection = {}, wallet = 500, seed = 7, random = null, battleMods = {}, eventMods = {} } = {}) {
  return {
    random: random || makeRng(seed),
    now: 1_765_000_000_000,
    wallet,
    collection,
    owned: ownedFrom(collection),
    catalogById,
    regularCards,
    helpers,
    battleMods,
    eventMods,
  };
}

/** What the API would do with a Delta's collection part. */
function applyCollection(collection, delta) {
  for (const c of delta.collection) {
    const key = `${c.cardId}|${c.variant}`;
    collection[key] = (collection[key] || 0) + c.delta;
  }
  return collection;
}

function allSpells(n = 5) {
  return Object.fromEntries(SPELL_ORDER.map((id) => [`${id}|normal`, n]));
}

function eventKinds(delta) {
  return Object.fromEntries((delta.adventureEvents || []).map((e) => [e.kind, e.amount]));
}

/* ---------- 1. spell catalogue & inventory ---------- */

test("all 40 spells (1001-1040) are defined with a phase, group and one-line text", () => {
  const ids = Array.from({ length: 40 }, (_, i) => String(1001 + i));
  assert.deepEqual([...SPELL_ORDER].sort(), ids);
  const byPhase = { tool: 0, start: 0, battle: 0 };
  for (const id of ids) {
    const s = SPELLS[id];
    assert.ok(s, `spell ${id} defined`);
    assert.ok(["tool", "start", "battle"].includes(s.phase), `${id} phase`);
    assert.ok(s.text && s.text.length <= 30, `${id} short text`);
    byPhase[s.phase] += 1;
  }
  assert.deepEqual(byPhase, { tool: 10, start: 6, battle: 24 });
  assert.equal(SPELLS["1037"].needsTarget, "ownedCard");
  assert.equal(SPELLS["1030"].needsTarget, "regularCard");
});

test("spellInventory = copies (both variants) - spellsUsed, only positive entries", () => {
  const collection = { "1001|normal": 2, "1001|alt": 1, "1005|normal": 1, "1003|normal": 1, "022|normal": 3 };
  const book = makeBook({ spellsUsed: { 1001: 1, 1003: 1 } });
  const inv = spellInventory(collection, book, catalogById);
  assert.deepEqual(inv.map((s) => [s.id, s.count]), [["1005", 1], ["1001", 2]]);
  const peek = inv.find((s) => s.id === "1001");
  assert.equal(peek.phase, "battle");
  assert.equal(peek.name, "偷窥");
  assert.equal(inv.find((s) => s.id === "1005").phase, "start");
});

test("casting consumes only spellsUsed and never touches the spell's collection key", () => {
  const collection = { "1020|normal": 1 };
  const book = makeBook();
  const ctx = makeCtx({ collection });
  const d = castSpell(book, { spellId: "1020" }, ctx);
  assert.equal(book.spellsUsed["1020"], 1);
  assert.equal(book.stats.spellsCast, 1);
  assert.equal(d.coins, 25);
  assert.deepEqual(d.freePacks, { pure_slot: 1 });
  assert.deepEqual(d.packs, ["pure_slot"]);
  assert.ok(!d.collection.some((c) => c.cardId === "1020"));
  assert.equal(spellInventory(collection, book, catalogById).length, 0);
  assert.throws(() => castSpell(book, { spellId: "1020" }, ctx), (e) => e.code === "SPELL_UNAVAILABLE" && e.status === 409);
});

test("castSpell validation errors carry code and status and consume nothing", () => {
  const collection = { ...allSpells(1), "003|normal": 1 };
  const book = makeBook();
  const ctx = makeCtx({ collection });
  assert.throws(() => castSpell(book, { spellId: "9999" }, ctx), (e) => e.code === "SPELL_UNKNOWN" && e.status === 400);
  assert.throws(() => castSpell(book, { spellId: "1006" }, ctx), (e) => e.code === "SPELL_WRONG_PHASE" && e.status === 400);
  assert.throws(() => castSpell(book, { spellId: "1024" }, ctx), (e) => e.code === "SPELL_TARGET_REQUIRED" && e.status === 400);
  assert.throws(() => castSpell(book, { spellId: "1024", cardId: "081" }, ctx), (e) => e.code === "SPELL_TARGET_INVALID");
  assert.throws(() => castSpell(book, { spellId: "1009" }, ctx), (e) => e.code === "SPELL_NO_TARGET" && e.status === 409);
  assert.deepEqual(book.spellsUsed, {});
});

test("start spells refuse while a battle or an event is active", () => {
  const collection = allSpells(2);
  const book = makeBook();
  const ctx = makeCtx({ collection });
  startBattle(book, { mode: "magnet" }, ctx);
  for (const id of ["1005", "1017", "1027", "1039", "1016"]) {
    assert.throws(() => castSpell(book, { spellId: id }, ctx), (e) => e.code === "ADVENTURE_BUSY" && e.status === 409);
  }
  book.adventure.battle = null;
  startEvent(book, { mode: "accompany" }, ctx);
  assert.throws(() => castSpell(book, { spellId: "1005" }, ctx), (e) => e.code === "ADVENTURE_BUSY");
  assert.deepEqual(book.spellsUsed, {});
  // tool spells stay usable while busy
  const d = castSpell(book, { spellId: "1020" }, ctx);
  assert.equal(d.coins, 25);
});

/* ---------- tool spells ---------- */

test("1037 再生 keeps one copy of each owned variant and pays coins by rank", () => {
  const collection = { "1037|normal": 2, "003|normal": 4, "003|alt": 2, "011|normal": 1 };
  const book = makeBook();
  const ctx = makeCtx({ collection });
  const d = castSpell(book, { spellId: "1037", cardId: "003" }, ctx);
  assert.equal(d.coins, 3 * 24 + 1 * 48);
  applyCollection(collection, d);
  assert.equal(collection["003|normal"], 1);
  assert.equal(collection["003|alt"], 1);
  assert.throws(() => castSpell(book, { spellId: "1037", cardId: "011" }, makeCtx({ collection })), (e) => e.code === "SPELL_TARGET_INVALID");
  assert.equal(book.spellsUsed["1037"], 1);
});

test("1024 看破 and 1010 拟态 roll + merge affixes through ctx.helpers", () => {
  const collection = { "1024|normal": 1, "1010|normal": 2, "003|normal": 1, "000|normal": 1 };
  const book = makeBook({ cardAffixes: { "003": { unlocked: [{ id: "gilt", rank: "B" }], equipped: ["gilt"] } } });
  const ctx = makeCtx({ collection, seed: 3 });
  const d1 = castSpell(book, { spellId: "1024", cardId: "003" }, ctx);
  assert.ok(d1.affix && d1.affix.id !== "gilt", "a new affix id");
  assert.equal(book.cardAffixes["003"].unlocked.length, 2);
  assert.deepEqual(d1.collection, []);

  const d2 = castSpell(book, { spellId: "1010", cardId: "003" }, ctx);
  assert.deepEqual(d2.collection, [{ cardId: "003", variant: "normal", delta: 1 }]);
  assert.deepEqual(d2.cards, [{ id: "003", variant: "normal" }]);
  assert.ok(book.cardAffixes["003"].unlocked.length >= 2);
  assert.throws(() => castSpell(book, { spellId: "1010", cardId: "000" }, ctx), (e) => e.code === "SPELL_TARGET_INVALID");
});

test("1030 路标 / 1031 解析 / 1038 名单 write effects", () => {
  const collection = { "1030|normal": 1, "1031|normal": 1, "1038|normal": 1 };
  const book = makeBook();
  const ctx = makeCtx({ collection });
  castSpell(book, { spellId: "1030", cardId: "081" }, ctx);
  assert.deepEqual(book.effects.signpost, { cardId: "081", packsLeft: 3 });
  assert.throws(() => castSpell(makeBook(), { spellId: "1030", cardId: "000" }, makeCtx({ collection })), (e) => e.code === "SPELL_TARGET_INVALID");

  const d = castSpell(book, { spellId: "1031" }, ctx);
  assert.equal(book.effects.nextPack.extraCards, 1);
  assert.ok(EVENTS[book.effects.clue].kind === "reserved");
  assert.equal(d.clue, book.effects.clue);

  const first = book.effects.clue;
  castSpell(book, { spellId: "1038" }, ctx);
  assert.equal(book.effects.nextPack.unownedBoost, true);
  assert.notEqual(book.effects.clue, first);
  // the clue decides the next event
  const clue = book.effects.clue;
  const ev = startEvent(book, { mode: "accompany" }, ctx);
  assert.equal(ev.id, clue);
  assert.equal(book.effects.clue, null);
});

test("1034 净化 heals 163 -> 263, repairs broken 072 machine, defuses countdown, and has zero legacy crystal text", () => {
  const collection = { "1034|normal": 1, "163|normal": 1 };
  const book = makeBook({
    widgets: { "072": { cardId: "072", custom: { broken: true } } },
  });
  book.adventure.relics.push({ id: "countdown", value: 2 });
  const d = castSpell(book, { spellId: "1034", cardId: "163" }, makeCtx({ collection }));
  assert.equal(d.healedVillager, true);
  assert.equal(d.repairedMachine, true);
  assert.equal(book.widgets["072"].custom.broken, false);
  assert.ok(d.cards.some((c) => c.id === "263"));
  assert.equal(book.adventure.relics.length, 0);
  assert.equal(d.freePacks.full_art, 1);
});

test("v6 duel mechanics: 034 choose-target steal, 028 turn-1 random enemy, 21449 stone decoy & 086 bow arrow safe escape", () => {
  const collection = { ...allSpells(2), "21449|normal": 1, "086|normal": 1 };
  const book = makeBook({
    deck: ["086"],
    consumables: { "086": { remaining: 2, max: 10, lockedByRepair: false } },
  });
  const ctx = makeCtx({
    collection,
    battleMods: { stealChooseCard: true, firstTurnRandomEnemy: true, stoneDecoy: true },
  });
  const st = startBattle(book, { mode: "magnet" }, ctx);
  st.pouch.coins = 75;
  st.pouch.cards = [
    { id: "022", variant: "normal", rank: "A", type: "slot", revealed: true },
    { id: "048", variant: "normal", rank: "A", type: "slot", revealed: true },
  ];
  // 034 万能问卷 picks exact card index 1 (048)!
  const stealRes = battleAction(book, { kind: "spell", spellId: "1006", targetPouchIndex: 1 }, ctx);
  assert.equal(st.loot.cards[0].id, "048");
  assert.ok(stealRes.log.some((l) => /见异思迁遥控器/.test(l.text)));

  // 086 挫折之弓 shoots 1 arrow to safely escape keeping stolen loot (not an instant win sweep)
  if (!stealRes.ended) {
    const bowEscape = battleAction(book, { kind: "bow_arrow" }, ctx);
    assert.equal(bowEscape.ended, true);
    assert.equal(bowEscape.outcome.result, "escaped");
    assert.deepEqual(bowEscape.outcome.cards.map((c) => c.id), ["048"]);
    assert.equal(bowEscape.outcome.coins, 0);
    assert.equal(book.consumables["086"].remaining, 1);
    assert.equal(Number(book.stats.opponentsBanished || 0), 0);
  }

  // Without 086 equipped in active duel armory, bowArrows is 0 and bow_arrow is rejected
  startBattle(book, { mode: "magnet" }, { ...ctx, activeArmory: [] });
  assert.equal(battleView(book.adventure.battle, { ...ctx, bookState: book, activeArmory: [] }).player.bowArrows, 0);
  assert.throws(
    () => battleAction(book, { kind: "bow_arrow" }, { ...ctx, activeArmory: [] }),
    { code: "BOW_NOT_EQUIPPED" },
  );

  // Shooting the final arrow leaves 086 at 0/10 in collection & deck for 036 Repair Shop
  const lastEscape = battleAction(book, { kind: "bow_arrow" }, { ...ctx, activeArmory: [{ id: "086" }] });
  assert.equal(lastEscape.outcome.result, "escaped");
  assert.equal(book.consumables["086"].remaining, 0);
  assert.deepEqual(lastEscape.delta.collection, []);
  assert.ok(book.deck.includes("086"));
});

test("1032 宝签 and 1040 通讯 grant regular cards (1040: unowned B/A slot)", () => {
  const collection = { "1032|normal": 1, "1040|normal": 1, "003|normal": 1 };
  const book = makeBook();
  const ctx = makeCtx({ collection, seed: 11 });
  const d1 = castSpell(book, { spellId: "1032" }, ctx);
  assert.equal(d1.cards.length, 1);
  const c1 = catalogById.get(d1.cards[0].id);
  assert.ok(["slot", "item"].includes(c1.type) && !RESERVED_CARD_IDS.has(c1.id));
  const d2 = castSpell(book, { spellId: "1040" }, ctx);
  const c2 = catalogById.get(d2.cards[0].id);
  assert.ok(["A", "B"].includes(c2.rank) && c2.type === "slot");
  assert.notEqual(c2.id, "003");
});

/* ---------- start spells ---------- */

test("start spells open battles/events and moving spells emit moveSpell", () => {
  const collection = allSpells(3);
  const book = makeBook();
  const ctx = makeCtx({ collection });
  const d = castSpell(book, { spellId: "1005" }, ctx);
  assert.ok(book.adventure.battle);
  assert.ok(d.battle && d.battle.name);
  assert.deepEqual(eventKinds(d), { moveSpell: 1 });

  book.adventure.battle = null;
  for (let seed = 1; seed <= 12; seed += 1) {
    const b = makeBook();
    const dc = castSpell(b, { spellId: "1017" }, makeCtx({ collection, seed }));
    assert.ok(NPCS[b.adventure.battle.npcId].tier >= 2, "clash picks a stronger NPC");
    assert.deepEqual(dc.adventureEvents, []);
    assert.equal(b.adventure.battle.npc.alert, 1, "clash starts at alert 1 (wary)");
    assert.equal("resolve" in b.adventure.battle.npc, false, "no legacy resolve field");
  }

  const tracked = makeBook();
  tracked.adventure.lastNpc = "sub";
  castSpell(tracked, { spellId: "1027" }, makeCtx({ collection }));
  assert.equal(tracked.adventure.battle.npcId, "sub");
  assert.ok(battleView(tracked.adventure.battle, makeCtx({ collection })).intent, "tracked opponent shows his first move");

  const de = castSpell(book, { spellId: "1039" }, ctx);
  assert.ok(book.adventure.event && de.event.title);
  assert.deepEqual(eventKinds(de), { moveSpell: 1 });
  book.adventure.event = null;
  const dr = castSpell(book, { spellId: "1009" }, ctx);
  assert.ok(book.adventure.visited.includes(dr.event.id));
  assert.deepEqual(dr.adventureEvents, []);
});

/* ---------- battles ---------- */

function fight(book, ctx, pickSpell, maxSteps = 20) {
  const deltas = [];
  let res = null;
  for (let i = 0; i < maxSteps; i += 1) {
    res = battleAction(book, pickSpell(i), ctx);
    deltas.push(res.delta);
    if (res.ended) break;
  }
  return { res, deltas };
}

test("a full battle to a win pays loot + purse through the Delta", () => {
  const collection = { "1021|normal": 12 };
  const book = makeBook();
  const ctx = makeCtx({ collection, wallet: 300, seed: 5, battleMods: { ignoreWall: true, immuneTeleport: true } });
  startBattle(book, { mode: "magnet", npcId: "bara" }, ctx);
  const { res, deltas } = fight(book, ctx, () => ({ kind: "spell", spellId: "1021" }));
  assert.equal(res.ended, true);
  assert.equal(res.outcome.result, "win");
  assert.equal(res.battle, null);
  assert.equal(book.adventure.battle, null);
  assert.equal(book.stats.battlesWon, 1);
  assert.deepEqual(book.adventure.met, ["bara"]);
  assert.equal(book.adventure.lastNpc, "bara");
  assert.equal(eventKinds(res.delta).battleWin, 1);
  assert.ok(res.outcome.cards.length >= 1);
  assert.ok(res.delta.collection.every((c) => c.delta > 0));
  assert.ok(res.outcome.coins > 0);
  assert.ok(deltas.every((d) => d.collection.every((c) => c.delta > 0)), "never removes existing cards");
  assert.ok(res.log.length > 0 && res.log.every((l) => ["you", "npc", "sys"].includes(l.who) && l.text));
});

test("battles are deterministic for the same seed", () => {
  const run = () => {
    const book = makeBook();
    const ctx = makeCtx({ collection: { "1006|normal": 10, "1003|normal": 10 }, seed: 42 });
    startBattle(book, { mode: "magnet" }, ctx);
    return fight(book, ctx, (i) => ({ kind: "spell", spellId: i % 2 ? "1003" : "1006" })).res;
  };
  assert.deepEqual(run(), run());
});

test("escape: alwaysFlee succeeds, keeps loot and 086 knocks a pouch card loose", () => {
  const collection = { "1006|normal": 2 };
  const book = makeBook();
  const ctx = makeCtx({ collection, battleMods: { alwaysFlee: true, dropLootOnFlee: true } });
  startBattle(book, { mode: "magnet", npcId: "forger" }, ctx);
  assert.equal(battleView(book.adventure.battle, ctx).fleeChance, 100);
  const res = battleAction(book, { kind: "flee" }, ctx);
  assert.equal(res.ended, true);
  assert.equal(res.outcome.result, "escaped");
  assert.ok(res.outcome.cards.length >= 1);
  assert.equal(book.stats.battlesWon, 0);
  assert.equal(book.adventure.lastNpc, "forger");
});

test("flee chance: base 35, calm alert-0 +15, keen/veil/stun/fail bonuses, tier-3 penalty", () => {
  const book = makeBook();
  const ctx = makeCtx({ battleMods: { fleeBonus: 20 } });
  startBattle(book, { npcId: "rookie" }, ctx);
  // Alert 0 (松懈) adds +15% escape safety: 35 + 15 + 20 = 70; without bonus: 50
  assert.equal(battleView(book.adventure.battle, ctx).fleeChance, 70);
  assert.equal(battleView(book.adventure.battle, makeCtx()).fleeChance, 50);
  // Once alert >= 1, calm bonus disappears -> base 35
  book.adventure.battle.npc.alert = 1;
  assert.equal(battleView(book.adventure.battle, ctx).fleeChance, 55);
  assert.equal(battleView(book.adventure.battle, makeCtx()).fleeChance, 35);
  book.adventure.battle.flags.fleeFails = 2;
  assert.equal(battleView(book.adventure.battle, makeCtx()).fleeChance, 65);
  book.adventure.battle.player.veil = 1;
  assert.equal(battleView(book.adventure.battle, makeCtx()).fleeChance, 90);
  const b3 = makeBook();
  startBattle(b3, { npcId: "genthru" }, makeCtx());
  b3.adventure.battle.npc.alert = 1;
  assert.equal(battleView(b3.adventure.battle, makeCtx()).fleeChance, 25);
  // a failed flee lets the NPC grab something
  const b4 = makeBook();
  const ctx4 = makeCtx({ random: () => 0.99, wallet: 1000 });
  startBattle(b4, { npcId: "pickpocket" }, ctx4);
  b4.adventure.battle.intent = { kind: "wall" };
  const r = battleAction(b4, { kind: "flee" }, ctx4);
  assert.equal(r.ended, false);
  assert.equal(r.delta.coins, -30);
});

test("5-beat limit: the NPC leaves and the player keeps the loot", () => {
  const collection = { "1003|normal": 10 };
  const book = makeBook();
  const ctx = makeCtx({ collection, seed: 9, battleMods: { immuneTeleport: true } });
  startBattle(book, { npcId: "rookie" }, ctx);
  const { res, deltas } = fight(book, ctx, () => ({ kind: "spell", spellId: "1003" }));
  assert.equal(res.outcome.result, "left");
  assert.equal(deltas.length, 5);
  assert.equal(book.spellsUsed["1003"], 5);
  assert.equal(book.adventure.battle, null);
});

test("NPC steal takes loot back first, then <=10% wallet capped at 30, never existing cards", () => {
  const collection = { "1001|normal": 5 };
  const book = makeBook();
  startBattle(book, { npcId: "pickpocket" }, makeCtx({ collection }));
  const b = book.adventure.battle;
  b.loot.cards.push({ id: "003", variant: "normal", rank: "A", type: "slot" });
  b.intent = { kind: "steal" };
  let r = battleAction(book, { kind: "spell", spellId: "1001" }, makeCtx({ collection, wallet: 1000 }));
  assert.equal(r.delta.coins, 0);
  assert.equal(b.loot.cards.length, 0);
  assert.ok(b.pouch.cards.some((c) => c.id === "003" && c.revealed));
  assert.equal(eventKinds(r.delta).robbed, 1);
  assert.deepEqual(r.delta.collection, []);

  b.intent = { kind: "steal" };
  r = battleAction(book, { kind: "spell", spellId: "1001" }, makeCtx({ collection, wallet: 1000 }));
  assert.equal(r.delta.coins, -30);

  b.intent = { kind: "rob", charged: true };
  b.npc.charged = true;
  r = battleAction(book, { kind: "spell", spellId: "1001" }, makeCtx({ collection, wallet: 100 }));
  assert.equal(r.delta.coins, -10, "a doubled rob still respects the 10% cap");
  assert.equal(b.walletLost, 40);
  assert.deepEqual(r.delta.collection, []);
});

test("084 wallToReflect turns 防壁 into 反射 and deflects a steal", () => {
  const collection = { "1003|normal": 1 };
  const book = makeBook();
  const ctx = makeCtx({ collection, battleMods: { wallToReflect: true } });
  startBattle(book, { npcId: "pickpocket" }, ctx);
  const b = book.adventure.battle;
  const pouchBefore = b.pouch.cards.length;
  b.intent = { kind: "steal" };
  const r = battleAction(book, { kind: "spell", spellId: "1003" }, ctx);
  assert.equal(b.player.wall, 0);
  assert.equal(eventKinds(r.delta).deflect, 1);
  assert.equal(b.loot.cards.length, 1);
  assert.equal(b.pouch.cards.length, pouchBefore - 1);
  assert.equal(r.delta.coins, 0);
});

test("ward shields block, npcWontSteal never rolls steals, first spell can be free", () => {
  const collection = { "1001|normal": 1, "1028|normal": 3 };
  const book = makeBook();
  const ctx = makeCtx({ collection, wallet: 1000, battleMods: { shields: 1, firstSpellFreeChance: 1 } });
  startBattle(book, { npcId: "pickpocket" }, ctx);
  book.adventure.battle.intent = { kind: "steal" };
  const r = battleAction(book, { kind: "spell", spellId: "1001" }, ctx);
  assert.equal(eventKinds(r.delta).block, 1);
  assert.equal(r.delta.coins, 0);
  assert.equal(book.spellsUsed["1001"] || 0, 0, "027 made the first spell free");
  assert.equal(book.stats.spellsCast, 1);

  const calm = makeBook();
  const cctx = makeCtx({ collection, seed: 4, battleMods: { npcWontSteal: true } });
  startBattle(calm, { npcId: "pickpocket" }, cctx);
  for (let i = 0; i < 3; i += 1) {
    assert.ok(!["steal", "rob"].includes(calm.adventure.battle.intent.kind));
    const rr = battleAction(calm, { kind: "spell", spellId: "1028" }, cctx);
    if (rr.ended) break;
  }
});

test("battle mods: doubleCast/pass, stun, probe, rememberNpc, stealCount+revenge, counter, curse, allies, peek spell", () => {
  const collection = { "1001|normal": 4, "1007|normal": 4, "1003|normal": 4, "1006|normal": 4 };

  // 091 doubleCast: first spell does not end the turn; "pass" only mid-turn
  const dc = makeBook();
  const dctx = makeCtx({ collection, battleMods: { doubleCast: true } });
  startBattle(dc, { npcId: "tsezguerra" }, dctx);
  assert.throws(() => battleAction(dc, { kind: "pass" }, dctx), (e) => e.code === "ACTION_INVALID");
  const first = battleAction(dc, { kind: "spell", spellId: "1003" }, dctx);
  assert.equal(first.battle.turn, 1);
  assert.equal(first.battle.castsLeft, 1);
  assert.equal(first.battle.canPass, true);
  const second = battleAction(dc, { kind: "pass" }, dctx);
  assert.equal(second.battle.turn, 2);
  assert.equal(second.battle.castsLeft, 2);

  // 088 startStun + 034 probe + 090 rememberNpc
  const st = makeBook();
  st.adventure.met = ["sub"];
  const sctx = makeCtx({ collection, battleMods: { startStun: true, probe: true, rememberNpc: true } });
  startBattle(st, { npcId: "sub" }, sctx);
  const sv = battleView(st.adventure.battle, sctx);
  assert.equal(sv.intent.kind, "stunned");
  assert.ok(sv.pouch.topRank);
  assert.ok(sv.pouch.cards.every((c) => !c.hidden) && sv.pouch.coins !== null, "remembered NPC shows his hand");
  st.adventure.battle.intent = { kind: "steal" };
  const sr = battleAction(st, { kind: "spell", spellId: "1003" }, { ...sctx, wallet: 1000 });
  assert.equal(sr.delta.coins, 0, "stunned NPC skips its action");

  // 094 stealCount 2 + 055 revengeReady => 4 cards per steal
  const sc = makeBook();
  const scctx = makeCtx({ collection, battleMods: { stealCount: 2, revengeReady: true, stealPriorityRare: true } });
  startBattle(sc, { mode: "clash", npcId: "gang_boss" }, scctx);
  const pouchN = sc.adventure.battle.pouch.cards.length;
  sc.adventure.battle.intent = { kind: "wall" };
  const steal = battleAction(sc, { kind: "spell", spellId: "1007" }, scctx);
  assert.equal(eventKinds(steal.delta).steal, Math.min(4, pouchN));
  assert.equal(steal.outcome?.revengeUsed ?? sc.adventure.battle?.flags?.revengeUsed, true);

  // 082 counterOnSteal, 073 curseTransfer, 001 allies, 096 peekSpellAfter
  const cs = makeBook();
  const csctx = makeCtx({ collection, wallet: 500, random: () => 0.05,
    battleMods: { counterOnSteal: true, curseTransfer: true, allies: 1, peekSpellAfter: true, alwaysFlee: true } });
  startBattle(cs, { npcId: "bara" }, csctx);
  const b = cs.adventure.battle;
  b.intent = { kind: "steal" };
  const before = b.pouch.cards.length;
  battleAction(cs, { kind: "spell", spellId: "1001" }, csctx);
  assert.ok(b.loot.cards.length >= 1, "allies / counter brought cards into the loot");
  assert.ok(b.pouch.cards.length < before);
  b.intent = { kind: "break" };
  const lootBefore = b.loot.cards.length;
  battleAction(cs, { kind: "spell", spellId: "1003" }, { ...csctx, battleMods: { ...csctx.battleMods, allies: 0 } });
  // 1003 blocks the break; remove the wall and try again to see the curse transfer stun + knock coins
  b.intent = { kind: "break" };
  b.player.wall = 0;
  b.npc.wall = 1;
  const lootCoinsBefore = b.loot.coins;
  const r = battleAction(cs, { kind: "spell", spellId: "1001" }, { ...csctx, battleMods: { ...csctx.battleMods, allies: 0 } });
  assert.equal(r.ended, false);
  assert.equal(b.npc.stunned, 1, "073 curse transfer stuns opponent");
  assert.equal(b.npc.wall, 0, "073 curse transfer breaks opponent wall");
  assert.ok(b.loot.coins > lootCoinsBefore, "073 curse transfer knocks coins into loot");
  assert.ok(b.loot.cards.length >= lootBefore, "curse transferred, no loot destroyed");
  const fled = battleAction(cs, { kind: "flee" }, csctx);
  assert.equal(fled.ended, true);
  assert.ok(fled.outcome.cards.some((c) => ["1001", "1002", "1015"].includes(c.id)), "096 spits a peek spell");
});

test("every battle spell resolves; 离开/左迁/初心/妥协 end the duel; NPC 左迁 loses the loot", () => {
  const battleIds = SPELL_ORDER.filter((id) => SPELLS[id].phase === "battle");
  for (const id of battleIds) {
    for (const npcId of Object.keys(NPCS)) {
      const book = makeBook();
      const ctx = makeCtx({ collection: allSpells(2), wallet: 300, seed: Number(id) });
      startBattle(book, { npcId }, ctx);
      book.adventure.battle.loot.cards.push({ id: "011", variant: "normal", rank: "B", type: "slot" });
      book.adventure.battle.npc.wall = 1;
      const res = battleAction(book, { kind: "spell", spellId: id }, ctx);
      assert.ok(res.log.length > 0, `${id} vs ${npcId} logs`);
      assert.ok(res.delta.collection.every((c) => c.delta > 0), `${id} never removes cards`);
    }
  }
  const endings = { 1014: "win", 1012: "escaped", 1013: "left", 1023: "truce" };
  for (const [id, result] of Object.entries(endings)) {
    const book = makeBook();
    const ctx = makeCtx({ collection: allSpells(1) });
    startBattle(book, { npcId: "sub" }, ctx);
    book.adventure.battle.loot.cards.push({ id: "011", variant: "normal", rank: "B", type: "slot" });
    const res = battleAction(book, { kind: "spell", spellId: id }, ctx);
    assert.equal(res.outcome.result, result, `${id} -> ${result}`);
    assert.ok(res.outcome.cards.some((c) => c.id === "011"), `${id} pays the loot`);
  }
  const lost = makeBook();
  const lctx = makeCtx({ collection: allSpells(1) });
  startBattle(lost, { npcId: "sub" }, lctx);
  lost.adventure.battle.loot.cards.push({ id: "011", variant: "normal", rank: "B", type: "slot" });
  lost.adventure.battle.loot.coins = 20;
  lost.adventure.battle.intent = { kind: "teleport" };
  const lr = battleAction(lost, { kind: "spell", spellId: "1001" }, lctx);
  assert.equal(lr.outcome.result, "lost_loot");
  assert.deepEqual(lr.outcome.cards, []);
  assert.equal(lr.delta.coins, 0);
  const safe = makeBook();
  const sctx = makeCtx({ collection: allSpells(1), battleMods: { immuneTeleport: true } });
  startBattle(safe, { npcId: "sub" }, sctx);
  safe.adventure.battle.intent = { kind: "teleport" };
  assert.equal(battleAction(safe, { kind: "spell", spellId: "1001" }, sctx).ended, false);
});

test("battleView hides unrevealed pouch cards and unknown intents", () => {
  const collection = { "1002|normal": 1, "1015|normal": 1 };
  const book = makeBook();
  const ctx = makeCtx({ collection, battleMods: { revealCards: 1 } });
  startBattle(book, { npcId: "tsezguerra" }, ctx);
  let v = battleView(book.adventure.battle, { ...ctx, bookState: book });
  assert.equal(v.intent, null);
  assert.equal(v.pouch.coins, null);
  assert.equal(v.pouch.cards.filter((c) => !c.hidden).length, 1);
  assert.ok(v.pouch.cards.some((c) => c.hidden === true));
  assert.equal(v.turn, 1);
  assert.equal(v.maxTurns, 5);
  assert.equal("resolve" in v, false, "resolve removed from battleView");
  assert.equal("maxResolve" in v, false, "maxResolve removed from battleView");
  assert.deepEqual(v.spells.map((s) => [s.id, s.count]), [["1015", 1], ["1002", 1]]);
  assert.equal("tier" in v, false);
  const r = battleAction(book, { kind: "spell", spellId: "1015" }, ctx);
  if (!r.ended) {
    v = r.battle;
    assert.ok(v.intent && v.intent.label);
    assert.ok(Number.isFinite(v.pouch.coins));
    assert.ok(v.pouch.cards.every((c) => !c.hidden));
  }
});

test("heist duel mechanics: dual-use 1039/1009/1016 escapes, 1005 pin, free strike, revealed targeting, alert-3 reflect counter-kill & armory mods", () => {
  // 1. Revealed target selection with 1007 窃盗 + 1039 同行 guaranteed escape
  const book = makeBook();
  const ctx = makeCtx({ collection: { "1002|normal": 1, "1007|normal": 1, "1039|normal": 1 }, wallet: 200 });
  startBattle(book, { npcId: "gang_boss" }, ctx);
  book.adventure.battle.pouch.cards = [
    { id: "163", variant: "normal", rank: "F", type: "item", revealed: false },
    { id: "081", variant: "normal", rank: "SS", type: "slot", revealed: false },
    { id: "263", variant: "normal", rank: "C", type: "item", revealed: false },
  ];
  book.adventure.battle.intent = { kind: "idle" };
  const peeked = battleAction(book, { kind: "spell", spellId: "1002" }, ctx);
  assert.ok(peeked.battle.pouch.cards.every((c) => !c.hidden));
  assert.equal(peeked.battle.pouch.cards[1].isNew, true);

  book.adventure.battle.intent = { kind: "idle" };
  const stole = battleAction(book, { kind: "spell", spellId: "1007", targetPouchIndex: 1 }, ctx);
  assert.equal(stole.ended, false);
  assert.equal(stole.battle.loot.cards[0].id, "081");
  assert.equal(stole.battle.alert, 1);

  const escaped = battleAction(book, { kind: "spell", spellId: "1039" }, ctx);
  assert.equal(escaped.ended, true);
  assert.equal(escaped.outcome.result, "escaped");
  assert.equal(escaped.delta.accompanyBonus, 50);
  assert.ok(escaped.outcome.cards.some((c) => c.id === "081"));

  // 2. Free 物理奇袭 breaks wall & stuns, and knocks coins when no wall
  const b2 = makeBook();
  const ctx2 = makeCtx({ collection: {}, wallet: 200 });
  startBattle(b2, { npcId: "bara" }, ctx2);
  b2.adventure.battle.npc.wall = 1;
  b2.adventure.battle.intent = { kind: "steal" };
  const st1 = battleAction(b2, { kind: "strike" }, ctx2);
  assert.equal(st1.ended, false);
  assert.equal(st1.battle.npcStatus.wall, false);
  assert.equal(st1.delta.coins, 0, "wall break stunned NPC so it could not steal");

  // 3. Alert 3 + 1004 反射 triggers instant counter-kill!
  const b3 = makeBook();
  const ctx3 = makeCtx({ collection: { "1004|normal": 1 }, wallet: 200 });
  startBattle(b3, { npcId: "genthru" }, ctx3);
  b3.adventure.battle.npc.alert = 3;
  b3.adventure.battle.intent = { kind: "rob" };
  const counterKill = battleAction(b3, { kind: "spell", spellId: "1004" }, ctx3);
  assert.equal(counterKill.ended, true);
  assert.equal(counterKill.outcome.result, "win");

  // 4. 057 walletProtect + 711 fakeArmorDecoy (+40% flee) + 1005 pin
  const b4 = makeBook();
  const ctx4 = makeCtx({
    collection: { "1005|normal": 1, "1001|normal": 2 },
    wallet: 500,
    battleMods: { walletProtect: true, fakeArmorDecoy: true },
  });
  startBattle(b4, { npcId: "pickpocket" }, ctx4);
  b4.adventure.battle.intent = { kind: "steal" };
  const pin = battleAction(b4, { kind: "spell", spellId: "1005" }, ctx4);
  assert.equal(pin.ended, false);
  assert.equal(pin.battle.npcStatus.pinned, true);
  assert.ok(pin.battle.fleeChance >= 75, "711 decoy boosted flee chance by +40%");
});

test("pure 5-beat heist duel: zero resolve/heal, alert-3 auto-expose + bait-to-reflect kill, redesigned armory & legacy save compat", () => {
  // 1. No NPC has maxResolve or heal intent
  for (const npc of Object.values(NPCS)) {
    assert.equal("maxResolve" in npc, false, `${npc.id} has no maxResolve`);
    assert.equal("heal" in npc.intents, false, `${npc.id} has no heal intent`);
  }

  // 2. Bait alert 2 -> 3 with free 敲钱挑衅: intent auto-exposes and is guaranteed hostile, then 1004 反射 counter-kills!
  const bBait = makeBook();
  const ctxBait = makeCtx({ collection: { "1004|normal": 1 }, wallet: 200, seed: 13 });
  startBattle(bBait, { npcId: "rookie" }, ctxBait);
  bBait.adventure.battle.npc.alert = 2;
  bBait.adventure.battle.intent = { kind: "idle" };
  const provoked = battleAction(bBait, { kind: "strike" }, ctxBait);
  assert.equal(provoked.ended, false);
  assert.equal(provoked.battle.alert, 3);
  assert.equal(provoked.battle.alertExposed, true);
  assert.ok(provoked.battle.intent && ["steal", "rob", "break", "teleport"].includes(provoked.battle.intent.kind), "alert 3 auto-exposes a hostile intent");
  const killed = battleAction(bBait, { kind: "spell", spellId: "1004" }, ctxBait);
  assert.equal(killed.ended, true);
  assert.equal(killed.outcome.result, "win");

  // 3. 1022 堕落 drops alert by -2 and stuns; 1028 投石 reveals a hidden card when no wall
  const bCool = makeBook();
  const ctxCool = makeCtx({ collection: { "1022|normal": 1, "1028|normal": 1 }, wallet: 200, seed: 3 });
  startBattle(bCool, { npcId: "gang_boss" }, ctxCool);
  bCool.adventure.battle.npc.alert = 2;
  bCool.adventure.battle.intent = { kind: "steal" };
  const cooled = battleAction(bCool, { kind: "spell", spellId: "1022" }, ctxCool);
  assert.equal(cooled.battle.alert, 0, "1022 drops alert by 2");
  const rock = battleAction(bCool, { kind: "spell", spellId: "1028" }, ctxCool);
  assert.ok(rock.battle.pouch.cards.some((c) => !c.hidden), "1028 reveals 1 hidden card when no wall");
  assert.equal(rock.battle.alert, 1);

  // 4. Redesigned armory: 070 muscleDuelBoost pierces wall + steals +1 extra card; 598 wolf pins + knocks coins + reveals; white spear silent first steal
  const bArm = makeBook();
  const ctxArm = makeCtx({
    collection: { "1006|normal": 2 },
    wallet: 200,
    seed: 19,
    battleMods: { muscleDuelBoost: true, startWolfWeaken: 2, firstStrikePierce: true },
  });
  startBattle(bArm, { npcId: "gang_boss" }, ctxArm);
  assert.equal(bArm.adventure.battle.npc.pinned, 2, "598 wolf pins opponent for 2 beats");
  assert.ok(bArm.adventure.battle.loot.coins >= 20, "598 wolf knocks 10*N coins into loot");
  assert.ok(bArm.adventure.battle.pouch.cards.some((c) => c.revealed), "598 wolf (>=2) reveals 1 card");
  bArm.adventure.battle.npc.wall = 1;
  bArm.adventure.battle.intent = { kind: "idle" };
  const rArm = battleAction(bArm, { kind: "spell", spellId: "1006" }, ctxArm);
  assert.equal(rArm.ended, false);
  assert.equal(rArm.battle.loot.cards.length, 2, "070 muscleDuelBoost adds +1 extra card on first steal & pierces wall");
  assert.equal(rArm.battle.alert, 0, "荣耀白枪 grants silent first steal (alert +0)");

  // 5. Legacy save backward-compat: old battle with npc.resolve & intent="heal" works without crashing
  const bLegacy = makeBook();
  bLegacy.adventure.battle = {
    id: "legacy-b1",
    npcId: "rookie",
    mode: "magnet",
    tier: 1,
    turn: 2,
    maxTurns: 6,
    startedAt: 1000,
    npc: { resolve: 2, maxResolve: 3, stunned: 0, wall: 0, charged: false, aimed: false },
    pouch: { coins: 20, coinsRevealed: false, cards: [{ id: "022", variant: "normal", rank: "A", type: "slot", revealed: false }] },
    loot: { coins: 0, cards: [] },
    player: { shields: 0, wall: 0, reflect: 0, holyWater: 0, veil: 0, fortress: false },
    flags: { seeIntent: true, lockBest: false, probe: false, freeRolled: false, robImmuneUsed: false, revengeUsed: false, fleeFails: 0, castsThisTurn: 0, trackedIntentTurn: 0 },
    walletLost: 0,
    tally: { steals: 0, blocks: 0, deflects: 0, robbed: 0 },
    mods: {},
    intent: { kind: "heal" },
    log: [],
  };
  const vLeg = battleView(bLegacy.adventure.battle, makeCtx({ collection: { "1001|normal": 1 } }));
  assert.equal(vLeg.intent.kind, "wall", "legacy heal intent gracefully normalizes to wall");
  const rLeg = battleAction(bLegacy, { kind: "spell", spellId: "1001" }, makeCtx({ collection: { "1001|normal": 1 } }));
  assert.equal(rLeg.ended, false);
});

/* ---------- events ---------- */

test("26 events: 14 reserved stories (000 via 99/100 map quiz, 083 via RPS) + 12 others, 1-3 nodes, 2-3 choices", () => {
  assert.equal(EVENT_IDS.length, 26);
  assert.equal(EVENTS.ruler_quiz, undefined, "legacy ruler_quiz backdoor for #000 must stay removed");
  const reserved = EVENT_IDS.filter((id) => EVENTS[id].kind === "reserved");
  assert.equal(reserved.length, 14);
  assert.deepEqual(
    new Set(reserved.map((id) => EVENTS[id].cardId)),
    new Set(RESERVED.filter((c) => c.id !== "000").map((c) => c.id)),
  );
  assert.equal(RESERVED_CARD_IDS.size, 16);
  assert.ok(RESERVED_CARD_IDS.has("000"), "000 Ruler's Blessing remains reserved");
  assert.ok(RESERVED_CARD_IDS.has("083"), "083 Sword of Truth is also reserved");
  for (const id of EVENT_IDS) {
    const ev = EVENTS[id];
    assert.ok(ev.nodes.length >= 1 && ev.nodes.length <= 3, `${id} nodes`);
    for (const node of ev.nodes) {
      assert.ok(node.choices.length >= 2 && node.choices.length <= 3, `${id}/${node.id} choices`);
      for (const c of node.choices) {
        const next = c.next || c.chance?.win?.next || c.chance?.lose?.next;
        if (next) assert.ok(ev.nodes.some((n) => n.id === next), `${id}/${c.id} -> ${next}`);
      }
    }
  }
  const relicIds = new Set();
  for (const id of EVENT_IDS) for (const n of EVENTS[id].nodes) for (const c of n.choices) {
    const r = c.gain?.relic || c.chance?.win?.relic;
    if (r) {
      relicIds.add(r);
      assert.ok(n.choices.some((o) => o.label.includes("放弃")), `${id} offers 放弃 next to a relic`);
    }
  }
  assert.deepEqual([...relicIds].sort(), Object.keys(RELICS).sort());
  assert.ok(
    EVENTS.magnet_ambush.nodes.some((n) => n.choices.some((c) => c.id === "fight")),
    "the ambush offers an explicit fight invitation",
  );
});

test("every event id is reachable via startEvent", () => {
  const book = makeBook();
  const ctx = makeCtx({ seed: 21 });
  const seen = new Set();
  for (let i = 0; i < EVENT_IDS.length; i += 1) {
    const ev = startEvent(book, { mode: i % 2 ? "drift" : "accompany" }, ctx);
    seen.add(ev.id);
    book.adventure.event = null;
  }
  assert.equal(seen.size, 26);
  const again = startEvent(book, { mode: "revisit" }, ctx);
  assert.ok(seen.has(again.id));
});

test("every choice of every node resolves without throwing (win and lose rolls)", () => {
  const collection = { ...allSpells(5), "085|normal": 1, "048|normal": 1 };
  for (const id of EVENT_IDS) {
    const ev = EVENTS[id];
    for (const node of ev.nodes) {
      for (const choice of node.choices) {
        for (const roll of [0, 0.999]) {
          const book = makeBook();
          book.adventure.event = { id, node: node.id, step: 1, steps: ev.nodes.length, mode: "accompany", flags: ["team", "mark", "seen", "snack"] };
          const ctx = makeCtx({ collection, wallet: 10_000, random: () => roll });
          const view = eventView(book.adventure.event, { ...ctx, bookState: book });
          const cv = view.choices.find((c) => c.id === choice.id);
          assert.ok(cv.enabled, `${id}/${node.id}/${choice.id} enabled: ${cv.reason}`);
          const res = chooseEvent(book, { choiceId: choice.id }, ctx);
          assert.ok(res.outcome.text, `${id}/${choice.id} has outcome text`);
          if (res.ended) {
            assert.equal(book.adventure.event, null);
            assert.equal(book.stats.eventsDone, 1);
            assert.equal(eventKinds(res.outcome.delta).eventDone, 1);
          } else {
            assert.ok(res.event && res.event.step >= 2);
          }
        }
      }
    }
  }
});

test("eventView: narration, step i/n, tags, disabled reasons, markBest", () => {
  const book = makeBook();
  const ctx = makeCtx({ wallet: 5, eventMods: { markBest: true } });
  const st = startEvent(book, { eventId: "razor_dodgeball" }, ctx);
  const v = eventView(st, { ...ctx, bookState: book });
  assert.equal(v.title, "磊札躲避球");
  assert.equal(v.cardId, "002");
  assert.equal(v.step, 1);
  assert.equal(v.steps, 3);
  const hire = v.choices.find((c) => c.id === "hire");
  assert.deepEqual(hire.costs, [{ kind: "coins", amount: 30 }]);
  assert.equal(hire.enabled, false);
  assert.equal(hire.reason, "金币不足");
  assert.equal(hire.recommended, true);
  assert.equal(hire.continues, true);
  assert.equal(v.choices.find((c) => c.id === "quit").recommended, false);

  const b2 = makeBook();
  b2.adventure.event = { id: "genie_list", node: "review", step: 2, steps: 2, mode: "drift", flags: [] };
  const v2 = eventView(b2.adventure.event, { ...makeCtx(), bookState: b2 });
  const check = v2.choices.find((c) => c.id === "check");
  assert.equal(check.enabled, false);
  assert.match(check.reason, /解析/);
  assert.deepEqual(v2.choices.find((c) => c.id === "rewrite").rewards, [{ kind: "card", cardId: "015", reserved: true }]);
});

test("reserved card is granted once; afterwards a consolation is paid", () => {
  const collection = {};
  const book = makeBook();
  const play = () => {
    const ctx = makeCtx({ collection, wallet: 1000 });
    startEvent(book, { eventId: "wonder_pond" }, ctx);
    chooseEvent(book, { choiceId: "fish" }, ctx);
    const view = eventView(book.adventure.event, { ...ctx, bookState: book });
    const res = chooseEvent(book, { choiceId: "buy" }, ctx);
    applyCollection(collection, res.outcome.delta);
    return { view, res };
  };
  const first = play();
  assert.deepEqual(first.res.outcome.delta.cards, [{ id: "008", variant: "normal" }]);
  assert.equal(first.res.outcome.delta.coins, -60);
  assert.equal(collection["008|normal"], 1);
  const second = play();
  assert.deepEqual(second.res.outcome.delta.cards, []);
  assert.equal(second.res.outcome.delta.coins, -60 + 100);
  assert.deepEqual(second.view.choices.find((c) => c.id === "buy").rewards, [{ kind: "coins", amount: 100, consolation: true }]);
  assert.equal(collection["008|normal"], 1);
});

test("ambush event records an invitation; explicit arena acceptance starts a battle; 019 immuneNegative cancels penalties", () => {
  const book = seedPreopenedArena(makeBook());
  const ctx = makeCtx();
  startEvent(book, { eventId: "magnet_ambush" }, ctx);
  const res = chooseEvent(book, { choiceId: "fight" }, ctx);
  assert.equal(res.ended, true);
  assert.equal(book.adventure.event, null);
  assert.equal(book.adventure.battle, null);
  assert.equal(res.battle, null);
  assert.ok(book.nenArena.duels.some((duel) => duel.id === "bounty"));
  const accepted = startBattle(book, { mode: "magnet", npcId: "bounty_hunter" }, { ...ctx, bookState: book });
  assert.equal(accepted.npcId, "bounty_hunter");
  assert.equal(battleView(accepted, { ...ctx, bookState: book }).name, "磁力赏金猎人");

  const b2 = makeBook();
  const lose = makeCtx({ random: () => 0.999, eventMods: { immuneNegative: true } });
  startEvent(b2, { eventId: "cursed_statue" }, lose);
  const r2 = chooseEvent(b2, { choiceId: "touch" }, lose);
  assert.equal(r2.outcome.delta.luck, 0);
  const b3 = makeBook();
  const lose2 = makeCtx({ random: () => 0.999 });
  startEvent(b3, { eventId: "cursed_statue" }, lose2);
  assert.equal(chooseEvent(b3, { choiceId: "touch" }, lose2).outcome.delta.luck, -10);
});

/* ---------- relics ---------- */

test("relic cap 3: a 4th relic offer is disabled, 放弃 stays open", () => {
  const book = makeBook();
  book.adventure.relics = [{ id: "gold_dust_bag", value: 0 }, { id: "bounty", value: 1 }, { id: "sealed_wine", value: 2 }];
  const ctx = makeCtx();
  startEvent(book, { eventId: "bisky_training" }, ctx);
  const v = eventView(book.adventure.event, { ...ctx, bookState: book });
  const take = v.choices.find((c) => c.id === "take");
  assert.equal(take.enabled, false);
  assert.match(take.reason, /信物栏已满/);
  assert.deepEqual(take.rewards, [{ kind: "relic", relicId: "bisky_notes" }]);
  assert.equal(v.choices.find((c) => c.id === "pass").enabled, true);
  assert.throws(() => chooseEvent(book, { choiceId: "take" }, ctx), (e) => e.code === "CHOICE_DISABLED" && e.status === 409);
  chooseEvent(book, { choiceId: "pass" }, ctx);
  assert.equal(book.adventure.relics.length, MAX_RELICS);
  // holding the same relic disables the offer too
  const b2 = makeBook();
  b2.adventure.relics = [{ id: "bounty", value: 0 }];
  startEvent(b2, { eventId: "bounty_notice" }, ctx);
  assert.equal(eventView(b2.adventure.event, { ...ctx, bookState: b2 }).choices[0].reason, "已持有这件信物");
});

test("relic hooks: sealed wine, countdown, bounty, bisky notes", () => {
  const ctx = makeCtx({ wallet: 400 });
  const book = makeBook();
  startEvent(book, { eventId: "sealed_wine" }, ctx);
  chooseEvent(book, { choiceId: "buy" }, ctx);
  startEvent(book, { eventId: "bounty_notice" }, ctx);
  chooseEvent(book, { choiceId: "take" }, ctx);
  startEvent(book, { eventId: "bomber_handshake" }, ctx);
  const shake = chooseEvent(book, { choiceId: "shake" }, ctx);
  assert.equal(shake.outcome.delta.cards.length, 1);
  assert.deepEqual(book.adventure.relics.map((r) => r.id), ["sealed_wine", "bounty", "countdown"]);
  assert.deepEqual(relicView(book.adventure.relics[2]).progress, { value: 4, max: 4 });

  let coins = 0;
  for (let i = 0; i < 3; i += 1) coins += relicsOnPackOpen(book, ctx).coins;
  assert.equal(coins, 0);
  const boom = relicsOnPackOpen(book, ctx);
  assert.equal(boom.coins, -60, "15% of a 400 wallet");
  assert.ok(!book.adventure.relics.some((r) => r.id === "countdown"));
  for (let i = 0; i < 3; i += 1) coins += relicsOnPackOpen(book, ctx).coins;
  assert.equal(coins, 0);
  const wine = relicsOnPackOpen(book, ctx);
  assert.equal(wine.coins, 260);
  assert.ok(!book.adventure.relics.some((r) => r.id === "sealed_wine"));

  const big = makeBook();
  big.adventure.relics = [{ id: "countdown", value: 1 }];
  assert.equal(relicsOnPackOpen(big, makeCtx({ wallet: 5000 })).coins, -120, "explosion capped at 120");

  assert.equal(relicsOnBattleWin(book).coins, 0);
  assert.equal(relicsOnBattleWin(book).coins, 0);
  const paid = relicsOnBattleWin(book);
  assert.equal(paid.coins, 200);
  assert.deepEqual(paid.freePacks, { rare: 1 });
  assert.equal(book.adventure.relics.length, 0);

  const defuse = makeBook();
  defuse.adventure.relics = [{ id: "countdown", value: 3 }];
  const dd = relicsOnBattleWin(defuse);
  assert.deepEqual(dd.freePacks, { full_art: 1 });
  assert.equal(defuse.adventure.relics.length, 0);

  const notes = makeBook();
  notes.adventure.relics = [{ id: "bisky_notes", value: 0 }];
  let bonus = 0;
  for (let i = 0; i < 5; i += 1) bonus += relicsOnHarvest(notes).growthBonus;
  assert.equal(bonus, 10);
  assert.equal(notes.adventure.relics.length, 0);
  assert.equal(relicsOnHarvest(notes).growthBonus, 0);
});

test("gold dust bag: salvage duplicates by rarity, keep one copy, burst at 100 g", () => {
  const collection = { "003|normal": 8, "011|normal": 1 };
  const book = makeBook();
  const ctx = makeCtx({ collection });
  assert.throws(() => salvageDuplicates(book, { cardId: "003", variant: "normal", count: 1 }, ctx), (e) => e.code === "RELIC_REQUIRED");
  book.adventure.relics.push({ id: "gold_dust_bag", value: 0 });
  assert.throws(() => salvageDuplicates(book, { cardId: "011", variant: "normal", count: 1 }, ctx), (e) => e.code === "SALVAGE_INVALID");
  assert.throws(() => salvageDuplicates(book, { cardId: "003", variant: "normal", count: 8 }, ctx), (e) => e.code === "SALVAGE_INVALID");
  assert.throws(() => salvageDuplicates(book, { cardId: "1001", variant: "normal", count: 1 }, makeCtx({ collection: { "1001|normal": 3 } })), (e) => e.code === "SALVAGE_INVALID");
  const s = salvageDuplicates(book, { cardId: "003", variant: "normal", count: 7 }, ctx);
  assert.equal(s.grams, 105);
  assert.deepEqual(s.burst, { coins: 0, packId: "pure_slot", times: 1 });
  assert.equal(s.coins, 0);
  assert.deepEqual(s.freePacks, { pure_slot: 1 });
  assert.equal(s.goldDust, 5);
  assert.equal(book.adventure.goldDust, 5);
  assert.deepEqual(s.collection, [{ cardId: "003", variant: "normal", delta: -7 }]);
  assert.deepEqual(relicView(book.adventure.relics[0]).progress, { value: 5, max: 100 });
});

/* ---------- genie ---------- */

test("genie 015: coins / pack / affix wishes, limited by copies - wishesUsed", () => {
  const collection = { "015|normal": 2, "015|alt": 1 };
  const book = makeBook({ cardAffixes: { "003": { unlocked: [{ id: "gilt", rank: "A" }], equipped: ["gilt"] } } });
  const ctx = makeCtx({ collection, seed: 2 });
  assert.equal(genieWishes(book, ctx), 3);
  const w1 = genieWish(book, { choice: "coins" }, ctx);
  assert.equal(w1.coins, 520);
  assert.deepEqual(w1.wish, { choice: "coins", coins: 520 });
  const w2 = genieWish(book, { choice: "pack" }, ctx);
  assert.ok(["rare", "full_art"].includes(w2.wish.packId));
  assert.equal(w2.freePacks[w2.wish.packId], 1);
  const w3 = genieWish(book, { choice: "affix", cardId: "003", affixId: "gilt" }, ctx);
  assert.deepEqual(w3.wish.affix, { cardId: "003", id: "gilt", rank: "S", previousRank: "A" });
  assert.equal(book.cardAffixes["003"].unlocked[0].rank, "S");
  assert.equal(book.wishesUsed, 3);
  assert.throws(() => genieWish(book, { choice: "coins" }, ctx), (e) => e.code === "GENIE_NO_WISH" && e.status === 409);

  const plain = makeBook();
  assert.equal(genieWish(plain, { choice: "coins" }, makeCtx({ collection: { "015|normal": 1 } })).coins, 260);
  const fullPack = makeBook();
  assert.equal(genieWish(fullPack, { choice: "pack" }, makeCtx({ collection: { "015|normal": 1 }, random: () => 0.1 })).wish.packId, "full_art");
  const bad = makeBook({ cardAffixes: { "003": { unlocked: [{ id: "gilt", rank: "SS" }], equipped: ["gilt"] } } });
  assert.throws(() => genieWish(bad, { choice: "affix", cardId: "003", affixId: "gilt" }, makeCtx({ collection: { "015|normal": 1 } })), (e) => e.code === "AFFIX_MAXED");
  assert.equal(bad.wishesUsed, 0);
});

/* ---------- panel & copy rules ---------- */

test("buildAdventurePanel returns spells, relics, genie, battle, event, goldDust", () => {
  const collection = { "1005|normal": 1, "1001|normal": 2, "015|normal": 1 };
  const book = makeBook();
  book.adventure.relics = [{ id: "bounty", value: 1 }];
  book.adventure.goldDust = 42;
  const ctx = makeCtx({ collection });
  let p = buildAdventurePanel(book, ctx);
  assert.deepEqual(Object.keys(p).sort(), ["battle", "event", "genie", "goldDust", "relics", "spells"]);
  assert.deepEqual(p.genie, { wishes: 1 });
  assert.equal(p.battle, null);
  assert.equal(p.event, null);
  assert.equal(p.goldDust, 42);
  assert.deepEqual(p.relics[0], { id: "bounty", name: "绝兹绝拉悬赏令", text: RELICS.bounty.text, progress: { value: 1, max: 3 }, danger: false });
  castSpell(book, { spellId: "1005" }, ctx);
  p = buildAdventurePanel(book, ctx);
  assert.ok(p.battle && p.battle.spells.some((s) => s.id === "1001" && s.count === 2));
  assert.ok(!p.spells.some((s) => s.id === "1005"));
  assert.doesNotThrow(() => JSON.stringify(book));
});

test("player-facing copy: no emoji, no letter J for money", () => {
  const strings = [];
  for (const s of Object.values(SPELLS)) strings.push(s.name, s.text);
  for (const n of Object.values(NPCS)) strings.push(n.name, n.title, n.greet, ...Object.values(n.intentLabels || {}));
  for (const r of Object.values(RELICS)) strings.push(r.name, r.text);
  for (const ev of Object.values(EVENTS)) {
    strings.push(ev.title);
    for (const node of ev.nodes) {
      strings.push(node.text);
      for (const c of node.choices) strings.push(c.label, c.gain?.text, c.chance?.win?.text, c.chance?.lose?.text);
    }
  }
  const emoji = /\p{Extended_Pictographic}/u;
  for (const s of strings.filter(Boolean)) {
    assert.ok(!emoji.test(s), `emoji in: ${s}`);
    assert.ok(!/J/.test(s), `letter J in: ${s}`);
  }
  for (const ev of Object.values(EVENTS)) for (const node of ev.nodes) {
    const sentences = node.text.split("。").filter(Boolean).length;
    assert.ok(sentences <= 2, `${ev.id}/${node.id} narration <= 2 sentences`);
  }
});

test("pouch cards carry pre-rolled sub-affixes, preserve them through stealing, and outcome.newCards filters out already-owned cards", () => {
  const collection = { "1015|normal": 1, "1021|normal": 2, "1039|normal": 1, "003|normal": 1 };
  const book = makeBook({ v5Affixes: {} });
  const ctx = makeCtx({
    collection,
    owned: new Set(["1015", "1021", "1039", "003"]),
    seed: 19,
    battleMods: { npcWontSteal: true, ignoreWall: true, immuneTeleport: true },
  });
  ctx.helpers.usesV5Affixes = true;
  ctx.helpers.rollAffixesForPull = () => [{ id: "haste", rank: "S" }];

  startBattle(book, { mode: "clash", npcId: "bara" }, ctx);
  const state = book.adventure.battle;
  // Seed one already-owned card ("003") and one unowned deckable card ("011") with explicit pre-rolled sub-affixes.
  state.pouch.cards = [
    { id: "003", variant: "normal", rank: "A", type: "slot", revealed: false, rolledAffixes: [{ id: "amplify", rank: "S" }] },
    { id: "011", variant: "normal", rank: "B", type: "slot", revealed: false, rolledAffixes: [{ id: "haste", rank: "SS" }] },
  ];

  // Hidden pouch cards must NOT leak exact v5SubAffix before peeking, only hasSubAffix.
  const hiddenView = battleView(state, { ...ctx, bookState: book });
  assert.equal(hiddenView.pouch.cards[0].hidden, true);
  assert.equal(hiddenView.pouch.cards[0].hasSubAffix, true);
  assert.equal(hiddenView.pouch.cards[0].v5SubAffix, undefined);

  // Peek reveals exact sub-affixes on both cards.
  const peeked = battleAction(book, { kind: "spell", spellId: "1015" }, ctx);
  assert.equal(peeked.ended, false);
  assert.equal(peeked.battle.pouch.cards[0].v5SubAffix?.id, "amplify");
  assert.equal(peeked.battle.pouch.cards[0].v5SubAffix?.rank, "S");
  assert.equal(peeked.battle.pouch.cards[1].v5SubAffix?.id, "haste");
  assert.equal(peeked.battle.pouch.cards[1].v5SubAffix?.rank, "SS");

  // Steal the already-owned card first (index 0), then the unowned card (new index 0), then escape keeping both.
  const s1 = battleAction(book, { kind: "spell", spellId: "1021", targetPouchIndex: 0 }, ctx);
  assert.equal(s1.ended, false);
  assert.equal(s1.battle.loot.cards[0].v5SubAffix?.id, "amplify");
  const s2 = battleAction(book, { kind: "spell", spellId: "1021", targetPouchIndex: 0 }, ctx);
  assert.equal(s2.ended, true); // Emptying opponent pouch wins immediately!
  assert.equal(s2.outcome.result, "win");

  // Both cards are granted & merged into v5Affixes, while outcome.newCards contains ONLY the previously unowned card ("011").
  assert.equal(s2.outcome.cards.length, 2);
  assert.equal(s2.outcome.newCards.length, 1);
  assert.equal(s2.outcome.newCards[0].id, "011");
  assert.equal(s2.outcome.newCards[0].isNew, true);
  assert.equal(s2.outcome.newCards[0].v5SubAffix?.id, "haste");
  assert.equal(s2.outcome.newCards[0].v5SubAffix?.rank, "SS");
  assert.ok(book.v5Affixes["011"].unlocked.some((a) => a.id === "haste" && a.rank === "SS"));
  assert.ok(book.v5Affixes["003"].unlocked.some((a) => a.id === "amplify" && a.rank === "S"));
});

test("buildTravelRoster & castSpell travelTarget: Chrollo/Hisoka progression, met NPCs, event contacts, and fallback compat", () => {
  const collection = { "1039|normal": 8, "1005|normal": 8 };

  // 1. Pre-Arena & before Hisoka: flying to Chrollo alias launches hisoka_alias_reveal event and remembers Hisoka.
  const preArenaBook = makeBook({ knownOpponents: ["tsezguerra", "gang_boss"] });
  const r0 = buildTravelRoster(preArenaBook, "1039");
  assert.deepEqual(
    r0.filter((x) => x.group === "special").map((x) => [x.id, x.name]),
    [["player:chrollo_alias", "库洛洛·鲁西鲁"]],
  );
  assert.deepEqual(
    r0.filter((x) => x.group === "npc").map((x) => x.npcId),
    ["tsezguerra", "gang_boss"],
  );
  assert.ok(r0.some((x) => x.id === "event:bisky_training" && x.name === "比司吉"));
  assert.ok(r0.some((x) => x.id === "random:event"));

  const preReveal = castSpell(preArenaBook, { spellId: "1039", travelTarget: "player:chrollo_alias" }, makeCtx({ collection }));
  assert.equal(preReveal.arena, undefined);
  assert.equal(preReveal.event?.id, "hisoka_alias_reveal");
  assert.ok(preArenaBook.nenArena?.profile?.known?.includes("hisoka"));
  preArenaBook.adventure.event = null;

  // 2. Arena unlocked, after Hisoka + before Genthru: only 库洛洛（西索）, forged player:chrollo rejected.
  const book = seedPreopenedArena(makeBook({
    knownOpponents: ["tsezguerra", "bounty_hunter"],
    nenArena: { profile: { journey: true, done: ["basics"], known: ["hisoka"], wins: [], seen: 0 }, match: null, duels: [] },
    effects: { signpost: null, nextPack: { extraCards: 0, unownedBoost: false }, clue: "spirited_cave" },
  }));
  const r1 = buildTravelRoster(book, "1039");
  assert.deepEqual(
    r1.filter((x) => x.group === "special").map((x) => [x.id, x.name]),
    [["player:hisoka", "库洛洛（西索）"]],
  );
  assert.ok(r1.some((x) => x.id === "event:spirited_cave" && x.badge === "线索"));
  assert.throws(
    () => castSpell(book, { spellId: "1039", travelTarget: "player:chrollo" }, makeCtx({ collection })),
    { code: "SPELL_TARGET_INVALID" },
  );

  // 3. After Hisoka + Genthru: BOTH 库洛洛（西索） and 库洛洛·鲁西鲁 appear in both 1039 and 1005.
  book.nenArena.profile.known.push("genthru");
  const r2 = buildTravelRoster(book, "1039");
  const r2Magnet = buildTravelRoster(book, "1005");
  assert.deepEqual(
    r2.filter((x) => x.group === "special").map((x) => [x.id, x.name]),
    [["player:hisoka", "库洛洛（西索）"], ["player:chrollo", "库洛洛·鲁西鲁"]],
  );
  assert.deepEqual(
    r2Magnet.filter((x) => x.group === "special").map((x) => [x.id, x.name]),
    [["player:hisoka", "库洛洛（西索）"], ["player:chrollo", "库洛洛·鲁西鲁"]],
  );
  assert.ok(r2Magnet.every((x) => x.group !== "event"));

  // Cast 1039 targeting real Chrollo -> launches Arena brief and unlocks Chrollo.
  const chrolloCast = castSpell(book, { spellId: "1039", travelTarget: "player:chrollo" }, makeCtx({ collection }));
  assert.deepEqual(chrolloCast.arena, { stageId: "chrollo", entry: "brief", unlockedChrollo: true });
  assert.ok(book.nenArena.profile.known.includes("chrollo"));

  // Cast 1005 targeting a previously met NPC -> opens battle with that exact NPC.
  const npcCast = castSpell(book, { spellId: "1005", travelTarget: "npc:tsezguerra" }, makeCtx({ collection }));
  assert.equal(npcCast.battle?.npcId, "tsezguerra");
  book.adventure.battle = null;

  // Cast 1039 targeting a specific island event character -> opens that exact event.
  const evCast = castSpell(book, { spellId: "1039", travelTarget: "event:bisky_training" }, makeCtx({ collection }));
  assert.equal(evCast.event?.id, "bisky_training");
  book.adventure.event = null;

  // Backward compatibility: omitting travelTarget still triggers ordinary random event / battle.
  const randEv = castSpell(book, { spellId: "1039" }, makeCtx({ collection }));
  assert.ok(randEv.event?.id && randEv.event.id !== "hisoka_alias_reveal");
  book.adventure.event = null;
  const randBattle = castSpell(book, { spellId: "1005" }, makeCtx({ collection }));
  assert.ok(randBattle.battle?.npcId);

  // Compatibility: existing player who already unlocked Chrollo (before meeting Genthru) keeps him in travelRoster.
  const legacyChrolloBook = seedPreopenedArena(makeBook({
    nenArena: { profile: { journey: true, done: ["basics"], known: ["hisoka", "chrollo"], wins: [], seen: 0 }, match: null, duels: [] },
  }));
  const legacyRoster = buildTravelRoster(legacyChrolloBook, "1039");
  assert.deepEqual(
    legacyRoster.filter((x) => x.group === "special").map((x) => x.id),
    ["player:hisoka", "player:chrollo"],
  );
});

test("Accompany offers the exorcist lead after Hisoka, with inventory-checked disarming and a separate supply route", () => {
  const ctx = makeCtx({ collection: { "1039|normal": 4 } });
  const book = makeBook();
  const target = "event:exorcist_trail";
  assert.ok(!buildTravelRoster(book, "1039").some((e) => e.id === target));
  assert.throws(() => castSpell(book, { spellId: "1039", travelTarget: target }, ctx), { code: "SPELL_TARGET_INVALID" });
  book.knownOpponents = ["hisoka"];
  assert.ok(!buildTravelRoster(book, "1005").some((e) => e.id === target));
  assert.ok(!EVENT_IDS.includes("exorcist_trail"));
  const visit = () => {
    const arrival = castSpell(book, { spellId: "1039", travelTarget: target }, ctx);
    assert.equal(arrival.event.id, "exorcist_trail");
    return chooseEvent(book, { choiceId: "trace" }, ctx);
  };
  const first = visit();
  assert.equal(first.event.choices.find((c) => c.id === "disarm").enabled, false);
  assert.throws(() => chooseEvent(book, { choiceId: "disarm" }, ctx), { code: "CHOICE_DISABLED" });
  assert.equal(chooseEvent(book, { choiceId: "supply" }, ctx).outcome.delta.cards[0].id, "1034");
  book.adventure.relics = [{ id: "countdown", value: 1 }];
  visit();
  const result = chooseEvent(book, { choiceId: "disarm" }, ctx);
  assert.equal(result.ended, true);
  assert.deepEqual(result.outcome.delta.packs, ["full_art"]);
  assert.deepEqual(book.adventure.relics, []);
  assert.throws(() => chooseEvent(book, { choiceId: "disarm" }, ctx), { code: "NO_EVENT" });
});
