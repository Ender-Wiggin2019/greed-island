import assert from "node:assert/strict";
import test from "node:test";
import catalog from "../../data/cards.json" with { type: "json" };
import {
  applyAdventureAction,
  applyCollectionDelta,
  buildAdventureView,
  emptyBookState,
  prepareBookState,
} from "../adventure-actions.js";
import { createEmptyEventGauge, MAIN_STORY_EVENTS } from "../domain/event-engine.ts";
import { GM, canEnterLadder, unlocked } from "../../experiments/nen-arena/progress.js";
import { RIVALS, SEQUENCES } from "../../experiments/nen-arena/roster.js";
import { ENCOUNTERS, realNpc } from "../domain/arena-encounters.js";
import { liveRally } from "../domain/rhythm-battle.js";
import { NPCS } from "../spell-engine.js";
import { bossMedals } from "../../experiments/nen-arena/achievements.js";

const NOW = 1_839_302_398_000;
const MIN = 60_000;
const CATALOG = catalog.map((card) => ({ ...card, id: String(card.id) }));
const CATALOG_BY_ID = new Map(CATALOG.map((card) => [card.id, card]));
const BISKY_STORY = "story_bisky_trial";
const ARENA_SITE = "nen_arena";
const BISKY_CHOICES = new Map([
  ["greet", "礼貌打招呼"],
  ["ambush", "偷偷攻击"],
  ["run", "扭头就跑"],
]);

const OLD_MAIN_STORY_IDS = MAIN_STORY_EVENTS
  .map((story) => story.id)
  .filter((id) => id !== BISKY_STORY);

assert.equal(MAIN_STORY_EVENTS.find((story) => story.id === BISKY_STORY)?.id, BISKY_STORY);

function collectibleCollection(count = 36) {
  const cards = CATALOG
    .filter((card) => card.type === "slot" || card.type === "item")
    .slice(0, count)
    .map((card) => [`${card.id}|normal`, 1]);
  for (const id of ["022", "1015", "1021", "1039"]) cards.push([`${id}|normal`, 1]);
  return Object.fromEntries(cards);
}

function oldMap() {
  return {
    unlocked: true,
    unlockedAt: NOW - 20 * MIN,
    gateVersion: 2,
    unlockedSites: ["masadora_shop", "antokiba_rps"],
    achievements: ["antokiba_rps_champion"],
    rps: {
      championships: 1,
      roundsWon: 8,
      matchesPlayed: 1,
      currentStreak: 1,
      bestStreak: 1,
      activeMatch: null,
    },
    minigames: {},
  };
}

function rawBook({ veteran = false, lockedMap = false, spotlight = false, firstSpell = false } = {}) {
  const completedMainStoryIds = veteran
    ? OLD_MAIN_STORY_IDS
    : ["story_02_wilds_forest", "story_03_spell_shop"];
  const base = emptyBookState();
  return {
    ...base,
    bookVersion: 2,
    rulesVersion: 4,
    tutorial: { step: "done" },
    collection: undefined,
    unlockedPacks: ["relic", "spell", "dorias", "pure_slot", "rare", "slot_trio", "full_art"],
    firstSpellPackOpened: firstSpell,
    firstSpellDuelCompleted: !firstSpell,
    stats: {
      ...base.stats,
      eventsDone: veteran ? 50 : 3,
      widgetActions: 2,
      widgetCoinsTotal: 0,
      packCoinsSpent: 0,
    },
    eventGauge: {
      ...createEmptyEventGauge(),
      current: 100,
      ready: true,
      spotlightActive: spotlight,
      completedMainStoryIds,
    },
    islandMap: lockedMap
      ? { unlocked: false, gateVersion: 2, unlockedSites: [], achievements: [], rps: {}, minigames: {} }
      : oldMap(),
    knownOpponents: [],
    gmUnlocked: [GM.apprentice],
    adventure: {
      ...base.adventure,
      battle: null,
      event: null,
    },
  };
}

function game(options = {}) {
  let now = NOW;
  let coins = 7000;
  let collection = collectibleCollection(options.count);
  const ctx = {
    catalog: CATALOG,
    catalogById: CATALOG_BY_ID,
    collection,
    coins,
    luck: 0,
    paidPacksCount: 30,
    random: options.random ?? (() => 0.3505),
  };
  let book = prepareBookState(JSON.parse(JSON.stringify(rawBook(options))), { ...ctx, now }).bookState;

  function reload() {
    book = prepareBookState(JSON.parse(JSON.stringify(book)), { ...ctx, now }).bookState;
    ctx.collection = collection;
    ctx.coins = coins;
  }

  function request(route, body = {}, advance = 120_000) {
    now += advance;
    reload();
    const result = applyAdventureAction(route, body, { ...ctx, bookState: book, now });
    coins += result.coinDelta;
    collection = applyCollectionDelta(collection, result.collectionDelta);
    ctx.collection = collection;
    ctx.coins = coins;
    return result.response;
  }

  function view() {
    reload();
    return buildAdventureView({ ...ctx, bookState: book, now });
  }

  return {
    request,
    view,
    fill() {
      book.eventGauge.current = book.eventGauge.max;
      book.eventGauge.ready = true;
    },
    get book() {
      return book;
    },
    get coins() {
      return coins;
    },
    get collection() {
      return collection;
    },
  };
}

function discovered(view, siteId) {
  return view.islandMap?.sites?.find((site) => site.id === siteId)?.discovered === true;
}

function chooseAny(view) {
  const choice = view?.event?.choices?.find((item) => item.enabled !== false);
  assert.ok(choice, "the meeting must expose an enabled choice");
  return choice.id;
}

function resolveUntilDone(gameState, initialResponse) {
  let response = initialResponse;
  for (let step = 0; step < 4 && response?.event; step += 1) {
    assert.equal(response.battle, null, "a story-only meeting must not start a battle");
    response = gameState.request("event/choose", { choiceId: chooseAny(response) });
  }
  assert.equal(response?.ended, true, "the meeting should resolve in a bounded number of choices");
  assert.equal(gameState.book.adventure.battle, null);
  return response;
}

function perfectNenV2Rows(rally) {
  const rows = [];
  while (rally.won === null) {
    if (rally.phase === "echo") rally.update(rally.until);
    if (rally.phase === "ready" || rally.phase === "breath") rally.update(rally.until);
    assert.equal(rally.phase, "cue");
    const row = [];
    for (const key of SEQUENCES[rally.move.skill]) {
      const delay = rally.phase === "combo" ? 180 : 460;
      assert.equal(rally.input(key, rally.begin + delay / rally.beatMs), true);
      row.push([key, delay]);
    }
    if (rally.phase === "cue" || rally.phase === "combo") rally.update(rally.until);
    if (rally.phase === "number") rally.answer(null, rally.begin);
    assert.equal(rally.phase, "echo");
    rows.push(row);
  }
  return rows;
}

function configureNenV2Bounty(gameState, { npcId, bountyId }) {
  gameState.book.islandMap.unlockedSites.push("antokiba_trade");
  // Both bounty modes roll three pouch cards with this game's fixed random
  // source. The test deliberately uses empty-hand strikes, so the formal
  // three-exchange win does not depend on a spell or on emptying the pouch.
  gameState.collection["084|normal"] = 1;
  gameState.book.deck = ["084"];
  gameState.book.presets.preset_1.deck = ["084"];

  const accepted = gameState.request("arena/accept", { npcId, bountyId });
  assert.equal(accepted.battle?.npcId, npcId);
  assert.equal(accepted.battle?.fromArena, true);
  assert.equal(accepted.battle?.mode, npcId === "genthru" ? "clash" : "magnet");
  const started = gameState.request("battle/action", {
    kind: "rhythm_start",
    rule: "nen-v2",
    battleId: accepted.battle.id,
    turn: accepted.battle.turn,
  });
  assert.equal(started.battle?.rhythm?.rule, "nen-v2");
  assert.equal(started.battle?.rhythm?.gear, "084");
  return started.battle;
}

function playPerfectNenV2Exchange(gameState) {
  const state = gameState.book.adventure.battle;
  assert.ok(state?.rhythm, "the bounty should remain in a rhythm battle");
  const rally = liveRally(state.npcId, state.rhythm, state.turn);
  const taps = perfectNenV2Rows(rally);
  const scored = gameState.request("battle/action", {
    kind: "rhythm_score",
    battleId: state.id,
    turn: state.turn,
    taps,
  });
  assert.equal(scored.battle?.rhythm?.phase, "attack");
  assert.equal(scored.battle?.rhythm?.score?.passed, true);
  const used = gameState.request("battle/action", {
    kind: "rhythm_use",
    battleId: state.id,
    turn: state.turn,
    choice: "strike",
  });
  return used;
}

function completeNenV2Bounty(gameState, options) {
  configureNenV2Bounty(gameState, options);
  let final = null;
  for (let exchange = 1; exchange <= 3; exchange += 1) {
    final = playPerfectNenV2Exchange(gameState);
    if (exchange < 3) {
      assert.equal(final.ended, false);
      assert.equal(final.battle?.rhythm?.history?.length, exchange);
      assert.equal(final.battle?.turn, exchange + 1);
    }
  }
  assert.equal(final?.ended, true);
  assert.equal(final?.outcome?.result, "win");
  assert.equal(final?.outcome?.rhythm?.history?.length, 3);
  assert.ok(final.outcome.rhythm.history.every((entry) => entry.sid === null && entry.effect === "strike"));
  return final;
}

test("mandatory Bisky trial is the next main milestone, persists while dismissed, and unlocks the Arena only after choice", () => {
  for (const [choiceId, label] of BISKY_CHOICES) {
    const gameState = game({ veteran: false });
    const before = gameState.view();
    assert.equal(before.islandMap.unlocked, true);
    assert.equal(discovered(before, ARENA_SITE), false);
    const coinsBefore = gameState.coins;
    const collectionBefore = JSON.stringify(gameState.collection);
    const pendingUnlocksBefore = [...(gameState.book.pendingUnlocks || [])];

    const opened = gameState.request("events/trigger", { interactive: true });
    assert.equal(opened.battle, null);
    assert.equal(opened.event?.id, BISKY_STORY);
    assert.equal(opened.journey?.storyId, BISKY_STORY);
    assert.equal(opened.event.choices.length, 3);
    assert.equal(opened.event.choices.find((choice) => choice.id === choiceId)?.label, label);
    for (const choice of opened.event.choices) assert.equal(choice.startsBattle, undefined);
    assert.equal(discovered(gameState.view(), ARENA_SITE), false);

    // A second trigger and a JSON reload resume the same event instead of
    // spending another departure or replacing the pending story.
    const pending = JSON.stringify(gameState.book.adventure.event);
    const repeated = gameState.request("events/trigger", { interactive: true });
    assert.equal(repeated.event?.id, BISKY_STORY);
    assert.equal(JSON.stringify(gameState.book.adventure.event), pending);
    const reloaded = gameState.view();
    assert.equal(reloaded.event?.id, BISKY_STORY);
    assert.equal(discovered(reloaded, ARENA_SITE), false);
    assert.equal(gameState.book.gmUnlocked.includes(GM.apprentice), true);
    assert.equal(gameState.coins, coinsBefore);
    assert.equal(JSON.stringify(gameState.collection), collectionBefore);
    assert.deepEqual(gameState.book.pendingUnlocks || [], pendingUnlocksBefore);

    const beforeDone = gameState.book.eventGauge.completedMainStoryIds.filter((id) => id === BISKY_STORY).length;
    const resolved = gameState.request("event/choose", { choiceId });
    assert.equal(resolved.ended, true);
    assert.equal(resolved.battle, null);
    assert.equal(gameState.book.adventure.event, null);
    assert.equal(gameState.book.adventure.battle, null);
    assert.equal(discovered(gameState.view(), ARENA_SITE), true);
    assert.equal(gameState.book.islandMap.unlockedSites.filter((id) => id === ARENA_SITE).length, 1);
    assert.equal(gameState.book.islandMap.unlockedSites.includes("masadora_shop"), true);
    assert.equal(gameState.book.islandMap.unlockedSites.includes("antokiba_rps"), true);
    assert.equal(gameState.book.eventGauge.completedMainStoryIds.filter((id) => id === BISKY_STORY).length, Math.max(1, beforeDone));
    assert.deepEqual(gameState.book.gmUnlocked, [GM.apprentice]);

    // The outcome cannot be paid twice, and the site remains stable after a
    // second full JSON rehydration.
    assert.throws(
      () => gameState.request("event/choose", { choiceId }),
      (error) => error.code === "NO_EVENT",
    );
    const after = gameState.view();
    assert.equal(discovered(after, ARENA_SITE), true);
    assert.deepEqual(gameState.book.gmUnlocked, [GM.apprentice]);
  }
});

test("a veteran profile also receives the intro and Arena starts only through arena/start", () => {
  const gameState = game({ veteran: true });
  const opened = gameState.request("events/trigger", { interactive: true });
  assert.equal(opened.event?.id, BISKY_STORY);
  assert.equal(opened.battle, null);

  resolveUntilDone(gameState, opened);
  assert.equal(discovered(gameState.view(), ARENA_SITE), true);
  assert.equal(gameState.book.adventure.battle, null);

  const started = gameState.request("arena/start", { stageId: "basics" });
  assert.equal(started.match?.stageId, "basics");
  assert.equal(gameState.book.adventure.battle, null);
  assert.equal(gameState.book.nenArena.match.stageId, "basics");
});

test("first-pack spotlight is a peaceful collector meeting; only arena/accept starts its tutorial battle", () => {
  const gameState = game({ spotlight: true, firstSpell: true });
  const spotlightBefore = {
    current: gameState.book.eventGauge.current,
    overflowStored: gameState.book.eventGauge.overflowStored,
    spotlightActive: gameState.book.eventGauge.spotlightActive,
  };
  const intro = gameState.request("events/trigger", { interactive: true });
  assert.equal(intro.event?.id, BISKY_STORY);
  assert.equal(intro.battle, null);
  resolveUntilDone(gameState, intro);
  assert.deepEqual(
    {
      current: gameState.book.eventGauge.current,
      overflowStored: gameState.book.eventGauge.overflowStored,
      spotlightActive: gameState.book.eventGauge.spotlightActive,
    },
    spotlightBefore,
    "the free intro must not consume first-pack spotlight progress",
  );

  const opened = gameState.request("events/trigger", { interactive: true });
  assert.equal(opened.battle, null);
  assert.match(String(opened.event?.title || opened.journey?.title || ""), /集卡客/u);
  assert.ok(opened.event?.choices?.length >= 2);
  for (const choice of opened.event.choices) assert.equal(choice.startsBattle, undefined);

  const repeated = gameState.request("events/trigger", { interactive: true });
  assert.equal(repeated.event?.id, opened.event?.id);
  assert.deepEqual(repeated.event?.choices?.map((choice) => choice.id), opened.event?.choices?.map((choice) => choice.id));

  resolveUntilDone(gameState, opened);
  const afterMeeting = gameState.view();
  assert.ok(afterMeeting.nenArena?.known?.includes("collector"));
  const persistedInvitation = gameState.book.nenArena?.duels?.find((duel) => duel.id === "collector");
  assert.ok(persistedInvitation, "the collector invitation should survive JSON rehydration");
  const invitations = afterMeeting.arenaDuels || gameState.book.adventure.arenaDuels || [];
  const invitation = invitations.find((duel) => duel.npcId === "arrogant_riverbank_collector");
  assert.ok(invitation, "collector invitation should be persisted without auto-starting");
  assert.equal(invitation.tutorial, true);
  assert.equal(gameState.book.adventure.battle, null);

  const accepted = gameState.request("arena/accept", { npcId: "arrogant_riverbank_collector" });
  assert.equal(accepted.battle?.npcId, "arrogant_riverbank_collector");
  assert.equal(accepted.battle?.tutorial, true);
  assert.equal(gameState.book.adventure.battle?.tutorial, true);

  const stateAfterAccept = JSON.stringify(gameState.book.nenArena?.duels || []);
  assert.throws(
    () => gameState.request("arena/accept", { npcId: "arrogant_riverbank_collector" }),
    "an invitation cannot be accepted twice",
  );
  assert.equal(JSON.stringify(gameState.book.nenArena?.duels || []), stateAfterAccept);
});

test("arena/start remains locked before the Bisky map site exists", () => {
  const gameState = game({ lockedMap: true });
  assert.throws(
    () => gameState.request("arena/start", { stageId: "basics" }),
    (error) => error.code === "ARENA_LOCKED",
  );
});

test("12 journey rivals are discovered by story choices and Chrollo is discovered via Accompany after Hisoka + Genthru", () => {
  const journeyEncounters = ENCOUNTERS.filter((e) => !e.viaAccompany);
  assert.equal(journeyEncounters.length, 12);
  assert.ok(!journeyEncounters.some((e) => e.id === "chrollo"));

  for (const reply of ["reply_0", "reply_1"]) {
    const g = game({ veteran: true, firstSpell: true, count: 52, random: () => 0.9999 });
    g.collection["1039|normal"] = 3;
    const before = g.view();
    assert.deepEqual(unlocked(before.nenArena), []);
    assert.equal(canEnterLadder(before.nenArena), false);
    const intro = g.request("events/trigger", { interactive: true });
    resolveUntilDone(g, intro);
    const learned = new Set();
    for (let i = 0; i < journeyEncounters.length; i++) {
      g.fill();
      const next = g.request("events/trigger", { interactive: true, meetingId: "razor" });
      assert.ok(!next.battle && !g.book.adventure.battle);
      const id = next.journey.meetingId;
      assert.ok(id && !learned.has(id), JSON.stringify(next.journey));
      assert.equal(next.event.id, "arena_meet_" + id);
      assert.equal(next.event.portraitId, id);
      assert.ok(!unlocked(g.view().nenArena).some((r) => r.id === id));
      assert.throws(() => g.request("arena/start", { stageId: id }), { code: "ARENA_LOCKED" });
      const result = g.request("event/choose", { choiceId: reply });
      learned.add(id);
      assert.ok(result.ended && !result.battle);
      assert.equal(result.outcome.unlockedSiteId, ARENA_SITE);
      const view = g.view();
      assert.deepEqual(new Set(unlocked(view.nenArena).map((r) => r.id)), learned);
      assert.equal(canEnterLadder(view.nenArena), ["hisoka", "pickpocket", "genthru"].every((r) => learned.has(r)));
      assert.equal(view.battle, null);
    }
    assert.equal(learned.size, 12);
    assert.ok(!learned.has("chrollo"), "Chrollo must not be auto-triggered by ordinary journey story choices");
    assert.throws(() => g.request("arena/start", { stageId: "chrollo" }), { code: "ARENA_LOCKED" });

    // Now that Hisoka + Genthru are met, Accompany (1039) travelRoster exposes BOTH Chrollos!
    const roster = g.view().travelRoster?.["1039"] || [];
    const specialIds = roster.filter((r) => r.group === "special").map((r) => [r.id, r.name]);
    assert.deepEqual(specialIds, [
      ["player:hisoka", "库洛洛（西索）"],
      ["player:chrollo", "库洛洛·鲁西鲁"],
    ]);

    // Warping to real Chrollo unlocks him and returns cast.arena pointing straight at the Chrollo duel.
    const castRes = g.request("spells/cast", { spellId: "1039", travelTarget: "player:chrollo" });
    assert.equal(castRes.cast?.arena?.stageId, "chrollo");
    assert.equal(castRes.cast?.arena?.entry, "brief");
    assert.equal(castRes.cast?.arena?.unlockedChrollo, true);
    learned.add("chrollo");
    assert.equal(learned.size, 13);
    assert.deepEqual(new Set(ENCOUNTERS.map((e) => e.id)), learned);
    assert.equal(g.request("arena/start", { stageId: "chrollo" }).match.stageId, "chrollo");

    const expected = [...learned].map(realNpc).filter(Boolean);
    assert.ok(expected.every((id) => NPCS[id]));
    assert.deepEqual(new Set(g.view().arenaDuels.map((d) => d.npcId)), new Set(expected));
    assert.throws(() => g.request("arena/start", { stageId: "razor" }), { code: "ARENA_LOCKED" });
    // A new meeting with a known person must not duplicate a pending invitation.
    g.fill();
    resolveUntilDone(g, g.request("events/trigger", { interactive: true }));
    assert.equal(g.view().arenaDuels.length, expected.length);
  }
});

test("Accompany/Magnet before meeting Hisoka reveals Hisoka when flying to Chrollo alias", () => {
  const g = game({ veteran: true, firstSpell: true, count: 10 });
  g.collection["1039|normal"] = 3;
  g.collection["1005|normal"] = 3;
  resolveUntilDone(g, g.request("events/trigger", { interactive: true }));

  // Before Hisoka: only 1 Chrollo entry (alias) exists; forged player:chrollo is rejected.
  const beforeRoster = g.view().travelRoster?.["1039"] || [];
  assert.deepEqual(
    beforeRoster.filter((r) => r.group === "special").map((r) => [r.id, r.name]),
    [["player:chrollo_alias", "库洛洛·鲁西鲁"]],
  );
  assert.throws(
    () => g.request("spells/cast", { spellId: "1039", travelTarget: "player:chrollo" }),
    { code: "SPELL_TARGET_INVALID" },
  );

  // Flying to the Chrollo alias immediately encounters Hisoka and opens his Arena brief!
  const reveal = g.request("spells/cast", { spellId: "1039", travelTarget: "player:chrollo_alias" });
  assert.equal(reveal.cast?.arena?.stageId, "hisoka");
  assert.equal(reveal.cast?.arena?.revealedImpostor, true);
  assert.ok(g.view().nenArena.known.includes("hisoka"));

  // After Hisoka (before Genthru): roster updates to 库洛洛（西索）, still no real Chrollo.
  const afterHisokaRoster = g.view().travelRoster?.["1005"] || [];
  assert.deepEqual(
    afterHisokaRoster.filter((r) => r.group === "special").map((r) => [r.id, r.name]),
    [["player:hisoka", "库洛洛（西索）"]],
  );
  assert.throws(
    () => g.request("spells/cast", { spellId: "1005", travelTarget: "player:chrollo" }),
    { code: "SPELL_TARGET_INVALID" },
  );
});

test("an unaccepted invitation remains available without a spell pack; Bisky lessons stay free while rival sparring requires S03", () => {
  const g = game({ lockedMap: true });
  resolveUntilDone(g, g.request("events/trigger", { interactive: true }));
  assert.equal(g.view().duelGate.allowed, false);
  g.fill();
  const found = g.request("events/trigger", { interactive: true });
  assert.equal(found.event.id, "arena_meet_rookie");
  resolveUntilDone(g, found);
  assert.equal(g.view().arenaDuels[0].npcId, "rookie");
  assert.throws(() => g.request("arena/accept", { npcId: "rookie" }), { code: "ARENA_NEED_SPELL" });
  assert.equal(g.view().arenaDuels[0].npcId, "rookie");
  assert.equal(g.request("arena/start", { stageId: "basics" }).match.stageId, "basics");
  assert.throws(() => g.request("arena/start", { stageId: "rookie" }), { code: "ARENA_DREAM_LOCKED" });
  g.book.tradeShop = { ...g.book.tradeShop, stock: { ...(g.book.tradeShop?.stock || {}), S03: 1 } };
  assert.equal(g.request("arena/start", { stageId: "rookie" }).match.stageId, "rookie");
});

test("a paused map battle survives another journey, its story choice and a save restore", () => {
  const g = game({ veteran: true, firstSpell: true, count: 52, random: () => 0.9999 });
  resolveUntilDone(g, g.request("events/trigger", { interactive: true }));
  resolveUntilDone(g, g.request("events/trigger", { interactive: true }));
  const accepted = g.request("arena/accept", { npcId: "arrogant_riverbank_collector" });
  assert.equal(accepted.battle.fromArena, true);
  const held = structuredClone(g.book.adventure.battle);
  g.fill();
  const newTrip = g.request("events/trigger", { interactive: true });
  assert.equal(newTrip.event.id, "arena_meet_rookie");
  assert.equal(newTrip.battle, null);
  assert.equal(g.request("event/choose", { choiceId: "reply_1" }).battle, null);
  const view = g.view();
  assert.deepEqual(g.book.adventure.battle, held);
  assert.equal(view.battle.fromArena, true);
  assert.equal(view.arenaDuels[0].npcId, "rookie");
  assert.throws(() => g.request("arena/accept", { npcId: "rookie" }), { code: "ADVENTURE_BUSY" });
  assert.equal(g.view().arenaDuels[0].npcId, "rookie");
});

test("a real Genthru victory grants his medal once, whereas 086 bow escape only evacuates safely", () => {
  const g = game({ veteran: true, firstSpell: true, count: 52 });
  resolveUntilDone(g, g.request("events/trigger", { interactive: true }));
  g.book.nenArena.profile.known = ["genthru"];
  g.book.consumables["086"] = { remaining: 3, max: 10, lockedByRepair: false };
  g.collection["086|normal"] = 1;
  g.collection["1014|normal"] = 2;
  g.book.deck = ["086"];
  g.book.presets.preset_1.deck = ["086"];

  // Escaping via equipped 086 挫折之弓 settles as escaped and does NOT award a boss defeat medal
  g.book.nenArena.duels = [{ id: "genthru", mode: "clash" }];
  g.request("arena/accept", { npcId: "genthru" });
  const escaped = g.request("battle/action", { kind: "bow_arrow" });
  assert.equal(escaped.outcome.result, "escaped");
  assert.equal(escaped.outcome.medal, undefined);
  assert.equal(g.book.consumables["086"].remaining, 2);
  assert.deepEqual(bossMedals(g.view().nenArena).map((m) => [m.id, m.earned]), [["genthru", false]]);

  for (const first of [true, false]) {
    g.book.nenArena.duels = [{ id: "genthru", mode: "clash" }];
    g.request("arena/accept", { npcId: "genthru" });
    const won = g.request("battle/action", { kind: "spell", spellId: "1014" });
    assert.equal(won.outcome.result, "win");
    assert.equal(won.outcome.medal, first ? "倒计时归零" : undefined);
    const profile = g.view().nenArena;
    assert.deepEqual(bossMedals(profile).map((m) => [m.id, m.earned]), [["genthru", true]]);
    assert.deepEqual(profile.duelMedals, ["genthru"]);
    assert.deepEqual(profile.wins, []);
  }
});

test("交换店悬赏兼容旧地图，验证目标和地点，只有正式首胜才发一次卡", () => {
  for (const [npcId, bountyId, prize] of [
    ["bounty_hunter", "antokiba_bounty_nen", "085"],
    ["genthru", "antokiba_bounty_steal", "094"],
  ]) {
    const g = game({ veteran: true, firstSpell: true, count: 52 });
    resolveUntilDone(g, g.request("events/trigger", { interactive: true }));
    assert.throws(() => g.request("arena/accept", { npcId, bountyId }), { code: "ARENA_NO_INVITE" });
    g.book.islandMap.unlockedSites.push("antokiba_trade");
    g.collection["1014|normal"] = 2;
    assert.ok(g.view().activeBounties.includes(bountyId));
    assert.throws(() => g.request("arena/accept", { npcId: "rookie", bountyId }), { code: "ARENA_NO_INVITE" });
    const duel = g.request("arena/accept", { npcId, bountyId });
    assert.equal(duel.battle.npcId, npcId);
    assert.ok(g.view().activeBounties.includes(bountyId));
    const won = g.request("battle/action", { kind: "spell", spellId: "1014" });
    assert.equal(won.outcome.result, "win");
    assert.ok(won.outcome.cards.some((c) => c.id === prize));
    assert.ok(g.collection[prize + "|normal"]);
    assert.ok(!g.view().activeBounties.includes(bountyId));
    assert.equal(g.view().activeBounties.length, 1);
    assert.throws(() => g.request("arena/accept", { npcId, bountyId }), { code: "ARENA_NO_INVITE" });
  }
});

test("赏金猎人悬赏可完成三段 nen-v2 空手奇袭，首胜发 085 且不可重复", () => {
  const g = game({ veteran: true, firstSpell: true, count: 52, random: () => 0.3505 });
  resolveUntilDone(g, g.request("events/trigger", { interactive: true }));

  const final = completeNenV2Bounty(g, {
    npcId: "bounty_hunter",
    bountyId: "antokiba_bounty_nen",
  });
  assert.equal(final.outcome.cards.filter((card) => card.id === "085").length, 1);
  assert.equal(g.collection["085|normal"], 1);
  assert.ok(g.book.adventure.visited.includes("antokiba_bounty_nen"));
  assert.equal(g.view().activeBounties.includes("antokiba_bounty_nen"), false);

  assert.throws(
    () => g.request("arena/accept", { npcId: "bounty_hunter", bountyId: "antokiba_bounty_nen" }),
    { code: "ARENA_NO_INVITE" },
  );
  assert.equal(g.collection["085|normal"], 1, "the first-clear reward must not be duplicated");
});

test("根斯夺卡悬赏可完成三段 nen-v2 空手奇袭，首胜发 094 且不可重复", () => {
  const g = game({ veteran: true, firstSpell: true, count: 52, random: () => 0.3505 });
  resolveUntilDone(g, g.request("events/trigger", { interactive: true }));

  const final = completeNenV2Bounty(g, {
    npcId: "genthru",
    bountyId: "antokiba_bounty_steal",
  });
  assert.equal(final.outcome.cards.filter((card) => card.id === "094").length, 1);
  assert.equal(g.collection["094|normal"], 1);
  assert.ok(g.book.adventure.visited.includes("antokiba_bounty_steal"));
  assert.equal(g.view().activeBounties.includes("antokiba_bounty_steal"), false);

  assert.throws(
    () => g.request("arena/accept", { npcId: "genthru", bountyId: "antokiba_bounty_steal" }),
    { code: "ARENA_NO_INVITE" },
  );
  assert.equal(g.collection["094|normal"], 1, "the first-clear reward must not be duplicated");
});

test("主线进度开放骰台和交换店的确定入口，保留旅途进度且只可完成一次", () => {
  const newcomer = game({ lockedMap: true });
  assert.deepEqual(newcomer.view().mapIntroductions, []);
  assert.throws(() => newcomer.request("map/explore", { siteId: "antokiba_trade" }), { code: "MAP_SITE_LOCKED" });
  const g = game({ veteran: true });
  const cases = [["antokiba_trade", "antokiba_trade_invite"], ["dorias_casino", "dorias_triple_dice"]];
  assert.deepEqual(g.view().mapIntroductions.map((entry) => entry.siteId), cases.map(([siteId]) => siteId));
  const trips = g.book.stats.eventsDone;
  const gauge = g.book.eventGauge.current;
  for (const [siteId, eventId] of cases) {
    const start = g.request("map/explore", { siteId, eventId: "ruler_banquet" });
    assert.equal(start.event.id, eventId);
    assert.throws(() => g.request("map/explore", { siteId }), { code: "ADVENTURE_BUSY" });
    resolveUntilDone(g, start);
    assert.ok(discovered(g.view(), siteId));
    assert.throws(() => g.request("map/explore", { siteId }), { code: "MAP_SITE_LOCKED" });
    assert.equal(g.book.stats.eventsDone, trips);
    assert.equal(g.book.eventGauge.current, gauge);
  }
  assert.deepEqual(g.view().mapIntroductions, []);
});

test("NPC encounter choices yield distinct mechanical rewards and opening advantage stuns & reveals pouch card 1", () => {
  // Option 1 on rookie grants opening advantage -> arena/accept stuns & reveals pouch card 0!
  const gAdv = game({ veteran: true, firstSpell: true, count: 52, random: () => 0.9999 });
  resolveUntilDone(gAdv, gAdv.request("events/trigger", { interactive: true })); // Bisky
  resolveUntilDone(gAdv, gAdv.request("events/trigger", { interactive: true })); // Collector
  gAdv.fill();
  const rookieMeet = gAdv.request("events/trigger", { interactive: true });
  assert.equal(rookieMeet.event.id, "arena_meet_rookie");
  assert.equal(rookieMeet.event.choices.length, 3);
  assert.ok(rookieMeet.event.choices.every((c) => typeof c.sublabel === "string" && c.sublabel.length > 0));
  const advRes = gAdv.request("event/choose", { choiceId: "reply_1" });
  assert.equal(advRes.ended, true);
  assert.equal(advRes.outcome.meetingDuelNpcId, "rookie");
  const duelTicket = gAdv.view().arenaDuels.find((d) => d.npcId === "rookie");
  assert.equal(duelTicket?.advantage, true);
  const duel = gAdv.request("arena/accept", { npcId: "rookie" });
  assert.equal(duel.battle.npcStatus.stunned, true);
  assert.equal(gAdv.book.adventure.battle.pouch.cards[0].revealed, true);
  assert.equal(duel.battle.pouch.cards[0].hidden, undefined);
  assert.ok(duel.battle.pouch.cards[0].id, "revealed pouch card 0 exposes card id");

  // Option 0 on rookie grants bonus coins; Option 2 grants spell 1002
  const gCoins = game({ veteran: true, firstSpell: true, count: 52, random: () => 0.9999 });
  resolveUntilDone(gCoins, gCoins.request("events/trigger", { interactive: true }));
  resolveUntilDone(gCoins, gCoins.request("events/trigger", { interactive: true }));
  gCoins.fill();
  gCoins.request("events/trigger", { interactive: true });
  const beforeCoins = gCoins.coins;
  gCoins.request("event/choose", { choiceId: "reply_0" });
  assert.ok(gCoins.coins > beforeCoins, "reply_0 grants thank-you coins");

  const gSpell = game({ veteran: true, firstSpell: true, count: 52, random: () => 0.9999 });
  resolveUntilDone(gSpell, gSpell.request("events/trigger", { interactive: true }));
  resolveUntilDone(gSpell, gSpell.request("events/trigger", { interactive: true }));
  gSpell.fill();
  gSpell.request("events/trigger", { interactive: true });
  const before1002 = gSpell.collection["1002|normal"] || 0;
  gSpell.request("event/choose", { choiceId: "reply_2" });
  assert.equal(gSpell.collection["1002|normal"], before1002 + 1, "reply_2 grants 1002 Peek spell");
});
