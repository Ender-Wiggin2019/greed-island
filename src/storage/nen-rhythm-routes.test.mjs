import test from "node:test";
import assert from "node:assert/strict";
import { createLocalGameApi } from "./local-game-api.js";
import { createMemorySnapshotStore } from "./index.js";
import { usesRhythmDuel } from "../domain/rhythm-battle.js";
import { RhythmGame, stageFor } from "../domain/nen-rhythm.js";
import { recoverRhythmAction } from "../components/duel/rhythm-recovery.js";
import { createEmptyIslandMapState } from "../domain/island-map.ts";

const NOW = 1_800_000_000_000;

function post(body = {}) {
  return { method: "POST", body };
}

function hunter({ trained = true } = {}) {
  const islandMap = createEmptyIslandMapState();
  islandMap.unlocked = true;
  islandMap.gateVersion = 2;
  islandMap.unlockedSites = trained ? ["masadora_shop", "nen_arena"] : ["masadora_shop"];
  const store = createMemorySnapshotStore({
    version: 2,
    activeProfileId: "hunter",
    revision: 1,
    profiles: {
      hunter: {
        id: "hunter",
        kind: "guest",
        username: null,
        usernameNorm: null,
        passwordHash: null,
        coins: 0,
        luck: 0,
        coinAccrualAt: NOW,
        starterClaimed: true,
        starterWelcomeGranted: true,
        collection: {
          "022|normal": 1,
          "1003|normal": 1,
          "1017|normal": 1,
          "1021|normal": 1,
        },
        bookState: {
          bookVersion: 2,
          rulesVersion: 4,
          deck: [],
          cardAffixes: {},
          unlockedPacks: ["relic", "adventure", "spell"],
          freePacks: {},
          tutorial: { step: "done" },
          firstSpellPackOpened: true,
          firstSpellDuelCompleted: true,
          eventGauge: { completedMainStoryIds: trained ? ["story_bisky_trial"] : [] },
          islandMap,
        },
        openings: [],
        idempotency: {},
        createdAt: NOW,
        updatedAt: NOW,
      },
    },
  });
  let clock = NOW;
  const api = createLocalGameApi({
    store,
    now: () => clock,
    // The first tier-2 clash opponent is a regular, non-tutorial NPC.
    random: () => 0,
  });
  return {
    api,
    tick: (ms) => {
      clock += ms;
    },
  };
}

async function battleFrom(api) {
  return (await api("auth/me")).adventure.battle;
}

function perfectTaps(npcId, seed, turn) {
  const stage = stageFor(npcId);
  assert.ok(stage, `rhythm stage exists for ${npcId}`);
  const game = new RhythmGame(stage.index, seed, turn);
  while (!game.done) {
    const note = game.current;
    game.press(note.action === "number" ? String(note.digit) : note.action, note.beat);
  }
  return game.taps;
}

async function startClash(api) {
  const started = await api("spells/cast", post({ spellId: "1017" }));
  assert.ok(started.cast?.battle);
  assert.equal(started.cast.battle.turn, 1);
  assert.notEqual(started.cast.battle.tutorial, true);
  assert.ok(stageFor(started.cast.battle.npcId));
  return started.cast.battle;
}

test("rhythm_start persists once on turn 1 and locks the duel preset", async () => {
  const { api } = hunter();
  const initial = await startClash(api);
  const body = {
    kind: "rhythm_start",
    battleId: initial.id,
    turn: initial.turn,
  };

  const started = await api("battle/action", post(body));
  assert.equal(started.battle.id, initial.id);
  assert.equal(started.battle.turn, 1);
  assert.equal(started.battle.rhythm.phase, "play");
  assert.deepEqual(recoverRhythmAction(body, await api("auth/me")).battle.rhythm, started.battle.rhythm);
  const seed = started.battle.rhythm.seed;
  assert.notEqual(seed, undefined);

  // A second start for the same turn may reject, but it must never reseed or
  // reset the persisted rhythm session.
  let retryResponse = null;
  try {
    retryResponse = await api("battle/action", post(body));
  } catch {
    // The route is allowed to report the duplicate as a rule error.
  }
  const afterRetry = await battleFrom(api);
  assert.equal(afterRetry.id, initial.id);
  assert.equal(afterRetry.turn, 1);
  assert.equal(afterRetry.rhythm.phase, "play");
  assert.equal(afterRetry.rhythm.seed, seed);
  if (retryResponse?.battle?.rhythm) assert.equal(retryResponse.battle.rhythm.seed, seed);

  // Rhythm mode owns the duel page for the whole exchange.
  let presetResponse = null;
  try {
    presetResponse = await api("battle/preset", post({ presetId: "preset_2" }));
  } catch {
    // Locking may be surfaced as a route error; persistence is asserted below.
  }
  const afterPreset = await battleFrom(api);
  assert.equal(afterPreset.rhythm.seed, seed);
  assert.equal(afterPreset.duelPresetId, initial.duelPresetId);
  if (presetResponse?.battle) assert.equal(presetResponse.battle.duelPresetId, initial.duelPresetId);
});

test("rhythm_score replays the server chart and rhythm_use spends one spell and one loot card", async () => {
  const { api, tick } = hunter();
  const initial = await startClash(api);
  const rhythmStart = await api(
    "battle/action",
    post({
      kind: "rhythm_start",
      battleId: initial.id,
      turn: initial.turn,
    }),
  );
  const seed = rhythmStart.battle.rhythm.seed;
  const scoreBody = {
    kind: "rhythm_score",
    battleId: initial.id,
    turn: 1,
    // The server must ignore these forged summary fields and recompute taps.
    passed: false,
    hits: 0,
    taps: perfectTaps(initial.npcId, seed, 1),
  };

  // The chart duration is shorter than this, so the server-side duration gate
  // has elapsed without relying on wall-clock time in the test runner.
  tick(35_000);
  assert.equal(recoverRhythmAction(scoreBody, await api("auth/me")), null);
  const scored = await api("battle/action", post(scoreBody));
  assert.deepEqual(recoverRhythmAction(scoreBody, await api("auth/me")).battle.rhythm, scored.battle.rhythm);
  assert.equal(scored.battle.rhythm.phase, "attack");
  assert.equal(scored.battle.turn, 1);

  const beforeUse = await api("auth/me");
  const spellsUsedBefore = beforeUse.bookState.spellsUsed?.["1021"] || 0;
  const lootBefore = beforeUse.adventure.battle.loot.cards.length;
  const useBody = {
    kind: "rhythm_use",
    battleId: initial.id,
    turn: 1,
    spellId: "1021",
  };
  await assert.rejects(api("battle/action", post({ ...useBody, targetPouchIndex: "0" })), {
    code: "RHYTHM_TARGET",
  });
  assert.equal(recoverRhythmAction(useBody, await api("auth/me")), null);
  const used = await api("battle/action", post(useBody));
  const saved = await api("auth/me");
  assert.deepEqual(recoverRhythmAction(useBody, saved).battle.rhythm, used.battle.rhythm);
  assert.throws(() => recoverRhythmAction(scoreBody, saved), { code: "RHYTHM_MOVED" });
  assert.throws(() => recoverRhythmAction(useBody, { adventure: { battle: null } }), { code: "RHYTHM_MOVED" });

  assert.equal(used.battle.rhythm.phase, "play");
  assert.equal(used.battle.turn, 2);
  assert.equal(used.session.bookState.spellsUsed["1021"], spellsUsedBefore + 1);
  assert.equal(used.battle.loot.cards.length, lootBefore + 1);

  // Replaying the completed turn cannot spend another copy or duplicate loot.
  try {
    await api("battle/action", post(useBody));
  } catch {
    // A stale-turn rejection is acceptable; state must remain unchanged.
  }
  const afterReplay = await api("auth/me");
  assert.equal(afterReplay.adventure.battle.turn, 2);
  assert.equal(afterReplay.adventure.battle.loot.cards.length, lootBefore + 1);
  assert.equal(afterReplay.bookState.spellsUsed["1021"], spellsUsedBefore + 1);
});

test("new spell duels use Nen before and after training, without opening the arena early", async () => {
  for (const trained of [false, true]) {
    const { api } = hunter({ trained });
    const initial = await startClash(api);
    assert.ok(usesRhythmDuel(initial));
    const body = { kind: "rhythm_start", rule: "nen-v2", battleId: initial.id, turn: initial.turn };
    const started = await api("battle/action", post(body));
    assert.equal(started.battle.rhythm.rule, "nen-v2");
    assert.equal(started.battle.rhythm.phase, "play");
    const resumed = await battleFrom(api);
    assert.equal(resumed.canSwitchPreset, false);
    assert.ok(usesRhythmDuel(resumed));
    assert.equal(resumed.rhythm.seed, started.battle.rhythm.seed);
    if (!trained) {
      const fresh = await api("auth/me");
      assert.equal(fresh.adventure.islandMap?.sites?.some(s => s.id === "nen_arena" && s.discovered) ?? false, false);
      await assert.rejects(() => api("arena/start", post({ stageId: "basics" })), { code: "ARENA_LOCKED" });
    }
  }
});

test("the old hand UI is only needed for legacy hands already underway or scripted old saves", () => {
  const view = { npcId: "bounty_hunter", canSwitchPreset: true };
  assert.equal(usesRhythmDuel(view), true);
  assert.equal(usesRhythmDuel({ ...view, npcId: "genthru" }), true);
  assert.equal(usesRhythmDuel({ ...view, tutorial: true }), false);
  assert.equal(usesRhythmDuel({ ...view, canSwitchPreset: false }), false);
  assert.equal(usesRhythmDuel({ ...view, canSwitchPreset: false, rhythm: { phase: "guard" } }), true);
});
