import test from "node:test";
import assert from "node:assert/strict";
import catalog from "../../data/cards.json" with { type: "json" };
import { createLocalGameApi } from "../storage/local-game-api.js";
import { createMemorySnapshotStore } from "../storage/index.js";
import {
  GENTLE_ONBOARDING_POOL_IDS,
  ONBOARDING_AFFIX_EVENT_ID,
  ONBOARDING_FIRST_JOURNEY_MAX,
  getCardRoleBadge,
  resolveOnboardingStage,
} from "./onboarding-script.ts";
import { STARTER_WELCOME_COINS } from "../game-rules.js";

function createOnboardingApi(seed = 2026) {
  let clock = 1_760_000_000_000;
  let a = seed >>> 0;
  const random = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const store = createMemorySnapshotStore();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const api = createLocalGameApi({
    store: store as any,
    cards: catalog,
    now: () => clock,
    random,
  }) as (path: string, opts?: Record<string, unknown>) => Promise<any>;
  return { api, store, advanceMs: (ms: number) => { clock += ms; } };
}

async function runFullOpeningArc(eventBranch: "fuse_to_s" | "take_coins", chosenAffixChoice: string, targetCardId: "022" | "585") {
  const { api, advanceMs } = createOnboardingApi(eventBranch === "fuse_to_s" ? 42 : 99);

  // Beat 0: Arrival at 0 coins
  assert.equal(STARTER_WELCOME_COINS, 0);
  const guest = await api("auth/guest", { method: "POST" });
  assert.equal(guest.coins, 0);
  assert.equal(guest.adventure.tutorial.stage, "open_starter");

  // Beat 1: Starter pack grants clean 022 (0 coins, zero sub-affix)
  const starter = await api("starter/open", { method: "POST" });
  assert.equal(starter.cards[0].id, "022");
  assert.equal(starter.coins, 0);
  assert.equal(starter.welcomeReward, 0);
  assert.equal(starter.session.bookState.v5Affixes?.["022"], undefined, "022 starts clean without sub-affix");
  assert.equal(starter.session.adventure.tutorial.stage, "place_022");

  // Cannot buy basic pack yet at 0 coins
  await assert.rejects(
    () => api("packs/relic/open", { method: "POST" }),
    (err: { code?: string }) => err.code === "INSUFFICIENT_COINS",
  );

  // Beat 2: Place 022 in Book! -> primed live widget immediately claimable (+16 coins)
  const placed022 = await api("book/deck", { method: "POST", body: { deck: ["022"] } });
  assert.equal(placed022.adventure.tutorial.stage, "harvest_022");
  assert.equal(placed022.bookState.widgets?.["022"]?.charges, 1, "live widget 022 is primed immediately");
  assert.equal(placed022.adventure.eventGauge.max, ONBOARDING_FIRST_JOURNEY_MAX);

  const claim022 = await api("widgets/interact", { method: "POST", body: { cardId: "022", action: "primary" } });
  assert.equal(claim022.widget.coinsDelta, 16);
  assert.equal(claim022.coins, 16);
  assert.equal(claim022.session.adventure.eventGauge.current, 15);
  assert.equal(claim022.session.adventure.eventGauge.max, 45);
  assert.equal(claim022.session.adventure.tutorial.stage, "pack1_bubble");

  // Beat 3: Pack #1 (-10 -> 6 coins) = clean 585 泡泡马 -> place -> pop 4 bubbles (+24 -> 30 coins, gauge 45/45!)
  const pack1 = await api("packs/relic/open", { method: "POST" });
  assert.equal(pack1.cards[0].id, "585");
  assert.equal(pack1.coins, 6);
  assert.equal(pack1.session.bookState.v5Affixes?.["585"], undefined, "585 starts clean without sub-affix");
  assert.equal(pack1.session.adventure.eventGauge.current, 30);
  assert.equal(pack1.session.adventure.tutorial.stage, "place_bubble");

  const placed585 = await api("book/deck", { method: "POST", body: { deck: ["022", "585"] } });
  assert.equal(placed585.adventure.tutorial.stage, "play_bubble");

  const pop585 = await api("widgets/interact", { method: "POST", body: { cardId: "585", action: "primary" } });
  assert.equal(pop585.widget.coinsDelta, 24);
  assert.equal(pop585.coins, 30);
  assert.equal(pop585.session.adventure.eventGauge.current, 45);
  assert.equal(pop585.session.adventure.eventGauge.ready, true, "short first voyage reaches 45/45 immediately");
  assert.equal(pop585.session.adventure.tutorial.stage, "event1_affix");

  // Beat 4: Immediate first journey event -> 《林间的星光刻铭台》
  const trig = await api("events/trigger", { method: "POST", body: { interactive: true } });
  assert.equal(trig.event?.id, ONBOARDING_AFFIX_EVENT_ID);
  assert.equal(trig.event.choices.length, 3);
  for (const ch of trig.event.choices) {
    assert.ok(ch.disclosedAffix, "Step 1 choices clearly disclose their affix");
    assert.ok(ch.targetCandidates.some((c: { cardId: string }) => c.cardId === "022"));
    assert.ok(ch.targetCandidates.some((c: { cardId: string }) => c.cardId === "585"));
  }

  // Step 1: Inscribe chosen A-rank affix on chosen card
  const step1 = await api("event/choose", { method: "POST", body: { choiceId: chosenAffixChoice, targetCardId } });
  assert.equal(step1.ended, false);
  assert.equal(step1.event?.choices.length, 2);
  const aList = step1.session.bookState.v5Affixes?.[targetCardId]?.unlocked || [];
  assert.equal(aList.length, 1);
  assert.equal(aList[0].rank, "A");

  // Step 2: Either fuse A -> S (-10 coins) OR take +20 coins
  const step2 = await api("event/choose", { method: "POST", body: { choiceId: eventBranch } });
  assert.equal(step2.ended, true);
  assert.equal(step2.session.adventure.tutorial.stage, "pack2_voucher");
  assert.equal(step2.session.adventure.eventGauge.max, 100, "subsequent voyages return to normal 100 max");
  if (eventBranch === "fuse_to_s") {
    assert.equal(step2.coins, 20);
    assert.equal(step2.session.bookState.v5Affixes[targetCardId].unlocked[0].rank, "S");
  } else {
    assert.equal(step2.coins, 50);
    assert.equal(step2.session.bookState.v5Affixes[targetCardId].unlocked[0].rank, "A");
  }

  // Beat 5: Pack #2 (-10) -> 607 万金礼券 (+15 coins cash burst!)
  const coinsBeforePack2 = step2.coins;
  const pack2 = await api("packs/relic/open", { method: "POST" });
  assert.equal(pack2.cards[0].id, "607");
  assert.equal(pack2.instantCoins, 15);
  assert.equal(pack2.coins, coinsBeforePack2 - 10 + 15);
  assert.equal(pack2.session.adventure.tutorial.stage, "pack3_dragon");

  // Beat 6: Pack #3 (-10) -> S-rank 051 掌上飞龙!
  const pack3 = await api("packs/relic/open", { method: "POST" });
  assert.equal(pack3.cards[0].id, "051");
  assert.equal(pack3.session.adventure.tutorial.stage, "place_dragon");

  const placed051 = await api("book/deck", { method: "POST", body: { deck: ["022", "585", "051"] } });
  assert.equal(placed051.adventure.tutorial.stage, "combo_refresh");

  // Beat 7: Trigger 051 to refresh cooling 585!
  const refresh051 = await api("widgets/interact", { method: "POST", body: { cardId: "051", action: "primary" } });
  assert.match(refresh051.widget.statusText, /泡泡马/);
  assert.equal(refresh051.session.adventure.tutorial.stage, "pack4_marimo");
  // Verify 585 is immediately poppable again (combo payoff!)
  const popAgain = await api("widgets/interact", { method: "POST", body: { cardId: "585", action: "primary" } });
  assert.ok(popAgain.widget.coinsDelta >= 24);

  // Beat 8: Pack #4 (-10) -> 0-page 673 绿球藻 fits right into full 3/3 deck!
  const pack4 = await api("packs/relic/open", { method: "POST" });
  assert.equal(pack4.cards[0].id, "673");
  assert.equal(pack4.session.adventure.tutorial.stage, "place_marimo");

  const placed673 = await api("book/deck", { method: "POST", body: { deck: ["022", "585", "051", "673"] } });
  assert.equal(placed673.book.deck.length, 4);
  assert.equal(placed673.adventure.tutorial.stage, "done");
  assert.deepEqual(placed673.bookState.tutorial, { step: "done" }, "graduated tutorial compacts to { step: done } with zero extra keys");

  // Packs #5-#9 draw exclusively from GENTLE_ONBOARDING_POOL_IDS, and Pack #8 (index 7) guarantees an alt highlight if none yet
  let sawAlt = false;
  for (let i = 0; i < 5; i += 1) {
    const me = await api("auth/me");
    if (me.coins < 10) {
      advanceMs(6 * 60_000);
      await api("widgets/interact", { method: "POST", body: { cardId: "022", action: "primary" } });
    }
    const p = await api("packs/relic/open", { method: "POST" });
    assert.ok(GENTLE_ONBOARDING_POOL_IDS.has(String(p.cards[0].id)), `Pack #${5 + i} drew ${p.cards[0].id} from gentle pool`);
    if (p.cards[0].variant === "alt") sawAlt = true;
  }
  assert.equal(sawAlt, true, "Packs #5-#9 guarantee at least one full-art highlight");
}

test("full onboarding arc (Branch A: inscribe 增幅 A on 585 & fuse A->S) plays cleanly from 0 coins through 4-card graduation + gentle pool", async () => {
  await runFullOpeningArc("fuse_to_s", "inscribe_amplify", "585");
});

test("full onboarding arc (Branch B: inscribe 扩容 A on 022 & take +20 coins) plays cleanly with zero soft-lock", async () => {
  await runFullOpeningArc("take_coins", "inscribe_expand", "022");
});

test("skipping onboarding via adventure/ack immediately exits guided arc and restores standard 100-pt gauge", async () => {
  const { api } = createOnboardingApi(7);
  await api("auth/guest", { method: "POST" });
  await api("starter/open", { method: "POST" });
  await api("book/deck", { method: "POST", body: { deck: ["022"] } });

  const acked = await api("adventure/ack", { method: "POST", body: { kind: "tutorial" } });
  assert.equal(acked.session.adventure.tutorial.stage, "done");
  assert.equal(acked.session.adventure.tutorial.guidance, null);
  assert.deepEqual(acked.session.bookState.tutorial, { step: "done" });
  assert.equal(acked.session.adventure.eventGauge.max, 100);
});

test("veteran saves stay done and card role badges classify key archetypes clearly", () => {
  assert.equal(resolveOnboardingStage({ tutorial: { step: "done" }, deck: ["022"] }), "done");
  assert.equal(getCardRoleBadge({ id: "022", type: "slot", rank: "A" })?.label, "产金");
  assert.equal(getCardRoleBadge({ id: "585", type: "item", rank: "C" })?.label, "互动");
  assert.equal(getCardRoleBadge({ id: "607", type: "item", rank: "H" })?.label, "现钞");
  assert.equal(getCardRoleBadge({ id: "051", type: "slot", rank: "S" })?.label, "连招");
  assert.equal(getCardRoleBadge({ id: "673", type: "item", rank: "D" })?.label, "0页");
});
