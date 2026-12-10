import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import cards from "../../data/cards.json" with { type: "json" };
import {
  PACK_LADDER,
  PACK_UNLOCK_RULES,
  RESERVED_EVENT_CARD_IDS,
  THEMED_PACK_CARD_IDS,
  computeUnlockedPackIds,
  isRegularCard,
  packLadderView,
  packPool,
  packUnlockProgress,
  refreshPackUnlocks,
} from "../pack-ladder.js";
import {
  MAX_LUCK,
  PACK_ART_IDS,
  PACK_CONFIG,
  drawPack,
  eligibleCards,
  packArtId,
  packConfigs,
  summarizePackOdds,
} from "../game-rules.js";

const byId = new Map(cards.map((c) => [c.id, c]));
const packById = (id) => PACK_CONFIG.find((p) => p.id === id);

/** Deterministic PRNG so "many draws" tests are reproducible. */
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const slotIds = (n, from = 0) => Array.from({ length: n }, (_, i) => String(from + i).padStart(3, "0"));

test("ladder lists the 9 packs in contract order with short names, costs and card counts", () => {
  assert.deepEqual(
    PACK_LADDER.map((p) => [p.id, p.name, p.cost, p.cardsPerPack]),
    [
      ["relic", "基础包", 10, 1],
      ["adventure", "冒险包", 35, 3],
      ["wilds", "生态包", 28, 2],
      ["dorias", "奇运包", 36, 2],
      ["spell", "咒语包", 45, 3],
      ["pure_slot", "指定包", 40, 1],
      ["rare", "稀有包", 90, 1],
      ["slot_trio", "指定三连", 110, 3],
      ["full_art", "全幅包", 480, 1],
    ],
  );
  assert.deepEqual(PACK_LADDER.filter((p) => p.gift).map((p) => p.id),
    ["wilds", "dorias", "spell", "pure_slot", "rare", "slot_trio", "full_art"]);
  const fullArt = PACK_LADDER.find((p) => p.id === "full_art");
  assert.equal(fullArt.forceAlt, true);
  assert.equal(fullArt.affixTable, "fullArt");

  // game-rules derives its pack configs from the ladder (shape kept + forceAlt/affixTable)
  assert.deepEqual(PACK_CONFIG.map((p) => p.id), PACK_LADDER.map((p) => p.id));
  assert.deepEqual(packById("rare").ranks, ["SS", "S", "A"]);
  assert.equal(packById("rare").cardType, "slot");
  assert.equal(packById("full_art").forceAlt, true);
  assert.equal(packById("full_art").affixTable, "fullArt");
  assert.equal(packById("relic").forceAlt, false);
  assert.equal(packConfigs({ full_art: 300 }).find((p) => p.id === "full_art").cost, 300);

  // old PACK_UNLOCK_RULES shape is still there
  assert.equal(PACK_UNLOCK_RULES.relic.starterUnlocked, true);
  assert.equal(PACK_UNLOCK_RULES.adventure.unlockHint, "初始开放");
  assert.equal(PACK_UNLOCK_RULES.wilds.starterUnlocked, false);
  assert.equal(PACK_UNLOCK_RULES.wilds.unlockTitle, "生态包");
  assert.match(PACK_UNLOCK_RULES.wilds.unlockHint, /奇兽.*或.*4 种/);
  assert.equal(PACK_UNLOCK_RULES.full_art.conditions.length, 2);

  assert.equal(RESERVED_EVENT_CARD_IDS.size, 15);
  assert.ok(THEMED_PACK_CARD_IDS.wilds.has("022") && THEMED_PACK_CARD_IDS.dorias.has("013"));
});

test("pack-ladder.js imports no other rule module", () => {
  const source = readFileSync(new URL("../pack-ladder.js", import.meta.url), "utf8");
  assert.doesNotMatch(source, /^\s*import\s/m);
  assert.doesNotMatch(source, /\brequire\(/);
});

test("pack art ids include the three new packs; unknown ids still fall back to relic", () => {
  for (const id of ["pure_slot", "slot_trio", "full_art"]) {
    assert.ok(PACK_ART_IDS.includes(id));
    assert.equal(packArtId(id), id);
  }
  assert.equal(packArtId("no-such-pack"), "relic");
});

test("pools: reserved and gm cards are never regular; relic has items, pure_slot does not", () => {
  for (const id of RESERVED_EVENT_CARD_IDS) assert.equal(isRegularCard(byId.get(id)), false, id);
  assert.equal(isRegularCard(byId.get("-000")), false);
  assert.equal(isRegularCard(byId.get("022")), true);
  assert.equal(isRegularCard(byId.get("022"), { severed: ["022"] }), false);

  for (const pack of PACK_CONFIG) {
    const pool = packPool(cards, pack);
    assert.ok(pool.length > 0, pack.id);
    assert.ok(pool.every((c) => !RESERVED_EVENT_CARD_IDS.has(c.id) && c.type !== "gm"), pack.id);
    assert.deepEqual(eligibleCards(cards, pack).map((c) => c.id), pool.map((c) => c.id));
  }

  const relic = packPool(cards, packById("relic"));
  assert.ok(relic.some((c) => c.type === "item"));
  assert.ok(relic.some((c) => c.id === "21449"), "石头 junk sits in the basic pack");
  assert.ok(relic.every((c) => c.type === "slot" || c.type === "item"));
  assert.equal(relic.filter((c) => c.type === "item").length, cards.filter((c) => c.type === "item").length);

  for (const id of ["pure_slot", "slot_trio", "full_art"]) {
    const pool = packPool(cards, packById(id));
    assert.ok(pool.every((c) => c.type === "slot"), id);
    assert.equal(pool.length, 85, `${id}: 100 slots minus 15 reserved`);
  }

  const spell = packPool(cards, packById("spell"));
  assert.equal(spell.length, cards.filter((c) => c.type === "spell").length);

  const rare = packPool(cards, packById("rare"));
  assert.ok(rare.every((c) => c.type === "slot" && ["SS", "S", "A"].includes(c.rank)));
  assert.ok(!rare.some((c) => c.id === "000" || c.id === "017"), "reserved SS stay out of the rare pack");

  const wilds = packPool(cards, packById("wilds")).map((c) => c.id);
  assert.ok(wilds.includes("049") && !wilds.includes("053") && !wilds.includes("008"));
  const dorias = packPool(cards, packById("dorias")).map((c) => c.id);
  assert.ok(dorias.includes("025") && !dorias.includes("079") && !dorias.includes("015"));
});

test("reserved event cards never drop from any regular pack across many seeded draws", () => {
  const random = mulberry32(20261209);
  let total = 0;
  for (const pack of PACK_CONFIG) {
    for (let i = 0; i < 300; i += 1) {
      const owned = new Set(i % 3 === 0 ? ["022"] : ["022", "013", "025"]);
      const draws = drawPack(cards, pack, random, 0.04, {
        luck: i % 5 === 0 ? MAX_LUCK : (i * 7) % 100,
        ownedCardIds: owned,
        priorPaidDraws: i % 25,
        extraCards: i % 4 === 0 ? 2 : 0,
        unownedBoost: i % 2 === 0,
        signpost: i % 6 === 0 ? { cardId: "000" } : null, // signposting a reserved card does nothing
        altMult: 1.5,
      });
      for (const draw of draws) {
        assert.ok(!RESERVED_EVENT_CARD_IDS.has(String(draw.id)), `${pack.id} drew reserved ${draw.id}`);
        assert.notEqual(byId.get(String(draw.id))?.type, "gm");
        total += 1;
      }
    }
  }
  assert.ok(total > 2700);
});

test("severed cards are excluded from draws, odds and pools", () => {
  const severed = ["022", "049", "050", "096"];
  const wilds = packById("wilds");
  const random = mulberry32(7);
  for (let i = 0; i < 400; i += 1) {
    const draws = drawPack(cards, wilds, random, 0.04, {
      severed,
      signpost: { cardId: "022" },
      luck: i % 2 ? MAX_LUCK : 0,
    });
    for (const d of draws) assert.ok(!severed.includes(String(d.id)), `drew severed ${d.id}`);
  }
  assert.ok(!eligibleCards(cards, wilds, { severed }).some((c) => severed.includes(c.id)));
  assert.equal(
    eligibleCards(cards, wilds, { severed }).length,
    eligibleCards(cards, wilds).length - severed.length,
  );
  assert.ok(summarizePackOdds(cards, wilds, 0, { severed }).length > 0);

  // Severed 013 disables its pity instead of forcing it
  const relic = packById("relic");
  for (let i = 0; i < 12; i += 1) {
    const d = drawPack(cards, relic, () => 0.999, 0.04, {
      ownedCardIds: new Set(["022"]),
      priorPaidDraws: i,
      severed: new Set(["013"]),
    });
    assert.notEqual(d[0].id, "013");
  }
});

test("full_art always returns the full-art variant; rare only A/S/SS regular slots", () => {
  const random = mulberry32(99);
  const fullArt = packById("full_art");
  const rare = packById("rare");
  const rareRanks = { SS: 0, S: 0, A: 0 };
  for (let i = 0; i < 600; i += 1) {
    const fa = drawPack(cards, fullArt, random, 0.04, { luck: i % 100, extraCards: i % 10 === 0 ? 1 : 0 });
    for (const d of fa) {
      assert.equal(d.variant, "alt");
      const card = byId.get(String(d.id));
      assert.equal(card.type, "slot");
      assert.ok(isRegularCard(card));
    }
    const r = drawPack(cards, rare, random, 0.04, { luck: 0 });
    assert.equal(r.length, 1);
    const card = byId.get(String(r[0].id));
    assert.equal(card.type, "slot");
    assert.ok(["SS", "S", "A"].includes(card.rank));
    assert.ok(isRegularCard(card));
    rareRanks[card.rank] += 1;
  }
  // SS 7 / S 22 / A 71 shares (loose bounds for 600 samples)
  assert.ok(rareRanks.A > rareRanks.S && rareRanks.S > rareRanks.SS, JSON.stringify(rareRanks));
  assert.ok(rareRanks.SS / 600 < 0.14, JSON.stringify(rareRanks));
});

test("extraCards appends draws flagged extra; signpost and unownedBoost reweight the pool", () => {
  const adventure = packById("adventure");
  const draws = drawPack(cards, adventure, mulberry32(3), 0.04, { extraCards: 2 });
  assert.equal(draws.length, 5);
  assert.deepEqual(draws.map((d) => Boolean(d.extra)), [false, false, false, true, true]);
  assert.equal(drawPack(cards, adventure, mulberry32(3), 0.04, { extraCards: 99 }).length, 3 + 5);
  assert.equal(drawPack(cards, adventure, mulberry32(3), 0.04, { extraCards: -1 }).length, 3);

  const pureSlot = packById("pure_slot");
  const target = "011"; // a plain B slot
  const freq = (opts, seed) => {
    const rnd = mulberry32(seed);
    let hits = 0;
    for (let i = 0; i < 3000; i += 1) {
      if (drawPack(cards, pureSlot, rnd, 0.04, opts)[0].id === target) hits += 1;
    }
    return hits;
  };
  const plain = freq({}, 11);
  const signposted = freq({ signpost: { cardId: target } }, 11);
  assert.ok(signposted > plain * 4, `signpost x8 expected a big jump (${plain} -> ${signposted})`);

  // unownedBoost doubles weight of cards not yet owned
  const owned = new Set(packPool(cards, pureSlot).map((c) => c.id).filter((id) => id !== target));
  const boosted = freq({ ownedCardIds: owned, unownedBoost: true }, 11);
  const unboosted = freq({ ownedCardIds: owned }, 11);
  assert.ok(boosted > unboosted * 1.5, `unownedBoost expected ~x2 (${unboosted} -> ${boosted})`);
});

test("wilds unlock: 022 never counts as a creature encounter; any other creature or 4 kinds does", () => {
  const starterOnly = packUnlockProgress("wilds", { ownedCardIds: new Set(["022"]) });
  assert.equal(starterOnly.unlocked, false);
  assert.deepEqual(starterOnly.conditions.map((c) => [c.label, c.value, c.target, c.done]), [
    ["邂逅 1 只奇兽", 0, 1, false],
    ["收录满 4 种", 1, 4, false],
  ]);
  assert.equal(starterOnly.best, 0.25);

  assert.equal(packUnlockProgress("wilds", { ownedCardIds: new Set(["022", "049"]) }).unlocked, true);
  assert.equal(packUnlockProgress("wilds", { ownedCardIds: ["022", "011", "012"] }).unlocked, false);
  assert.equal(packUnlockProgress("wilds", { ownedCardIds: ["022", "011", "012", "018"] }).unlocked, true);
  assert.equal(packUnlockProgress("relic", {}).unlocked, true);
  assert.deepEqual(packUnlockProgress("nope", {}), { unlocked: false, conditions: [], best: 0 });
});

test("unlock conditions for dorias / spell / pure_slot / rare / slot_trio / full_art", () => {
  const dorias = (facts) => packUnlockProgress("dorias", facts).unlocked;
  assert.equal(dorias({ ownedCardIds: ["022"], harvestCoinsTotal: 59 }), false);
  assert.equal(dorias({ ownedCardIds: ["022"], harvestCoinsTotal: 60 }), true);
  assert.equal(dorias({ ownedCardIds: ["022", "013"] }), true);
  assert.equal(dorias({ ownedCardIds: ["022", "025"] }), true);
  const doriasProgress = packUnlockProgress("dorias", { ownedCardIds: ["022"], harvestCoinsTotal: 30 });
  assert.deepEqual(doriasProgress.conditions[0], { kind: "harvestTotal", label: "开库累计 60 金币", value: 30, target: 60, done: false });
  assert.equal(doriasProgress.best, 0.5);

  assert.equal(packUnlockProgress("spell", { ownedCardIds: slotIds(5) }).unlocked, false);
  assert.equal(packUnlockProgress("spell", { ownedCardIds: slotIds(6) }).unlocked, true);

  // pure_slot counts type-slot cards only (catalogue if given, else the 000–099 range)
  const itemsAndFour = ["100", "101", "1001", "1002", ...slotIds(4)];
  assert.equal(packUnlockProgress("pure_slot", { ownedCardIds: itemsAndFour, catalogById: byId }).unlocked, false);
  assert.equal(packUnlockProgress("pure_slot", { ownedCardIds: [...itemsAndFour, "050"] }).unlocked, true);
  assert.equal(packUnlockProgress("pure_slot", { ownedCardIds: [], slotOwnedCount: 5 }).unlocked, true);

  assert.equal(packUnlockProgress("rare", { ownedCardIds: slotIds(14), bestHarvest: 99 }).unlocked, false);
  assert.equal(packUnlockProgress("rare", { ownedCardIds: slotIds(14), bestHarvest: 100 }).unlocked, true);
  assert.equal(packUnlockProgress("rare", { ownedCardIds: slotIds(15) }).unlocked, true);

  assert.equal(packUnlockProgress("slot_trio", { ownedCardIds: slotIds(11), paidPacksCount: 14 }).unlocked, false);
  assert.equal(packUnlockProgress("slot_trio", { ownedCardIds: slotIds(11), paidPacksCount: 15 }).unlocked, true);
  assert.equal(packUnlockProgress("slot_trio", { ownedCardIds: slotIds(12) }).unlocked, true);

  assert.equal(packUnlockProgress("full_art", { ownedCardIds: slotIds(24), bestHarvest: 299 }).unlocked, false);
  assert.equal(packUnlockProgress("full_art", { ownedCardIds: slotIds(24), bestHarvest: 300 }).unlocked, true);
  assert.equal(packUnlockProgress("full_art", { ownedCardIds: slotIds(25) }).unlocked, true);
  // value is clamped to target for progress bars
  const over = packUnlockProgress("full_art", { ownedCardIds: slotIds(40), bestHarvest: 900 });
  assert.ok(over.conditions.every((c) => c.value === c.target && c.done));
  assert.equal(over.best, 1);
});

test("computeUnlockedPackIds keeps the old signature and never drops explicit unlocks", () => {
  assert.deepEqual(computeUnlockedPackIds({ ownedCardIds: new Set(["022"]), paidPacksCount: 0 }), ["relic", "adventure"]);
  assert.deepEqual(computeUnlockedPackIds(), ["relic", "adventure"]);
  assert.deepEqual(
    computeUnlockedPackIds({ ownedCardIds: new Set(["022"]), explicitUnlocked: ["rare", "bogus", "wilds"] }),
    ["relic", "adventure", "wilds", "rare"],
  );
  assert.deepEqual(
    computeUnlockedPackIds({ ownedCardIds: new Set(["022", "049", "013"]), paidPacksCount: 15 }),
    ["relic", "adventure", "wilds", "dorias", "slot_trio"],
  );
  // optional facts carry harvest stats
  assert.ok(computeUnlockedPackIds({
    ownedCardIds: new Set(["022"]),
    facts: { bestHarvest: 300 },
  }).includes("full_art"));
});

test("refreshPackUnlocks gifts one free pack exactly once and queues the unlock banner", () => {
  const book = { unlockedPacks: ["relic", "adventure"], freePacks: {}, pendingUnlocks: [] };
  assert.deepEqual(refreshPackUnlocks(book, { ownedCardIds: new Set(["022"]) }), []);
  assert.deepEqual(book.freePacks, {});

  const facts = { ownedCardIds: new Set(["022", "049"]) };
  assert.deepEqual(refreshPackUnlocks(book, facts), ["wilds"]);
  assert.deepEqual(book.unlockedPacks, ["relic", "adventure", "wilds"]);
  assert.equal(book.freePacks.wilds, 1);
  assert.deepEqual(book.pendingUnlocks, ["wilds"]);

  // Same facts again: nothing new, no re-gift — even after the player spends the voucher and acks the banner
  book.freePacks.wilds = 0;
  book.pendingUnlocks = [];
  assert.deepEqual(refreshPackUnlocks(book, facts), []);
  assert.equal(book.freePacks.wilds, 0);
  assert.deepEqual(book.pendingUnlocks, []);

  // harvest stats fall back to bookState.stats
  book.stats = { harvestCoinsTotal: 75, bestHarvest: 120 };
  assert.deepEqual(refreshPackUnlocks(book, facts), ["dorias", "rare"]);
  assert.equal(book.freePacks.dorias, 1);
  assert.equal(book.freePacks.rare, 1);
  assert.deepEqual(book.pendingUnlocks, ["dorias", "rare"]);

  // missing fields / starter packs are repaired silently
  const blank = {};
  assert.deepEqual(refreshPackUnlocks(blank, { ownedCardIds: ["022"] }), []);
  assert.deepEqual(blank.unlockedPacks, ["relic", "adventure"]);
  assert.deepEqual(blank.freePacks, {});
  assert.deepEqual(blank.pendingUnlocks, []);
  assert.deepEqual(refreshPackUnlocks(null, {}), []);
});

test("old saves keep previously unlocked packs without back-pay; newly qualifying new packs are gifted", () => {
  const owned = new Set([...slotIds(26), "100", "1001", "1002", "1003"]); // 30 kinds, 26 specified slots
  const oldSave = {
    unlockedPacks: ["relic", "adventure", "wilds", "dorias", "rare", "spell"],
    freePacks: { adventure: 2 },
    pendingUnlocks: [],
    stats: { harvestCoinsTotal: 0, bestHarvest: 0 },
  };
  const newly = refreshPackUnlocks(oldSave, { ownedCardIds: owned, paidPacksCount: 3, catalogById: byId });
  assert.deepEqual(newly, ["pure_slot", "slot_trio", "full_art"]);
  assert.deepEqual(oldSave.freePacks, { adventure: 2, pure_slot: 1, slot_trio: 1, full_art: 1 });
  assert.deepEqual(oldSave.pendingUnlocks, ["pure_slot", "slot_trio", "full_art"]);
  for (const id of ["wilds", "dorias", "rare", "spell"]) assert.equal(oldSave.freePacks[id], undefined, id);
  assert.deepEqual(
    oldSave.unlockedPacks,
    ["relic", "adventure", "wilds", "dorias", "rare", "spell", "pure_slot", "slot_trio", "full_art"],
  );

  // An old save that unlocked under old rules but would not qualify now keeps the pack
  const legacy = { unlockedPacks: ["relic", "adventure", "rare"], freePacks: {} };
  assert.deepEqual(refreshPackUnlocks(legacy, { ownedCardIds: ["022"] }), []);
  assert.ok(legacy.unlockedPacks.includes("rare"));
  assert.deepEqual(legacy.freePacks, {});
});

test("packLadderView exposes per-pack progress for the session payload", () => {
  const book = { unlockedPacks: ["relic", "adventure", "dorias"], stats: { harvestCoinsTotal: 10, bestHarvest: 40 } };
  const view = packLadderView(book, { ownedCardIds: new Set(["022", "011", "012"]), paidPacksCount: 6 });
  assert.deepEqual(view.map((v) => v.id), PACK_LADDER.map((p) => p.id));
  for (const entry of view) {
    assert.deepEqual(
      Object.keys(entry).sort(),
      ["best", "cardsPerPack", "conditions", "cost", "gifted", "id", "name", "unlocked"],
    );
    for (const c of entry.conditions) {
      assert.equal(typeof c.label, "string");
      assert.ok(c.value <= c.target);
      assert.equal(c.done, c.value >= c.target);
    }
  }
  const at = (id) => view.find((v) => v.id === id);
  assert.equal(at("relic").unlocked, true);
  assert.equal(at("relic").gifted, false);
  assert.equal(at("relic").best, 1);
  assert.equal(at("dorias").unlocked, true);
  assert.equal(at("dorias").best, 1);
  assert.equal(at("wilds").unlocked, false);
  assert.equal(at("wilds").gifted, true);
  assert.equal(at("wilds").best, 0.75); // 收录 3/4 种
  assert.equal(at("rare").conditions[0].value, 40); // 单次开库 40/100
  assert.equal(at("slot_trio").conditions[0].value, 6); // 累计拆 6/15 包
  assert.equal(at("full_art").cost, 480);
  assert.equal(at("full_art").name, "全幅包");
});
