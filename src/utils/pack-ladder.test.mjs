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
  cardDropWeights,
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

test("ladder lists the 8 packs in contract order with short names, costs, card counts and pack coefficients", () => {
  assert.deepEqual(
    PACK_LADDER.map((p) => [p.id, p.name, p.cost, p.cardsPerPack]),
    [
      ["relic", "基础包", 10, 1],
      ["spell", "咒语包", 45, 3],
      ["dorias", "奇运包", 36, 2],
      ["pure_slot", "指定包", 40, 1],
      ["rare", "稀有包", 90, 1],
      ["slot_trio", "指定三连", 110, 3],
      ["full_art", "全幅包", 420, 1],
      ["stereo_art", "立体全幅包", 1480, 1],
    ],
  );
  assert.deepEqual(PACK_LADDER.filter((p) => p.gift).map((p) => p.id),
    ["spell", "dorias", "pure_slot", "rare", "slot_trio", "full_art"]);
  assert.ok(PACK_LADDER.filter((p) => !p.starterUnlocked).every((p) => p.matchAll));
  const fullArt = PACK_LADDER.find((p) => p.id === "full_art");
  assert.equal(fullArt.forceAlt, true);
  assert.equal(fullArt.affixTable, "fullArt");
  const stereoArt = PACK_LADDER.find((p) => p.id === "stereo_art");
  assert.equal(stereoArt.forceAlt, true);
  assert.equal(stereoArt.filter, "stereo");
  assert.equal(stereoArt.gift, false);

  // game-rules derives its pack configs from the ladder (shape kept + forceAlt/affixTable + coefficients)
  assert.deepEqual(PACK_CONFIG.map((p) => p.id), PACK_LADDER.map((p) => p.id));
  assert.ok(packById("rare").packWeight > packById("pure_slot").packWeight && packById("pure_slot").packWeight > packById("relic").packWeight);
  assert.ok(packById("rare").altChance > packById("pure_slot").altChance && packById("pure_slot").altChance > packById("relic").altChance);
  assert.deepEqual(packById("rare").ranks, ["SS", "S", "A"]);
  assert.equal(packById("rare").cardType, "slot");
  assert.equal(packById("full_art").forceAlt, true);
  assert.equal(packById("full_art").affixTable, "fullArt");
  assert.equal(packById("relic").forceAlt, false);
  assert.equal(packConfigs({ full_art: 300 }).find((p) => p.id === "full_art").cost, 300);

  // old PACK_UNLOCK_RULES shape is still there; legacy adventure artwork id stays preserved
  assert.equal(PACK_UNLOCK_RULES.relic.starterUnlocked, true);
  assert.equal(PACK_UNLOCK_RULES.relic.unlockHint, "初始开放");
  assert.equal(PACK_UNLOCK_RULES.adventure, undefined);
  assert.equal(packArtId("adventure"), "adventure");
  assert.equal(PACK_UNLOCK_RULES.wilds, undefined);
  assert.equal(packArtId("wilds"), "relic");
  assert.equal(PACK_UNLOCK_RULES.full_art.conditions.length, 2);

  assert.equal(RESERVED_EVENT_CARD_IDS.size, 16);
  assert.ok(RESERVED_EVENT_CARD_IDS.has("083"), "083 Sword of Truth is reserved for Antokiba RPS");
  assert.ok(THEMED_PACK_CARD_IDS.dorias.has("013"));
});

test("pack-ladder.js imports no other rule module", () => {
  const source = readFileSync(new URL("../pack-ladder.js", import.meta.url), "utf8");
  // The manifest and the balance sheet are data-only. Neither may import a rule engine.
  const config = readFileSync(new URL("../domain/economy-config.ts", import.meta.url), "utf8");
  assert.doesNotMatch(config, /^\s*import\s/m);
  assert.doesNotMatch(source.replace('import { ECONOMY } from "./domain/economy-config.ts";', "").replace('import { PARALLAX_CARD_BY_ID, STEREO_FULL_ART_PACK_ID } from "./utils/parallax-cards.ts";', ""), /^\s*import\s/m);
  assert.doesNotMatch(source, /\brequire\(/);
});

test("pack art ids include the new packs; unknown ids still fall back to relic", () => {
  for (const id of ["pure_slot", "slot_trio", "full_art", "stereo_art"]) {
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

  for (const id of ["pure_slot", "slot_trio"]) {
    const pool = packPool(cards, packById(id));
    assert.ok(pool.every((c) => c.type === "slot"), id);
    assert.equal(pool.length, 84, `${id}: 100 slots minus 16 reserved`);
  }

  const full = packById("full_art");
  const allFullArt = packPool(cards, full);
  assert.equal(allFullArt.length, 150);
  for (const [cardType, count] of [["slot", 84], ["item", 26], ["spell", 40]]) {
    const typed = packPool(cards, { ...full, cardType });
    assert.equal(typed.length, count);
    assert.deepEqual(typed, allFullArt.filter((card) => card.type === cardType));
  }
  const spell = packPool(cards, packById("spell"));
  assert.equal(spell.length, cards.filter((c) => c.type === "spell").length);

  const rare = packPool(cards, packById("rare"));
  assert.ok(rare.every((c) => c.type === "slot" && ["SS", "S", "A"].includes(c.rank)));
  assert.ok(!rare.some((c) => c.id === "000" || c.id === "017"), "reserved SS stay out of the rare pack");

  const stereo = packPool(cards, packById("stereo_art"));
  assert.ok(stereo.length > 0);
  assert.ok(stereo.every((c) => ["slot", "spell", "item"].includes(c.type)));
  assert.ok(stereo.every((c) => c.type === "slot" || ["SS", "S"].includes(c.rank)));
  assert.ok(stereo.every((c) => !RESERVED_EVENT_CARD_IDS.has(c.id)));

  assert.equal(THEMED_PACK_CARD_IDS.wilds, undefined);
  const dorias = packPool(cards, packById("dorias")).map((c) => c.id);
  assert.ok(dorias.includes("025") && !dorias.includes("079") && !dorias.includes("015"));
});

test("Fortune's four collection helpers share existing ranks without raising rarity", () => {
  const fortune = packById("dorias");
  const pool = packPool(cards, fortune);
  assert.equal(pool.length, 29);
  const added = new Set(["044", "050", "064", "098"]);
  const previous = pool.filter((card) => !added.has(card.id));
  assert.equal(previous.length, 25);
  const shares = (list, weights) => {
    const sum = weights.reduce((a, b) => a + b, 0);
    const ranks = {};
    list.forEach((card, i) => {
      assert.ok(weights[i] > 0, card.id);
      ranks[card.rank] = (ranks[card.rank] ?? 0) + 100 * weights[i] / sum;
    });
    return ranks;
  };
  // The previous pack used the count-adjusted standard table.
  const before = shares(previous, cardDropWeights(previous, { ...fortune, id: "old_fortune" }));
  const after = shares(pool, cardDropWeights(pool, fortune));
  assert.deepEqual(Object.keys(before).sort(), Object.keys(after).sort());
  for (const [rank, share] of Object.entries(before)) {
    assert.ok(Math.abs(after[rank] - share) < 0.005, rank);
  }
  const cut = packPool(cards, fortune, { severed: ["098"] });
  assert.ok(!cut.some((card) => card.id === "098"));
  assert.ok(Math.abs(shares(cut, cardDropWeights(cut, fortune)).S - 1.38) < 1e-9);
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
  const pure_slot = packById("pure_slot");
  const random = mulberry32(7);
  for (let i = 0; i < 400; i += 1) {
    const draws = drawPack(cards, pure_slot, random, 0.04, {
      severed,
      signpost: { cardId: "022" },
      luck: i % 2 ? MAX_LUCK : 0,
    });
    for (const d of draws) assert.ok(!severed.includes(String(d.id)), `drew severed ${d.id}`);
  }
  assert.ok(!eligibleCards(cards, pure_slot, { severed }).some((c) => severed.includes(c.id)));
  assert.equal(
    eligibleCards(cards, pure_slot, { severed }).length,
    eligibleCards(cards, pure_slot).length - severed.length,
  );
  assert.ok(summarizePackOdds(cards, pure_slot, 0, { severed }).length > 0);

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
      assert.ok(["slot", "item", "spell"].includes(card.type));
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
  const trio = packById("slot_trio");
  const draws = drawPack(cards, trio, mulberry32(3), 0.04, { extraCards: 2 });
  assert.equal(draws.length, 5);
  assert.deepEqual(draws.map((d) => Boolean(d.extra)), [false, false, false, true, true]);
  assert.equal(drawPack(cards, trio, mulberry32(3), 0.04, { extraCards: 99 }).length, 3 + 5);
  assert.equal(drawPack(cards, trio, mulberry32(3), 0.04, { extraCards: -1 }).length, 3);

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
  const lovePotionLv7 = freq({ signpost: { cardId: target, weight: 20 } }, 11);
  assert.ok(lovePotionLv7 > signposted, `064's stored level weight should beat the 1030 default (${signposted} -> ${lovePotionLv7})`);

  // unownedBoost doubles weight of cards not yet owned
  const owned = new Set(packPool(cards, pureSlot).map((c) => c.id).filter((id) => id !== target));
  const boosted = freq({ ownedCardIds: owned, unownedBoost: true }, 11);
  const unboosted = freq({ ownedCardIds: owned }, 11);
  assert.ok(boosted > unboosted * 1.5, `unownedBoost expected ~x2 (${unboosted} -> ${boosted})`);

  // 021's A+ bonus is applied in the same weighted picker as the signpost.
  const high = packPool(cards, pureSlot).find((card) => card.rank === "A");
  const low = packPool(cards, pureSlot).find((card) => card.rank === "B" && card.id !== high?.id);
  assert.ok(high && low);
  const probe = [high, low];
  const probeWeights = cardDropWeights(probe, pureSlot, 0);
  const baseHighProb = probeWeights[0] / (probeWeights[0] + probeWeights[1]);
  const boostedHighProb = (probeWeights[0] * 1.21) / (probeWeights[0] * 1.21 + probeWeights[1]);
  const threshold = (baseHighProb + boostedHighProb) / 2;
  const plainHigh = drawPack(cards, pureSlot, () => threshold, 0.04, {
    allowedCardIds: probe.map((card) => card.id),
  })[0].id;
  const boostedHigh = drawPack(cards, pureSlot, () => threshold, 0.04, {
    allowedCardIds: probe.map((card) => card.id),
    highRankWeightPct: 21,
  })[0].id;
  assert.equal(plainHigh, low.id);
  assert.equal(boostedHigh, high.id);
});

test("retired wilds cannot unlock, and disposable spells never pad the spell shop count", () => {
  const progress = packUnlockProgress("wilds", { ownedCardIds: slotIds(10), widgetActions: 3 });
  assert.deepEqual(progress, { unlocked: false, conditions: [], best: 0 });
  const withSpells = [...slotIds(16), "1001", "1002", "1003", "1004"];
  for (const catalogById of [byId, undefined]) {
    assert.equal(packUnlockProgress("spell", { ownedCardIds: withSpells, eventsDone: 3, catalogById }).unlocked, false);
  }
  assert.equal(packUnlockProgress("relic", {}).unlocked, true);
  assert.deepEqual(packUnlockProgress("nope", {}), { unlocked: false, conditions: [], best: 0 });
});

test("unlock conditions for spell / dorias / pure_slot / rare / slot_trio / full_art / stereo_art require ALL criteria (matchAll)", () => {
  // spell: 10 non-spell cards AND 2 widget care actions
  assert.equal(packUnlockProgress("spell", { ownedCardIds: slotIds(10), widgetActions: 1 }).unlocked, false);
  assert.equal(packUnlockProgress("spell", { ownedCardIds: slotIds(9), widgetActions: 2 }).unlocked, false);
  assert.equal(packUnlockProgress("spell", { ownedCardIds: slotIds(10), widgetActions: 2 }).unlocked, true);

  // dorias: 180 coins spent on packs (or legacy 18 paid packs) AND 90 widget coins
  const dorias = (facts) => packUnlockProgress("dorias", facts).unlocked;
  assert.equal(dorias({ ownedCardIds: ["022", "013", "025"], packCoinsSpent: 170, widgetCoinsTotal: 90 }), false);
  assert.equal(dorias({ ownedCardIds: ["022"], packCoinsSpent: 180, widgetCoinsTotal: 89 }), false);
  assert.equal(dorias({ ownedCardIds: ["022"], packCoinsSpent: 180, widgetCoinsTotal: 90 }), true);
  assert.equal(dorias({ ownedCardIds: ["022"], paidPacksCount: 18, harvestCoinsTotal: 90 }), true);
  const doriasProgress = packUnlockProgress("dorias", { ownedCardIds: ["022"], packCoinsSpent: 90, widgetCoinsTotal: 45 });
  assert.deepEqual(doriasProgress.conditions[1], { kind: "widgetCoins", label: "秘宝产出 90 金币", value: 45, target: 90, done: false });
  assert.equal(doriasProgress.best, 0.5);

  // pure_slot: 20 slot cards (items/spells excluded) AND 10 journeys
  const itemsAndNineteen = ["100", "101", "1001", "1002", ...slotIds(19)];
  assert.equal(packUnlockProgress("pure_slot", { ownedCardIds: itemsAndNineteen, eventsDone: 10, catalogById: byId }).unlocked, false);
  assert.equal(packUnlockProgress("pure_slot", { ownedCardIds: [...itemsAndNineteen, "050"], eventsDone: 9 }).unlocked, false);
  assert.equal(packUnlockProgress("pure_slot", { ownedCardIds: [...itemsAndNineteen, "050"], eventsDone: 10 }).unlocked, true);
  assert.equal(packUnlockProgress("pure_slot", { ownedCardIds: [], slotOwnedCount: 20, eventsDone: 10 }).unlocked, true);

  // rare: 38 collectible cards AND 350 widget coins
  assert.equal(packUnlockProgress("rare", { ownedCardIds: slotIds(37), widgetCoinsTotal: 350 }).unlocked, false);
  assert.equal(packUnlockProgress("rare", { ownedCardIds: slotIds(38), widgetCoinsTotal: 349 }).unlocked, false);
  assert.equal(packUnlockProgress("rare", { ownedCardIds: slotIds(38), widgetCoinsTotal: 350 }).unlocked, true);

  // slot_trio: 1500 pack spend AND 38 slot cards
  assert.equal(packUnlockProgress("slot_trio", { ownedCardIds: slotIds(38), packCoinsSpent: 1490 }).unlocked, false);
  assert.equal(packUnlockProgress("slot_trio", { ownedCardIds: slotIds(37), packCoinsSpent: 1500 }).unlocked, false);
  assert.equal(packUnlockProgress("slot_trio", { ownedCardIds: slotIds(38), packCoinsSpent: 1500 }).unlocked, true);

  // full_art: 54 collectible cards AND 700 widget coins
  assert.equal(packUnlockProgress("full_art", { ownedCardIds: slotIds(53), widgetCoinsTotal: 700 }).unlocked, false);
  assert.equal(packUnlockProgress("full_art", { ownedCardIds: slotIds(54), widgetCoinsTotal: 699 }).unlocked, false);
  assert.equal(packUnlockProgress("full_art", { ownedCardIds: slotIds(54), widgetCoinsTotal: 700 }).unlocked, true);
  // value is clamped to target for progress bars
  const over = packUnlockProgress("full_art", { ownedCardIds: slotIds(60), widgetCoinsTotal: 1500 });
  assert.ok(over.conditions.every((c) => c.value === c.target && c.done));
  assert.equal(over.best, 1);

  // stereo_art: 70 collectible cards AND 2000 widget coins
  assert.equal(packUnlockProgress("stereo_art", { ownedCardIds: slotIds(69), widgetCoinsTotal: 2000 }).unlocked, false);
  assert.equal(packUnlockProgress("stereo_art", { ownedCardIds: slotIds(70), widgetCoinsTotal: 1999 }).unlocked, false);
  assert.equal(packUnlockProgress("stereo_art", { ownedCardIds: slotIds(70), widgetCoinsTotal: 2000 }).unlocked, true);
});

test("computeUnlockedPackIds keeps the old signature and never drops explicit unlocks", () => {
  assert.deepEqual(computeUnlockedPackIds({ ownedCardIds: new Set(["022"]), paidPacksCount: 0 }), ["relic"]);
  assert.deepEqual(computeUnlockedPackIds(), ["relic"]);
  assert.deepEqual(
    computeUnlockedPackIds({ ownedCardIds: new Set(["022"]), explicitUnlocked: ["rare", "bogus", "wilds"] }),
    ["relic", "rare"],
  );
  assert.deepEqual(
    computeUnlockedPackIds({
      ownedCardIds: new Set(slotIds(38)),
      facts: { packCoinsSpent: 1500, widgetActions: 3, widgetCoinsTotal: 180 },
    }),
    ["relic", "spell", "dorias", "slot_trio"],
  );
  // optional facts carry widget stats
  assert.ok(computeUnlockedPackIds({
    ownedCardIds: new Set(slotIds(54)),
    facts: { widgetCoinsTotal: 1200 },
  }).includes("full_art"));
  assert.ok(computeUnlockedPackIds({
    ownedCardIds: new Set(slotIds(70)),
    facts: { widgetCoinsTotal: 2000 },
  }).includes("stereo_art"));
});

test("refreshPackUnlocks gifts one free pack exactly once and queues the unlock banner", () => {
  const book = { unlockedPacks: ["relic"], freePacks: {}, pendingUnlocks: [] };
  assert.deepEqual(refreshPackUnlocks(book, { ownedCardIds: new Set(["022"]) }), []);
  assert.deepEqual(book.freePacks, {});

  const facts = { ownedCardIds: new Set(slotIds(10)), widgetActions: 2 };
  assert.deepEqual(refreshPackUnlocks(book, facts), ["spell"]);
  assert.deepEqual(book.unlockedPacks, ["relic", "spell"]);
  assert.equal(book.freePacks.spell, 1);
  assert.deepEqual(book.pendingUnlocks, ["spell"]);

  // Same facts again: nothing new, no re-gift — even after the player spends the voucher and acks the banner
  book.freePacks.spell = 0;
  book.pendingUnlocks = [];
  assert.deepEqual(refreshPackUnlocks(book, facts), []);
  assert.equal(book.freePacks.spell, 0);
  assert.deepEqual(book.pendingUnlocks, []);

  // widget / spend stats fall back to bookState.stats
  book.stats = { widgetCoinsTotal: 480, widgetActions: 5, packCoinsSpent: 180, eventsDone: 0 };
  assert.deepEqual(
    refreshPackUnlocks(book, { ownedCardIds: new Set(slotIds(38)) }),
    ["dorias", "rare"],
  );
  assert.equal(book.freePacks.dorias, 1);
  assert.equal(book.freePacks.rare, 1);
  assert.deepEqual(book.pendingUnlocks, ["dorias", "rare"]);

  // missing fields / starter packs are repaired silently
  const blank = {};
  assert.deepEqual(refreshPackUnlocks(blank, { ownedCardIds: ["022"] }), []);
  assert.deepEqual(blank.unlockedPacks, ["relic"]);
  assert.deepEqual(blank.freePacks, {});
  assert.deepEqual(blank.pendingUnlocks, []);
  assert.deepEqual(refreshPackUnlocks(null, {}), []);
});

test("old saves keep previously unlocked packs without back-pay; newly qualifying new packs are gifted", () => {
  const owned = new Set([...slotIds(54), "100", "1001", "1002", "1003"]);
  const oldSave = {
    unlockedPacks: ["relic", "wilds", "spell", "dorias", "rare"],
    freePacks: { wilds: 2 },
    pendingUnlocks: [],
    stats: { widgetActions: 10, widgetCoinsTotal: 1250, packCoinsSpent: 1600, eventsDone: 12 },
  };
  const newly = refreshPackUnlocks(oldSave, { ownedCardIds: owned, catalogById: byId });
  assert.deepEqual(newly, ["pure_slot", "slot_trio", "full_art"]);
  assert.deepEqual(oldSave.freePacks, { relic: 4, pure_slot: 1, slot_trio: 1, full_art: 1 });
  assert.deepEqual(oldSave.pendingUnlocks, ["pure_slot", "slot_trio", "full_art"]);
  for (const id of ["dorias", "rare", "spell"]) assert.equal(oldSave.freePacks[id], undefined, id);
  assert.deepEqual(
    oldSave.unlockedPacks,
    ["relic", "spell", "dorias", "rare", "pure_slot", "slot_trio", "full_art"],
  );

  // An old save that unlocked under old rules but would not qualify now keeps the pack
  const legacy = { unlockedPacks: ["relic", "rare"], freePacks: {} };
  assert.deepEqual(refreshPackUnlocks(legacy, { ownedCardIds: ["022"] }), []);
  assert.ok(legacy.unlockedPacks.includes("rare"));
  assert.deepEqual(legacy.freePacks, {});
});

test("packLadderView exposes per-pack progress for the session payload", () => {
  const book = { unlockedPacks: ["relic", "dorias"], stats: { widgetActions: 1, widgetCoinsTotal: 200, packCoinsSpent: 140, eventsDone: 1 } };
  const view = packLadderView(book, { ownedCardIds: new Set(slotIds(5)), paidPacksCount: 6 });
  assert.deepEqual(view.map((v) => v.id), PACK_LADDER.map((p) => p.id));
  for (const entry of view) {
    assert.deepEqual(
      Object.keys(entry).sort(),
      ["best", "cardsPerPack", "conditions", "cost", "gifted", "id", "matchAll", "name", "unlocked"],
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
  assert.equal(at("wilds"), undefined);
  assert.equal(at("spell").unlocked, false);
  assert.equal(at("spell").gifted, true);
  assert.equal(at("spell").matchAll, true);
  assert.equal(Number(at("spell").best.toFixed(4)), Number(((5 / 10 + 1 / 2) / 2).toFixed(4)));
  assert.equal(at("rare").conditions[1].value, 200); // 秘宝产出 200/350
  assert.equal(at("slot_trio").conditions[0].value, 140); // 累计购包 140/1500 金币
  assert.equal(at("full_art").cost, 420);
  assert.equal(at("stereo_art").gifted, false);
  assert.equal(at("full_art").name, "全幅包");
});
