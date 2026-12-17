import test from "node:test";
import assert from "node:assert/strict";
import cards from "../../data/cards.json" with { type: "json" };
import { PACK_CONFIG, cardDropWeights, summarizePackOdds } from "../game-rules.js";
import { getRarityTier, getRevealSpec } from "./rarity.js";

test("rarity tier boundaries keep A exclusive to Epic (holo) and place B/C in Fine (satin)", () => {
  assert.equal(getRarityTier({ rank: "SS", type: "slot" }).id, "mythic");
  assert.equal(getRarityTier({ rank: "S", type: "slot" }).id, "cosmos");
  assert.equal(getRarityTier({ rank: "A", type: "slot" }).id, "holo");
  assert.equal(getRarityTier({ rank: "A", type: "slot" }).short, "A 史诗");
  assert.equal(getRarityTier({ rank: "B", type: "slot" }).id, "satin");
  assert.equal(getRarityTier({ rank: "C", type: "spell" }).id, "satin");
  assert.equal(getRarityTier({ rank: "B", type: "slot" }).short, "B/C 精良");
  assert.equal(getRarityTier({ rank: "D", type: "slot" }).id, "matte");
  assert.equal(getRarityTier({ rank: "E", type: "spell" }).id, "matte");
  assert.equal(getRarityTier({ rank: "H", type: "item" }).id, "matte");
  assert.equal(getRarityTier({ rank: "—", type: "gm" }).id, "gm");
});

test("rebalanced pack odds keep Epic (A) genuinely scarce instead of dominating standard packs", () => {
  const relic = PACK_CONFIG.find((p) => p.id === "relic");
  const pureSlot = PACK_CONFIG.find((p) => p.id === "pure_slot");
  const rare = PACK_CONFIG.find((p) => p.id === "rare");

  // 指定包: regular specified cards only — A stays scarce, B/C dominates.
  const slotOdds = Object.fromEntries(summarizePackOdds(cards, pureSlot, 0).map((o) => [o.id, o.prob]));
  assert.ok(slotOdds.holo < 0.22, `expected pure_slot A Epic < 22%, got ${(slotOdds.holo * 100).toFixed(2)}%`);
  assert.ok(slotOdds.satin > 0.50, `expected pure_slot B/C Fine > 50%, got ${(slotOdds.satin * 100).toFixed(2)}%`);
  assert.ok(slotOdds.mythic < slotOdds.cosmos && slotOdds.cosmos < slotOdds.holo);

  // 基础包: mixed with item junk and stricter high-rank scarcity so upgrading packs is rewarding.
  const relicOdds = Object.fromEntries(summarizePackOdds(cards, relic, 0).map((o) => [o.id, o.prob]));
  assert.ok(relicOdds.holo < 0.08, `expected relic A Epic < 8%, got ${(relicOdds.holo * 100).toFixed(2)}%`);
  assert.ok(relicOdds.matte > relicOdds.satin, "expected relic junk (D–H) to outweigh B/C");
  assert.ok(relicOdds.mythic < relicOdds.cosmos && relicOdds.cosmos < relicOdds.holo);

  // 稀有包 keeps its explicit SS 7 / S 22 / A 71 shares.
  const rareOdds = Object.fromEntries(summarizePackOdds(cards, rare, 0).map((o) => [o.id, o.prob]));
  assert.equal(Number(rareOdds.mythic.toFixed(2)), 0.07);
  assert.equal(Number(rareOdds.cosmos.toFixed(2)), 0.22);
  assert.equal(Number(rareOdds.holo.toFixed(2)), 0.71);

  // 咒语包 gives healthy access to 1039 同行 & 1016 漂流 so players can trigger reserved-card events.
  const spellPack = PACK_CONFIG.find((p) => p.id === "spell");
  const spellPool = cards.filter((c) => c.type === "spell");
  const spellWeights = cardDropWeights(spellPool, spellPack, 0);
  const totalW = spellWeights.reduce((a, b) => a + b, 0);
  const p1039 = spellWeights[spellPool.findIndex((c) => c.id === "1039")] / totalW;
  const p1016 = spellWeights[spellPool.findIndex((c) => c.id === "1016")] / totalW;
  assert.ok(1 - (1 - p1039) ** 3 >= 0.15, `expected >= 15% per 3-card spell pack for 1039, got ${((1 - (1 - p1039) ** 3) * 100).toFixed(2)}%`);
  assert.ok(1 - (1 - p1039 - p1016) ** 3 >= 0.28, `expected >= 28% per 3-card spell pack for 1039/1016`);
});

test("reveal choreography escalates dramatically from D-H -> B/C -> A -> S -> SS -> Full-Art -> SS Full-Art", () => {
  const matte = getRevealSpec({ id: "084", name: "圣骑士的首饰", number: "084", rank: "D", type: "slot" }, "normal");
  const satin = getRevealSpec({ id: "031", name: "测试B卡", number: "031", rank: "B", type: "slot" }, "normal");
  const epic = getRevealSpec({ id: "022", name: "脱拉A梦", number: "022", rank: "A", type: "slot" }, "normal");
  const legend = getRevealSpec({ id: "006", name: "测试S卡", number: "006", rank: "S", type: "slot" }, "normal");
  const mythic = getRevealSpec({ id: "017", name: "大天使的气息", number: "017", rank: "SS", type: "slot" }, "normal");
  const altBasic = getRevealSpec({ id: "031", name: "测试B卡", number: "031", rank: "B", type: "slot" }, "alt");
  const altSupreme = getRevealSpec({ id: "017", name: "大天使的气息", number: "017", rank: "SS", type: "slot" }, "alt");

  // Clean fast reveals for lower tiers
  assert.equal(matte.steps.length, 0);
  assert.equal(satin.steps.length, 0);

  // Epic A now has sapphire -> amethyst breakthrough + crest splash + spotlight!
  assert.equal(epic.initialKind, "satin");
  assert.equal(epic.spotlight, true);
  assert.equal(epic.postRevealRays, true);
  assert.equal(epic.splash?.style, "crest");
  assert.ok(epic.steps.some((s) => s.type === "breakthrough" && s.kind === "holo"));

  // Legendary S has implosion suspense hold + blazing solar pillar splash!
  assert.equal(legend.initialKind, "holo");
  assert.ok(legend.steps.some((s) => s.type === "implode"));
  assert.ok(legend.steps.some((s) => s.type === "breakthrough" && s.kind === "cosmos" && s.splash?.style === "pillar"));
  assert.ok(legend.chargeMs > epic.chargeMs && legend.shakeLevel > epic.shakeLevel);

  // Mythic SS has DOUBLE breakthrough (fake-out S -> eclipse implode -> SS sovereign splash) + shake 4!
  assert.equal(mythic.steps.filter((s) => s.type === "breakthrough").length, 2);
  assert.ok(mythic.steps.some((s) => s.type === "implode" && s.eclipse === true));
  assert.equal(mythic.splash?.style, "sovereign");
  assert.equal(mythic.shakeLevel, 4);
  assert.ok(mythic.chargeMs > legend.chargeMs && mythic.flipMs > legend.flipMs);

  // Full-Art escalates further, and SS Full-Art reaches Supreme Supernova!
  assert.equal(altBasic.splash?.style, "prismatic");
  assert.equal(altSupreme.altPrestige, "supreme");
  assert.equal(altSupreme.splash?.style, "supreme");
  assert.equal(altSupreme.flashMode, "alt-supreme");
  assert.equal(altSupreme.steps.filter((s) => s.type === "breakthrough").length, 3);
  assert.ok(altSupreme.chargeMs > mythic.chargeMs && altSupreme.flipMs > mythic.flipMs);

  // Extended savoring hold times for high-rarity full-screen splashes (readable, never flashing past!)
  const splashHoldMs = (spec) => {
    const splashStep = spec.steps.find((s) => s.splash);
    return splashStep ? spec.chargeMs - splashStep.atMs : 0;
  };
  assert.ok(splashHoldMs(epic) >= 1350, `expected A splash >= 1350ms, got ${splashHoldMs(epic)}`);
  assert.ok(splashHoldMs(legend) >= 2100, `expected S splash >= 2100ms, got ${splashHoldMs(legend)}`);
  assert.ok(splashHoldMs(mythic) >= 2700, `expected SS splash >= 2700ms, got ${splashHoldMs(mythic)}`);
  assert.ok(splashHoldMs(altSupreme) >= 3000, `expected SS Full-Art splash >= 3000ms, got ${splashHoldMs(altSupreme)}`);
  assert.ok(splashHoldMs(epic) < splashHoldMs(legend) && splashHoldMs(legend) < splashHoldMs(mythic) && splashHoldMs(mythic) < splashHoldMs(altSupreme));
});
