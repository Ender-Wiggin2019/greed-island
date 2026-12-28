import test from "node:test";
import assert from "node:assert/strict";
import catalog from "../../data/cards.json" with { type: "json" };
import { createLocalGameApi } from "../storage/local-game-api.js";
import { createMemorySnapshotStore } from "../storage/index.js";
import {
  GENTLE_ONBOARDING_POOL_IDS,
  ONBOARDING_AFFIX_EVENT_ID,
  ONBOARDING_BUBBLE_EVENT_ID,
  ONBOARDING_FIRST_JOURNEY_MAX,
  getCardRoleBadge,
  resolveOnboardingStage,
} from "./onboarding-script.ts";
import {
  BUBBLE_RIPEN_MS,
  computeBubbleBalloonPayout,
  resolveBubbleHorseState,
} from "./widgets-engine.ts";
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
  return { api, store, advanceMs: (ms: number) => { clock += ms; }, getNow: () => clock };
}

async function runFullOpeningArc(opts: {
  seed: number;
  bubblePopped: boolean;
  eventBranch: "fuse_to_s" | "take_coins";
  chosenAffixChoice: string;
  targetCardId: "022" | "585" | "051";
}) {
  const { api, advanceMs, getNow } = createOnboardingApi(opts.seed);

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

  // Beat 2: Place 022 in Book! -> primed live widget immediately claimable (+16 coins, gauge 15/30)
  const placed022 = await api("book/deck", { method: "POST", body: { deck: ["022"] } });
  assert.equal(placed022.adventure.tutorial.stage, "harvest_022");
  assert.equal(placed022.bookState.widgets?.["022"]?.charges, 1, "live widget 022 is primed immediately");
  assert.equal(placed022.adventure.eventGauge.max, ONBOARDING_FIRST_JOURNEY_MAX);

  const claim022 = await api("widgets/interact", { method: "POST", body: { cardId: "022", action: "primary" } });
  assert.equal(claim022.widget.coinsDelta, 16);
  assert.equal(claim022.coins, 16);
  assert.equal(claim022.session.adventure.eventGauge.current, 15);
  assert.equal(claim022.session.adventure.eventGauge.max, 30);
  assert.equal(claim022.session.adventure.tutorial.stage, "pack1_voucher");

  // Beat 3: Pack #1 (-10 -> 6 coins) = 607 万金礼券 (+15 -> 21 coins, gauge 30/30 READY!)
  const pack1 = await api("packs/relic/open", { method: "POST" });
  assert.equal(pack1.cards[0].id, "607");
  assert.equal(pack1.instantCoins, 15);
  assert.equal(pack1.coins, 21);
  assert.equal(pack1.session.adventure.eventGauge.current, 30);
  assert.equal(pack1.session.adventure.eventGauge.ready, true, "Event #1 reaches 30/30 right after Pack #1");
  assert.equal(pack1.session.adventure.tutorial.stage, "event1_bubble");

  // Beat 4: Event #1 -> Interactive 《林间遇马 · 泡泡马的气球试炼》 -> scatters coins & awards clean 585!
  const trig1 = await api("events/trigger", { method: "POST", body: { interactive: true } });
  assert.equal(trig1.event?.id, ONBOARDING_BUBBLE_EVENT_ID);
  assert.equal(trig1.event?.minigame?.kind, "bubble_balloon");
  const ev1Color = trig1.event.minigame.bubbleColor as "white" | "red";
  assert.ok(ev1Color === "white" || ev1Color === "red");

  const ev1Finish = await api("event/choose", {
    method: "POST",
    body: {
      choiceId: trig1.event.minigame.choiceId,
      pressure: opts.bubblePopped ? 0.84 : 0.8,
      popped: opts.bubblePopped,
      bubbleColor: ev1Color,
    },
  });
  assert.equal(ev1Finish.ended, true);
  const expectedEv1Coins = computeBubbleBalloonPayout({
    bubbleColor: ev1Color,
    pressure: opts.bubblePopped ? 0.84 : 0.8,
    popped: opts.bubblePopped,
  }).baseCoins;
  assert.equal(ev1Finish.outcome.delta.coins, expectedEv1Coins);
  assert.equal(ev1Finish.coins, 21 + expectedEv1Coins);
  assert.ok(
    ev1Finish.outcome.delta.cards.some((c: { id: string }) => c.id === "585"),
    "Event #1 grants 585 泡泡马 card",
  );
  assert.equal(ev1Finish.session.bookState.v5Affixes?.["585"], undefined, "585 from Event #1 starts clean without sub-affix");
  assert.equal(ev1Finish.session.adventure.eventGauge.max, 30, "Event #2 also uses short 30-pt onboarding gauge");
  assert.equal(ev1Finish.session.adventure.tutorial.stage, "place_bubble");

  // Beat 5: Place earned 585 into Book! #2 -> starts White Bubble with live ripening anchor -> play once (+15 gauge)
  const placed585 = await api("book/deck", { method: "POST", body: { deck: ["022", "585"] } });
  assert.equal(placed585.adventure.tutorial.stage, "play_bubble");
  const initBubble = resolveBubbleHorseState(placed585.bookState.widgets?.["585"], getNow(), true, 1);
  assert.equal(initBubble.bubbleColor, "white");
  assert.equal(initBubble.ripenRemainingMs, BUBBLE_RIPEN_MS);

  const coinsBeforeWb585 = placed585.coins;
  const play585 = await api("widgets/interact", {
    method: "POST",
    body: {
      cardId: "585",
      action: "primary",
      pressure: opts.bubblePopped ? 0.82 : 0.78,
      popped: opts.bubblePopped,
      bubbleColor: "white",
    },
  });
  const expectedWbCoins = computeBubbleBalloonPayout({
    bubbleColor: "white",
    pressure: opts.bubblePopped ? 0.82 : 0.78,
    popped: opts.bubblePopped,
  }).baseCoins;
  assert.equal(play585.widget.coinsDelta, expectedWbCoins);
  assert.equal(play585.coins, coinsBeforeWb585 + expectedWbCoins);
  assert.equal(play585.session.adventure.eventGauge.current, 15);
  assert.equal(play585.session.adventure.tutorial.stage, "pack2_dragon");

  // Beat 6: Pack #2 (-10) -> S-rank 051 掌上飞龙! (+15 gauge -> 30/30 READY for Event #2!)
  const pack2 = await api("packs/relic/open", { method: "POST" });
  assert.equal(pack2.cards[0].id, "051");
  assert.equal(pack2.session.adventure.eventGauge.current, 30);
  assert.equal(pack2.session.adventure.eventGauge.ready, true, "Event #2 reaches 30/30 right after Pack #2");
  assert.equal(pack2.session.adventure.tutorial.stage, "event2_affix");

  // Beat 7: Event #2 -> 《林间的星光刻铭台》 (2-step Sub-Affix + A->S synthesis)
  const trig2 = await api("events/trigger", { method: "POST", body: { interactive: true } });
  assert.equal(trig2.event?.id, ONBOARDING_AFFIX_EVENT_ID);
  assert.equal(trig2.event.choices.length, 3);
  for (const ch of trig2.event.choices) {
    assert.ok(ch.disclosedAffix, "Step 1 choices clearly disclose their affix");
    assert.ok(ch.targetCandidates.some((c: { cardId: string }) => c.cardId === "022"));
    assert.ok(ch.targetCandidates.some((c: { cardId: string }) => c.cardId === "585"));
    assert.ok(ch.targetCandidates.some((c: { cardId: string }) => c.cardId === "051"));
  }

  const step1 = await api("event/choose", {
    method: "POST",
    body: { choiceId: opts.chosenAffixChoice, targetCardId: opts.targetCardId },
  });
  assert.equal(step1.ended, false);
  assert.equal(step1.event?.choices.length, 2);
  const aList = step1.session.bookState.v5Affixes?.[opts.targetCardId]?.unlocked || [];
  assert.ok(aList.length >= 1);

  const coinsBeforeStep2 = step1.coins;
  const step2 = await api("event/choose", { method: "POST", body: { choiceId: opts.eventBranch } });
  assert.equal(step2.ended, true);
  assert.equal(step2.session.adventure.tutorial.stage, "place_dragon");
  assert.equal(step2.session.adventure.eventGauge.max, 100, "subsequent voyages return to normal 100 max");
  if (opts.eventBranch === "fuse_to_s") {
    assert.equal(step2.coins, coinsBeforeStep2 - 10);
    assert.ok(
      step2.session.bookState.v5Affixes[opts.targetCardId].unlocked.some((a: { rank: string }) => a.rank === "S"),
      "chosen card upgraded to S rank",
    );
  } else {
    assert.equal(step2.coins, coinsBeforeStep2 + 20);
  }

  // Beat 8: Place S-rank 051 in Book! #3 -> Dragon-Breath refreshes 585 AND tempers it into a RED BUBBLE!
  const placed051 = await api("book/deck", { method: "POST", body: { deck: ["022", "585", "051"] } });
  assert.equal(placed051.adventure.tutorial.stage, "combo_refresh");

  const refresh051 = await api("widgets/interact", { method: "POST", body: { cardId: "051", action: "primary" } });
  assert.match(refresh051.widget.statusText, /泡泡马/);
  assert.match(refresh051.widget.statusText, /红泡/);
  assert.equal(refresh051.session.adventure.tutorial.stage, "pack3_marimo");
  const temperedBubble = resolveBubbleHorseState(refresh051.session.bookState.widgets?.["585"], getNow(), true, 1);
  assert.equal(temperedBubble.bubbleColor, "red", "051 dragon breath tempers 585 into a Red Bubble!");
  assert.equal(temperedBubble.dragonTempered, true);

  // Immediately play the dragon-tempered Red Bubble at high pressure (0.90) -> big scattered coins!
  const redPlay = await api("widgets/interact", {
    method: "POST",
    body: { cardId: "585", action: "primary", pressure: 0.9, popped: false, bubbleColor: "red" },
  });
  assert.equal(redPlay.widget.meta?.bubbleColor, "red");
  assert.ok(redPlay.widget.coinsDelta >= 38, `Red Bubble at 90% pays >=38 coins (got ${redPlay.widget.coinsDelta})`);

  // Beat 9: Pack #3 (-10) -> 0-page 673 绿球藻 fits right into full 3/3 deck!
  const pack3 = await api("packs/relic/open", { method: "POST" });
  assert.equal(pack3.cards[0].id, "673");
  assert.equal(pack3.session.adventure.tutorial.stage, "place_marimo");

  const placed673 = await api("book/deck", { method: "POST", body: { deck: ["022", "585", "051", "673"] } });
  assert.equal(placed673.book.deck.length, 4);
  assert.equal(placed673.adventure.tutorial.stage, "done");
  assert.deepEqual(placed673.bookState.tutorial, { step: "done" }, "graduated tutorial compacts to { step: done } with zero extra keys");

  // Packs #4-#8 draw exclusively from GENTLE_ONBOARDING_POOL_IDS, and Pack #7 (index 6) guarantees an alt highlight if none yet
  let sawAlt = false;
  for (let i = 0; i < 5; i += 1) {
    const me = await api("auth/me");
    if (me.coins < 10) {
      advanceMs(6 * 60_000);
      await api("widgets/interact", { method: "POST", body: { cardId: "022", action: "primary" } });
    }
    const p = await api("packs/relic/open", { method: "POST" });
    assert.ok(GENTLE_ONBOARDING_POOL_IDS.has(String(p.cards[0].id)), `Pack #${4 + i} drew ${p.cards[0].id} from gentle pool`);
    if (p.cards[0].variant === "alt") sawAlt = true;
  }
  assert.equal(sawAlt, true, "Packs #4-#8 guarantee at least one full-art highlight");
}

test("event-first onboarding arc (Safe Balloon Stop + Fuse A->S on 585) plays from 0 coins through 4-card graduation + gentle pool", async () => {
  await runFullOpeningArc({
    seed: 42,
    bubblePopped: false,
    eventBranch: "fuse_to_s",
    chosenAffixChoice: "inscribe_amplify",
    targetCardId: "585",
  });
});

test("event-first onboarding arc (Popped Balloon Consolation + Take +20 Coins on 022) completes with zero soft-lock", async () => {
  await runFullOpeningArc({
    seed: 99,
    bubblePopped: true,
    eventBranch: "take_coins",
    chosenAffixChoice: "inscribe_expand",
    targetCardId: "022",
  });
});

test("585 泡泡马 white bubble ripens into tougher higher-payout red bubble after 2 minutes", () => {
  const start = 1_760_000_000_000;
  const entry = {
    cardId: "585",
    progress: 0,
    charges: 0,
    accrualAt: start,
    cooldownUntil: 0,
    hatched: false,
    custom: { bubbleSeedColor: "white", readySince: start },
  };
  const atStart = resolveBubbleHorseState(entry, start, true, 1);
  assert.equal(atStart.bubbleColor, "white");
  assert.equal(atStart.maxCoins, 30);
  assert.equal(atStart.ripenRemainingMs, BUBBLE_RIPEN_MS);

  const atMid = resolveBubbleHorseState(entry, start + 60_000, true, 1);
  assert.equal(atMid.bubbleColor, "white");
  assert.equal(atMid.ripenProgress, 0.5);

  const atRipened = resolveBubbleHorseState(entry, start + BUBBLE_RIPEN_MS, true, 1);
  assert.equal(atRipened.bubbleColor, "red");
  assert.equal(atRipened.maxCoins, 42);
  assert.equal(atRipened.ripenRemainingMs, 0);

  const whitePayout = computeBubbleBalloonPayout({ bubbleColor: "white", pressure: 0.75, popped: false });
  const redPayout = computeBubbleBalloonPayout({ bubbleColor: "red", pressure: 0.9, popped: false });
  assert.equal(whitePayout.baseCoins, 24, "default white 75% matches legacy 24-coin balance");
  assert.ok(redPayout.baseCoins > whitePayout.baseCoins, "red bubble pays noticeably more");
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
