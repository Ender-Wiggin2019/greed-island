import test from "node:test";
import assert from "node:assert/strict";
import bundledCards from "../../data/cards.json" with { type: "json" };
import { withFakeBrowserStorage } from "../../shared/storage/fake-idb.helper.mjs";
import { __resetStorageForTests, createMemorySnapshotStore, createSnapshotStore } from "./index.js";
import { createLocalGameApi } from "./local-game-api.js";
import { parseSavePayload } from "./save-archive.js";
import { createEmptyBookState } from "../book-engine.js";
import { createEmptyIslandMapState } from "../domain/island-map.ts";

const NOW = 1_900_000_000_000;
const BISKY_STORY = "story_bisky_trial";
const ARENA_SITE = "nen_arena";
const post = (body = {}) => ({ method: "POST", body });

const ARENA_PROFILE = {
  done: ["basics"],
  gear: "085",
  seen: 0,
  wins: [],
  invites: ["sight"],
  read: [],
  firstDigit: 7,
};

const COLLECTIBLE_IDS = bundledCards
  .filter((card) => card.type !== "spell" && card.type !== "gm")
  .map((card) => String(card.id));
const OLD_SAVE_IDS = COLLECTIBLE_IDS.slice(0, 24);

function mapFixture() {
  const map = createEmptyIslandMapState();
  map.unlocked = true;
  map.unlockedAt = NOW - 10_000;
  map.unlockedSites = ["masadora_shop", "antokiba_rps"];
  map.rps.matchesPlayed = 2;
  map.rps.championships = 1;
  map.rps.roundsWon = 3;
  map.rps.bestStreak = 2;
  map.achievements = ["antokiba_rps_champion"];
  return map;
}

function collectionFor(ids = OLD_SAVE_IDS) {
  return Object.fromEntries(ids.map((id) => [`${id}|normal`, 1]));
}

function bookFor({ arena = ARENA_PROFILE, includeArena = true } = {}) {
  const bookState = createEmptyBookState();
  bookState.catalogUnlocked = [...OLD_SAVE_IDS];
  bookState.islandMap = mapFixture();
  if (!includeArena) delete bookState.nenArena;
  if (includeArena) {
    bookState.nenArena = {
      profile: structuredClone(arena),
      match: null,
    };
  }
  return bookState;
}

function snapshot({ id = "nen-compat", bookState = bookFor(), collection = collectionFor(), revision = 7 } = {}) {
  return {
    version: 2,
    activeProfileId: id,
    revision,
    profiles: {
      [id]: {
        id,
        kind: "guest",
        username: null,
        usernameNorm: null,
        passwordHash: null,
        coins: 0,
        luck: 0,
        coinAccrualAt: NOW,
        diceAccrualAt: null,
        starterClaimed: true,
        starterWelcomeGranted: true,
        collection,
        bookState,
        openings: [],
        idempotency: {},
        createdAt: NOW,
        updatedAt: NOW,
      },
    },
  };
}

function sessionOf(value) {
  return value?.session ?? value;
}

function assertArenaProfile(session, expected = ARENA_PROFILE, { activeMatch = false } = {}) {
  const raw = session?.bookState?.nenArena?.profile;
  const view = session?.adventure?.nenArena;
  assert.ok(raw, "Book state should retain the namespaced arena profile");
  assert.ok(view, "Adventure view should expose the flat arena profile");
  for (const key of ["done", "gear", "seen", "wins", "firstDigit"]) {
    assert.deepEqual(raw[key], expected[key], `raw arena ${key} should survive`);
    assert.deepEqual(view[key], expected[key], `arena view ${key} should survive`);
  }
  assert.deepEqual(raw.invites ?? [], expected.invites);
  assert.deepEqual(raw.read ?? [], expected.read);
  if (activeMatch) assert.ok(session.bookState.nenArena.match);
  else assert.equal(session.bookState.nenArena.match ?? null, null);
}

test("arena state survives GI2 and full v2 archive round trips", async () => {
  const source = createLocalGameApi({
    store: createMemorySnapshotStore(snapshot()),
    now: () => NOW,
    random: () => 0.5,
  });
  const original = await source("auth/me");
  assertArenaProfile(original);
  assert.equal((await source("collection")).totalCopies, OLD_SAVE_IDS.length);
  assert.equal(original.bookState.islandMap.rps.matchesPlayed, 2);

  const exported = await source.exportMemoryCard();
  assert.match(exported.memoryCode, /^GI2-/u);
  assert.equal(parseSavePayload(JSON.stringify(exported.archive)).edition, 2);

  const fromCode = createLocalGameApi({
    store: createMemorySnapshotStore(),
    now: () => NOW + 1,
    random: () => 0.5,
  });
  const codeImport = await fromCode.importMemoryCard(exported.memoryCode);
  const codeSession = sessionOf(codeImport);
  assertArenaProfile(codeSession);
  assert.equal(codeSession.bookState.islandMap.rps.matchesPlayed, 2);
  assert.equal((await fromCode("collection")).totalCopies, OLD_SAVE_IDS.length);

  const fromArchive = createLocalGameApi({
    store: createMemorySnapshotStore(),
    now: () => NOW + 2,
    random: () => 0.5,
  });
  const archiveImport = await fromArchive.importMemoryCard(JSON.stringify(exported.archive));
  const archiveSession = sessionOf(archiveImport);
  assertArenaProfile(archiveSession);
  assert.equal(archiveSession.bookState.islandMap.rps.matchesPlayed, 2);
  assert.equal((await fromArchive("collection")).totalCopies, OLD_SAVE_IDS.length);
});

test("signed local:v2 storage reopens arena state and applies expected-user guards", async () => {
  await withFakeBrowserStorage(async () => {
    __resetStorageForTests();
    const firstStore = createSnapshotStore("local:v2", { sealed: true });
    await firstStore.put(snapshot(), { force: true });
    const api = createLocalGameApi({ store: firstStore, now: () => NOW, random: () => 0.5 });
    const before = await api("auth/me");
    const userId = before.user.id;
    assertArenaProfile(before);
    const beforeCollection = await api("collection");

    await assert.rejects(
      () => api("arena/settings", post({ read: true, expectedUserId: "stale-user" })),
      (error) => error.code === "SESSION_CHANGED" && error.status === 409,
    );
    const afterRejected = await api("auth/me");
    assert.deepEqual(afterRejected.bookState.nenArena.profile.read ?? [], []);

    assert.equal(before.adventure.eventGauge.nextMainStoryId, BISKY_STORY);
    await assert.rejects(() => api("arena/start", post({ stageId: "basics" })), { code: "ARENA_LOCKED" });
    const intro = await api("events/trigger", post({ interactive: true }));
    assert.equal(intro.event.id, BISKY_STORY);
    const enrolled = await api("event/choose", post({ choiceId: "greet" }));
    assert.equal(enrolled.battle, null);
    assert.ok(sessionOf(enrolled).bookState.islandMap.unlockedSites.includes(ARENA_SITE));
    const settings = await api("arena/settings", post({ read: true, expectedUserId: userId }));
    const settingsSession = sessionOf(settings);
    assert.equal(settingsSession.coins, before.coins);
    assert.equal(settings.coinDelta ?? 0, 0);
    assert.deepEqual(await api("collection"), beforeCollection);
    assert.ok(settingsSession.bookState.nenArena.profile.read.includes("sight"));

    const started = await api("arena/start", post({ stageId: "basics", expectedUserId: userId }));
    const startedSession = sessionOf(started);
    const settingsProfile = settingsSession.bookState.nenArena.profile;
    const expectedAfterSettings = {
      ...ARENA_PROFILE,
      invites: settingsProfile.invites ?? ARENA_PROFILE.invites,
      read: settingsProfile.read ?? [],
    };
    assertArenaProfile(startedSession, expectedAfterSettings, { activeMatch: true });
    assert.ok(startedSession.bookState.nenArena.match, "starting an arena action should persist its match");

    __resetStorageForTests();
    const reopenedStore = createSnapshotStore("local:v2", { sealed: true });
    const reopened = createLocalGameApi({ store: reopenedStore, now: () => NOW + 1, random: () => 0.5 });
    const afterReopen = await reopened("auth/me");
    assertArenaProfile(afterReopen, expectedAfterSettings, { activeMatch: true });
    assert.ok(afterReopen.bookState.nenArena.match, "the active arena match should survive signed reopen");
    assert.equal(afterReopen.bookState.islandMap.rps.matchesPlayed, 2);
    assert.equal((await reopened("collection")).totalCopies, OLD_SAVE_IDS.length);
  });
});

test("an old Book save receives non-forced arena catch-up without starting a match", async () => {
  const oldBook = bookFor({ includeArena: false });
  const store = createMemorySnapshotStore(snapshot({ bookState: oldBook }));
  const api = createLocalGameApi({ store, now: () => NOW, random: () => 0.5 });
  const session = await api("auth/me");
  const arena = session.adventure.nenArena;

  assert.ok(arena, "old saves should expose the arena catch-up view");
  assert.ok(arena.invites.includes("basics"));
  assert.ok(arena.invites.includes("sight"));
  assert.ok(arena.invites.includes("range"));
  assert.ok(!arena.invites.includes("arena"), "no gauntlet invitation before the opponents are known");
  assert.deepEqual(arena.known || [], []);
  assert.equal(session.adventure.eventGauge.nextMainStoryId, BISKY_STORY);
  assert.ok(!session.bookState.islandMap.unlockedSites.includes(ARENA_SITE));
  assert.deepEqual(arena.wins, []);
  assert.equal(arena.match ?? null, null);
  assert.equal(arena.done.includes("arena"), false);

  const saved = await store.get();
  const normalized = saved.profiles[saved.activeProfileId];
  assert.ok(normalized.bookState.nenArena, "ordinary auth/me normalization should save catch-up state");
  assert.equal(normalized.bookState.nenArena.match, null);
  assert.equal(normalized.bookState.islandMap.rps.matchesPlayed, 2);
  assert.equal(Object.keys(normalized.collection).length, OLD_SAVE_IDS.length);
  assert.equal((await api("collection")).totalCopies, OLD_SAVE_IDS.length);
});

test("GI2 export restores an unread invitation, once-only introduction and old opponent access", async () => {
  const legacy = bookFor({ includeArena: false });
  legacy.knownOpponents = ["pickpocket", "hisoka", "genthru"];
  legacy.firstSpellPackOpened = true;
  legacy.firstSpellDuelCompleted = false;
  legacy.eventGauge = { completedMainStoryIds: ["story_02_wilds_forest", "story_03_spell_shop"], current: 100, max: 100, ready: true };
  const api = createLocalGameApi({
    store: createMemorySnapshotStore(snapshot({
      bookState: legacy,
      collection: collectionFor([...OLD_SAVE_IDS, "1015", "1021", "1039"]),
    })),
    now: () => NOW,
    random: () => 0.25,
  });
  const afterRestore = async (source) => {
    const dest = createLocalGameApi({ store: createMemorySnapshotStore(), now: () => NOW + 1000, random: () => 0.25 });
    await dest.importMemoryCard((await source.exportMemoryCard()).memoryCode);
    return dest;
  };
  const first = await api("events/trigger", post({ interactive: true }));
  assert.equal(first.event.id, BISKY_STORY);
  const pending = await afterRestore(api);
  assert.equal((await pending("auth/me")).adventure.event.id, BISKY_STORY);
  const result = sessionOf(await pending("event/choose", post({ choiceId: "ambush" })));
  assert.ok(result.bookState.islandMap.unlockedSites.includes(ARENA_SITE));
  assert.deepEqual(result.adventure.nenArena.known, ["pickpocket", "hisoka", "genthru"]);
  assert.ok(result.adventure.nenArena.invites.includes("arena"));
  const episode = await pending("events/trigger", post({ interactive: true }));
  assert.equal(episode.event.id, "arena_meet_collector");
  await pending("event/choose", post({ choiceId: "reply_1" }));
  const restored = await afterRestore(pending);
  const session = await restored("auth/me");
  assert.equal(session.adventure.battle, null);
  assert.notEqual(session.adventure.eventGauge.nextMainStoryId, BISKY_STORY);
  assert.deepEqual(session.adventure.arenaDuels.map((ticket) => ticket.npcId), ["arrogant_riverbank_collector"]);
  const accepted = await restored("arena/accept", post({ npcId: "arrogant_riverbank_collector" }));
  assert.equal(accepted.battle.tutorial, true);
  const inBattle = await afterRestore(restored);
  const resumed = await inBattle("auth/me");
  assert.equal(resumed.adventure.battle.id, accepted.battle.id);
  assert.equal(resumed.adventure.battle.fromArena, true);
  assert.deepEqual(resumed.adventure.arenaDuels, []);
});

test("GI2 and full archives keep a live court hand, its repeat guarantee, and legacy GM ownership separate", async () => {
  const gmStolen = ["-003", "-002", "-001"];
  const initial = bookFor({ arena: {
    journey: true, known: ["pickpocket", "hisoka", "genthru"],
    done: ["basics", "sight", "range", "arena", "razor"],
    gmStolen, gmRepeats: 2, legacyGm: ["-000"], gear: "084",
  } });
  initial.gmUnlocked = [...gmStolen, "-000"];
  initial.eventGauge = { completedMainStoryIds: ["story_02_wilds_forest", "story_03_spell_shop", BISKY_STORY] };
  initial.islandMap.unlockedSites.push(ARENA_SITE);
  const source = createLocalGameApi({
    store: createMemorySnapshotStore(snapshot({ bookState: initial })), now: () => NOW, random: () => 0.5,
  });
  await source("auth/me");
  await source("arena/start", post({ stageId: "razor" }));
  const { archive, memoryCode } = await source.exportMemoryCard();
  const { resumeTrial } = await import("../domain/nen-session.js");
  const { heistComplete, prizes } = await import("../../experiments/nen-arena/progress.js");
  const match = (await source("auth/me")).bookState.nenArena.match;
  const started = resumeTrial(match);
  assert.equal(started.pocket[started.stolenSlot], "-000");
  for (const data of [memoryCode, JSON.stringify(archive)]) {
    const api = createLocalGameApi({ store: createMemorySnapshotStore(), now: () => NOW + 1, random: () => 0.17 });
    await api.importMemoryCard(data);
    const { bookState, adventure } = await api("auth/me");
    const profile = adventure.nenArena;
    assert.deepEqual(profile.gmStolen, gmStolen);
    assert.equal(profile.gmRepeats, 2);
    assert.equal(heistComplete(profile), false);
    assert.deepEqual(prizes(profile), [...gmStolen, "-000"]);
    assert.deepEqual(bookState.nenArena.match, match);
    const restored = resumeTrial(bookState.nenArena.match);
    assert.deepEqual(restored.pocket, started.pocket);
    assert.equal(restored.stolenSlot, started.stolenSlot);
    assert.equal(restored.rally().capacity, 4);
    assert.equal((await api("collection")).totalCopies, OLD_SAVE_IDS.length);
  }
});
