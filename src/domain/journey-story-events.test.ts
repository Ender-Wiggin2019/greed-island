import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  JOURNEY_STORY_EVENT_IDS,
  MAX_JOURNEY_CHOICES,
  buildJourneyEventView,
  isConsumedMapJourneyEvent,
  resolveJourneyEventChoice,
  startJourneyStoryEvent,
  type JourneyBookStateLike,
  type JourneyEventCtx,
} from "./journey-story-events.ts";
import {
  ANTOKIBA_BOUNTY_BATTLE_SPECS,
  duelInvitations,
} from "./arena-encounters.js";
import { CARD_CATALOG, CARD_CATALOG_BY_ID } from "./cards-catalog.ts";
import { buildCardGrowthLadder, GROWABLE_CARD_IDS, MASTER_EGG_SET } from "../cards/core/growth-curves.ts";
import { MAIN_STORY_EVENTS, createEmptyEventGauge } from "./event-engine.ts";
import { SUB_AFFIX_IDS } from "./sub-affixes.ts";
import { createEmptyIslandMapState } from "./island-map.ts";
import { applyAdventureAction, buildAdventureView, emptyBookState, prepareBookState } from "../adventure-actions.js";

const RARE_MAP_EVENT_IDS = new Set([
  "antokiba_rps_invite",
  "soufrabi_lighthouse_dodgeball",
  "dorias_triple_dice",
  "antokiba_trade_invite",
]);

const REPO_ROOT = fileURLToPath(new URL("../../", import.meta.url));
const ART_DIR = path.join(REPO_ROOT, "public", "art", "island");

function makeCtx(overrides: Partial<JourneyEventCtx> = {}): JourneyEventCtx {
  const bookState: JourneyBookStateLike = overrides.bookState || {
    deck: ["022", "046", "011"],
    v5Affixes: {
      "022": { unlocked: [{ id: "amplify", rank: "A" }], equipped: ["amplify"] },
      "046": { unlocked: [{ id: "haste", rank: "S" }], equipped: ["haste"] },
    },
    cardExp: { "022": 0, "046": 1 },
    widgets: {},
    consumables: { "032": { remaining: 1, max: 5 } },
    activeOverlays: [],
    unlockedPacks: ["relic", "spell", "dorias", "pure_slot", "rare"],
    freePacks: {},
    stats: { eventsDone: 5 },
    adventure: { relics: [], visited: [], recentJourneyIds: [] },
    eventGauge: { ...createEmptyEventGauge(), current: 100, ready: true },
  };
  const collection = overrides.collection || {
    "022|normal": 2,
    "046|normal": 2,
    "011|normal": 1,
    "032|normal": 1,
    "084|normal": 1,
    "073|normal": 1,
    "075|normal": 1,
    "083|normal": 1,
    "1009|normal": 1,
    "1011|normal": 1,
    "1024|normal": 1,
    "1031|normal": 1,
    "1034|normal": 1,
    "1012|normal": 1,
  };
  const owned = new Set(Object.keys(collection).map((k) => k.split("|")[0]));
  return {
    bookState,
    collection,
    owned,
    alts: overrides.alts || new Set<string>(),
    activeDeck: overrides.activeDeck || [...(bookState.deck || [])],
    coins: overrides.coins ?? 120,
    mods: overrides.mods || {},
    now: overrides.now ?? 1_760_000_000_000,
    random: overrides.random || (() => 0.1),
  };
}

test("journey growth candidates use each card's last real level and reject stale targets", () => {
  for (const id of GROWABLE_CARD_IDS) {
    const levels = buildCardGrowthLadder(id);
    const top = levels.at(-1)!;
    const ctx = makeCtx({ collection: { [id + "|normal"]: 1 }, activeDeck: [id] });
    ctx.bookState.cardExp = { [id]: top.totalExp - 1 };
    const story = startJourneyStoryEvent(ctx.bookState, { nature: "fortune", eventId: "hollow_echo", ctx });
    const choice = () => buildJourneyEventView(story, ctx)!.choices.find((item) => item.id === "probe_mouth")!;
    const card = choice().targetCandidates?.find((item) => item.cardId === id);
    if (id === "000" || top.totalExp === 0) {
      assert.equal(choice().enabled, false, id);
      continue;
    }
    assert.equal(card?.maxLevel, top.level, id);
    assert.equal(card?.level, top.level - 1, id);
    ctx.bookState.cardExp[id] = top.totalExp;
    assert.equal(choice().enabled, false, id);
  }
  const ctx = makeCtx({ collection: { "001|normal": 1, "022|normal": 1 } });
  ctx.bookState.cardExp = { "001": 24, "022": 44 };
  startJourneyStoryEvent(ctx.bookState, { nature: "fortune", eventId: "hollow_echo", ctx });
  const before = structuredClone(ctx.bookState);
  const choose = (targetCardId: string) =>
    resolveJourneyEventChoice(ctx.bookState, { choiceId: "probe_mouth", targetCardId }, ctx);
  assert.throws(() => choose("001"), { code: "INVALID_TARGET" });
  assert.deepEqual(ctx.bookState, before);
  const { outcome } = choose("022");
  assert.equal(ctx.bookState.cardExp["022"], 54);
  assert.equal(outcome.highlights.find(it => it.kind === "exp")?.detail, "升至 Lv.7");
});

test("whole-deck journey experience skips maxed and unhatched cards and reaches levels six and seven", () => {
  const activeDeck = ["001", "022", "007", "037", "038"];
  const ctx = makeCtx({ activeDeck, collection: Object.fromEntries(activeDeck.map((id) => [id + "|normal", 1])) });
  ctx.mods.growthExpBonusByCardId = { "007": 1 };
  ctx.bookState.cardExp = { "001": 24, "022": 48, "007": 36, "037": 18, "038": 24 };
  ctx.bookState.widgets = { "037": { cardId: "037", progress: 19 }, "038": { cardId: "038", hatched: true } };
  startJourneyStoryEvent(ctx.bookState, { nature: "fortune", eventId: "golden_codex_rubbing", ctx });
  const { outcome } = resolveJourneyEventChoice(ctx.bookState, { choiceId: "read_pages" }, ctx);
  assert.deepEqual(ctx.bookState.cardExp, { "001": 24, "022": 54, "007": 43, "037": 18, "038": 30 });
  assert.equal(ctx.bookState.widgets["037"].progress, 19);
  assert.match(outcome.highlights.find(it => it.kind === "exp")!.label, /3 张/);
});

test("journey dust preserves warmed fractions and hatches every eligible egg exactly once", () => {
  const eggs = [...MASTER_EGG_SET];
  const ctx = makeCtx({ collection: Object.fromEntries(eggs.map((id) => [id + "|normal", 1])), activeDeck: eggs });
  ctx.bookState.cardExp = {};
  ctx.bookState.widgets = Object.fromEntries(eggs.map((cardId, index) => [cardId, {
    cardId, progress: index === 0 ? 2.75 : 23, cooldownUntil: ctx.now + 1000,
  }]));
  const boost = () => {
    startJourneyStoryEvent(ctx.bookState, { nature: "fortune", eventId: "phoenix_moth_dust", ctx });
    return resolveJourneyEventChoice(ctx.bookState, { choiceId: "dust_eggs_spring" }, ctx);
  };
  boost();
  assert.equal(ctx.bookState.widgets[eggs[0]].progress, 16.75);
  for (const id of eggs.slice(1)) {
    assert.equal(ctx.bookState.widgets[id].hatched, true, id);
    assert.equal(ctx.bookState.widgets[id].cooldownUntil, 0, id);
    assert.equal(ctx.bookState.cardExp[id], 24, id);
  }
  boost();
  assert.equal(ctx.bookState.widgets[eggs[0]].hatched, true);
  assert.ok(eggs.every(id => ctx.bookState.cardExp![id] === 24));
  const { outcome } = boost();
  assert.ok(outcome.highlights.some(h => h.cardId === "004"));
  assert.ok(eggs.every(id => ctx.bookState.cardExp![id] === 24));
});

test("all 25 dynamic journey story events and 11 journey main story milestones reuse valid existing card artwork", () => {
  assert.equal(JOURNEY_STORY_EVENT_IDS.length, 25);

  for (const evId of JOURNEY_STORY_EVENT_IDS) {
    const ctx = makeCtx();
    const state = startJourneyStoryEvent(ctx.bookState, { nature: "fortune", eventId: evId, ctx });
    const view = buildJourneyEventView(state, ctx);
    assert.ok(view, `Event ${evId} should render a view`);
    assert.ok(CARD_CATALOG_BY_ID.has(view.cardId), `Event ${evId} cardId ${view.cardId} must exist in catalog`);
    assert.ok(
      fs.existsSync(path.join(ART_DIR, `${view.cardId}-normal.webp`)),
      `Event ${evId} art ${view.cardId}-normal.webp must exist on disk`,
    );
    assert.ok(view.choices.length >= 2, `Event ${evId} must offer at least 2 choices`);
    assert.ok(view.choices.some((c) => c.enabled), `Event ${evId} must have at least 1 enabled choice`);
  }

  for (const story of MAIN_STORY_EVENTS.filter((s) => !s.autoTriggeredOnMap)) {
    const ctx = makeCtx();
    const state = startJourneyStoryEvent(ctx.bookState, {
      nature: "story",
      storyId: story.id,
      storyCoreReward: { coinsDelta: 25, freePacks: {}, rewardText: story.rewardText },
      ctx,
    });
    const view = buildJourneyEventView(state, ctx);
    assert.ok(view && CARD_CATALOG_BY_ID.has(view.cardId), `Main story ${story.id} must have valid card art`);
    assert.ok(fs.existsSync(path.join(ART_DIR, `${view.cardId}-normal.webp`)));
    assert.equal(view.choices.length, story.id === "story_soufrabi_dodgeball" ? 4 : 3);
  }
});

test("010 passes its live level-scaled rare-story weight into dynamic selection", () => {
  const low = makeCtx({
    activeDeck: ["010", "022", "046", "011"],
    mods: { rareStoryWeightMult: 1.8 },
    random: () => 0.0474,
  });
  low.bookState.deck = [...low.activeDeck];
  const lowState = startJourneyStoryEvent(low.bookState, { nature: "fortune", ctx: low });

  const max = makeCtx({
    activeDeck: ["010", "022", "046", "011"],
    mods: { rareStoryWeightMult: 3.3 },
    random: () => 0.0474,
  });
  max.bookState.deck = [...max.activeDeck];
  const maxState = startJourneyStoryEvent(max.bookState, { nature: "fortune", ctx: max });

  assert.equal(lowState.id, "hollow_echo");
  assert.equal(maxState.id, "crazy_doctor_clinic");
});

test("crazy_doctor_clinic supports A->S->SS affix upgrade and 2-step pick-1-of-2 affix reforge", () => {
  // 1. Safe overclock with 084 Paladin upgrades 046 haste S -> SS!
  const ctx = makeCtx({ activeDeck: ["022", "046", "084"] });
  ctx.bookState.deck = ["022", "046", "084"];
  startJourneyStoryEvent(ctx.bookState, { nature: "fortune", eventId: "crazy_doctor_clinic", ctx });
  const res = resolveJourneyEventChoice(ctx.bookState, { choiceId: "overclock_safe", targetCardId: "046" }, ctx);
  assert.equal(res.ended, true);
  assert.equal(res.outcome.affixChanges.length, 1);
  assert.equal(res.outcome.affixChanges[0].action, "upgraded");
  assert.equal(res.outcome.affixChanges[0].affix.rank, "SS");
  assert.equal(ctx.bookState.v5Affixes?.["046"]?.unlocked.find((a) => a.id === "haste")?.rank, "SS");

  // 2. Pick-2 reforge spans 2 steps and engraves the chosen candidate affix
  const ctx2 = makeCtx({ random: () => 0.25 });
  startJourneyStoryEvent(ctx2.bookState, { nature: "fortune", eventId: "crazy_doctor_clinic", ctx: ctx2 });
  const step1 = resolveJourneyEventChoice(ctx2.bookState, { choiceId: "reforge_pick2", targetCardId: "011" }, ctx2);
  assert.equal(step1.ended, false);
  assert.ok(step1.event && step1.event.choices.length === 3);
  assert.equal(step1.outcome.delta.coins, -20);
  const step2 = resolveJourneyEventChoice(ctx2.bookState, { choiceId: "pick_affix_0" }, ctx2);
  assert.equal(step2.ended, true);
  assert.equal(step2.outcome.affixChanges.length, 1);
  assert.ok((ctx2.bookState.v5Affixes?.["011"]?.unlocked.length || 0) >= 1);
});

test("angel_grace awakens standard Full-Art (never stereo_art), disables event parallax, and enforces cooldown", () => {
  const ctx = makeCtx();
  startJourneyStoryEvent(ctx.bookState, { nature: "fortune", eventId: "angel_grace", ctx });
  const view1 = buildJourneyEventView(ctx.bookState.adventure!.event as never, ctx)!;
  assert.equal(view1.useParallax, false, "events use crisp 4:3 card art without parallax");
  assert.ok(view1.choices.some((c) => c.id === "awaken_alt"));

  const res = resolveJourneyEventChoice(ctx.bookState, { choiceId: "awaken_alt", targetCardId: "022" }, ctx);
  assert.equal(res.ended, true);
  assert.ok(res.outcome.delta.cards.some((c) => c.id === "022" && c.variant === "alt"));
  assert.ok(ctx.bookState.catalogAltUnlocked?.includes("022"));
  assert.equal((ctx.bookState as { catalogStereoUnlocked?: string[] }).catalogStereoUnlocked, undefined);

  // Immediately re-triggering angel_grace hides awaken_alt while on cooldown (still offers SS blessing!)
  startJourneyStoryEvent(ctx.bookState, { nature: "fortune", eventId: "angel_grace", ctx });
  const view2 = buildJourneyEventView(ctx.bookState.adventure!.event as never, ctx)!;
  assert.equal(view2.choices.some((c) => c.id === "awaken_alt"), false);
  assert.ok(view2.choices.some((c) => c.id === "ss_blessing"));
});

test("Dorias shows the real cost of a first roll and keeps the free Paladin option distinct", () => {
  const start = (activeDeck: string[], coins: number) => {
    const ctx = makeCtx({ activeDeck, coins, random: () => 0.99 });
    const state = startJourneyStoryEvent(ctx.bookState, { nature: "fortune", eventId: "dorias_triple_dice", ctx });
    const view = buildJourneyEventView(state, ctx)!;
    assert.equal(view.title, "多利亚斯");
    return { ctx, view };
  };
  const regular = start(["022"], 15);
  const first = regular.view.choices.find((choice) => choice.id === "roll_1")!;
  assert.deepEqual(first.costs, [{ kind: "coins", amount: 15 }]);
  assert.equal(first.enabled, true);
  assert.equal(start(["022"], 14).view.choices.find((choice) => choice.id === "roll_1")?.enabled, false);
  const miss = resolveJourneyEventChoice(regular.ctx.bookState, { choiceId: "roll_1" }, regular.ctx);
  assert.equal(miss.outcome.delta.coins, -15);
  assert.equal(miss.ended, true);

  const free = start(["022", "084"], 0);
  const paladin = free.view.choices.find((choice) => choice.id === "paladin_roll1")!;
  assert.deepEqual(paladin.costs, []);
  assert.equal(paladin.enabled, true);
  const next = resolveJourneyEventChoice(free.ctx.bookState, { choiceId: "paladin_roll1" }, free.ctx);
  assert.equal(next.outcome.delta.coins, 0);
  assert.deepEqual(next.event?.choices.map((choice) => choice.label), ["带走金币", "再掷一次"]);
});

test("multi-step Push-Your-Luck dorias_triple_dice escalates cleanly from coins to affix upgrade to SS affix", () => {
  const ctx = makeCtx({ random: () => 0.1 });
  startJourneyStoryEvent(ctx.bookState, { nature: "fortune", eventId: "dorias_triple_dice", ctx });
  const r1 = resolveJourneyEventChoice(ctx.bookState, { choiceId: "roll_1" }, ctx);
  assert.equal(r1.ended, false);
  assert.equal(r1.event?.step, 2);

  const r2 = resolveJourneyEventChoice(ctx.bookState, { choiceId: "roll_2" }, ctx);
  assert.equal(r2.ended, false);
  assert.equal(r2.event?.step, 3);

  const r3 = resolveJourneyEventChoice(ctx.bookState, { choiceId: "roll_3", targetCardId: "022" }, ctx);
  assert.equal(r3.ended, true);
  assert.equal(r3.outcome.won, true);
  assert.equal(r3.outcome.affixChanges[0]?.affix.rank, "SS");
  assert.equal(r3.outcome.delta.coins, 0, "roll_3 yields a pure SS affix without extra stacked coins");
  assert.equal(r3.outcome.delta.packs.length, 0, "roll_3 yields a pure SS affix without extra stacked packs");
});

test("interactive events/trigger + buildAdventureView + event/choose end-to-end persistence and passive settlement", () => {
  const bookState: Record<string, any> = emptyBookState();
  bookState.deck = ["022", "011", "263"];
  bookState.unlockedPacks = ["relic", "spell", "dorias", "pure_slot"];
  bookState.firstSpellPackOpened = true;
  bookState.firstSpellDuelCompleted = true;
  bookState.eventGauge = {
    ...createEmptyEventGauge(),
    current: 100,
    ready: true,
    completedMainStoryIds: MAIN_STORY_EVENTS.map((m) => m.id),
  };
  const collection = { "022|normal": 1, "011|normal": 1, "263|normal": 1 };
  const baseCtx = {
    bookState,
    collection,
    catalog: CARD_CATALOG,
    catalogById: CARD_CATALOG_BY_ID,
    coins: 80,
    luck: 0,
    paidPacksCount: 10,
    now: 1_760_000_000_000,
    random: () => 0.1,
  };

  // Trigger interactive journey event
  const trig: Record<string, any> = applyAdventureAction("events/trigger", { interactive: true, eventId: "phoenix_moth_dust" }, baseCtx);
  assert.ok(trig.response.event, "Interactive trigger returns an illustrated decision event");
  assert.equal(trig.response.event.id, "phoenix_moth_dust");
  assert.equal(bookState.stats.eventsDone, 0, "eventsDone increments on completion, not trigger");

  // Reloading session via buildAdventureView preserves the in-progress journey event!
  const reloaded: Record<string, any> = buildAdventureView(baseCtx);
  assert.equal(reloaded.event?.id, "phoenix_moth_dust");

  // Choose to awaken an affix on 022
  const chosen: Record<string, any> = applyAdventureAction(
    "event/choose",
    { choiceId: "dust_card", targetCardId: "022" },
    baseCtx,
  );
  assert.equal(chosen.response.ended, true);
  assert.equal(chosen.response.event, null);
  assert.equal(bookState.stats.eventsDone, 1);
  assert.ok((bookState.v5Affixes?.["022"]?.unlocked?.length || 0) >= 1, "022 received a new sub-affix");
  assert.equal(chosen.coinDelta, 8, "263 healthy villager passive +8 coins settled cleanly on completion");
});

test("progressive disclosure: step-1 choices hide outcomes/odds/hidden-labels and target hints show current state only", () => {
  for (const evId of JOURNEY_STORY_EVENT_IDS) {
    const ctx = makeCtx({ activeDeck: ["022", "046", "011", "084", "075", "073", "083", "021", "085"] });
    ctx.bookState.deck = [...ctx.activeDeck];
    const state = startJourneyStoryEvent(ctx.bookState, { nature: "fortune", eventId: evId, ctx });
    const view = buildJourneyEventView(state, ctx)!;

    assert.equal(view.resonances.length, 0, `${evId} must not expose top resonance spoiler bar`);
    for (const ch of view.choices) {
      assert.equal(ch.resonanceLabel ?? null, null, `${evId}.${ch.id} must not label hidden/resonance options`);
      if (!ch.disclosedAffix) {
        assert.equal(ch.sublabel ?? null, null, `${evId}.${ch.id} must not spoil outcome in sublabel`);
      }
      assert.equal(ch.chance, null, `${evId}.${ch.id} must not leak probability percentage upfront`);
      for (const cost of ch.costs) {
        assert.ok(!cost.penalty, `${evId}.${ch.id} must not show penalty spoilers in costs`);
      }
      for (const cand of ch.targetCandidates || []) {
        assert.ok(!cand.hint.includes("→"), `${evId}.${ch.id} target candidate hint must not spoil future state: ${cand.hint}`);
      }
    }
  }

  // Hidden spell options disappear when the player doesn't hold the spell, and appear organically when owned
  const noSpellCtx = makeCtx({ collection: { "022|normal": 2, "046|normal": 2, "011|normal": 1 }, activeDeck: ["022", "046", "011"] });
  noSpellCtx.bookState.deck = ["022", "046", "011"];
  const sNoSpell = startJourneyStoryEvent(noSpellCtx.bookState, { nature: "fortune", eventId: "hollow_echo", ctx: noSpellCtx });
  const vNoSpell = buildJourneyEventView(sNoSpell, noSpellCtx)!;
  assert.equal(vNoSpell.choices.some((c) => c.id === "rope_dive"), false, "1009 spell choice stays hidden without spell");

  // Step 2 of pick_affix progressively discloses the 2 scanned affixes
  const scanCtx = makeCtx({ random: () => 0.25 });
  startJourneyStoryEvent(scanCtx.bookState, { nature: "fortune", eventId: "crazy_doctor_clinic", ctx: scanCtx });
  const scanRes = resolveJourneyEventChoice(scanCtx.bookState, { choiceId: "reforge_pick2", targetCardId: "022" }, scanCtx);
  assert.equal(scanRes.ended, false);
  assert.ok(scanRes.event?.choices[0]?.disclosedAffix, "Step 2 pick_affix discloses scanned candidate affix 1");
  assert.ok(scanRes.event?.choices[1]?.disclosedAffix, "Step 2 pick_affix discloses scanned candidate affix 2");

  // golden_codex_rubbing copy_affix discloses the exact known affix and effect upfront
  const copyCtx = makeCtx();
  const copyState = startJourneyStoryEvent(copyCtx.bookState, { nature: "fortune", eventId: "golden_codex_rubbing", ctx: copyCtx });
  const copyView = buildJourneyEventView(copyState, copyCtx)!;
  const copyChoice = copyView.choices.find((c) => c.id === "copy_affix");
  assert.ok(copyChoice?.disclosedAffix, "copy_affix discloses concrete sub-affix descriptor upfront");
  assert.ok(copyChoice?.sublabel && copyChoice.sublabel.length > 0, "copy_affix includes upfront effect explanation");
});

test("every event node strictly caps choices at <= 4 under both maxed resonance decks and bare 0-coin decks", () => {
  const scenarios = [
    {
      name: "maxed_all_resonances_and_spells",
      make: () =>
        makeCtx({
          activeDeck: ["022", "046", "011", "084", "075", "073", "083", "021", "085", "049"],
          coins: 300,
          collection: {
            "022|normal": 5,
            "046|normal": 4,
            "011|normal": 2,
            "032|normal": 1,
            "049|normal": 1,
            "084|normal": 1,
            "073|normal": 1,
            "075|normal": 1,
            "083|normal": 1,
            "021|normal": 1,
            "085|normal": 1,
            "21449|normal": 1,
            "1002|normal": 2,
            "1009|normal": 2,
            "1011|normal": 2,
            "1012|normal": 2,
            "1024|normal": 2,
            "1028|normal": 2,
            "1031|normal": 2,
            "1034|normal": 2,
          },
          mods: { hasAlexandrite: true, hasDarkJade: true, hasTrueSword: true, immuneEventNegative: true },
        }),
    },
    {
      name: "bare_zero_coin_zero_spell",
      make: () =>
        makeCtx({
          activeDeck: ["022"],
          coins: 0,
          collection: { "022|normal": 1 },
          mods: {},
        }),
    },
  ];

  for (const sc of scenarios) {
    for (const evId of JOURNEY_STORY_EVENT_IDS) {
      const ctx = sc.make();
      ctx.bookState.deck = [...ctx.activeDeck];
      const state = startJourneyStoryEvent(ctx.bookState, { nature: "fortune", eventId: evId, ctx });
      const view = buildJourneyEventView(state, ctx)!;
      assert.ok(
        view.choices.length >= 2 && view.choices.length <= MAX_JOURNEY_CHOICES,
        `${sc.name}/${evId} must have 2-${MAX_JOURNEY_CHOICES} choices, got ${view.choices.length}`,
      );
      assert.ok(
        view.choices.some((c) => c.enabled),
        `${sc.name}/${evId} must keep at least 1 enabled choice`,
      );
    }
    for (const story of MAIN_STORY_EVENTS.filter((s) => !s.autoTriggeredOnMap)) {
      const ctx = sc.make();
      ctx.bookState.deck = [...ctx.activeDeck];
      const state = startJourneyStoryEvent(ctx.bookState, {
        nature: "story",
        storyId: story.id,
        storyCoreReward: { coinsDelta: 25, freePacks: {}, rewardText: story.rewardText },
        ctx,
      });
      const view = buildJourneyEventView(state, ctx)!;
      assert.ok(view.choices.length >= 2 && view.choices.length <= MAX_JOURNEY_CHOICES, `${sc.name}/${story.id} must have 2-${MAX_JOURNEY_CHOICES} choices`);
    }
  }
});

test("single-effect clarity: every dynamic event branch yields at most 1 distinct reward effect (except bomber handshake twist)", () => {
  for (const evId of JOURNEY_STORY_EVENT_IDS) {
    for (const rich of [false, true]) {
      const probeCtx = makeCtx(
        rich
          ? {
              activeDeck: ["022", "046", "011", "084", "075", "073", "083", "049"],
              coins: 300,
              mods: { hasAlexandrite: true, hasDarkJade: true, hasTrueSword: true },
            }
          : { activeDeck: ["022", "046"], coins: 200, mods: {} },
      );
      probeCtx.bookState.deck = [...probeCtx.activeDeck];
      const probeState = startJourneyStoryEvent(probeCtx.bookState, { nature: "fortune", eventId: evId, ctx: probeCtx });
      const probeView = buildJourneyEventView(probeState, probeCtx)!;

      for (const ch of probeView.choices) {
        if (!ch.enabled || ch.startsBattle) continue;
        // Bomber greedy handshake intentionally pairs 1 S-affix gain with the countdown bomb plot twist
        if (evId === "bomber_handshake" && ch.id === "greedy_shake") continue;
        for (const randVal of [0.1, 0.95]) {
          const ctx = makeCtx(
            rich
              ? {
                  activeDeck: ["022", "046", "011", "084", "075", "073", "083", "049"],
                  coins: 300,
                  random: () => randVal,
                  mods: { hasAlexandrite: true, hasDarkJade: true, hasTrueSword: true },
                }
              : { activeDeck: ["022", "046"], coins: 200, random: () => randVal, mods: {} },
          );
          ctx.bookState.deck = [...ctx.activeDeck];
          startJourneyStoryEvent(ctx.bookState, { nature: "fortune", eventId: evId, ctx });
          const targetId = ch.targetCandidates?.[0]?.cardId ?? null;
          const res = resolveJourneyEventChoice(ctx.bookState, { choiceId: ch.id, targetCardId: targetId }, ctx);
          const d = res.outcome.delta;
          const nonAffixHighlights = d.highlights.filter((h) => h.kind !== "affix");
          const altIds = new Set(nonAffixHighlights.filter((h) => h.kind === "altArt").map((h) => String(h.cardId)));
          const extraCards = d.cards.filter((c) => !(c.variant === "alt" && altIds.has(String(c.id))));
          const rewardKinds = [
            d.coins > 0 ? "coins" : null,
            d.affixChanges.length > 0 ? "affix" : null,
            d.packs.length > 0 ? "pack" : null,
            extraCards.length > 0 ? "card" : null,
            ...nonAffixHighlights.map((h) => `hi:${h.kind}`),
          ].filter(Boolean);
          assert.ok(
            rewardKinds.length <= 1,
            `${evId}.${ch.id} (rich=${rich}, r=${randVal}) stacked multiple rewards: ${rewardKinds.join(", ")}`,
          );
        }
      }
    }
  }
});

test("Hunter x Hunter canon Easter eggs reward manga/anime insight while keeping newcomer choices fair", () => {
  // 1. Bubble Horse (#585): White bubbles -> Zetsu succeeds; Red bubbles -> Ten succeeds
  const bhWhite = makeCtx({ random: () => 0.2 }); // seed = 200000 (even -> White)
  startJourneyStoryEvent(bhWhite.bookState, { nature: "fortune", eventId: "bubble_horse_meadow", ctx: bhWhite });
  const rWhite = resolveJourneyEventChoice(bhWhite.bookState, { choiceId: "zetsu_pass", targetCardId: "022" }, bhWhite);
  assert.equal(rWhite.outcome.won, true);
  assert.ok(rWhite.outcome.affixChanges[0]?.affix.rank === "S" || rWhite.outcome.affixChanges[0]?.affix.rank === "SS");

  const bhRed = makeCtx({ random: () => 0.123457 }); // seed = 123457 (odd -> Red)
  startJourneyStoryEvent(bhRed.bookState, { nature: "fortune", eventId: "bubble_horse_meadow", ctx: bhRed });
  const rRed = resolveJourneyEventChoice(bhRed.bookState, { choiceId: "ten_charge", targetCardId: "022" }, bhRed);
  assert.equal(rRed.outcome.won, true);
  assert.ok(rRed.outcome.affixChanges.length === 1);

  // 2. Radio Rat (#711): Gyo & shout at bushes faints the mouse and upgrades an affix
  const rrCtx = makeCtx();
  startJourneyStoryEvent(rrCtx.bookState, { nature: "fortune", eventId: "radio_rat_armor", ctx: rrCtx });
  const rRat = resolveJourneyEventChoice(rrCtx.bookState, { choiceId: "gyo_shout", targetCardId: "046" }, rrCtx);
  assert.equal(rRat.outcome.won, true);
  assert.equal(rRat.outcome.affixChanges[0]?.affix.rank, "SS");

  // 3. Soufrabi Lighthouse (#002): 1039 Accompany rallies 15 players for a guaranteed SS affix!
  const sfCtx = makeCtx({ collection: { "022|normal": 1, "1039|normal": 1 } });
  startJourneyStoryEvent(sfCtx.bookState, { nature: "fortune", eventId: "soufrabi_lighthouse_dodgeball", ctx: sfCtx });
  const rSf = resolveJourneyEventChoice(sfCtx.bookState, { choiceId: "accompany_catch", targetCardId: "022" }, sfCtx);
  assert.equal(rSf.outcome.won, true);
  assert.equal(rSf.outcome.affixChanges[0]?.affix.rank, "SS");

  // 4. Bisky + 081 Blue Planet unlocks jewel-hunter canon upgrade
  const biskyCtx = makeCtx({ collection: { "022|normal": 1, "046|normal": 1, "081|normal": 1 } });
  startJourneyStoryEvent(biskyCtx.bookState, { nature: "fortune", eventId: "bisky_master_camp", ctx: biskyCtx });
  const rBisky = resolveJourneyEventChoice(biskyCtx.bookState, { choiceId: "show_blue_planet", targetCardId: "046" }, biskyCtx);
  assert.equal(rBisky.outcome.won, true);
  assert.equal(rBisky.outcome.affixChanges[0]?.affix.rank, "SS");

  // 5. Sick Village Charity (#163) grants 075 Wild Luck Alexandrite when not yet owned!
  const svCtx = makeCtx({ collection: { "022|normal": 1 }, coins: 60 });
  startJourneyStoryEvent(svCtx.bookState, { nature: "fortune", eventId: "sick_village_charity", ctx: svCtx });
  const rSv = resolveJourneyEventChoice(svCtx.bookState, { choiceId: "donate_coins" }, svCtx);
  assert.equal(rSv.outcome.won, true);
  assert.ok(rSv.outcome.delta.cards.some((c) => c.id === "075"));
});

test("sick village can be cured with one 065 charge and leaves the useful 263 villager card", () => {
  const ctx = makeCtx({
    collection: { "022|normal": 1, "163|normal": 1, "065|normal": 1 },
    activeDeck: ["022"],
    coins: 0,
  });
  ctx.bookState.deck = ["022"];
  ctx.bookState.consumables = { "065": { remaining: 1, max: 3 } };

  const state = startJourneyStoryEvent(ctx.bookState, { nature: "fortune", eventId: "sick_village_charity", ctx });
  const view = buildJourneyEventView(state, ctx)!;
  assert.equal(view.choices[0].id, "miracle_cure");
  assert.match(view.choices[0].label, /065 魔女的回春药/);

  const resolved = resolveJourneyEventChoice(ctx.bookState, { choiceId: "miracle_cure" }, ctx);
  assert.equal(resolved.ended, true);
  assert.equal(ctx.bookState.villagerHealed, true);
  assert.equal(ctx.bookState.consumables?.["065"]?.remaining, 0);
  assert.ok(resolved.outcome.delta.cards.some((card) => card.id === "263"));
  assert.equal(resolved.outcome.delta.coins, 25);
});

test("the Soufrabi volleyball court has a passerby choice with a concrete basic-card or common-spell find", () => {
  const ctx = makeCtx({
    collection: { "022|normal": 1 },
    activeDeck: ["022"],
    coins: 0,
    random: () => 0,
  });
  ctx.bookState.deck = ["022"];
  const state = startJourneyStoryEvent(ctx.bookState, {
    nature: "fortune",
    eventId: "soufrabi_lighthouse_dodgeball",
    ctx,
  });
  const view = buildJourneyEventView(state, ctx)!;
  const oldChoice = view.choices.find((item) => item.id === "ask_emission");
  assert.ok(oldChoice?.enabled, "the original ask_emission option remains available");
  assert.ok(view.choices.some((item) => item.id === "ask_court_bystander"));

  const resolved = resolveJourneyEventChoice(ctx.bookState, { choiceId: "ask_court_bystander" }, ctx);
  assert.equal(resolved.ended, true);
  assert.equal(resolved.outcome.delta.cards.length, 1);
  const rewardId = resolved.outcome.delta.cards[0].id;
  const rewardCard = CARD_CATALOG_BY_ID.get(rewardId);
  assert.ok(rewardCard);
  assert.ok(
    ["A", "B", "C"].includes(String(rewardCard?.rank || "")) || ["1002", "1003", "1004"].includes(rewardId),
    `unexpected court reward ${rewardId}`,
  );
});

test("a bomber victim can be helped without changing the existing arena-trigger branches", () => {
  const ctx = makeCtx({
    collection: { "022|normal": 1 },
    activeDeck: ["022"],
    coins: 0,
    random: () => 0,
  });
  ctx.bookState.deck = ["022"];
  const state = startJourneyStoryEvent(ctx.bookState, { nature: "negative", eventId: "bomber_handshake", ctx });
  const view = buildJourneyEventView(state, ctx)!;
  assert.ok(view.choices.some((item) => item.id === "help_bomber_victim"));

  const resolved = resolveJourneyEventChoice(ctx.bookState, { choiceId: "help_bomber_victim" }, ctx);
  assert.equal(resolved.ended, true);
  assert.match(resolved.outcome.text, /受害旅人/);
  assert.equal(resolved.outcome.delta.cards.length, 1);
  assert.equal(resolved.outcome.unlockedSiteId, null, "helping a victim stays on the existing non-arena branch");
});

test("two spare cards can establish a repeatable 065 medicine source for the sick village", () => {
  const ctx = makeCtx({
    collection: { "022|normal": 3 },
    activeDeck: ["022"],
    coins: 0,
  });
  ctx.bookState.deck = ["022"];
  const state = startJourneyStoryEvent(ctx.bookState, {
    nature: "fortune",
    eventId: "sick_village_charity",
    ctx,
  });
  const view = buildJourneyEventView(state, ctx)!;
  const choice = view.choices.find((item) => item.id === "donate_dups");
  assert.ok(choice?.enabled);

  const resolved = resolveJourneyEventChoice(ctx.bookState, { choiceId: "donate_dups" }, ctx);
  assert.equal(resolved.ended, true);
  assert.equal(ctx.bookState.villagerHealed, undefined);
  assert.ok(resolved.outcome.delta.cards.some((card) => card.id === "065"));
  assert.equal(ctx.bookState.consumables?.["065"]?.remaining, ctx.bookState.consumables?.["065"]?.max);
  assert.equal(resolved.outcome.delta.collection.filter((entry) => entry.delta < 0).reduce((sum, entry) => sum + Math.abs(entry.delta), 0), 2);
});

test("mid-game Antokiba trade pity issues the existing bounty and Bomber invitations", () => {
  const ctx = makeCtx({
    activeDeck: ["022"],
    random: () => 0.999,
  });
  ctx.facts = { uniqueOwned: 36, eventsDone: 12, paidPacksCount: 20 };
  ctx.bookState.stats = { eventsDone: 12 };
  ctx.bookState.unlockedPacks = ["relic", "pure_slot"];
  ctx.bookState.islandMap = {
    ...createEmptyIslandMapState(),
    unlocked: true,
    unlockedSites: ["masadora_shop", "antokiba_rps", "nen_arena"],
  };

  const state = startJourneyStoryEvent(ctx.bookState, { nature: "fortune", ctx });
  assert.equal(state.id, "antokiba_trade_invite");
  const resolved = resolveJourneyEventChoice(ctx.bookState, { choiceId: "register_trade_vip" }, ctx);
  assert.equal(resolved.outcome.unlockedSiteId, "antokiba_trade");
  const invitations = duelInvitations(ctx.bookState);
  assert.deepEqual(
    invitations.map((entry) => entry.npcId),
    [ANTOKIBA_BOUNTY_BATTLE_SPECS.magnet.npcId, ANTOKIBA_BOUNTY_BATTLE_SPECS.clash.npcId],
  );
  const arenaState = (ctx.bookState as JourneyBookStateLike & {
    nenArena?: { duels?: Array<{ id: string; mode?: string | null }> };
  }).nenArena;
  assert.deepEqual(
    arenaState?.duels?.map((entry: { id: string; mode?: string | null }) => ({ id: entry.id, mode: entry.mode })),
    [
      { id: "bounty", mode: "magnet" },
      { id: "genthru", mode: "clash" },
    ],
  );
});

test("all journey events and main story chapters disable event parallax (useParallax === false)", () => {
  for (const evId of JOURNEY_STORY_EVENT_IDS) {
    const ctx = makeCtx();
    const state = startJourneyStoryEvent(ctx.bookState, { nature: "fortune", eventId: evId, ctx });
    const view = buildJourneyEventView(state, ctx)!;
    assert.equal(state.useParallax, false, `${evId} state must not use parallax`);
    assert.equal(view.useParallax, false, `${evId} view must not use parallax`);
  }
  for (const story of MAIN_STORY_EVENTS.filter((s) => !s.autoTriggeredOnMap)) {
    const ctx = makeCtx();
    const state = startJourneyStoryEvent(ctx.bookState, {
      nature: "story",
      storyId: story.id,
      storyCoreReward: { coinsDelta: 25, freePacks: {}, rewardText: story.rewardText },
      ctx,
    });
    const view = buildJourneyEventView(state, ctx)!;
    assert.equal(state.useParallax, false, `${story.id} state must not use parallax`);
    assert.equal(view.useParallax, false, `${story.id} view must not use parallax`);
  }
});

test("antokiba_rps_invite and every rare journey event unlock the Island Map & matching minigame site", () => {
  for (const choiceId of ["sign_up_janken", "read_island_gazette", "sparring_warmup"]) {
    const ctx = makeCtx();
    startJourneyStoryEvent(ctx.bookState, { nature: "fortune", eventId: "antokiba_rps_invite", ctx });
    const res = resolveJourneyEventChoice(
      ctx.bookState,
      { choiceId, targetCardId: choiceId === "sparring_warmup" ? "022" : null },
      ctx,
    );
    assert.equal(res.ended, true);
    assert.equal(res.outcome.unlocksMap, true, `${choiceId} marks unlocksMap`);
    assert.equal(res.outcome.unlockedSiteId, "antokiba_rps");
    assert.equal(ctx.bookState.islandMap?.unlocked, true, `${choiceId} permanently unlocks islandMap`);
    assert.ok(ctx.bookState.islandMap?.unlockedSites.includes("antokiba_rps"));
  }

  // Every rare journey event maps 1:1 to a playable Map minigame site (Limeiro Quiz is auto-triggered at 99/100 instead!)
  const rareCases: Array<{ eventId: string; choiceId: string; siteId: string }> = [
    { eventId: "antokiba_rps_invite", choiceId: "sign_up_janken", siteId: "antokiba_rps" },
    { eventId: "soufrabi_lighthouse_dodgeball", choiceId: "dodge_ball", siteId: "soufrabi_dodgeball" },
    { eventId: "dorias_triple_dice", choiceId: "walk_away", siteId: "dorias_casino" },
  ];
  for (const rc of rareCases) {
    const ctx = makeCtx();
    startJourneyStoryEvent(ctx.bookState, { nature: "fortune", eventId: rc.eventId, ctx });
    const view = buildJourneyEventView(ctx.bookState.adventure!.event as never, ctx)!;
    assert.equal(view.tier, "rare", `${rc.eventId} must be rare tier`);
    const choice = view.choices.find((c) => c.id === rc.choiceId) || view.choices.find((c) => c.enabled && !c.continues)!;
    const res = resolveJourneyEventChoice(ctx.bookState, { choiceId: choice.id }, ctx);
    assert.equal(res.ended, true);
    assert.equal(res.outcome.unlocksMap, true);
    assert.equal(res.outcome.unlockedSiteId, rc.siteId);
    assert.ok(ctx.bookState.islandMap?.unlockedSites.includes(rc.siteId), `${rc.eventId} unlocks ${rc.siteId}`);
  }

  // Interactive main-story chapters for Antokiba RPS & Soufrabi Dodgeball render their bespoke story & unlock the Map!
  for (const sc of [
    { storyId: "story_antokiba_rps", choiceId: "sign_up_janken", siteId: "antokiba_rps" },
    { storyId: "story_soufrabi_dodgeball", choiceId: "dodge_ball", siteId: "soufrabi_dodgeball" },
  ]) {
    const ctx = makeCtx();
    startJourneyStoryEvent(ctx.bookState, { nature: "story", storyId: sc.storyId, ctx });
    const view = buildJourneyEventView(ctx.bookState.adventure!.event as never, ctx)!;
    assert.equal(view.tier, "story", `${sc.storyId} renders as Main Story tier`);
    assert.ok(view.choices.some((c) => c.id === sc.choiceId), `${sc.storyId} uses its bespoke choices`);
    const res = resolveJourneyEventChoice(ctx.bookState, { choiceId: sc.choiceId }, ctx);
    assert.equal(res.ended, true);
    assert.equal(res.outcome.unlocksMap, true);
    assert.equal(res.outcome.unlockedSiteId, sc.siteId);
    assert.ok(ctx.bookState.islandMap?.unlockedSites.includes(sc.siteId));
  }
});

test("consumed map unlock events are excluded from forced/random matching and stale queued states", () => {
  const consumedSites = ["masadora_shop", "antokiba_rps", "soufrabi_dodgeball", "dorias_casino", "limeiro_quiz", "antokiba_trade"];
  const base = makeCtx();
  const ctx = makeCtx({
    bookState: {
      ...base.bookState,
      islandMap: { ...createEmptyIslandMapState(), unlocked: true, unlockedSites: consumedSites },
    },
  });

  // Explicit event IDs must not bypass the one-time map-event gate.
  const forcedDice = startJourneyStoryEvent(ctx.bookState, {
    nature: "fortune",
    eventId: "dorias_triple_dice",
    ctx,
  });
  assert.equal(RARE_MAP_EVENT_IDS.has(forcedDice.id), false);

  const forcedQuiz = startJourneyStoryEvent(ctx.bookState, {
    nature: "fortune",
    eventId: "ruler_banquet",
    ctx,
  });
  assert.equal(RARE_MAP_EVENT_IDS.has(forcedQuiz.id), false);

  // Random matching must apply the same filter even when anti-repeat falls
  // back to the full pool.
  for (let i = 0; i < 12; i += 1) {
    const state = startJourneyStoryEvent(ctx.bookState, {
      nature: "fortune",
      ctx: { ...ctx, random: () => 0.999 },
    });
    assert.equal(RARE_MAP_EVENT_IDS.has(state.id), false, `consumed ${state.id} must not be selected`);
  }

  // An old queued event is recognized as consumed without rendering it.
  const staleState = {
    engine: "journey" as const,
    id: "dorias_triple_dice",
    node: "roll1",
    step: 1,
    steps: 3,
    nature: "fortune" as const,
    tier: "rare" as const,
    mood: "casino" as const,
    cardId: "025",
    useParallax: false,
    featuredCardId: null,
    flags: [],
    startedAt: ctx.now,
    seed: 1,
  };
  ctx.bookState.adventure!.event = staleState;
  assert.equal(isConsumedMapJourneyEvent(staleState, ctx.bookState), true);
  assert.equal(buildJourneyEventView(staleState, ctx), null);
  assert.equal(ctx.bookState.adventure!.event, staleState, "view construction stays pure");
});

test("rare pity never selects locked or story-only map events when both legends were recent", () => {
  const ctx = makeCtx({ random: () => 0.999 });
  ctx.bookState.stats = { eventsDone: 1 };
  ctx.bookState.adventure!.journeySinceRare = 5;
  ctx.bookState.adventure!.recentJourneyIds = ["golden_codex_rubbing", "angel_grace"];
  const event = startJourneyStoryEvent(ctx.bookState, { nature: "fortune", ctx });
  assert.equal(RARE_MAP_EVENT_IDS.has(event.id), false);
});

test("bomber_handshake option 2 records a peaceful Sub invitation; explicit arena/accept starts the stunned battle without deadlock", () => {
  const now = 1_760_000_000_000;
  const col = {
    "022|normal": 1,
    "046|normal": 1,
    "1015|normal": 2,
    "1021|normal": 2,
    "1039|normal": 2,
  };
  const bookState: Record<string, any> = prepareBookState(emptyBookState(), {
    collection: col,
    catalog: CARD_CATALOG,
    catalogById: CARD_CATALOG_BY_ID,
    now,
  } as Record<string, any>).bookState;
  bookState.firstSpellPackOpened = true;
  bookState.firstSpellDuelCompleted = true;
  bookState.deck = ["022"];
  bookState.eventGauge = {
    ...bookState.eventGauge,
    current: 100,
    ready: true,
    completedMainStoryIds: MAIN_STORY_EVENTS.map((m) => m.id),
  };
  bookState.islandMap = {
    ...createEmptyIslandMapState(),
    unlocked: true,
    unlockedSites: ["masadora_shop", "nen_arena"],
  };

  // Start bomber_handshake directly via events/trigger
  const trig: Record<string, any> = applyAdventureAction(
    "events/trigger",
    { interactive: true, eventId: "bomber_handshake" },
    {
      bookState,
      collection: col,
      catalog: CARD_CATALOG,
      catalogById: CARD_CATALOG_BY_ID,
      coins: 100,
      luck: 0,
      now,
      random: () => 0.3,
    },
  );
  assert.equal(trig.response.event?.id, "bomber_handshake");
  assert.ok(trig.response.event?.choices.some((c: { id: string }) => c.id === "counter_duel"));

  // Choosing option 2 is story-only: it records the invitation but must not
  // force the player into a live fight.
  const chosen: Record<string, any> = applyAdventureAction(
    "event/choose",
    { choiceId: "counter_duel" },
    {
      bookState,
      collection: col,
      catalog: CARD_CATALOG,
      catalogById: CARD_CATALOG_BY_ID,
      coins: 100,
      luck: 0,
      now,
      random: () => 0.3,
    },
  );
  assert.equal(chosen.response.ended, true);
  assert.equal(chosen.response.event, null);
  assert.equal(bookState.adventure?.event, null);
  assert.equal(chosen.response.battle, null);
  assert.equal(bookState.adventure?.battle, null);
  assert.ok(bookState.nenArena?.profile?.known?.includes("sub"));
  assert.ok(bookState.nenArena?.duels?.some((duel: { id: string }) => duel.id === "sub"));

  // Only the explicit arena route consumes the invitation and starts combat.
  const accepted: Record<string, any> = applyAdventureAction(
    "arena/accept",
    { npcId: "sub" },
    {
      bookState,
      collection: col,
      catalog: CARD_CATALOG,
      catalogById: CARD_CATALOG_BY_ID,
      coins: 100,
      luck: 0,
      now,
      random: () => 0.3,
    },
  );
  assert.ok(accepted.response.battle, "arena/accept must return a live battle view");
  assert.equal(accepted.response.battle.npcId, "sub");
  assert.equal(accepted.response.battle.npcStatus?.stunned, true);
  assert.deepEqual(bookState.nenArena?.duels, []);

  // Immediately taking a battle action must work cleanly without deadlock
  const act: Record<string, any> = applyAdventureAction(
    "battle/action",
    { kind: "spell", spellId: "1039" },
    {
      bookState,
      collection: col,
      catalog: CARD_CATALOG,
      catalogById: CARD_CATALOG_BY_ID,
      coins: 100,
      luck: 0,
      now: now + 1000,
      random: () => 0.3,
    },
  );
  assert.equal(act.response.ended, true);
  assert.equal(bookState.adventure?.battle, null);
});

test("antokiba_trade_invite unlocks Exchange Shop early at 12 unique cards and permanently retires afterward", () => {
  // Very early game (< 12 unique cards): never eligible
  const earlyCtx = makeCtx({
    random: () => 0.999,
    collection: {
      "022|normal": 1,
      "046|normal": 1,
      "005|normal": 1,
      "010|normal": 1,
      "012|normal": 1,
      "020|normal": 1,
    },
  });
  earlyCtx.bookState.stats = { eventsDone: 2 };
  earlyCtx.bookState.islandMap = { ...createEmptyIslandMapState(), unlocked: true, unlockedSites: ["masadora_shop", "antokiba_rps"] };
  earlyCtx.bookState.unlockedPacks = ["relic", "spell"];
  earlyCtx.bookState.adventure!.journeySinceRare = 6;
  const earlyPicked = startJourneyStoryEvent(earlyCtx.bookState, { nature: "fortune", ctx: earlyCtx });
  assert.notEqual(earlyPicked.id, "antokiba_trade_invite", "below 12 unique cards must not roll antokiba_trade_invite");

  // Early progression (>= 12 unique cards + map unlocked): guaranteed to roll and unlocks antokiba_trade
  const midCtx = makeCtx();
  midCtx.bookState.stats = { eventsDone: 2 };
  midCtx.bookState.unlockedPacks = ["relic", "spell"];
  midCtx.bookState.islandMap = { ...createEmptyIslandMapState(), unlocked: true, unlockedSites: ["masadora_shop", "antokiba_rps"] };
  const started = startJourneyStoryEvent(midCtx.bookState, {
    nature: "fortune",
    ctx: midCtx,
  });
  assert.equal(started.id, "antokiba_trade_invite");
  const resolved = resolveJourneyEventChoice(midCtx.bookState, { choiceId: "register_trade_vip" }, midCtx);
  assert.equal(resolved.ended, true);
  assert.equal(resolved.outcome.unlocksMap, true);
  assert.equal(resolved.outcome.unlockedSiteId, "antokiba_trade");
  assert.ok(midCtx.bookState.islandMap?.unlockedSites?.includes("antokiba_trade"));

  // Once unlocked, antokiba_trade_invite is permanently retired from both forced IDs and random pools
  const retryForced = startJourneyStoryEvent(midCtx.bookState, {
    nature: "fortune",
    eventId: "antokiba_trade_invite",
    ctx: midCtx,
  });
  assert.notEqual(retryForced.id, "antokiba_trade_invite", "consumed trade shop event must never return");

  // At 14+ unique cards (after Trade Shop unlocked), Risk Dice (dorias_triple_dice) arrives early before mid-game #025
  const diceOwned = new Set([...midCtx.owned, "032", "033", "034", "035", "036", "037", "038", "039", "040", "041", "042", "043", "044", "045"]);
  const diceCtx = makeCtx({ owned: diceOwned, bookState: midCtx.bookState });
  const diceStarted = startJourneyStoryEvent(diceCtx.bookState, { nature: "fortune", ctx: diceCtx });
  assert.equal(diceStarted.id, "dorias_triple_dice");
});

test("chapter choices preview the saved reward, then grant it once together with the chosen bonus", () => {
  const story = MAIN_STORY_EVENTS.find((s) => s.id === "story_03_spell_shop")!;
  for (const choiceId of ["story_bonus_affix", "story_bonus_coins", "story_bonus_spell"]) {
    const ctx = makeCtx();
    const state = startJourneyStoryEvent(ctx.bookState, {
      nature: "story", storyId: story.id, ctx,
      storyCoreReward: { coinsDelta: 0, freePacks: { spell: 1 }, unlockedPackId: "spell", rewardText: story.rewardText },
    });
    const saved = JSON.stringify(state);
    const view = buildJourneyEventView(JSON.parse(saved), ctx)!;
    assert.equal(view.storyRewardText, story.rewardText);
    assert.match(view.choices[0].label, /随机副词条/);
    assert.match(view.choices[0].sublabel!, /升阶/);
    assert.match(view.choices[1].label, /45 金币/);
    assert.match(view.choices[2].label, /实战咒语.*快进/);
    assert.equal(JSON.stringify(state), saved);
    const { outcome } = resolveJourneyEventChoice(ctx.bookState, { choiceId, targetCardId: "022" }, ctx);
    assert.ok(outcome.text.startsWith(story.rewardText));
    assert.deepEqual(outcome.delta.freePacks, { spell: 1 });
    assert.equal(outcome.delta.coins, choiceId === "story_bonus_coins" ? 45 : 0);
    assert.deepEqual(outcome.delta.cards.map((c) => c.id), choiceId === "story_bonus_spell" ? ["1002", "1003", "1021"] : []);
    assert.deepEqual(outcome.delta.affixChanges.map((a) => a.cardId), choiceId === "story_bonus_affix" ? ["022"] : []);
    assert.throws(() => resolveJourneyEventChoice(ctx.bookState, { choiceId }, ctx), { code: "NO_EVENT" });
  }
});

test("already-unlocked packs show actual compensation, and a fully maxed card cannot waste a bonus", () => {
  const ctx = makeCtx();
  ctx.bookState.v5Affixes!["022"] = { unlocked: SUB_AFFIX_IDS.map((id) => ({ id, rank: "SS" })), equipped: [] };
  const rewardText = "「咒语包」已解锁 · 旅途赏金 +30 金币";
  const state = startJourneyStoryEvent(ctx.bookState, {
    nature: "story", storyId: "story_03_spell_shop", ctx,
    storyCoreReward: { coinsDelta: 30, freePacks: {}, unlockedPackId: "spell", rewardText },
  });
  const view = buildJourneyEventView(state, ctx)!;
  assert.equal(view.storyRewardText, rewardText);
  assert.ok(!view.choices[0].targetCandidates!.some((c) => c.cardId === "022"));
  assert.throws(() => resolveJourneyEventChoice(ctx.bookState, { choiceId: "story_bonus_affix", targetCardId: "022" }, ctx), { code: "INVALID_TARGET" });
  const { outcome } = resolveJourneyEventChoice(ctx.bookState, { choiceId: "story_bonus_coins" }, ctx);
  assert.equal(outcome.delta.coins, 75);
  assert.deepEqual(outcome.delta.packs, []);
  assert.doesNotMatch(outcome.text, /券|主线里程碑/);
});

test("encounters and special introductions do not acquire a chapter bonus prompt", () => {
  for (const storyId of ["story_bisky_trial", "story_antokiba_rps"]) {
    const ctx = makeCtx();
    const state = startJourneyStoryEvent(ctx.bookState, {
      nature: "story", storyId, ctx,
      storyCoreReward: { coinsDelta: 0, freePacks: {}, rewardText: "地图解锁" },
    });
    assert.equal(buildJourneyEventView(state, ctx)!.storyRewardText, undefined);
  }
});
