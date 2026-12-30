import test from "node:test";
import assert from "node:assert/strict";
import catalog from "../../data/cards.json" with { type: "json" };
import { ECONOMY } from "../domain/economy-config.ts";
import {
  AFFIX_RARITIES,
  AFFIX_RESONANCES,
  BASE_BOOK_SLOTS,
  BOOK_SYNERGIES,
  GROWTH_DEFS,
  MAX_BOOK_CARDS,
  MAX_BOOK_SLOTS,
  THEMED_PACK_CARD_IDS,
  UNIVERSAL_AFFIXES,
  UNIVERSAL_AFFIX_LIST,
  applyDeckChange,
  applyPackOpenToBook,
  buildMigratedBetaBookState,
  cardLevel,
  computeActiveSynergies,
  computeAffixResonances,
  computeVaultViews,
  consumeRevenge,
  createEmptyBookState,
  describeExclusiveAffix,
  evaluateBookDeck,
  exclusiveDetail,
  getExclusiveSpec,
  growthView,
  isGameDeckCard,
  mergeRolledAffixes,
  normalizeBookState,
  normalizeCardAffixEntry,
  onAdventureEvent,
  performHarvest,
  performPackOpenBookEffects,
  resolveDeckSlots,
  resonancesForAffix,
  rollAffixesForPull,
  simulateVaultHarvest,
  universalAffixLadder,
  universalAffixOdds,
} from "../book-engine.js";

const catalogById = new Map(catalog.map((c) => [c.id, c]));
const slotIds = catalog.filter((c) => c.type === "slot").map((c) => c.id);
const MIN = 60_000;

/** A fresh, normalized Book! with `deck` (owned = deck + `extraOwned`). */
function book(deck, { cardAffixes = {}, extraOwned = [], now = 0, patch = {} } = {}) {
  const owned = new Set([...deck, ...extraOwned]);
  const state = normalizeBookState({ ...createEmptyBookState(), deck, cardAffixes, tutorial: { step: "done" }, ...patch }, { ownedCardIds: owned, catalogById, now });
  return { state, owned };
}

function harvestOf(deck, { cardAffixes = {}, extraOwned = [], vaultBase = 100, random = () => 0.5, patch = {} } = {}) {
  const { state, owned } = book(deck, { cardAffixes, extraOwned, patch });
  const layout = resolveDeckSlots({ ...state, ownedCardIds: owned, catalogById });
  return simulateVaultHarvest({
    bookState: state,
    slots: layout.slots,
    capacity: layout.capacity,
    vaultClaims: vaultBase ? [{ cardId: "022", name: "四次元腹袋", amount: vaultBase }] : [],
    ownedCardIds: owned,
    catalogById,
    random,
  });
}

const eq = (cid, affix) => ({ [cid]: { unlocked: [affix], equipped: [affix.id] } });

/* ---------- Pages ---------- */

test("pages: 3 base → 4/5/6/7/8/9 by unique cards; 114 deckable cards max", () => {
  assert.equal(BASE_BOOK_SLOTS, 3);
  assert.equal(MAX_BOOK_SLOTS, 12);
  assert.equal(MAX_BOOK_CARDS, 114);
  const allRegularIds = catalog.filter((c) => c.type !== "gm").map((c) => c.id);
  const pagesWith = (n) => evaluateBookDeck({ deck: [], ownedCardIds: new Set(allRegularIds.slice(0, n)), catalogById, now: 0 }).maxCapacity;
  assert.equal(pagesWith(0), 3);
  assert.equal(pagesWith(11), 3);
  assert.equal(pagesWith(12), 4);
  assert.equal(pagesWith(30), 5);
  assert.equal(pagesWith(60), 6);
  assert.equal(pagesWith(95), 7);
  assert.equal(pagesWith(130), 8);
  assert.equal(pagesWith(160), 9);
  assert.deepEqual(evaluateBookDeck({ deck: [], catalogById, now: 0 }).nextUnlock, { pages: 4, uniqueCards: 12, remaining: 12 });
});

test("pages: 022 / expand are page-free, expand B is half a page, expand S/SS add pages, 057 adds two", () => {
  const deck = ["022", "063", "083", "024"];
  const owned = new Set(deck);
  const plain = evaluateBookDeck({ deck, ownedCardIds: owned, catalogById, now: 0 });
  assert.equal(plain.usedSlots, 3);
  assert.equal(plain.overCapacity, false);

  const halfA = evaluateBookDeck({ deck: [...deck, "070"], cardAffixes: eq("083", { id: "expand", rank: "B" }), ownedCardIds: new Set([...owned, "070"]), catalogById, now: 0 });
  assert.equal(halfA.slots[2].pageCost, 0.5);
  assert.equal(halfA.usedSlots, 2.5);
  assert.equal(halfA.maxCapacity, 3);
  assert.equal(halfA.slots[4].overflow, true, "capacity stays integer: 2.5 + 1 > 3 overflows");

  const freeA = evaluateBookDeck({ deck: [...deck, "070"], cardAffixes: eq("083", { id: "expand", rank: "A" }), ownedCardIds: new Set([...owned, "070"]), catalogById, now: 0 });
  assert.equal(freeA.slots[2].pageCost, 0);
  assert.equal(freeA.overCapacity, false);

  const ss = evaluateBookDeck({ deck, cardAffixes: eq("063", { id: "expand", rank: "SS" }), ownedCardIds: owned, catalogById, now: 0 });
  assert.equal(ss.maxCapacity, 5);
  assert.equal(ss.capacityBonus, 2);

  const coast = evaluateBookDeck({ deck: ["057", "063", "083", "024", "070"], ownedCardIds: new Set(["057", "063", "083", "024", "070"]), catalogById, now: 0 });
  assert.equal(coast.maxCapacity, 5);
  assert.equal(coast.overCapacity, false);

  // 080 floats and halves its right neighbour; 035 always takes exactly one page.
  const float = evaluateBookDeck({ deck: ["080", "063", "035"], cardAffixes: eq("035", { id: "expand", rank: "A" }), ownedCardIds: new Set(["080", "063", "035"]), catalogById, now: 0 });
  assert.deepEqual(float.slots.map((s) => s.pageCost), [0, 0.5, 1]);
});

/* ---------- Universal affixes ---------- */

test("universal affixes v4: 12 kinds with the contract values per rank", () => {
  assert.deepEqual(UNIVERSAL_AFFIX_LIST.map((a) => a.id).sort(), [
    "breaker", "crystal", "encore", "expand", "extra_draw", "foil", "gilt", "keen", "quest", "radiance", "resound", "ward",
  ]);
  assert.deepEqual(UNIVERSAL_AFFIXES.gilt.values, { D: 6, B: 10, A: 16, S: 26, SS: 42 });
  assert.deepEqual(UNIVERSAL_AFFIXES.radiance.values, { A: 1.25, S: 1.45, SS: 1.75 });
  assert.deepEqual(Object.values(UNIVERSAL_AFFIXES.crystal.values).map((v) => [v.x, v.odds, v.burst]), [[1.6, 6, 40], [1.9, 7, 80], [2.3, 8, 140], [2.8, 10, 220]]);
  assert.deepEqual(UNIVERSAL_AFFIXES.quest.values, { D: 1, B: 2, A: 3, S: 4, SS: 6 });
  assert.equal(universalAffixLadder("radiance").map((r) => r.rank).join(","), "A,S,SS");
  assert.equal(universalAffixLadder("gilt")[2].text, "开库底金 +16");
  assert.ok(universalAffixOdds("expand", "S").oneIn > 10);
  for (const def of UNIVERSAL_AFFIX_LIST) {
    for (const rung of universalAffixLadder(def.id)) {
      assert.ok(rung.text.length <= 16, `${def.id} ${rung.rank}: ${rung.text}`);
      assert.doesNotMatch(rung.detail, /\d\s?J\b/);
    }
  }
});

test("affix rolls: normal 1, alt 2, fullArt table always 2 rolls at A or above", () => {
  const card = catalogById.get("063");
  assert.equal(rollAffixesForPull(card, "normal", () => 0.4).length, 1);
  const alt = rollAffixesForPull(card, "alt", () => 0.5);
  assert.equal(alt.length, 2);
  assert.notEqual(alt[0].id, alt[1].id);
  let seed = 7;
  const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 200; i += 1) {
    const rolls = rollAffixesForPull(card, "normal", rng, { table: "fullArt" });
    assert.equal(rolls.length, 2);
    for (const r of rolls) assert.ok(["A", "S", "SS"].includes(r.rank), JSON.stringify(r));
  }
  const merged = mergeRolledAffixes(null, [{ id: "gilt", rank: "B" }], false);
  assert.equal(merged.outcomes[0].status, "new");
  const upgraded = mergeRolledAffixes(merged.entry, [{ id: "gilt", rank: "S" }], false);
  assert.equal(upgraded.outcomes[0].status, "upgraded");
  assert.ok(AFFIX_RARITIES[upgraded.entry.unlocked[0].rank]);
});

test("affix migration v2 → v3 → v4 is lossless, idempotent, and a collision keeps the higher rank +1", () => {
  const v3 = normalizeCardAffixEntry({
    unlocked: [{ id: "gild", rank: "B" }, { id: "interest", rank: "A" }, { id: "laser", rank: "B" }, { id: "glass", rank: "SS" }],
    equipped: ["interest", "laser"],
  }, true);
  assert.deepEqual(v3.unlocked, [
    { id: "crystal", rank: "SS" },
    { id: "gilt", rank: "S" }, // gild B + interest A → keep A, bump to S
    { id: "radiance", rank: "A" }, // laser below A is lifted to A
  ]);
  assert.deepEqual(v3.equipped, ["gilt", "radiance"]);
  assert.deepEqual(normalizeCardAffixEntry(v3, true), v3, "idempotent");

  // Bump is clamped at the affix's top rank.
  const clamp = normalizeCardAffixEntry({ unlocked: [{ id: "laser", rank: "SS" }, { id: "prism", rank: "SS" }] });
  assert.deepEqual(clamp.unlocked, [{ id: "radiance", rank: "SS" }]);

  const neg = normalizeCardAffixEntry({ unlocked: [{ id: "negative", rank: "S" }, { id: "omen", rank: "B" }, { id: "iris", rank: "A" }], equipped: ["negative"] });
  assert.deepEqual(neg.unlocked, [{ id: "expand", rank: "S" }, { id: "foil", rank: "S" }]);
  assert.deepEqual(neg.equipped, ["expand"]);

  // v2 ids hop through v3; v2 "expand" only means 成长 for pre-v3 saves.
  const v2 = normalizeCardAffixEntry({ unlocked: [{ id: "coin_base", rank: "A" }, { id: "expand", rank: "S" }], equipped: ["expand"] }, false, { fromRules: 2 });
  assert.deepEqual(v2.unlocked, [{ id: "expand", rank: "S" }, { id: "gilt", rank: "A" }]);
  const v2grow = normalizeCardAffixEntry({ unlocked: [{ id: "expand", rank: "B" }] }, false, { fromRules: 2 });
  assert.deepEqual(v2grow.unlocked, [{ id: "quest", rank: "B" }]);
  const v4expand = normalizeCardAffixEntry({ unlocked: [{ id: "expand", rank: "B" }] });
  assert.deepEqual(v4expand.unlocked, [{ id: "expand", rank: "B" }]);

  // Whole-state migration: a v3 save upgrades once and then stays put.
  const raw = { rulesVersion: 3, deck: ["063"], cardAffixes: { "063": { unlocked: [{ id: "growth", rank: "B" }], equipped: ["growth"] } }, growth: { "063": 9 } };
  const once = normalizeBookState(raw, { ownedCardIds: new Set(["063"]), catalogById, now: 0 });
  assert.deepEqual(once.cardAffixes["063"], { unlocked: [{ id: "quest", rank: "B" }], equipped: ["quest"] });
  assert.equal(once.affixStacks["063"], 9, "v3 growth stacks carry over as quest stacks");
  const twice = normalizeBookState(once, { ownedCardIds: new Set(["063"]), catalogById, now: 0 });
  assert.deepEqual(twice, once);
});

test("synergies and resonances are gone", () => {
  assert.deepEqual(BOOK_SYNERGIES, []);
  assert.deepEqual(AFFIX_RESONANCES, []);
  assert.deepEqual(computeActiveSynergies(["046", "003"]), []);
  assert.deepEqual(computeAffixResonances([{ activeAffixes: [] }]), []);
  assert.deepEqual(resonancesForAffix("gilt"), []);
  const ev = evaluateBookDeck({ deck: ["046", "003"], ownedCardIds: new Set(["046", "003"]), catalogById, now: 0 });
  assert.deepEqual(ev.synergies, []);
  assert.deepEqual(ev.resonances, []);
  assert.equal(ev.expectedReturnPct, 0);
});

/* ---------- Exclusive effects ---------- */

test("every SS-D Book! card has one short exclusive line and an exact detail; E-H cards carry no Book! affixes", () => {
  const regular = catalog.filter((c) => c.type === "slot" || c.type === "item");
  const deckable = regular.filter((c) => isGameDeckCard(c));
  const plainLow = regular.filter((c) => !isGameDeckCard(c));
  assert.equal(deckable.length, 114);
  assert.equal(plainLow.length, 12);

  for (const card of deckable) {
    const ex = describeExclusiveAffix(card);
    assert.ok(ex && ex.text, card.id);
    assert.ok(ex.text.length <= 16, `${card.id}: ${ex.text} (${ex.text.length})`);
    assert.ok(ex.detail.length > 0, `${card.id} detail`);
    assert.doesNotMatch(ex.text + ex.detail, /\d\s?J(?![A-Za-z])/);
  }
  for (const card of plainLow) {
    assert.equal(describeExclusiveAffix(card), null, `${card.id} (${card.rank}) should have no Book! exclusive affix`);
    assert.equal(getExclusiveSpec(card), null, `${card.id} (${card.rank}) should have no Book! exclusive spec`);
  }
  // Level-aware text
  assert.equal(describeExclusiveAffix(catalogById.get("051"), { level: 1 }).text, "开库 ×1.3");
  assert.equal(describeExclusiveAffix(catalogById.get("051"), { level: 5 }).text, "开库 ×2.2");
  assert.equal(describeExclusiveAffix(catalogById.get("045"), { exp: 500 }).text, "底金 +45，商店 75 折");
  assert.equal(getExclusiveSpec(catalogById.get("045"), { exp: 500 }).discount, 25);
  assert.equal(getExclusiveSpec(catalogById.get("084"), { level: 5 }).luckFloor, 16);
  assert.equal(getExclusiveSpec(catalogById.get("050"), { level: 5 }).per.base, 22);
  assert.equal(getExclusiveSpec(catalogById.get("004"), { level: 5 }).altMult, 2);
  assert.equal(getExclusiveSpec(catalogById.get("076"), { level: 5 }).xmult, 2.1);
  assert.equal(getExclusiveSpec(catalogById.get("054"), { level: 5 }).xmult, 1.8);
  assert.equal(getExclusiveSpec(catalogById.get("036"), { level: 5 }).repairEvery, 4);
  assert.equal(getExclusiveSpec(catalogById.get("085"), { level: 3 }).autoBlock, 2);
  // exclusiveDetail never says J and spells out new fields
  assert.match(exclusiveDetail(getExclusiveSpec(catalogById.get("022"))), /每 5 分钟存 10 金币，最多 3 格/);
  assert.match(exclusiveDetail(getExclusiveSpec(catalogById.get("061"))), /钱包每 20 金币/);
  assert.match(exclusiveDetail(getExclusiveSpec(catalogById.get("052"))), /立得 25 金币/);
});

/* ---------- Harvest ---------- */

test("harvest order: additive left then multiplicative right beats the reverse; base × mult, no cap", () => {
  // +倍率 on the left, ×倍率 on the right: (1 + 0.3) × 1.35 beats 1.35 + 0.3
  const plusThenTimes = harvestOf(["028", "024"]);
  const timesThenPlus = harvestOf(["024", "028"]);
  assert.equal(plusThenTimes.totalCoins, Math.round(100 * 1.3 * 1.35));
  assert.equal(timesThenPlus.totalCoins, Math.round(100 * (1.35 + 0.3)));
  assert.ok(plusThenTimes.totalCoins > timesThenPlus.totalCoins);
  const addThenMult = harvestOf(["063", "024"]);
  const multThenAdd = harvestOf(["024", "063"]);
  assert.equal(addThenMult.totalCoins, multThenAdd.totalCoins, "plain 底金 and × commute…");
  // …but 088 (×已累计底金) and 032 (mimic) reward ordering.
  const hammerLate = harvestOf(["063", "070", "088"]);
  const hammerEarly = harvestOf(["088", "063", "070"]);
  assert.ok(hammerLate.totalCoins > hammerEarly.totalCoins);
  // 011 balances: low multiplier → +0.4 倍率, else +20 底金
  const balanceEarly = harvestOf(["011", "024"]);
  assert.equal(balanceEarly.steps.find((s) => s.cardId === "011").multDelta, 0.4);

  // gilt (left, additive) then radiance (right, multiplicative)
  const affixes = { "063": { unlocked: [{ id: "gilt", rank: "SS" }], equipped: ["gilt"] }, "024": { unlocked: [{ id: "radiance", rank: "SS" }], equipped: ["radiance"] } };
  const good = harvestOf(["063", "024", "088"], { cardAffixes: affixes });
  const bad = harvestOf(["088", "024", "063"], { cardAffixes: affixes });
  assert.ok(good.totalCoins > bad.totalCoins);
  assert.equal(good.steps[0].source, "vault");
  assert.deepEqual(Object.keys(good.steps[1]).filter((k) => ["slotIndex", "cardId", "cardName", "source", "label", "baseDelta", "multDelta", "xmult", "baseAfter", "multAfter"].includes(k)).length, 10);

  // No cap: a huge base still pays in full.
  const huge = harvestOf(["024"], { vaultBase: 100000 });
  assert.equal(huge.totalCoins, Math.round(100000 * 1.35));
});

test("retriggers: 003 right neighbour, 058 self, resound, per-card cap 4 (068 lifts to 6)", () => {
  const solo = harvestOf(["063"]);
  const watered = harvestOf(["003", "063"]);
  assert.equal(watered.steps.filter((s) => s.source === "retrigger" && s.cardId === "063").length, 1);
  assert.equal(watered.base, solo.base + 18);

  const resound = harvestOf(["031", "063", "058"], { cardAffixes: eq("063", { id: "resound", rank: "SS" }) });
  // 063: 1 + 031 + 058? (058 retriggers itself) + resound 2 = 4 triggers (cap)
  assert.equal(resound.steps.filter((s) => s.cardId === "063").length, 4);
  const capped = harvestOf(["031", "063", "016"], { cardAffixes: eq("063", { id: "resound", rank: "SS" }) });
  assert.equal(capped.steps.filter((s) => s.cardId === "063").length, 4, "1 + 031 + 016 + 2 = 5 → capped at 4");
  const uncapped = harvestOf(["031", "063", "016", "068"], { cardAffixes: eq("063", { id: "resound", rank: "SS" }), extraOwned: slotIds.slice(0, 12) });
  assert.equal(uncapped.steps.filter((s) => s.cardId === "063").length, 5);

  // copy: 035 copies its left neighbour's exclusive
  const copy = harvestOf(["063", "035"]);
  assert.equal(copy.steps.find((s) => s.cardId === "035").source, "copy");
  assert.equal(copy.base, 100 + 18 + 18);
  // 073 consumes its left neighbour
  const eat = harvestOf(["063", "073"]);
  assert.equal(eat.steps.find((s) => s.cardId === "063").source, "consumed");
  assert.equal(eat.totalCoins, 200);
});

test("crystal: multiplies every trigger, shatters after the harvest with a burst; 017 / 085 / 057 protect", () => {
  const crystalB = eq("063", { id: "crystal", rank: "B" });
  const safeRoll = harvestOf(["063"], { cardAffixes: crystalB, random: () => 0.9 });
  assert.equal(safeRoll.shattered.length, 0);
  assert.equal(safeRoll.totalCoins, Math.round(118 * 1.6));

  const shatter = harvestOf(["063"], { cardAffixes: crystalB, random: () => 0.01 });
  assert.deepEqual(shatter.shattered.map((s) => [s.cardId, s.affixId, s.burst]), [["063", "crystal", 40]]);
  assert.equal(shatter.crystalBurst, 40);
  assert.equal(shatter.totalCoins, Math.round(118 * 1.6) + 40);
  assert.ok(shatter.steps.some((s) => s.source === "crystal"));

  assert.equal(harvestOf(["063", "017"], { cardAffixes: crystalB, random: () => 0.01 }).shattered.length, 0);
  assert.equal(harvestOf(["063", "085"], { cardAffixes: crystalB, random: () => 0.01 }).shattered.length, 0);
  assert.equal(harvestOf(["063", "057"], { cardAffixes: crystalB, random: () => 0.01 }).shattered.length, 0, "057 protects the first slot");

  // performHarvest removes the shattered affix and logs it
  const { state, owned } = book(["022", "063"], { cardAffixes: crystalB });
  const res = performHarvest({ bookState: state, ownedCardIds: owned, catalogById, now: 10 * MIN, random: () => 0.01 });
  assert.equal(res.harvest.shattered.length, 1);
  assert.equal(state.cardAffixes["063"].unlocked.length, 0);
  assert.deepEqual(state.shatteredLog, [{ cardId: "063", affixId: "crystal", rank: "B" }]);
});

test("dice 025: lucky streak ×1.15 per win up to ×3; 大凶 zeroes unless 087 (void) or 030 (half); 084 deflects", () => {
  const lucky = harvestOf(["025"], { random: () => 0.1, patch: { diceStreak: 2 } });
  assert.equal(lucky.diceOutcome.result, "lucky");
  assert.equal(lucky.nextDiceStreak, 3);
  assert.equal(lucky.totalCoins, Math.round(100 * Math.pow(1.15, 3)));
  const maxed = harvestOf(["025"], { random: () => 0.1, patch: { diceStreak: 12 } });
  assert.equal(maxed.diceOutcome.mult, 3);

  const doom = () => 0.99; // face 20
  const zero = harvestOf(["063", "025"], { random: doom, patch: { diceStreak: 4 } });
  assert.equal(zero.diceOutcome.result, "zero");
  assert.equal(zero.totalCoins, 0);
  assert.equal(zero.nextDiceStreak, 0);
  assert.equal(harvestOf(["063", "025", "087"], { random: doom }).totalCoins, 118);
  assert.equal(harvestOf(["063", "025", "030"], { random: doom }).totalCoins, 59);
  const paladin = harvestOf(["063", "025", "084"], { random: doom });
  assert.equal(paladin.diceOutcome.result, "deflected");
  assert.ok(paladin.totalCoins > 118);
  assert.ok(paladin.expDelta["084"] >= 1, "deflecting 大凶 grows 084");

  // 043 awakened: cap ×4.5
  const gambler = harvestOf(["025", "043"], { random: () => 0.1, patch: { diceStreak: 12, cardExp: { "043": 8 } } });
  assert.equal(gambler.diceOutcome.mult, 4.5);
});

test("harvest cards: 056 last harvest, 061 wallet, 055 revenge consumed, 045 awakened base, wanderers move", () => {
  const photo = harvestOf(["056"], { patch: { stats: { lastHarvest: 200 } } });
  assert.equal(photo.base, 130);
  const { state, owned } = book(["022", "055"], { patch: { cardExp: { "055": 3 } } });
  const layout = resolveDeckSlots({ ...state, ownedCardIds: owned, catalogById });
  const revenge = simulateVaultHarvest({ bookState: state, slots: layout.slots, vaultClaims: [{ cardId: "022", amount: 30 }], ownedCardIds: owned, catalogById, random: () => 0.5 });
  assert.equal(revenge.totalCoins, 60);
  assert.equal(revenge.revengeConsumed, true);
  const boss = harvestOf(["045"], { patch: { cardExp: { "045": 500 } } });
  assert.equal(boss.base, 145);
  const wander = harvestOf(["028", "063"], {});
  assert.deepEqual(wander.nextDeck, ["063", "028"]);
});

/* ---------- Vaults ---------- */

function vaultAt(deck, id, now, { extraOwned = [], patch = {}, start = 0 } = {}) {
  const { state, owned } = book(deck, { extraOwned, patch, now: start });
  const views = computeVaultViews({ bookState: state, ownedCardIds: owned, catalogById, now });
  return { view: views.find((v) => v.cardId === id), state, owned };
}

test("vault 022 charges: 5 min / 10 coins / cap 3; 026 speeds up and adds a charge; 047 / 099 speed", () => {
  assert.equal(vaultAt(["022"], "022", 4 * MIN).view.amount, 0);
  assert.equal(vaultAt(["022"], "022", 5 * MIN).view.amount, 10);
  const full = vaultAt(["022"], "022", 60 * MIN).view;
  assert.deepEqual([full.units, full.maxUnits, full.amount, full.nextInMs], [3, 3, 30, 0]);
  const dwarves = vaultAt(["022", "026"], "022", 60 * MIN).view;
  assert.deepEqual([dwarves.maxUnits, dwarves.amount], [4, 40]);
  assert.equal(vaultAt(["022", "026"], "022", 5 * MIN).view.amount, 10, "5 min × 1.35 = 1.35 charges");
  assert.equal(vaultAt(["022", "047"], "022", 10 * MIN).view.units, 3, "10 min × 1.6 = 3.2 charges");
  const nap = vaultAt(["022", "047", "026", "099"], "022", 0).view;
  assert.equal(nap.speed, 2.59);
});

test("vault 046 gold dust: 8 min / 20, cap 2→3 by level, adjacent water ×1.5, 003 pump ×1.5 more", () => {
  assert.equal(vaultAt(["046"], "046", 8 * MIN).view.amount, 20);
  assert.equal(vaultAt(["046"], "046", 99 * MIN).view.amount, 40);
  const lv5 = vaultAt(["046"], "046", 99 * MIN, { patch: { cardExp: { "046": 25 } } }).view;
  assert.deepEqual([lv5.level, lv5.maxUnits, lv5.amount], [5, 3, 144]);
  assert.equal(vaultAt(["004", "046"], "046", 0).view.speed, 1.5);
  assert.equal(vaultAt(["003", "046"], "046", 0).view.speed, 2.25);
});

test("vault 008 pond: triangle numbers 5→15→30→50, time or packs, capped by level", () => {
  const amounts = [1, 2, 3, 4].map((n) => vaultAt(["008"], "008", n * 4 * MIN).view.amount);
  assert.deepEqual(amounts, [5, 15, 30, 50]);
  assert.equal(vaultAt(["008"], "008", 999 * MIN).view.amount, 120);
  assert.equal(vaultAt(["008"], "008", 999 * MIN, { patch: { cardExp: { "008": 25 } } }).view.amount, 360);
  // two packs = two rounds
  const { state, owned } = book(["008"]);
  for (let i = 0; i < 2; i += 1) {
    performPackOpenBookEffects({ bookState: state, draws: [{ id: "063", variant: "normal" }], ownedBefore: owned, ownedCardIds: owned, catalogById, pack: { id: "relic" }, chargeCost: 10, isPaid: true, now: 0, random: () => 0.5 });
  }
  const view = computeVaultViews({ bookState: state, ownedCardIds: owned, catalogById, now: 0 }).find((v) => v.cardId === "008");
  assert.equal(view.amount, 15);
  assert.equal(view.progressText, "第 2 轮");
});

test("vault 006 wine ladder 10→25→45→75→115→170 (top grows with level); 009 tree 6×15 + bonus voucher at 6/6", () => {
  const days = [1, 2, 3, 4, 5, 6].map((n) => vaultAt(["006"], "006", n * 6 * MIN).view.amount);
  assert.deepEqual(days, [10, 25, 45, 75, 115, 170]);
  assert.equal(vaultAt(["006"], "006", 999 * MIN, { patch: { cardExp: { "006": 25 } } }).view.amount, 300);

  assert.equal(vaultAt(["009"], "009", 18 * MIN).view.amount, 45);
  const { state, owned } = book(["009"]);
  const full = performHarvest({ bookState: state, ownedCardIds: owned, catalogById, now: 999 * MIN, random: () => 0.5 });
  assert.equal(full.coins, 90);
  assert.deepEqual(full.harvest.freePacksGranted, { relic: 1 });
  assert.equal(state.freePacks.relic, 1);
  assert.equal(state.vaults["009"].banked, 0);
  // two packs ripen one fruit
  const t = book(["009"]);
  for (let i = 0; i < 2; i += 1) {
    performPackOpenBookEffects({ bookState: t.state, draws: [{ id: "063", variant: "normal" }], ownedBefore: t.owned, ownedCardIds: t.owned, catalogById, pack: "relic", now: 0, random: () => 0.5 });
  }
  assert.equal(computeVaultViews({ bookState: t.state, ownedCardIds: t.owned, catalogById, now: 0 })[0].units, 1);
});

test("vault piles: 098 stores per duplicate pulled, 089 taxes paid packs and battle wins", () => {
  const { state, owned } = book(["098", "089"], { extraOwned: ["063"] });
  const opened = performPackOpenBookEffects({
    bookState: state,
    draws: [{ id: "063", variant: "normal" }, { id: "063", variant: "normal" }, { id: "024", variant: "normal" }],
    ownedBefore: owned, ownedCardIds: owned, catalogById, pack: { id: "adventure" }, chargeCost: 35, isPaid: true, now: 0, random: () => 0.9,
  });
  assert.equal(state.vaults["098"].stored, 20);
  assert.equal(state.vaults["089"].stored, 9);
  const silver = opened.bookTriggers.find((t) => t.cardId === "098");
  assert.equal(silver.kind, "vault");
  assert.match(silver.deltaText, /^银盆 \+20/);
  assert.deepEqual(silver.progress, { value: 20, max: 160, text: "20/160" });
  onAdventureEvent(state, { slots: resolveDeckSlots({ ...state, ownedCardIds: owned, catalogById }).slots, kind: "battleWin" });
  assert.equal(state.vaults["089"].stored, 34);
  const res = performHarvest({ bookState: state, ownedCardIds: owned, catalogById, now: 0, random: () => 0.5 });
  assert.equal(res.coins, 54);
  assert.equal(state.vaults["098"].stored, 0);
  assert.equal(state.vaults["089"].stored, 0);
});

test("vaults freeze outside Book! and resume where they stopped; charges keep their fractional progress", () => {
  const { state, owned } = book(["022", "063"], { now: 0 });
  applyDeckChange(state, ["063"], { ownedCardIds: owned, catalogById, now: 7.5 * MIN });
  assert.equal(state.vaults["022"].anchor, null);
  assert.equal(state.vaults["022"].banked, 1.5);
  const frozen = computeVaultViews({ bookState: state, ownedCardIds: owned, catalogById, now: 90 * MIN }).find((v) => v.cardId === "022");
  assert.deepEqual([frozen.active, frozen.units], [false, 1]);
  applyDeckChange(state, ["022", "063"], { ownedCardIds: owned, catalogById, now: 90 * MIN });
  const back = computeVaultViews({ bookState: state, ownedCardIds: owned, catalogById, now: 92.5 * MIN }).find((v) => v.cardId === "022");
  assert.deepEqual([back.active, back.units], [true, 2]);
  const res = performHarvest({ bookState: state, ownedCardIds: owned, catalogById, now: 93.5 * MIN, random: () => 0.5 });
  assert.equal(res.harvest.vaults[0].amount, 20);
  assert.ok(Math.abs(state.vaults["022"].banked - 0.2) < 1e-6, `kept ${state.vaults["022"].banked}`);
  assert.equal(performHarvest({ bookState: state, ownedCardIds: owned, catalogById, now: 93.5 * MIN }).harvest, null);
});

test("tutorial: placing 022 primes +10 at once; harvesting finishes the tutorial; legacy pocket seeds 022", () => {
  const owned = new Set(["022"]);
  const fresh = normalizeBookState(null, { ownedCardIds: owned, catalogById, now: 0 });
  assert.equal(fresh.tutorial.step, "open");
  performPackOpenBookEffects({ bookState: fresh, draws: [{ id: "022", variant: "normal" }], ownedBefore: new Set(), ownedCardIds: owned, catalogById, pack: "starter", now: 0 });
  assert.equal(fresh.tutorial.step, "place");
  const { tutorialPrimed } = applyDeckChange(fresh, ["022"], { ownedCardIds: owned, catalogById, now: 1000 });
  assert.equal(tutorialPrimed, true);
  assert.equal(fresh.tutorial.step, "harvest");
  const view = computeVaultViews({ bookState: fresh, ownedCardIds: owned, catalogById, now: 1000 })[0];
  assert.equal(view.amount, 10);
  const res = performHarvest({ bookState: fresh, ownedCardIds: owned, catalogById, now: 1000 });
  assert.equal(res.coins, 10);
  assert.equal(fresh.tutorial.step, "done");

  // Old saves: progress means no tutorial; old pocket accrual is kept (12 min → 2 charges)
  const veteran = normalizeBookState({ deck: ["022"] }, { ownedCardIds: owned, catalogById, legacy: { coinAccrualAt: 0, hasProgress: true }, now: 12 * MIN });
  assert.equal(veteran.tutorial.step, "done");
  assert.equal(computeVaultViews({ bookState: veteran, ownedCardIds: owned, catalogById, now: 12 * MIN })[0].amount, 20);
  assert.equal(normalizeBookState({ deck: [] }, { legacy: { hasProgress: true } }).tutorial.step, "done");
  assert.equal(normalizeBookState({}, {}).tutorial.step, "open");
});

/* ---------- Growth ---------- */

test("growth: 014 levels 0/5/15/30/50 → 1..5 sever slots; exp only while active in Book!", () => {
  assert.deepEqual([0, 5, 15, 30, 50].map((e) => cardLevel("014", e)), [1, 2, 3, 4, 5]);
  assert.deepEqual([4, 14, 29, 49].map((e) => cardLevel("014", e)), [1, 2, 3, 4]);
  assert.deepEqual(GROWTH_DEFS["014"].levels, [0, 5, 15, 30, 50]);
  assert.deepEqual(GROWTH_DEFS["014"].perLevel, ["剪影板 1 个剪位", "剪影板 2 个剪位", "剪影板 3 个剪位", "剪影板 4 个剪位", "剪影板 5 个剪位"]);
  assert.deepEqual(growthView("014", 7), { cardId: "014", level: 2, maxLevel: 5, exp: 7, nextExp: 15, progress: 0.2, awakened: false, maxed: false, egg: false, label: "剪缘", track: "dupPull", awakenText: "剪影板 5 个剪位" });
  for (let lv = 1; lv <= 5; lv += 1) {
    const exp = GROWTH_DEFS["014"].levels[lv - 1];
    const ev = evaluateBookDeck({ bookState: { ...createEmptyBookState(), deck: ["014"], cardExp: { "014": exp } }, ownedCardIds: new Set(["014"]), catalogById, now: 0 });
    assert.equal(ev.sever.slots, lv);
    assert.equal(ev.sever.active, true);
  }

  const dupDraws = [{ id: "063", variant: "normal" }, { id: "063", variant: "normal" }];
  // In Book!: +2 exp
  const inBook = book(["014"], { extraOwned: ["063"], patch: { cardExp: { "014": 4 } } });
  const out = performPackOpenBookEffects({ bookState: inBook.state, draws: dupDraws, ownedBefore: inBook.owned, ownedCardIds: inBook.owned, catalogById, pack: "relic", now: 0 });
  assert.equal(inBook.state.cardExp["014"], 6);
  const trig = out.bookTriggers.find((t) => t.cardId === "014");
  assert.equal(trig.deltaText, "剪缘 +2");
  assert.equal(trig.leveledUp, true);
  assert.equal(trig.newLevel, 2);
  assert.equal(trig.badge, "升级！解锁第 2 剪位");
  // Overflowing (not active) and benched cards don't grow
  const benched = book(["063"], { extraOwned: ["014"] });
  performPackOpenBookEffects({ bookState: benched.state, draws: dupDraws, ownedBefore: benched.owned, ownedCardIds: benched.owned, catalogById, pack: "relic", now: 0 });
  assert.equal(benched.state.cardExp["014"], undefined);
  const overflow = book(["063", "024", "070", "014"]);
  performPackOpenBookEffects({ bookState: overflow.state, draws: dupDraws, ownedBefore: overflow.owned, ownedCardIds: overflow.owned, catalogById, pack: "relic", now: 0 });
  assert.equal(overflow.state.cardExp["014"], undefined);
});

test("growth modifiers: 065 doubles +1 events, 062 doubles the first slot, eggs hatch with a badge", () => {
  const draws = [{ id: "063", variant: "normal" }];
  const potion = book(["040", "065"], { extraOwned: ["063"] });
  performPackOpenBookEffects({ bookState: potion.state, draws, ownedBefore: potion.owned, ownedCardIds: potion.owned, catalogById, pack: "relic", now: 0 });
  assert.equal(potion.state.cardExp["040"], 2);
  const king = book(["040", "062"], { extraOwned: ["063"] });
  performPackOpenBookEffects({ bookState: king.state, draws, ownedBefore: king.owned, ownedCardIds: king.owned, catalogById, pack: "relic", now: 0 });
  assert.equal(king.state.cardExp["040"], 2);

  const egg = book(["038"], { patch: { cardExp: { "038": 5 } } });
  const res = performPackOpenBookEffects({ bookState: egg.state, draws: [{ id: "024", variant: "alt" }], ownedBefore: egg.owned, ownedCardIds: egg.owned, catalogById, pack: "relic", now: 0 });
  const t = res.bookTriggers.find((x) => x.cardId === "038");
  assert.equal(t.badge, "破壳觉醒！");
  assert.equal(growthView("038", 6).awakened, true);

  // 093 levels from the unique count
  assert.equal(cardLevel("093", 40), 3);
  const atlas = resolveDeckSlots({ deck: ["093"], ownedCardIds: new Set(slotIds.slice(0, 60)), catalogById });
  assert.equal(atlas.slots[0].level, 4);
  assert.equal(atlas.slots[0].exclusiveSpec.base, 30);
});

test("harvest growth: 051 grows per trigger, 044 in the first slot, 076 at new positions, 045 by coins", () => {
  const { state, owned } = book(["022", "051", "044"]);
  performHarvest({ bookState: state, ownedCardIds: owned, catalogById, now: 20 * MIN, random: () => 0.5 });
  assert.equal(state.cardExp["051"], 1);
  assert.equal(state.cardExp["044"], undefined, "044 is not first");
  const first = book(["044", "022"]);
  performHarvest({ bookState: first.state, ownedCardIds: first.owned, catalogById, now: 20 * MIN, random: () => 0.5 });
  assert.equal(first.state.cardExp["044"], 1);
  const boss = book(["022", "045"]);
  performHarvest({ bookState: boss.state, ownedCardIds: boss.owned, catalogById, now: 20 * MIN, random: () => 0.5 });
  assert.equal(boss.state.cardExp["045"], 30);
  const ruby = book(["022", "076", "063"]);
  performHarvest({ bookState: ruby.state, ownedCardIds: ruby.owned, catalogById, now: 20 * MIN, random: () => 0.5 });
  assert.equal(ruby.state.cardExp["076"], 1);
  assert.notEqual(ruby.state.deck.indexOf("076"), 1, "076 wandered");
  assert.deepEqual(ruby.state.roam.seen, [1]);
  assert.equal(ruby.state.stats.harvests, 1);
});

/* ---------- Pack-open hooks ---------- */

test("pack open: BookTrigger shape, instant pulls (052 / 060 / 029 / 053 / 099), 007 births, no coin return", () => {
  const { state, owned } = book(["007", "008"], { patch: { cardExp: { "007": 9 } } });
  const res = applyPackOpenToBook({
    bookState: state,
    slots: resolveDeckSlots({ ...state, ownedCardIds: owned, catalogById }).slots,
    draws: [{ id: "052", variant: "normal" }, { id: "060", variant: "normal" }, { id: "029", variant: "normal" }, { id: "053", variant: "normal" }, { id: "099", variant: "normal" }],
    ownedBefore: owned, catalogById, pack: { id: "adventure", cost: 35 }, chargeCost: 35, isPaid: true, random: () => 0.3, now: 0,
  });
  for (const t of res.bookTriggers) {
    assert.deepEqual(Object.keys(t).sort(), ["badge", "cardId", "cardName", "deltaText", "kind", "leveledUp", "newLevel", "progress"]);
    assert.ok(["exp", "vault", "instant"].includes(t.kind));
    if (t.progress) assert.deepEqual(Object.keys(t.progress).sort(), ["max", "text", "value"]);
  }
  assert.equal(res.instantCoins, 25);
  assert.deepEqual(res.freePacksGranted, { pure_slot: 1, relic: 1, spell: 1 });
  assert.equal(state.freePacks.pure_slot, 1, "already applied to bookState");
  const spells = res.bonusDraws.filter((d) => d.from === "060");
  assert.equal(spells.length, 2);
  for (const s of spells) assert.equal(catalogById.get(s.id).type, "spell");
  const baby = res.bonusDraws.find((d) => d.from === "007");
  assert.ok(baby, "007 hit 10 exp and gave birth");
  assert.ok(["A", "S", "SS"].includes(catalogById.get(baby.id).rank));
  assert.equal(baby.rolledAffixes.length, 2);
  assert.ok(res.bookTriggers.find((t) => t.cardId === "007").badge);
  const pond = res.bookTriggers.find((t) => t.cardId === "008");
  assert.equal(pond.deltaText, "池鱼第 1 轮");
  assert.deepEqual(pond.progress, { value: 5, max: 120, text: "底金 5" });
  assert.ok(res.instantEvents.every((e) => ["coins", "free_pack", "spell", "card"].includes(e.type)));
  assert.equal(state.stats.newCards, 5);
  assert.equal(state.lastPack.id, "adventure");
});

test("pack open: encore / foil vouchers, 012 new-card vault advance, 018 streak discount, 052 pearls", () => {
  const encore = book(["063"], { cardAffixes: eq("063", { id: "encore", rank: "SS" }) });
  const fa = performPackOpenBookEffects({ bookState: encore.state, draws: [{ id: "024", variant: "normal" }], ownedBefore: encore.owned, ownedCardIds: encore.owned, catalogById, pack: "rare", now: 0, random: () => 0.01 });
  assert.deepEqual(fa.freePacksGranted, { full_art: 1 });
  const same = performPackOpenBookEffects({ bookState: encore.state, draws: [{ id: "024", variant: "normal" }], ownedBefore: encore.owned, ownedCardIds: encore.owned, catalogById, pack: "rare", now: 0, random: () => 0.1 });
  assert.deepEqual(same.freePacksGranted, { rare: 1 });

  const foil = book(["063"], { cardAffixes: eq("063", { id: "foil", rank: "S" }) });
  const alt = performPackOpenBookEffects({ bookState: foil.state, draws: [{ id: "024", variant: "alt" }], ownedBefore: foil.owned, ownedCardIds: foil.owned, catalogById, pack: "relic", now: 0, random: () => 0.1 });
  assert.deepEqual(alt.freePacksGranted, { rare: 1 });

  const dict = book(["012", "008"]);
  performPackOpenBookEffects({ bookState: dict.state, draws: [{ id: "024", variant: "normal" }, { id: "070", variant: "normal" }], ownedBefore: dict.owned, ownedCardIds: dict.owned, catalogById, pack: "adventure", now: 0 });
  const pond = computeVaultViews({ bookState: dict.state, ownedCardIds: dict.owned, catalogById, now: 0 }).find((v) => v.cardId === "008");
  assert.equal(pond.units, 3, "1 pack round + 2 new cards");

  const imp = book(["018"]);
  for (let i = 0; i < 3; i += 1) {
    performPackOpenBookEffects({ bookState: imp.state, draws: [{ id: "063", variant: "normal" }], ownedBefore: imp.owned, ownedCardIds: imp.owned, catalogById, pack: "rare", isPaid: true, chargeCost: 90, now: 0 });
  }
  const ev = evaluateBookDeck({ bookState: imp.state, ownedCardIds: imp.owned, catalogById, now: 0 });
  assert.deepEqual(ev.streakDiscount, { packId: "rare", streak: 3, pct: 15 });

  // 052 now uses actual spend. Even a large pack weight on a free draw adds nothing.
  const pearl = book(["052"]);
  pearl.state.economy.availableCents = 8000;
  const open = (chargeCost) => performPackOpenBookEffects({
    bookState: pearl.state, draws: [{ id: "063", variant: "normal" }],
    ownedBefore: pearl.owned, ownedCardIds: pearl.owned, catalogById, pack: "pure_slot",
    now: 0, isPaid: chargeCost > 0, chargeCost, packWeight: 24,
  }).instantCoins;
  for (let i = 0; i < 9; i++) assert.equal(open(40), 0);
  assert.equal(open(0), 0);
  assert.equal(open(39), 0);
  assert.equal(open(10), 48);
  assert.equal(pearl.state.counters["052"], 9);
});

test("stereo encore echoes into a normal full-art voucher", () => {
  const state = book(["063"], { cardAffixes: eq("063", { id: "encore", rank: "SS" }) });
  const result = performPackOpenBookEffects({
    bookState: state.state,
    draws: [{ id: "024", variant: "alt" }],
    ownedBefore: state.owned,
    ownedCardIds: state.owned,
    catalogById,
    pack: { id: "stereo_art", cost: 1480, cardsPerPack: 1 },
    isPaid: true,
    chargeCost: 1480,
    now: 0,
    random: () => 0.1,
  });
  assert.deepEqual(result.freePacksGranted, { full_art: 1 });
  assert.equal(state.state.freePacks.stereo_art, undefined);
  assert.equal(state.state.freePacks.full_art, 1);
});

/* ---------- Evaluation / adventure interface ---------- */

test("evaluateBookDeck: battleMods / eventMods keys exactly as contract §7.5, plus the shop numbers", () => {
  const ev = evaluateBookDeck({ deck: [], catalogById, now: 0 });
  assert.deepEqual(Object.keys(ev.battleMods).sort(), [
    "allies", "alwaysFlee", "counterOnSteal", "curseTransfer", "doubleCast", "dropLootOnFlee", "firstRobImmune",
    "firstSpellFreeChance", "fleeBonus", "hideStart", "ignoreWall", "immuneTeleport", "npcWontSteal", "peekSpellAfter",
    "probe", "questStacks", "reflectOnBlock", "rememberNpc", "revealCards", "revengeReady", "seeIntent", "shieldBreak",
    "shields", "startStun", "stealBonusCoins", "stealCount", "stealPriorityRare", "swapBest", "wallToReflect",
  ].sort());
  assert.deepEqual(Object.keys(ev.eventMods).sort(), ["immuneNegative", "markBest", "rareEventMult"]);
  assert.deepEqual(ev.battleMods.stealCount, 1);

  const deck = ["084", "085", "091", "14170", "001", "050"];
  const owned = new Set([...deck, ...slotIds.slice(0, 60)]);
  const warriors = evaluateBookDeck({
    bookState: { ...createEmptyBookState(), deck, cardExp: { "085": 8 }, cardAffixes: { ...eq("001", { id: "ward", rank: "S" }), ...eq("050", { id: "keen", rank: "SS" }), ...eq("085", { id: "breaker", rank: "S" }) } },
    ownedCardIds: owned, catalogById, now: 0,
  });
  const m = warriors.battleMods;
  assert.equal(m.shields, 2 + 2); // ward S + 085 Lv3
  assert.equal(m.reflectOnBlock, true);
  assert.equal(m.wallToReflect, true);
  assert.equal(m.seeIntent, true);
  assert.equal(m.revealCards, 3);
  assert.equal(m.fleeBonus, 25);
  assert.equal(m.stealBonusCoins, 40);
  assert.equal(m.ignoreWall, true);
  assert.equal(m.doubleCast, true);
  assert.equal(m.allies, 1, "001 + 050 = 2 creatures → 1 ally");
  assert.equal(warriors.luckFloor, 5);
  assert.deepEqual(warriors.floorContributors.map((c) => c.id), ["084"]);

  const shop = evaluateBookDeck({
    bookState: { ...createEmptyBookState(), deck: ["013", "017", "020", "027", "004", "000"], cardAffixes: { ...eq("013", { id: "extra_draw", rank: "SS" }), ...eq("004", { id: "foil", rank: "B" }) } },
    ownedCardIds: new Set(slotIds.slice(0, 60)), catalogById, now: 0,
  });
  assert.equal(shop.luckVisible, true);
  assert.equal(shop.luckFloor, 25);
  assert.equal(shop.discountRate, 0.05);
  assert.equal(shop.altMult, r2(1.25 * 1.4)); // 004 Lv1 × foil B lifted to A by 000
  assert.equal(shop.extraDraw.chance2 > 0, true);
  assert.ok(shop.extraDraw.chance1 >= shop.extraDraw.chance2);
  assert.equal(shop.battleMods.npcWontSteal, true);
  assert.equal(shop.eventMods.rareEventMult, 1);
  assert.equal(evaluateBookDeck({ deck: ["010", "019", "016"], ownedCardIds: new Set(["010", "019", "016"]), catalogById, now: 0 }).eventMods.rareEventMult, 2);
});

function r2(n) {
  return Number(n.toFixed(2));
}

test("evaluateBookDeck: deterministic harvest preview, vault speed, growth list, legacy fields", () => {
  const { state, owned } = book(["022", "063", "024"]);
  const ev = evaluateBookDeck({ bookState: state, ownedCardIds: owned, catalogById, now: 15 * MIN });
  assert.deepEqual(ev.harvestPreview, { base: 48, multiplier: 1.35, expectedCoins: 65, vaultBase: 30, ready: true });
  assert.equal(ev.hasPocket, true);
  assert.equal(ev.vaultSpeed, 1);
  assert.equal(ev.maxCards, 114);
  const again = evaluateBookDeck({ bookState: state, ownedCardIds: owned, catalogById, now: 15 * MIN });
  assert.deepEqual(again.harvestPreview, ev.harvestPreview);
  const idle = evaluateBookDeck({ bookState: state, ownedCardIds: owned, catalogById, now: 0 });
  assert.equal(idle.harvestPreview.expectedCoins, 0);
  assert.equal(idle.harvestPreview.ready, false);
  const growing = evaluateBookDeck({ deck: ["051", "014"], ownedCardIds: new Set(["051", "014"]), catalogById, now: 0 });
  assert.deepEqual(growing.growth.map((g) => g.cardId), ["051", "014"]);
});

test("onAdventureEvent: 039 egg (+5 per win), quest stacks, 094 steal levels to stealCount 2, 055 grudge", () => {
  const { state, owned } = book(["039", "094", "055", "063"], { cardAffixes: eq("063", { id: "quest", rank: "B" }), extraOwned: slotIds.slice(0, 12) });
  const slots = resolveDeckSlots({ ...state, ownedCardIds: owned, catalogById }).slots;
  onAdventureEvent(state, { slots, kind: "battleWin", amount: 3 });
  assert.equal(state.cardExp["039"], 15);
  assert.equal(state.affixStacks["063"], 3);
  assert.equal(state.stats.battlesWon, 3);
  const steal = onAdventureEvent(state, { slots, kind: "steal", amount: 5 });
  assert.equal(steal[0].badge, "升级！Lv.2");
  const ev = evaluateBookDeck({ bookState: state, ownedCardIds: owned, catalogById, now: 0 });
  assert.equal(ev.battleMods.stealCount, 2);
  assert.equal(ev.battleMods.stealPriorityRare, true);
  assert.equal(ev.battleMods.questStacks, 3);
  onAdventureEvent(state, { slots, kind: "robbed", amount: 5 });
  assert.equal(state.cardExp["055"], 3, "grudge caps at 3");
  assert.equal(evaluateBookDeck({ bookState: state, ownedCardIds: owned, catalogById, now: 0 }).battleMods.revengeReady, true);
});

test("v6 keeps 055 grudge separate from permanent copies and ignores legacy activity EXP", () => {
  const { state, owned } = book(["055", "039", "094"]);
  state.schemaVersion = 6;
  state.cardExp["055"] = 4;
  const context = { ownedCardIds: owned, catalogById, now: 0 };
  const ready = () => evaluateBookDeck({ bookState: state, ...context }).battleMods.revengeReady;
  assert.equal(ready(), false);
  for (const kind of ["steal", "eventDone", "robbed"]) {
    onAdventureEvent(state, { ...context, kind, amount: 3 });
  }
  assert.equal(state.stats.eventsDone, 3);
  assert.equal(state.widgets["055"].custom.grudge, 3);
  assert.equal(ready(), true);
  assert.equal(consumeRevenge(state), true);
  assert.equal(ready(), false);
  assert.equal(consumeRevenge(state), false);
  state.widgets["055"].custom.grudge = 4;
  assert.equal(consumeRevenge(state), true);
  assert.equal(state.widgets["055"].custom.grudge, 1, "V6 revenge consumes exactly 3 layers from 4/5");
  state.widgets["055"].custom.grudge = 5;
  assert.equal(consumeRevenge(state), true);
  assert.equal(state.widgets["055"].custom.grudge, 2, "V6 revenge leaves 2 layers after a 5-layer trigger");
  assert.deepEqual(state.cardExp, { "055": 4 });
});

/* ---------- State & compatibility ---------- */

test("normalizeBookState: v4 defaults, clamps, unknown ids dropped, rev kept", () => {
  const s = normalizeBookState({
    rev: 7,
    deck: ["022", "1001", "022", "zzz"],
    cardExp: { "014": 9, "063": 4, "055": 9 },
    vaults: { "022": { anchor: 5, banked: -3 }, nope: { banked: 2 } },
    severed: ["000", "063", "1001"],
    spellsUsed: { "1001": 2, "063": 1 },
    diceStreak: 99,
    stats: { harvests: 3 },
    tutorial: { step: "weird" },
  }, { ownedCardIds: new Set(["022", "1001", "zzz"]), catalogById, now: 100 });
  assert.equal(s.rulesVersion, 4);
  assert.equal(s.rev, 7);
  assert.deepEqual(s.deck, ["022"]);
  assert.deepEqual(s.cardExp, { "014": 9, "055": 3 });
  assert.deepEqual(Object.keys(s.vaults), ["022"]);
  assert.equal(s.vaults["022"].banked, 0);
  assert.deepEqual(s.severed, ["063"]);
  assert.deepEqual(s.spellsUsed, { "1001": 2 });
  assert.equal(s.diceStreak, 12);
  assert.equal(s.stats.harvests, 3);
  assert.equal(s.tutorial.step, "done");
  for (const key of ["affixStacks", "effects", "adventure", "lastPack", "pendingUnlocks", "shatteredLog", "wishesUsed"]) assert.ok(key in s, key);
  assert.deepEqual(s.effects, { signpost: null, nextPack: { extraCards: 0, unownedBoost: false }, clue: null });
  assert.equal(THEMED_PACK_CARD_IDS.dorias.has("013"), true, "game-rules still imports the themed tables");
});

test("beta migration builder stays deterministic and lands on the tutorial-done path", () => {
  const collection = { "022|normal": 2, "013|normal": 1, "046|alt": 1, "003|normal": 1, "084|normal": 1, "100|normal": 1 };
  const m1 = buildMigratedBetaBookState({ profileId: "x", collection, catalogById, now: 5 });
  const m2 = buildMigratedBetaBookState({ profileId: "x", collection, catalogById, now: 5 });
  assert.deepEqual(m1, m2);
  assert.equal(m1.bookState.tutorial.step, "done");
  assert.equal(m1.bookState.deck[0], "022");
  for (const entry of Object.values(m1.bookState.cardAffixes)) for (const a of entry.unlocked) assert.ok(UNIVERSAL_AFFIXES[a.id], a.id);
});

test("engine coin wording says 金币, never J", async () => {
  const engine = await import("../book-engine.js");
  for (const def of engine.UNIVERSAL_AFFIX_LIST) {
    for (const rank of Object.keys(def.values)) assert.doesNotMatch(def.detail(def.values[rank]), /\d\s?J(?![A-Za-z])/);
  }
  const detail = engine.exclusiveDetail({ wallet: { per: 20, max: 30 }, vault: true, id: "022", instant: { coins: 30 } });
  assert.match(detail, /钱包每 20 金币/);
  assert.match(detail, /存 10 金币/);
  assert.match(detail, /立得 30 金币/);
});

test("v6 035 变色龙猫 stacks 052 珍珠蝗虫 pearl payouts and 018 same-pack streak discounts", () => {
  const pearl = book(["052", "035"]);
  pearl.state.schemaVersion = 6;
  pearl.state.economy.availableCents = 20000;
  pearl.state.widgets = { "035": { cardId: "035", targetCardId: "052" } };
  const pearlRes = performPackOpenBookEffects({
    bookState: pearl.state,
    draws: [{ id: "060", variant: "normal" }],
    ownedBefore: pearl.owned,
    ownedCardIds: pearl.owned,
    altCardIds: new Set(),
    catalogById,
    pack: { id: "relic" },
    chargeCost: ECONOMY.pearlSpend,
    isPaid: true,
    now: 1_000,
  });
  // The physical Lv.1 052 pays 48; its Lv.1 035 mimic pays the same growth
  // value after the already-resolved 50% copy multiplier, not a second full
  // 48-coin payout.
  assert.equal(pearlRes.instantCoins, ECONOMY.pearlCoins + Math.round(ECONOMY.pearlCoins * 0.5));

  const pearlMax = book(["052"]);
  pearlMax.state.schemaVersion = 6;
  pearlMax.state.cardExp = { "052": 24 };
  pearlMax.state.economy.availableCents = 20000;
  const pearlMaxRes = performPackOpenBookEffects({
    bookState: pearlMax.state,
    draws: [{ id: "060", variant: "normal" }],
    ownedBefore: pearlMax.owned,
    ownedCardIds: pearlMax.owned,
    altCardIds: new Set(),
    catalogById,
    pack: { id: "relic" },
    chargeCost: ECONOMY.pearlSpend,
    isPaid: true,
    now: 1_000,
  });
  assert.equal(pearlMaxRes.instantCoins, 90, "V6 052 reads its Lv.7 growth value in the real open path");

  const pearlMimicMax = book(["052", "035"]);
  pearlMimicMax.state.schemaVersion = 6;
  pearlMimicMax.state.cardExp = { "035": 32 };
  pearlMimicMax.state.economy.availableCents = 20000;
  pearlMimicMax.state.widgets = { "035": { cardId: "035", targetCardId: "052" } };
  const pearlMimicMaxRes = performPackOpenBookEffects({
    bookState: pearlMimicMax.state,
    draws: [{ id: "060", variant: "normal" }],
    ownedBefore: pearlMimicMax.owned,
    ownedCardIds: pearlMimicMax.owned,
    altCardIds: new Set(),
    catalogById,
    pack: { id: "relic" },
    chargeCost: ECONOMY.pearlSpend,
    isPaid: true,
    now: 1_000,
  });
  assert.equal(pearlMimicMaxRes.instantCoins, 48 + Math.round(90 * 0.74), "035 Lv.7 uses its 74% resolved copy multiplier");

  const streak = book(["018", "035"]);
  streak.state.schemaVersion = 6;
  streak.state.widgets = { "035": { cardId: "035", targetCardId: "018" } };
  streak.state.lastPack = { id: "relic", streak: 2 };
  const streakEv = evaluateBookDeck({
    bookState: streak.state,
    ownedCardIds: streak.owned,
    altCardIds: new Set(),
    catalogById,
    now: 1_000,
  });
  assert.equal(streakEv.streakDiscount?.pct, 20); // 2 × (5% × 2 streak)
});
