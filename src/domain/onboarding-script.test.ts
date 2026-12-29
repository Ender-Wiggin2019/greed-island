import test from "node:test";
import assert from "node:assert/strict";
import catalog from "../../data/cards.json" with { type: "json" };
import { createLocalGameApi } from "../storage/local-game-api.js";
import { createMemorySnapshotStore } from "../storage/index.js";
import {
  GENTLE_ONBOARDING_POOL_IDS,
  ONBOARDING_AFFIX_EVENT_ID,
  ONBOARDING_BUBBLE_EVENT_ID,
  ONBOARDING_BUBBLE_RETRY_COST,
  ONBOARDING_EVENT1_MAX,
  ONBOARDING_EVENT2_MAX,
  getAttendantGuidance,
  getCardRoleBadge,
  resolveOnboardingStage,
} from "./onboarding-script.ts";
import {
  BUBBLE_RIPEN_MS,
  computeBubbleBalloonPayout,
  resolveBubbleHorseState,
} from "./widgets-engine.ts";
import { JOURNEY_STORY_EVENT_CATALOG } from "./journey-story-events.ts";
import { MAIN_STORY_EVENTS } from "./event-engine.ts";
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
  initialPick: "pick_white" | "pick_red";
  failOnceBeforeWinning: boolean;
  retryPick?: "retry_white" | "retry_red";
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

  // Beat 2: Place 022 in Book! -> primed live widget immediately claimable (+16 coins, gauge 15/45)
  const placed022 = await api("book/deck", { method: "POST", body: { deck: ["022"] } });
  assert.equal(placed022.adventure.tutorial.stage, "harvest_022");
  assert.equal(placed022.bookState.widgets?.["022"]?.charges, 1, "live widget 022 is primed immediately");
  assert.equal(placed022.adventure.eventGauge.max, ONBOARDING_EVENT1_MAX);

  const claim022 = await api("widgets/interact", { method: "POST", body: { cardId: "022", action: "primary" } });
  assert.equal(claim022.widget.coinsDelta, 16);
  assert.equal(claim022.coins, 16);
  assert.equal(claim022.session.adventure.eventGauge.current, 15);
  assert.equal(claim022.session.adventure.eventGauge.max, 45);
  assert.equal(claim022.session.adventure.tutorial.stage, "pack1_voucher");

  // Beat 3: Paid Pack #1 (-10 -> 6) = 607 万金礼券 (+15 -> 21 coins, gauge 30/45!)
  const pack1 = await api("packs/relic/open", { method: "POST" });
  assert.equal(pack1.cards[0].id, "607");
  assert.equal(pack1.instantCoins, 15);
  assert.equal(pack1.coins, 21);
  assert.equal(pack1.session.adventure.eventGauge.current, 30);
  assert.equal(pack1.session.adventure.eventGauge.ready, false, "still needs Pack #2 to reach 45/45");
  assert.equal(pack1.session.adventure.tutorial.stage, "pack2_dragon");

  // Beat 4: Paid Pack #2 (-10 -> 11 coins) = S-rank 051 掌上飞龙! (gauge 45/45 READY!)
  const pack2 = await api("packs/relic/open", { method: "POST" });
  assert.equal(pack2.cards[0].id, "051");
  assert.equal(pack2.coins, 11);
  assert.equal(pack2.session.adventure.eventGauge.current, 45);
  assert.equal(pack2.session.adventure.eventGauge.ready, true, "Event #1 reaches 45/45 right after Pack #2");
  assert.equal(pack2.session.adventure.tutorial.stage, "event1_bubble");

  // Beat 5: Event #1 (林间遇马) — Step 1 offers explicit White vs Red bubble choice!
  const trig1 = await api("events/trigger", { method: "POST", body: { interactive: true } });
  assert.equal(trig1.event?.id, ONBOARDING_BUBBLE_EVENT_ID);
  assert.equal(trig1.event?.title, "林间遇马");
  assert.ok(!trig1.event.title.includes("·"), "Event #1 title has no middle dot");
  assert.equal(trig1.event?.minigame, undefined, "Step 1 starts with White vs Red choice");
  assert.deepEqual(
    trig1.event.choices.map((c: { id: string }) => c.id),
    ["pick_white", "pick_red"],
  );

  // Pick White (free) or Red (-3 coins) -> transitions straight into live balloon minigame
  const picked = await api("event/choose", { method: "POST", body: { choiceId: opts.initialPick } });
  assert.equal(picked.ended, false);
  const expectedStartCoins = opts.initialPick === "pick_red" ? 11 - ONBOARDING_BUBBLE_RETRY_COST : 11;
  assert.equal(picked.coins, expectedStartCoins);
  assert.equal(picked.event?.minigame?.kind, "bubble_balloon");
  assert.equal(picked.event?.minigame?.bubbleColor, opts.initialPick === "pick_red" ? "red" : "white");
  assert.equal(picked.event?.minigame?.attempt, 1);

  let activeEvent = picked.event;
  let walletBeforeWin = picked.coins;

  if (opts.failOnceBeforeWinning) {
    // Attempt 1 pops -> stays in event at retry_failed with BOTH White (3g) and Red (5g) choices!
    const failed = await api("event/choose", {
      method: "POST",
      body: {
        choiceId: activeEvent.minigame.choiceId,
        pressure: 0.85,
        popped: true,
        bubbleColor: activeEvent.minigame.bubbleColor,
      },
    });
    assert.equal(failed.ended, false, "popping in Event #1 stays in event for retry");
    assert.equal(failed.event?.node, "retry_failed");
    assert.equal(failed.coins, walletBeforeWin);
    assert.equal(failed.outcome.delta.cards.length, 0, "failed attempt does not grant 585 yet");
    assert.deepEqual(
      failed.event.choices.map((c: { id: string }) => c.id),
      ["retry_white", "retry_red"],
    );

    const retryChoice = opts.retryPick || "retry_red";
    const retryFee = retryChoice === "retry_red" ? 5 : ONBOARDING_BUBBLE_RETRY_COST;
    const retried = await api("event/choose", {
      method: "POST",
      body: { choiceId: retryChoice },
    });
    assert.equal(retried.ended, false);
    assert.equal(retried.coins, walletBeforeWin - retryFee);
    assert.equal(retried.event?.minigame?.kind, "bubble_balloon");
    assert.equal(retried.event?.minigame?.bubbleColor, retryChoice === "retry_red" ? "red" : "white");
    assert.equal(retried.event?.minigame?.attempt, 2);
    activeEvent = retried.event;
    walletBeforeWin = retried.coins;
  }

  // Succeed on safe stop -> scatters coins & captures clean 585 泡泡马!
  const winColor = activeEvent.minigame.bubbleColor as "white" | "red";
  const ev1Finish = await api("event/choose", {
    method: "POST",
    body: {
      choiceId: activeEvent.minigame.choiceId,
      pressure: 0.8,
      popped: false,
      bubbleColor: winColor,
    },
  });
  assert.equal(ev1Finish.ended, true);
  const expectedEv1Coins = computeBubbleBalloonPayout({
    bubbleColor: winColor,
    pressure: 0.8,
    popped: false,
  }).baseCoins;
  assert.equal(ev1Finish.outcome.delta.coins, expectedEv1Coins);
  assert.equal(ev1Finish.coins, walletBeforeWin + expectedEv1Coins);
  assert.ok(
    ev1Finish.outcome.delta.cards.some((c: { id: string }) => c.id === "585"),
    "Event #1 win grants 585 泡泡马 card",
  );
  assert.equal(ev1Finish.session.bookState.v5Affixes?.["585"], undefined, "585 from Event #1 starts clean without sub-affix");
  assert.equal(ev1Finish.session.adventure.eventGauge.max, ONBOARDING_EVENT2_MAX, "Event #2 uses short 30-pt gauge");
  assert.equal(ev1Finish.session.adventure.tutorial.stage, "place_bubble");

  // Beat 6: Place earned 585 into Book! #2 -> White Bubble ripening anchor -> play once (+15 -> 15/30)
  const placed585 = await api("book/deck", { method: "POST", body: { deck: ["022", "585"] } });
  assert.equal(placed585.adventure.tutorial.stage, "play_bubble");
  const initBubble = resolveBubbleHorseState(placed585.bookState.widgets?.["585"], getNow(), true, 1);
  assert.equal(initBubble.bubbleColor, "white");
  assert.equal(initBubble.ripenRemainingMs, BUBBLE_RIPEN_MS);

  const coinsBeforeWb585 = placed585.coins;
  const play585 = await api("widgets/interact", {
    method: "POST",
    body: { cardId: "585", action: "primary", pressure: 0.78, popped: false, bubbleColor: "white" },
  });
  const expectedWbCoins = computeBubbleBalloonPayout({
    bubbleColor: "white",
    pressure: 0.78,
    popped: false,
  }).baseCoins;
  assert.equal(play585.widget.coinsDelta, expectedWbCoins);
  assert.equal(play585.coins, coinsBeforeWb585 + expectedWbCoins);
  assert.equal(play585.session.adventure.eventGauge.current, 15);
  assert.equal(play585.session.adventure.tutorial.stage, "place_dragon");

  // Beat 7: Place S-rank 051 into Book! #3 -> Dragon Breath refreshes 585 into RED BUBBLE & fills 30/30!
  const placed051 = await api("book/deck", { method: "POST", body: { deck: ["022", "585", "051"] } });
  assert.equal(placed051.adventure.tutorial.stage, "combo_refresh");

  const refresh051 = await api("widgets/interact", { method: "POST", body: { cardId: "051", action: "primary" } });
  assert.match(refresh051.widget.statusText, /泡泡马/);
  assert.match(refresh051.widget.statusText, /红泡/);
  assert.equal(refresh051.session.adventure.eventGauge.current, 30);
  assert.equal(refresh051.session.adventure.eventGauge.ready, true, "Event #2 reaches 30/30 right after 051 combo");
  assert.equal(refresh051.session.adventure.tutorial.stage, "event2_affix");
  const temperedBubble = resolveBubbleHorseState(refresh051.session.bookState.widgets?.["585"], getNow(), true, 1);
  assert.equal(temperedBubble.bubbleColor, "red", "051 dragon breath tempers 585 into a Red Bubble!");
  assert.equal(temperedBubble.dragonTempered, true);

  // Beat 8: Event #2 (星光刻铭台) — 2-step Sub-Affix + A->S synthesis
  const trig2 = await api("events/trigger", { method: "POST", body: { interactive: true } });
  assert.equal(trig2.event?.id, ONBOARDING_AFFIX_EVENT_ID);
  assert.equal(trig2.event?.title, "星光刻铭台");
  assert.ok(!trig2.event.title.includes("·"), "Event #2 title has no middle dot");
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

  const coinsBeforeStep2 = step1.coins;
  const step2 = await api("event/choose", { method: "POST", body: { choiceId: opts.eventBranch } });
  assert.equal(step2.ended, true);
  assert.equal(step2.session.adventure.tutorial.stage, "pack3_marimo");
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

  // Play the dragon-tempered Red Bubble at 90% -> huge payout!
  const redPlay = await api("widgets/interact", {
    method: "POST",
    body: { cardId: "585", action: "primary", pressure: 0.9, popped: false, bubbleColor: "red" },
  });
  assert.equal(redPlay.widget.meta?.bubbleColor, "red");
  assert.ok(redPlay.widget.coinsDelta >= 38, `Red Bubble at 90% pays >=38 coins (got ${redPlay.widget.coinsDelta})`);

  // Beat 9: Paid Pack #3 (-10) -> 0-page 673 绿球藻 fits right into full 3/3 deck!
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

test("all Journey and Main Story event titles prohibit middle dots (·)", () => {
  for (const ev of JOURNEY_STORY_EVENT_CATALOG) {
    assert.ok(!ev.title.includes("·"), `Journey event "${ev.id}" title must not contain '·': ${ev.title}`);
  }
  for (const st of MAIN_STORY_EVENTS) {
    assert.ok(!st.title.includes("·"), `Main story "${st.id}" title must not contain '·': ${st.title}`);
  }
});

test("Attendant Eeta dialogue stays natural RPG speech with zero step counters or middle dots", () => {
  const stages = [
    "open_starter",
    "place_022",
    "harvest_022",
    "pack1_voucher",
    "pack2_dragon",
    "event1_bubble",
    "place_bubble",
    "play_bubble",
    "place_dragon",
    "combo_refresh",
    "event2_affix",
    "pack3_marimo",
    "place_marimo",
  ] as const;
  for (const stage of stages) {
    for (const coins of [0, 15]) {
      const view = getAttendantGuidance(stage, { coins });
      assert.ok(view, `missing guidance for ${stage}`);
      assert.ok(!view.speaker.includes("·"), `speaker must not contain '·': ${view.speaker}`);
      assert.ok(!("badge" in view), `guidance should not expose a step counter badge`);
      assert.ok(!/\d+\s*\/\s*\d+/.test(view.line), `line must not show step counter: ${view.line}`);
      assert.ok(!/第\s*\d+\s*[包格]/.test(view.line), `line must avoid scripted ordinals: ${view.line}`);
      assert.ok(!/第\s*\d+\s*[包格]/.test(view.ctaLabel), `ctaLabel must avoid scripted ordinals: ${view.ctaLabel}`);
      assert.ok(
        Array.from(view.line).length <= 22,
        `Eeta dialogue for ${stage} should be <= 22 chars (got ${Array.from(view.line).length}): ${view.line}`,
      );
    }
  }
});

test("2-pack launch -> Event #1 pick White, fail, retry with Red (-5g) -> win 585 -> 051 red-bubble combo -> Event #2 Fuse A->S -> graduation", async () => {
  await runFullOpeningArc({
    seed: 42,
    initialPick: "pick_white",
    failOnceBeforeWinning: true,
    retryPick: "retry_red",
    eventBranch: "fuse_to_s",
    chosenAffixChoice: "inscribe_amplify",
    targetCardId: "585",
  });
});

test("2-pack launch -> Event #1 pick Red (-3g) & win first try -> Event #2 take +20 coins -> graduation", async () => {
  await runFullOpeningArc({
    seed: 99,
    initialPick: "pick_red",
    failOnceBeforeWinning: false,
    eventBranch: "take_coins",
    chosenAffixChoice: "inscribe_expand",
    targetCardId: "022",
  });
});

test("Event #1 falls back to free White retry if player repeatedly pops below 3 coins (zero soft-lock)", async () => {
  const { api } = createOnboardingApi(17);
  await api("auth/guest", { method: "POST" });
  await api("starter/open", { method: "POST" });
  await api("book/deck", { method: "POST", body: { deck: ["022"] } });
  await api("widgets/interact", { method: "POST", body: { cardId: "022", action: "primary" } });
  await api("packs/relic/open", { method: "POST" });
  await api("packs/relic/open", { method: "POST" }); // 11 coins, 45/45 ready
  await api("events/trigger", { method: "POST", body: { interactive: true } });
  let res = await api("event/choose", { method: "POST", body: { choiceId: "pick_white" } });
  let ev = res.event;

  // Pop & pay 3 coins three times: 11 -> 8 -> 5 -> 2 coins
  for (let i = 0; i < 3; i += 1) {
    const f = await api("event/choose", {
      method: "POST",
      body: { choiceId: ev.minigame.choiceId, pressure: 0.85, popped: true, bubbleColor: ev.minigame.bubbleColor },
    });
    assert.equal(f.event.choices[0].costs[0].amount, 3);
    const r = await api("event/choose", { method: "POST", body: { choiceId: "retry_white" } });
    ev = r.event;
  }
  assert.equal((await api("auth/me")).coins, 2);

  // 4th pop with only 2 coins -> mercy free white retry (0 coins)!
  const f4 = await api("event/choose", {
    method: "POST",
    body: { choiceId: ev.minigame.choiceId, pressure: 0.85, popped: true, bubbleColor: ev.minigame.bubbleColor },
  });
  assert.equal(f4.event.choices[0].costs.length, 0, "white retry falls back to free below 3 coins");
  assert.equal(f4.event.choices[1].enabled, false, "red retry cleanly disables when below 5 coins");
  const r4 = await api("event/choose", { method: "POST", body: { choiceId: "retry_white" } });
  assert.equal(r4.coins, 2);
  assert.equal(r4.event.minigame.attempt, 5);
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
  assert.equal(resolveOnboardingStage({ deck: ["022"] }), "done");
  assert.equal(resolveOnboardingStage(null), "done");
  assert.equal(resolveOnboardingStage({ tutorial: { step: "place" }, deck: [] }, { paidPacksCount: 5 }), "done");
  assert.equal(resolveOnboardingStage({ tutorial: { step: "done" }, deck: ["022"], stats: { eventsDone: 0 } }, { paidPacksCount: 0 }), "done");
  assert.equal(getCardRoleBadge({ id: "022", type: "slot", rank: "A" })?.label, "产金");
  assert.equal(getCardRoleBadge({ id: "585", type: "item", rank: "C" })?.label, "互动");
  assert.equal(getCardRoleBadge({ id: "607", type: "item", rank: "H" })?.label, "现钞");
  assert.equal(getCardRoleBadge({ id: "051", type: "slot", rank: "S" })?.label, "连招");
  assert.equal(getCardRoleBadge({ id: "673", type: "item", rank: "D" })?.label, "0页");
});

test("existing veteran saves never trigger onboarding dialogue, short journey, or scripted pack overrides", async () => {
  const { api, store } = createOnboardingApi(2027);
  await api("auth/guest", { method: "POST" });
  const snap = await store.get();
  const profile = snap.profiles[snap.activeProfileId];
  // Case A: Existing player who graduated under a prior release (tutorial: { step: "done" })
  profile.coins = 500;
  profile.starterClaimed = true;
  profile.starterWelcomeGranted = true;
  profile.collection = { "022|normal": 2, "009|normal": 1 };
  profile.openings = Array.from({ length: 12 }, (_, idx) => ({
    id: `old-pack-${idx}`,
    packId: "relic",
    cost: 10,
    cards: [{ id: "022", variant: "normal" }],
    createdAt: Date.now() - 86_400_000,
  }));
  profile.bookState = {
    ...(profile.bookState || {}),
    deck: ["022", "009"],
    tutorial: { step: "done" },
    stats: { eventsDone: 4, harvests: 10, widgetActions: 10 },
    unlockedPacks: ["relic", "spell"],
  };
  await store.put(snap);

  const me = await api("auth/me");
  assert.equal(me.adventure.tutorial.stage, "done");
  assert.equal(me.adventure.tutorial.guidance, null);
  assert.equal(me.adventure.eventGauge.max, 100);

  // Opening a basic pack as a veteran must NOT force scripted onboarding card 607
  const veteranPack = await api("packs/relic/open", { method: "POST" });
  assert.equal(veteranPack.session.adventure.tutorial.stage, "done");
  assert.equal(veteranPack.session.adventure.tutorial.guidance, null);

  // Case B: Legacy save with deck cards and NO tutorial field at all
  const snap2 = await store.get();
  const p2 = snap2.profiles[snap2.activeProfileId];
  delete p2.bookState.tutorial;
  await store.put(snap2);
  const me2 = await api("auth/me");
  assert.equal(me2.adventure.tutorial.stage, "done");
  assert.equal(me2.adventure.tutorial.guidance, null);
  assert.equal(me2.adventure.eventGauge.max, 100);
});
