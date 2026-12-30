import test from "node:test";
import assert from "node:assert/strict";
import bundledCards from "../../data/cards.json" with { type: "json" };
import { applyAdventureAction, prepareBookState } from "../adventure-actions.js";
import { evaluateActiveBuffs } from "../domain/widgets-engine.ts";
import { applyRiskDiceRoll } from "../game-rules.js";
import { battleAction, startBattle } from "../spell-engine.js";

const cards = [
  { id: "022", name: "脱拉A梦", rank: "A", type: "slot" },
  { id: "048", name: "香气少女", rank: "A", type: "slot" },
  { id: "049", name: "掌上人鱼", rank: "A", type: "slot" },
  { id: "050", name: "掌上恐龙", rank: "B", type: "slot" },
];
const catalogById = new Map(cards.map((card) => [card.id, card]));
const integrationCatalog = bundledCards.map((card) => ({ ...card, id: String(card.id) }));
const integrationCatalogById = new Map(integrationCatalog.map((card) => [card.id, card]));

function book(extra = {}) {
  return {
    adventure: { battle: null, event: null, relics: [], visited: [], met: [], lastNpc: null, goldDust: 0 },
    stats: { battlesWon: 0 },
    spellsUsed: {},
    catalogUnlocked: [],
    deck: [],
    consumables: {},
    ...extra,
  };
}

function context({ collection = {}, battleMods = {}, random = () => 0.5, wallet = 100 } = {}) {
  return {
    random,
    now: 1,
    wallet,
    collection,
    owned: new Set(),
    catalogById,
    regularCards: cards,
    battleMods,
  };
}

function cardsInPouch(count = 4) {
  return Array.from({ length: count }, (_, i) => ({
    ...cards[i % cards.length],
    variant: "normal",
    revealed: true,
  }));
}

function prepareBattle(ctx, npcId = "gang_boss") {
  const state = book();
  startBattle(state, { mode: "magnet", npcId }, ctx);
  return { state, battle: state.adventure.battle };
}

function prepareAdventureIntegration({ deck = [], collection = {}, activeOverlays = [], cardExp = {} } = {}) {
  const prepared = prepareBookState(
    {
      bookVersion: 2,
      rulesVersion: 4,
      growthVersion: 3,
      deck,
      cardExp,
      cardAffixes: {},
      unlockedPacks: ["relic"],
      freePacks: {},
      tutorial: { step: "done" },
      activeOverlays,
    },
    { collection, catalogById: integrationCatalogById, now: 1_800_000_000_000 },
  );
  return {
    bookState: prepared.bookState,
    ctx: {
      bookState: prepared.bookState,
      collection,
      catalogById: integrationCatalogById,
      coins: 100,
      luck: 0,
      paidPacksCount: 0,
      now: 1_800_000_000_000,
      random: () => 0.5,
    },
  };
}

test("598 and 088 use their level bonuses once at opening and never mint beyond the NPC purse", () => {
  const ctx = context({
    random: () => 0.5,
    battleMods: {
      startWolfWeaken: 2,
      duelBonusCoins: { "598": 13, "088": 17 },
    },
  });
  const { battle } = prepareBattle(ctx);
  const opening = battle.loot.coins;
  assert.equal(opening, 43);
  assert.equal(battle.pouch.coins + opening, battle.basePouchCoins);
  assert.ok(opening <= battle.basePouchCoins, "opening rewards stay inside the opponent purse");

  const baseline = prepareBattle(context({ random: () => 0.5, battleMods: { startWolfWeaken: 2 } })).battle;
  assert.equal(baseline.loot.coins, 20, "legacy wolf weakening keeps its 10-coin fallback");
});

test("034 pays each selected success while 055 and Glory White Spear pay once", () => {
  const ctx = context({
    collection: { "1006|normal": 3 },
    battleMods: {
      stealChooseCard: true,
      revengeReady: true,
      firstStrikePierce: true,
      duelBonusCoins: {
        "034": 11,
        "055": 12,
        "unnumbered-white-spear-of-glory": 19,
      },
    },
  });
  const { state, battle } = prepareBattle(ctx);
  battle.pouch.cards = cardsInPouch(4);
  battle.pouch.coins = 0;
  battle.npc.wall = 0;
  battle.intent = { kind: "wall" };
  const first = battleAction(state, { kind: "spell", spellId: "1006", targetPouchIndex: 1 }, ctx);
  assert.equal(first.ended, false);
  assert.equal(battle.loot.coins, 42);
  assert.equal(battle.flags.revengeUsed, true);

  battle.npc.wall = 0;
  battle.intent = { kind: "wall" };
  battleAction(state, { kind: "spell", spellId: "1006", targetPouchIndex: 0 }, ctx);
  assert.equal(battle.loot.coins, 53, "034 pays again for another actual selected theft");
  assert.equal(battle.flags.revengeBonusAwarded, true);

  const emptyCtx = context({
    collection: { "1006|normal": 1 },
    battleMods: {
      stealChooseCard: true,
      revengeReady: true,
      firstStrikePierce: true,
      duelBonusCoins: { "034": 11, "055": 12, "unnumbered-white-spear-of-glory": 19 },
    },
  });
  const { state: emptyState, battle: empty } = prepareBattle(emptyCtx);
  empty.pouch.cards = [];
  empty.pouch.coins = 0;
  empty.intent = { kind: "wall" };
  battleAction(emptyState, { kind: "spell", spellId: "1006" }, emptyCtx);
  assert.equal(empty.loot.coins, 0, "an empty theft does not consume or pay the first-steal bonuses");
  assert.equal(empty.flags.revengeUsed, false);
});

test("082 counter and 085 shields pay per real blocked or countered theft", () => {
  const counterCtx = context({
    collection: { "1001|normal": 1 },
    battleMods: { counterOnSteal: true, counterStunOnSteal: true, duelBonusCoins: { "082": 23 } },
  });
  const { state: counterState, battle: counter } = prepareBattle(counterCtx);
  counter.loot.cards = [{ ...cards[0], variant: "normal" }];
  counter.pouch.cards = [{ ...cards[1], variant: "normal", revealed: true }];
  counter.intent = { kind: "steal" };
  const counterResult = battleAction(counterState, { kind: "spell", spellId: "1001" }, counterCtx);
  assert.equal(counterResult.ended, false);
  assert.equal(counter.loot.coins, 23);

  const shieldCtx = context({
    collection: { "1001|normal": 2 },
    battleMods: { shields: 2, duelBonusCoins: { "085": 19 } },
  });
  const { state: shieldState, battle: shield } = prepareBattle(shieldCtx);
  shield.pouch.cards = [{ ...cards[0], variant: "normal", revealed: true }];
  shield.intent = { kind: "steal" };
  battleAction(shieldState, { kind: "spell", spellId: "1001" }, shieldCtx);
  assert.equal(shield.loot.coins, 19);
  shield.intent = { kind: "steal" };
  battleAction(shieldState, { kind: "spell", spellId: "1001" }, shieldCtx);
  assert.equal(shield.loot.coins, 38, "each consumed armor layer pays once");
});

test("028 pays only for the actual first-turn randomization", () => {
  const ctx = context({
    collection: { "022|normal": 1 },
    battleMods: {
      firstTurnRandomEnemy: true,
      npcWontSteal: true,
      duelBonusCoins: { "028": 17 },
    },
  });
  const { state, battle } = prepareBattle(ctx);
  battle.pouch.coins = 0;
  battle.intent = { kind: "idle" };
  battleAction(state, { kind: "strike" }, ctx);
  assert.equal(battle.loot.coins, 17);
  battle.intent = { kind: "idle" };
  battleAction(state, { kind: "strike" }, ctx);
  assert.equal(battle.loot.coins, 17, "later turns do not repeat the first-turn reward");
});

test("083 pays on an actual wall breach and 091 pays only on the second spell", () => {
  const swordCtx = context({
    collection: { "1006|normal": 1 },
    battleMods: { ignoreWall: true, duelBonusCoins: { "083": 17 } },
  });
  const { state: swordState, battle: sword } = prepareBattle(swordCtx);
  sword.pouch.cards = cardsInPouch(2);
  sword.pouch.coins = 0;
  sword.npc.wall = 1;
  sword.intent = { kind: "idle" };
  battleAction(swordState, { kind: "spell", spellId: "1006" }, swordCtx);
  assert.equal(sword.loot.coins, 17);
  sword.npc.wall = 0;
  sword.intent = { kind: "idle" };
  swordCtx.collection["1006|normal"] = 2;
  battleAction(swordState, { kind: "spell", spellId: "1006" }, swordCtx);
  assert.equal(sword.loot.coins, 17, "a second theft without a wall does not repeat the breach reward");

  const modelCtx = context({
    collection: { "1001|normal": 1, "1002|normal": 1 },
    battleMods: { doubleCast: true, duelBonusCoins: { "091": 29 } },
  });
  const { state: modelState, battle: model } = prepareBattle(modelCtx);
  model.pouch.cards = cardsInPouch(2);
  model.pouch.coins = 0;
  model.intent = { kind: "idle" };
  battleAction(modelState, { kind: "spell", spellId: "1001" }, modelCtx);
  assert.equal(model.loot.coins, 0);
  model.intent = { kind: "idle" };
  battleAction(modelState, { kind: "spell", spellId: "1002" }, modelCtx);
  assert.equal(model.loot.coins, 29);
});

test("084 pays luck only when its battle reflection actually triggers", () => {
  const ctx = context({
    collection: { "1003|normal": 1 },
    battleMods: { wallToReflect: true, paladinLuckBonus: 9 },
  });
  const { state, battle } = prepareBattle(ctx);
  battle.intent = { kind: "steal" };
  const reflected = battleAction(state, { kind: "spell", spellId: "1003" }, ctx);
  assert.equal(reflected.delta.luck, 9);
  assert.match(reflected.log.map((line) => line.text).join(" "), /反射成功/);
});

test("084 low/high levels share their exact luck value with risk dice and real adventure duels", () => {
  const noPaladin = evaluateActiveBuffs({ deck: [] }, { basePages: 3 });
  assert.equal(noPaladin.paladinLuckBonus, 10, "legacy callers keep the no-084 fallback");

  for (const [exp, expected] of [[0, 3], [32, 21]]) {
    const buffs = evaluateActiveBuffs(
      { deck: ["084"], cardExp: { "084": exp } },
      { basePages: 3, ownedCardIds: new Set(["084"]) },
    );
    assert.equal(buffs.hasPaladin, true);
    assert.equal(buffs.paladinLuckBonus, expected);
    const roll = applyRiskDiceRoll({
      currentLuck: 0,
      ownsPaladin: true,
      paladinLuckBonus: buffs.paladinLuckBonus,
      random: () => 0.999,
    });
    assert.equal(roll.luckDelta, expected, `risk dice uses Lv.${exp === 0 ? 1 : 7} value`);

    const collection = {
      "084|normal": 1,
      "1003|normal": 1,
      "1005|normal": 1,
    };
    const { bookState, ctx } = prepareAdventureIntegration({ deck: ["084"], collection, cardExp: { "084": exp } });
    applyAdventureAction("spells/cast", { spellId: "1005" }, ctx);
    assert.equal(bookState.adventure.battle.mods.paladinLuckBonus, expected);
    bookState.adventure.battle.intent = { kind: "steal" };
    const reflected = applyAdventureAction("battle/action", { kind: "spell", spellId: "1003" }, ctx);
    assert.equal(reflected.luckDelta, expected);
  }

  const ordinary = prepareAdventureIntegration({
    deck: [],
    collection: { "1004|normal": 1, "1005|normal": 1 },
  });
  applyAdventureAction("spells/cast", { spellId: "1005" }, ordinary.ctx);
  ordinary.bookState.adventure.battle.intent = { kind: "steal" };
  const ordinaryReflect = applyAdventureAction("battle/action", { kind: "spell", spellId: "1004" }, ordinary.ctx);
  assert.equal(ordinaryReflect.luckDelta, 0, "the legacy fallback is not minted by ordinary reflection");
});

test("070 victory, 086 arrow escape and 019 soul escape settle their own rewards", () => {
  const winCtx = context({
    collection: { "1014|normal": 1 },
    battleMods: { duelBonusCoins: { "070": 31 } },
  });
  const winBook = book();
  startBattle(winBook, { mode: "magnet", npcId: "gang_boss" }, winCtx);
  const basePurse = winBook.adventure.battle.basePouchCoins;
  const win = battleAction(winBook, { kind: "spell", spellId: "1014" }, winCtx);
  assert.equal(win.outcome.result, "win");
  assert.equal(win.outcome.coins, basePurse + 31);

  const bowBook = book({ deck: ["086"], consumables: { "086": { remaining: 2, max: 10 } } });
  const bowCtx = context({ battleMods: { duelBonusCoins: { "086": 37 } } });
  startBattle(bowBook, { mode: "magnet", npcId: "gang_boss" }, bowCtx);
  const bow = battleAction(bowBook, { kind: "bow_arrow" }, bowCtx);
  assert.equal(bow.outcome.result, "escaped");
  assert.equal(bow.outcome.coins, 37);
  assert.equal(bowBook.consumables["086"].remaining, 1);

  const soulBook = book();
  const soulCtx = context({ battleMods: { alwaysFlee: true, soulEscapeLuck: 7 } });
  startBattle(soulBook, { mode: "magnet", npcId: "gang_boss" }, soulCtx);
  const soul = battleAction(soulBook, { kind: "flee" }, soulCtx);
  assert.equal(soul.outcome.result, "escaped");
  assert.equal(soul.delta.luck, 7);
  assert.equal(soul.outcome.luck, 7);
});

test("applyAdventureAction keeps opening rewards idempotent across preset swaps and settles win/escape/truce once", () => {
  const openingCollection = Object.fromEntries(
    ["598", "088", "1005", "1014"].map((id) => [`${id}|normal`, 1]),
  );
  const opening = prepareAdventureIntegration({ deck: ["598", "088"], collection: openingCollection });
  const started = applyAdventureAction("spells/cast", { spellId: "1005" }, opening.ctx);
  const battle = opening.bookState.adventure.battle;
  const basePurse = battle.basePouchCoins;
  assert.equal(started.coinDelta, 0);
  assert.equal(battle.pouch.coins + battle.loot.coins, basePurse);
  const openingLoot = battle.loot.coins;

  for (const presetId of ["preset_1", "preset_1", "preset_2", "preset_2", "preset_1"]) {
    const refreshed = applyAdventureAction("battle/preset", { presetId }, opening.ctx);
    assert.equal(refreshed.coinDelta, 0);
    assert.equal(battle.pouch.coins + battle.loot.coins, basePurse);
    if (presetId === "preset_2") assert.equal(battle.loot.coins, 0);
    else assert.equal(battle.loot.coins, openingLoot);
  }
  const win = applyAdventureAction("battle/action", { kind: "spell", spellId: "1014" }, opening.ctx);
  assert.equal(win.coinDelta, win.response.outcome.coins);
  assert.equal(opening.bookState.adventure.battle, null);
  assert.throws(
    () => applyAdventureAction("battle/action", { kind: "flee" }, opening.ctx),
    (error) => error.code === "NO_BATTLE",
  );

  const overlay = {
    id: "muscle-duel-boost",
    cardId: "070",
    kind: "muscle_duel_boost",
    label: "肌肉增强",
    detail: "胜战奖励",
    value: 31,
    chargesLeft: 1,
  };
  for (const spellId of ["1014", "1023"]) {
    const collection = Object.fromEntries(
      ["070", "1005", spellId].map((id) => [`${id}|normal`, 1]),
    );
    const run = prepareAdventureIntegration({ activeOverlays: [overlay], collection });
    applyAdventureAction("spells/cast", { spellId: "1005" }, run.ctx);
    const purse = run.bookState.adventure.battle.basePouchCoins;
    const settled = applyAdventureAction("battle/action", { kind: "spell", spellId }, run.ctx);
    assert.equal(settled.coinDelta, settled.response.outcome.coins);
    assert.equal(run.bookState.activeOverlays.length, 0, "070 is consumed exactly when the duel ends");
    if (spellId === "1014") assert.equal(settled.response.outcome.coins, purse + 31);
    else {
      assert.equal(settled.response.outcome.result, "truce");
      assert.ok(settled.response.outcome.coins < purse, "truce never receives the win-only 070 bonus");
    }
  }

  const taxCollection = Object.fromEntries(
    ["089", "1005", "1014"].map((id) => [`${id}|normal`, 1]),
  );
  const taxRun = prepareAdventureIntegration({ deck: ["089"], collection: taxCollection });
  applyAdventureAction("spells/cast", { spellId: "1005" }, taxRun.ctx);
  const taxPurse = taxRun.bookState.adventure.battle.basePouchCoins;
  const taxedWin = applyAdventureAction("battle/action", { kind: "spell", spellId: "1014" }, taxRun.ctx);
  assert.equal(taxedWin.coinDelta, taxedWin.response.outcome.coins);
  assert.equal(taxedWin.response.outcome.coins, taxPurse + 20, "089 win tax is accounted once");
});

test("applyAdventureAction routes 019 and 086 rewards through the settled outcome exactly once", () => {
  const soulCollection = Object.fromEntries(["019", "1005"].map((id) => [`${id}|normal`, 1]));
  const soul = prepareAdventureIntegration({ deck: ["019"], collection: soulCollection });
  applyAdventureAction("spells/cast", { spellId: "1005" }, soul.ctx);
  const escapedSoul = applyAdventureAction("battle/action", { kind: "flee" }, soul.ctx);
  assert.equal(escapedSoul.response.outcome.result, "escaped");
  assert.equal(escapedSoul.luckDelta, 3);
  assert.equal(escapedSoul.coinDelta, escapedSoul.response.outcome.coins);
  assert.throws(
    () => applyAdventureAction("battle/action", { kind: "flee" }, soul.ctx),
    (error) => error.code === "NO_BATTLE",
  );

  const bowCollection = Object.fromEntries(["086", "1005"].map((id) => [`${id}|normal`, 1]));
  const bow = prepareAdventureIntegration({
    deck: ["086"],
    collection: bowCollection,
    cardExp: { "086": 1 },
  });
  bow.bookState.consumables = { "086": { remaining: 2, max: 10 } };
  applyAdventureAction("spells/cast", { spellId: "1005" }, bow.ctx);
  const escapedBow = applyAdventureAction("battle/action", { kind: "bow_arrow" }, bow.ctx);
  assert.equal(escapedBow.response.outcome.result, "escaped");
  assert.equal(escapedBow.response.outcome.coins, 6);
  assert.equal(escapedBow.coinDelta, escapedBow.response.outcome.coins);
  assert.equal(bow.bookState.consumables["086"].remaining, 1);
  assert.throws(
    () => applyAdventureAction("battle/action", { kind: "bow_arrow" }, bow.ctx),
    (error) => error.code === "NO_BATTLE",
  );
});
