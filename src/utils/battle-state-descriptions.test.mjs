import test from "node:test";
import assert from "node:assert/strict";
import {
  BATTLE_STATE_DEFINITIONS,
  battleStateHelpEntries,
  buildBattleStatusViews,
  describeBattleState,
} from "../domain/battle-state-descriptions.js";

test("battle state descriptions expose stable help/card-detail entries", () => {
  const entries = battleStateHelpEntries();
  assert.equal(entries.length, Object.keys(BATTLE_STATE_DEFINITIONS).length);
  assert.ok(entries.every((entry) => entry.id && entry.label && entry.short && entry.detail));
  assert.deepEqual(describeBattleState("shield", 2).count, 2);
  assert.equal(describeBattleState("unknown", 1).id, "alert");
});

test("battle status views include only active player buffs and bounded opponent states", () => {
  const result = buildBattleStatusViews({
    player: { shields: 1, wall: 0, fortress: true, veil: 2 },
    npc: { wall: 1, stunned: 2, pinned: 0, charged: true },
    alert: 9,
    maxAlert: 3,
    fakeDecoyAvailable: true,
  });
  assert.deepEqual(result.player.map((state) => state.id), ["shield", "veil", "fortress", "decoy"]);
  assert.deepEqual(result.npc.map((state) => state.id), ["alert", "npcWall", "stunned", "charged"]);
  assert.equal(result.npc[0].count, 3);
  assert.equal(result.npc[0].max, 3);
});
