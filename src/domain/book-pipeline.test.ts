import test from "node:test";
import assert from "node:assert/strict";
import { evaluateBookPipeline } from "./book-pipeline.ts";
import { getCardTagIds, hasCardTag } from "./card-tags.ts";

test("overflow cards do not emit auras or make an invalid layout appear within budget", () => {
  const result = evaluateBookPipeline({ deck: ["003", "013", "011", "048", "673"], basePages: 3 });
  assert.equal(result.requiredPages, 4);
  assert.equal(result.usedPages, 3);
  assert.equal(result.overCapacity, true);
  assert.equal(result.byCardId.get("048")?.active, false);
  assert.equal(result.byCardId.get("673")?.active, true);
  assert.equal(result.byCardId.get("673")?.effectiveMult, 1);
  assert.ok(result.auraLinks.every((link) => link.fromCardId !== "048"));
});

test("strict left-to-right add-first-then-multiply with zero aura nesting: 048 -> 001 -> 049", () => {
  // 048 (+30% add to right 2) -> 001 (×2.0 mult to right creatures, no nesting) -> 049 (creature)
  const forward = evaluateBookPipeline({
    deck: ["048", "001", "049"],
    basePages: 5,
    now: 1_000_000,
  });
  const s048 = forward.byCardId.get("048")!;
  const s001 = forward.byCardId.get("001")!;
  const s049 = forward.byCardId.get("049")!;

  assert.equal(s048.effectiveMult, 1);
  assert.equal(s001.effectiveMult, 1); // 001 cannot relay 048.
  // 049 receives the direct +30% and one quarter of the family bonus.
  assert.equal(s049.effectiveMult, 1.55);
  assert.equal(forward.auraLinks.length, 2);
  assert.deepEqual(forward.auraLinks.map(l => l.label), ["香气增幅 +30%", "密林生物 +25%"]);

  // Reversed order: 049 -> 001 -> 048 (nothing is to the right of 048 or 001)
  const reversed = evaluateBookPipeline({
    deck: ["049", "001", "048"],
    basePages: 5,
    now: 1_000_000,
  });
  assert.equal(reversed.byCardId.get("049")!.effectiveMult, 1);
  assert.equal(reversed.byCardId.get("001")!.effectiveMult, 1);
  assert.equal(reversed.byCardId.get("048")!.effectiveMult, 1);
});

test("074 counts ALL active cards to its left without an arbitrary 8-card cap", () => {
  const deck = ["002", "003", "004", "005", "006", "007", "008", "009", "010", "011", "012", "074", "022"];
  const v5Affixes = Object.fromEntries(deck.slice(0, -2).map((id) => [
    id,
    { equipped: ["expand" as const], unlocked: [{ id: "expand" as const, rank: "S" as const }] },
  ]));
  const result = evaluateBookPipeline({ deck, basePages: 6, v5Affixes });
  assert.equal(result.overCapacity, false);
  // All 11 active helpers, including zero-page cards, contribute one point.
  assert.equal(result.byCardId.get("022")?.effectiveMult, 1.11);
});

test("035 变色龙猫 gives fixed expansion, copies primary effect additively without nesting", () => {
  const res = evaluateBookPipeline({
    deck: ["048", "035", "049"],
    basePages: 3,
    widgets: { "035": { cardId: "035", targetCardId: "048" } },
    now: 1_000_000,
  });
  assert.equal(res.byCardId.get("035")!.pageCost, 0);
  assert.equal(res.byCardId.get("035")!.bonusPages, 1);
  assert.equal(res.totalCapacity, 4);
  // Zero aura nesting: 048 (+30%) + copied 048 (+15%) = 1.45
  assert.equal(res.byCardId.get("049")!.effectiveMult, 1.45);
});

test("035 变色龙猫 copies passive capacity/global cards (002/057/000/030) and never mimics workbench widgets", () => {
  // 002 一坪的海岸线 (+4 pages) copied by 035 (+1 own + 4 copied = +5 pages, plus 002's +4 = +9)
  const shore = evaluateBookPipeline({
    deck: ["002", "035"],
    basePages: 3,
    widgets: { "035": { cardId: "035", targetCardId: "002" } },
  });
  assert.equal(shore.byCardId.get("035")!.mimicCardId, "002");
  assert.equal(shore.byCardId.get("035")!.pageCost, 0);
  assert.equal(shore.byCardId.get("035")!.bonusPages, 5);
  assert.equal(shore.totalCapacity, 12);

  // 057 藏身处不动产 (+2 pages) copied by 035 (+1 own + 2 copied = +3 pages, plus 057's +2 = +5)
  const hideout = evaluateBookPipeline({
    deck: ["057", "035"],
    basePages: 3,
    widgets: { "035": { cardId: "035", targetCardId: "057" } },
  });
  assert.equal(hideout.byCardId.get("035")!.bonusPages, 3);
  assert.equal(hideout.totalCapacity, 8);

  // 000 支配者的祝福 copied by 035 stacks +2 effective level & +2 sub-affix rank steps on other cards
  const ruler = evaluateBookPipeline({
    deck: ["000", "035", "049"],
    basePages: 4,
    widgets: { "035": { cardId: "035", targetCardId: "000" } },
    v5Affixes: { "049": { unlocked: [{ id: "amplify", rank: "A" }], equipped: ["amplify"] } },
  });
  assert.equal(ruler.byCardId.get("049")!.effectiveLevel, 3);
  assert.equal(ruler.byCardId.get("049")!.subMods.amplifyMult, 1.28); // A -> S -> SS (+28%)

  // 030 愿望软垫 copied by 035 stacks additively (+20% + 10% = 1.30) on the attached creature
  const cushion = evaluateBookPipeline({
    deck: ["030", "035", "049"],
    cushionTargetId: "049",
    basePages: 4,
    widgets: { "035": { cardId: "035", targetCardId: "030" } },
  });
  assert.equal(cushion.byCardId.get("049")!.effectiveMult, 1.3);

  // Legacy/invalid workbench target (e.g., 022 脱拉A梦) and workbench left neighbor are cleanly ignored
  const workbenchOnly = evaluateBookPipeline({
    deck: ["022", "035"],
    basePages: 3,
    widgets: { "035": { cardId: "035", targetCardId: "022" } },
  });
  assert.equal(workbenchOnly.byCardId.get("035")!.mimicCardId, null);
});

test("080 浮游石 floats 2 cards all-day (zero clock check) and floats 3 cards at Lv.7", () => {
  const day = evaluateBookPipeline({
    deck: ["080", "572", "062", "022"],
    basePages: 3,
    localHour: 12,
  });
  assert.equal(day.byCardId.get("080")!.pageCost, 0);
  assert.equal(day.byCardId.get("572")!.pageCost, 0);
  assert.equal(day.byCardId.get("062")!.pageCost, 0);
  assert.equal(day.byCardId.get("022")!.pageCost, 1);

  const night = evaluateBookPipeline({
    deck: ["080", "572", "062", "022"],
    basePages: 3,
    localHour: 22,
  });
  // Constant all-day behavior: nighttime still floats 2 cards!
  assert.equal(night.byCardId.get("572")!.pageCost, 0);
  assert.equal(night.byCardId.get("062")!.pageCost, 0);
  assert.equal(night.byCardId.get("022")!.pageCost, 1);

  // Lv.7 (exp=32 for S-rank 080) unlocks floating 3 cards + +35% mult
  const maxed = evaluateBookPipeline({
    deck: ["080", "572", "062", "022"],
    basePages: 3,
    cardExp: { "080": 32 },
  });
  assert.equal(maxed.byCardId.get("572")!.pageCost, 0);
  assert.equal(maxed.byCardId.get("062")!.pageCost, 0);
  assert.equal(maxed.byCardId.get("022")!.pageCost, 0);
  assert.equal(maxed.byCardId.get("022")!.effectiveMult, 1.35);
});

test("066 keeps legacy 062 zero-page expiry while permanent grants are only -1 page", () => {
  const now = 80_000_000;
  const legacy = {
    id: "legacy-slim-062",
    cardId: "066",
    kind: "slim_zero_page" as const,
    label: "瘦身 0 页 · 062",
    detail: "旧版限时零页",
    accent: "leaf" as const,
    targetCardId: "062",
    expiresAt: now + 1_000,
  };
  const permanent = {
    ...legacy,
    id: "slim-permanent-062",
    label: "瘦身 -1 页 · 062",
    detail: "永久少占 1 页",
    expiresAt: undefined,
  };

  const activeLegacy = evaluateBookPipeline({ deck: ["062"], basePages: 3, activeOverlays: [legacy], now });
  assert.equal(activeLegacy.byCardId.get("062")?.pageCost, 0);
  assert.equal(activeLegacy.usedPages, 0);

  const expiredLegacy = evaluateBookPipeline({ deck: ["062"], basePages: 3, activeOverlays: [legacy], now: now + 1_000 });
  assert.equal(expiredLegacy.byCardId.get("062")?.pageCost, 2);
  assert.equal(expiredLegacy.usedPages, 2);

  const permanentGrant = evaluateBookPipeline({ deck: ["062"], basePages: 3, activeOverlays: [permanent], now });
  assert.equal(permanentGrant.byCardId.get("062")?.pageCost, 1);
  assert.equal(permanentGrant.usedPages, 1);
});

test("079 彩虹钻石 shares left neighbor sub-affixes to right neighbor without recursion", () => {
  const res = evaluateBookPipeline({
    deck: ["022", "079", "046"],
    basePages: 4,
    v5Affixes: {
      "022": { unlocked: [{ id: "amplify", rank: "SS" }, { id: "haste", rank: "S" }], equipped: ["amplify", "haste"] },
    },
    altCardIds: ["022"],
  });
  const s046 = res.byCardId.get("046")!;
  assert.equal(s046.subMods.amplifyMult, 1.28);
  assert.equal(s046.subMods.hasteMult, 1.25);
  assert.equal(s046.effectiveMult, 1.28);
});

test("030 愿望软垫 occupies 0 pages and boosts attached creature by +20%", () => {
  const res = evaluateBookPipeline({
    deck: ["030", "049"],
    cushionTargetId: "049",
    basePages: 3,
  });
  assert.equal(res.byCardId.get("030")!.pageCost, 0);
  assert.equal(res.byCardId.get("049")!.effectiveMult, 1.2);
});

test("500-permutation Fuzz: high-coupling aura/copy/gem/cushion decks never recurse, NaN, or break left-to-right invariant", () => {
  const pool = [
    "048", "001", "081", "035", "079", "074", "030", "080", "062",
    "040", "049", "058", "046", "unnumbered-gold-dust-girl-guard",
    "unnumbered-antique-clock", "1217", "7018", "000", "25008", "572",
  ];
  let seed = 20261211;
  const rng = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0x100000000;
  };

  for (let trial = 0; trial < 500; trial += 1) {
    const copy = [...pool];
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rng() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    const len = 3 + (trial % 7);
    const deck = copy.slice(0, len);
    const targetFor035 = deck[Math.floor(rng() * deck.length)];

    const result = evaluateBookPipeline({
      deck,
      basePages: 6,
      localHour: trial % 24,
      widgets: {
        "035": { cardId: "035", targetCardId: targetFor035 },
        "040": { cardId: "040", hatched: true },
      },
      v5Affixes: {
        [deck[0]]: { unlocked: [{ id: "amplify", rank: "SS" }], equipped: ["amplify"] },
      },
      altCardIds: [deck[0]],
    });

    assert.equal(result.slots.length, deck.length);
    for (const s of result.slots) {
      assert.ok(Number.isFinite(s.effectiveMult) && s.effectiveMult > 0, `bad mult on ${s.cardId}`);
      assert.ok(Number.isFinite(s.localSpeedMult) && s.localSpeedMult > 0, `bad speed on ${s.cardId}`);
      assert.ok(Number.isFinite(s.pageCost) && s.pageCost >= 0, `bad pageCost on ${s.cardId}`);
    }
    assert.ok(Number.isFinite(result.usedPages) && result.usedPages >= 0);
    assert.ok(Number.isFinite(result.emptyPages) && result.emptyPages >= 0);
  }

  // Strict Left-to-Right invariance check on non-global cards:
  // mutating cards to the RIGHT of index 1 must NOT change index 0 or index 1's effectiveMult
  const baseA = evaluateBookPipeline({ deck: ["048", "049", "001", "074"], basePages: 6 });
  const baseB = evaluateBookPipeline({ deck: ["048", "049", "081", "058"], basePages: 6 });
  assert.equal(baseA.slots[0].effectiveMult, baseB.slots[0].effectiveMult);
  assert.equal(baseA.slots[1].effectiveMult, baseB.slots[1].effectiveMult);
});

test("card tag registry covers expected creature/gem/consumable/egg/armory sets", () => {
  assert.equal(hasCardTag("049", "creature"), true);
  assert.equal(hasCardTag("001", "creature"), false);
  assert.equal(hasCardTag("081", "gem"), true);
  assert.equal(hasCardTag("032", "consumable"), true);
  assert.equal(hasCardTag("086", "armory"), true);
  assert.equal(hasCardTag("086", "consumable"), true);
  assert.deepEqual(getCardTagIds("086").sort(), ["armory", "consumable"]);
});

test("back-row capacity cards (002/057/039/035/000/079) are reserved before overflow eviction and never cascade 12 -> 6", () => {
  const now = 90_000_000;
  // 12-card deck with 057 (+2) & 002 (+4) placed at the very back: base 6 + 6 = 12 capacity.
  // Before legacy 066 expires on 062, all 12 cards fit (11/12). After expiry, 062 needs 2 pages (13/12).
  // Capacity cards must stay active so only 062 overflows (11 active, 1 overflow), never collapsing to 6/6.
  const deck12 = ["022", "046", "006", "009", "069", "093", "078", "076", "089", "062", "057", "002"];
  const legacySlim062 = {
    id: "legacy-slim-062",
    cardId: "066",
    kind: "slim_zero_page" as const,
    label: "瘦身 0 页 · 062",
    detail: "旧版限时零页",
    accent: "leaf" as const,
    targetCardId: "062",
    expiresAt: now + 1_000,
  };
  const beforeExpiry = evaluateBookPipeline({ deck: deck12, basePages: 6, activeOverlays: [legacySlim062], now });
  assert.equal(beforeExpiry.totalCapacity, 12);
  assert.equal(beforeExpiry.overCapacity, false);
  assert.equal(beforeExpiry.slots.filter((s) => s.active).length, 12);

  const afterExpiry = evaluateBookPipeline({ deck: deck12, basePages: 6, activeOverlays: [legacySlim062], now: now + 2_000 });
  assert.equal(afterExpiry.totalCapacity, 12);
  assert.equal(afterExpiry.overCapacity, true);
  assert.equal(afterExpiry.byCardId.get("057")?.active, true);
  assert.equal(afterExpiry.byCardId.get("002")?.active, true);
  assert.equal(afterExpiry.byCardId.get("062")?.active, false);
  assert.equal(afterExpiry.slots.filter((s) => s.active).length, 11);
  assert.equal(afterExpiry.slots.filter((s) => !s.active).length, 1);

  // 080 stays constant all-day; overflowing by adding 1 extra card keeps back-row 002 & hatched 039 active!
  const dayDeck = ["080", "022", "046", "003", "006", "009", "069", "093", "078", "076", "089", "062", "039", "002"];
  const widgets = { "039": { cardId: "039", hatched: true } };
  const daytime = evaluateBookPipeline({ deck: dayDeck, basePages: 6, widgets, localHour: 12 });
  assert.equal(daytime.totalCapacity, 12);
  assert.equal(daytime.usedPages, 12);
  assert.equal(daytime.overCapacity, false);
  const nighttime = evaluateBookPipeline({ deck: dayDeck, basePages: 6, widgets, localHour: 22 });
  assert.equal(nighttime.overCapacity, false, "080 floats 2 cards all-day without night regression");
  const overDeck = ["080", "022", "046", "003", "006", "009", "069", "093", "078", "076", "089", "013", "062", "039", "002"];
  const overRes = evaluateBookPipeline({ deck: overDeck, basePages: 6, widgets });
  assert.equal(overRes.totalCapacity, 12);
  assert.equal(overRes.byCardId.get("002")?.active, true);
  assert.equal(overRes.byCardId.get("039")?.active, true);
  assert.equal(overRes.byCardId.get("062")?.active, false);
  assert.equal(overRes.slots.filter((s) => !s.active).length, 1);

  // 079 sharing SS expand at the back preserves its indirect +2 net pages instead of cascading
  // 6×1p + 062(2p) + 022(0p,+1) + 079(1p) + 046(0p,+1) = 9/8 over capacity -> 062 overflows, 079 & 046 stay active!
  const rainbowDeck = ["003", "013", "011", "004", "005", "006", "062", "022", "079", "046"];
  const rainbowOver = evaluateBookPipeline({
    deck: rainbowDeck,
    basePages: 6,
    v5Affixes: { "022": { unlocked: [{ id: "expand", rank: "SS" }], equipped: ["expand"] } },
  });
  assert.equal(rainbowOver.totalCapacity, 8);
  assert.equal(rainbowOver.byCardId.get("079")?.active, true);
  assert.equal(rainbowOver.byCardId.get("046")?.active, true);
  assert.equal(rainbowOver.byCardId.get("062")?.active, false);

  // 035 mimicking 002 at the back also keeps full 15 capacity under overflow (12×1p + 062(2p) + 035(0p) + 002(1p) + extra 1p = 16 > 15)
  const mimicDeck = ["022", "046", "006", "009", "069", "093", "078", "076", "089", "003", "013", "011", "010", "062", "035", "002"];
  const mimicOver = evaluateBookPipeline({
    deck: mimicDeck,
    basePages: 6,
    widgets: { "035": { cardId: "035", targetCardId: "002" } },
  });
  assert.equal(mimicOver.totalCapacity, 15);
  assert.equal(mimicOver.byCardId.get("035")?.active, true);
  assert.equal(mimicOver.byCardId.get("002")?.active, true);
  assert.equal(mimicOver.byCardId.get("062")?.active, false);

  // 000 at the back preserves its indirect expand S -> SS capacity without collapsing,
  // while 000 without expand affixes still overflows normally.
  // 022(0,+1) + 046(0,+1) + 6×1p + 062(2p) + 000(1p) = 9/8 -> 062 overflows, 000 stays active!
  const rulerDeck = ["022", "046", "003", "013", "011", "004", "005", "006", "062", "000"];
  const rulerWithExpand = evaluateBookPipeline({
    deck: rulerDeck,
    basePages: 6,
    v5Affixes: {
      "022": { unlocked: [{ id: "expand", rank: "S" }], equipped: ["expand"] },
      "046": { unlocked: [{ id: "expand", rank: "S" }], equipped: ["expand"] },
    },
  });
  assert.equal(rulerWithExpand.totalCapacity, 8);
  assert.equal(rulerWithExpand.byCardId.get("000")?.active, true);
  assert.equal(rulerWithExpand.byCardId.get("062")?.active, false);

  const rulerNoExpand = evaluateBookPipeline({ deck: ["003", "013", "011", "000"], basePages: 3 });
  assert.equal(rulerNoExpand.byCardId.get("000")?.active, false);
});

test("a cushion shows its resolved target and exact contribution, including automatic and copied bindings", () => {
  const automatic = evaluateBookPipeline({
    deck: ["001", "035", "598", "030", "022"], basePages: 5, cardExp: { "030": 24 },
  });
  assert.equal(automatic.cushionTargetId, "022", "a mimicked forest or a fixed battle effect cannot absorb the cushion");
  assert.equal(automatic.cushionBonusPct, 41);
  const bound = evaluateBookPipeline({
    deck: ["030", "035", "049", "022"], basePages: 4, cushionTargetId: "022",
    widgets: { "035": { cardId: "035", targetCardId: "030" } },
    cardExp: { "030": 1 },
  });
  assert.equal(bound.cushionBonusPct, 33.5);
  assert.equal(bound.byCardId.get("022")!.effectiveMult, 1.335);
  assert.equal(bound.byCardId.get("049")!.effectiveMult, 1);
});
