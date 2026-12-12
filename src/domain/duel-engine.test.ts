import test from "node:test";
import assert from "node:assert/strict";
import {
  FIRST_SPELL_PACK_COMBO,
  NO_BATTLE_SPELLS_REASON,
  buildFirstSpellPackDraws,
  countBattleSpells,
  createFirstSpellTutorialDuel,
  evaluateDuelGate,
  sanitizeEventChoicesForSpells,
} from "./duel-engine.ts";

test("first spell pack deterministically draws 1015 念视 + 1021 强夺 + 1039 同行", () => {
  assert.deepEqual(FIRST_SPELL_PACK_COMBO, ["1015", "1021", "1039"]);
  const draws = buildFirstSpellPackDraws();
  assert.deepEqual(
    draws.map((d) => d.id),
    ["1015", "1021", "1039"],
  );
  // Dual-use 1039 同行 counts as a castable battle spell in duel gate!
  assert.equal(countBattleSpells({ "1039|normal": 1 }, {}), 1);
});

test("first tutorial duel 《河滩上的傲慢集卡客》 carries an unowned A-rank creature partner", () => {
  const duel = createFirstSpellTutorialDuel({
    ownedCardIds: new Set(["049", "022"]),
    now: 12345,
  });
  assert.equal(duel.npcName, "河滩上的傲慢集卡客");
  assert.equal(duel.pouch.cards[0].id, "050"); // skips owned 049 and picks unowned A-rank 050!
  assert.equal(duel.pouch.cards[0].rank, "A");
});

test("two-tier 0-spell hard gate strictly blocks duels before first spell pack and when battleSpellCount === 0", () => {
  // Tier 1: before firstSpellPackOpened
  const tier1 = evaluateDuelGate({
    firstSpellPackOpened: false,
    collection: { "1015|normal": 1 },
    spellsUsed: {},
  });
  assert.equal(tier1.allowed, false);
  assert.equal(tier1.tierBlocked, 1);

  // Tier 2: unlocked, but all battle spells spent (only tool spell 1032 remains)
  const tier2 = evaluateDuelGate({
    firstSpellPackOpened: true,
    collection: { "1015|normal": 1, "1032|normal": 2 },
    spellsUsed: { "1015": 1 },
  });
  assert.equal(countBattleSpells({ "1015|normal": 1, "1032|normal": 2 }, { "1015": 1 }), 0);
  assert.equal(tier2.allowed, false);
  assert.equal(tier2.tierBlocked, 2);
  assert.equal(tier2.reason, NO_BATTLE_SPELLS_REASON);

  // Sanitized composite choices disable duel button with exact reason and keep safe branch open
  const choices = sanitizeEventChoicesForSpells(
    [
      { id: "fight", label: "亮牌迎战", startsBattle: true },
      { id: "talk", label: "友善交涉", startsBattle: false },
    ],
    tier2,
  );
  assert.equal(choices[0].disabled, true);
  assert.equal(choices[0].disabledReason, NO_BATTLE_SPELLS_REASON);
  assert.equal(choices[1].disabled, undefined);

  // Even if ALL choices were battles, a safe bypass branch is guaranteed
  const allBattles = sanitizeEventChoicesForSpells(
    [{ id: "fight", label: "亮牌迎战", startsBattle: true }],
    tier2,
  );
  assert.ok(allBattles.some((c) => !c.disabled));

  // Allowed when unlocked and battleSpellCount >= 1
  const ok = evaluateDuelGate({
    firstSpellPackOpened: true,
    collection: { "1015|normal": 1, "1021|normal": 1 },
    spellsUsed: {},
  });
  assert.equal(ok.allowed, true);
  assert.equal(ok.battleSpellCount, 2);
});
