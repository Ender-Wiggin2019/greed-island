import test from "node:test";
import assert from "node:assert/strict";
import { SPELLS, battleAction, battleView, startBattle } from "../spell-engine.js";
import { RhythmGame, stageFor } from "../domain/nen-rhythm.js";

const NOW = 1_800_000_000_000;
const LOOT_CARD = { id: "loot-1", name: "测试战利品", rank: "B", type: "slot" };
const LOOT_CARD_TWO = { id: "loot-2", name: "另一张测试战利品", rank: "C", type: "slot" };
const SPELL_CARDS = Object.values(SPELLS).map((spell) => ({
  id: spell.id,
  name: spell.name,
  rank: spell.rank,
  type: "spell",
}));
const CATALOG = new Map([...SPELL_CARDS, LOOT_CARD, LOOT_CARD_TWO].map((card) => [String(card.id), card]));

function makeBook() {
  return {
    bookVersion: 2,
    rulesVersion: 4,
    deck: [],
    cardAffixes: {},
    spellsUsed: {},
    wishesUsed: 0,
    effects: { signpost: null, nextPack: { extraCards: 0, unownedBoost: false }, clue: null },
    adventure: { battle: null, event: null, relics: [], visited: [], met: [], lastNpc: null, goldDust: 0 },
    stats: { harvests: 0, battlesWon: 0, eventsDone: 0, spellsCast: 0, newCards: 0 },
    shatteredLog: [],
  };
}

function makeCtx({
  collection = {},
  regularCards = [LOOT_CARD, LOOT_CARD_TWO],
  wallet = 500,
  battleMods = {},
} = {}) {
  const owned = new Set(
    Object.entries(collection)
      .filter(([, count]) => Number(count) > 0)
      .map(([key]) => key.split("|")[0]),
  );
  return {
    now: NOW,
    random: () => 0.01,
    wallet,
    collection,
    owned,
    catalogById: CATALOG,
    regularCards,
    battleMods,
  };
}

function currentAction(book, kind, extra = {}) {
  const battle = book.adventure.battle;
  return { kind, battleId: battle.id, turn: battle.turn, ...extra };
}

function perfectTaps(game) {
  while (!game.done) {
    const note = game.current;
    game.press(note.action === "number" ? String(note.digit) : note.action, note.beat);
  }
  return game.taps;
}

function settleRhythmTime(book, ctx) {
  const battle = book.adventure.battle;
  const stage = stageFor(battle.npcId);
  const game = new RhythmGame(stage.index, battle.rhythm.seed, battle.turn);
  ctx.now = battle.rhythm.startedAt + game.durationMs;
  return game;
}

function beginRhythm(book, ctx, { npcId = "bisky", mode = "magnet" } = {}) {
  startBattle(book, { npcId, mode }, ctx);
  battleAction(book, currentAction(book, "rhythm_start"), ctx);
  return book.adventure.battle;
}

function scoreRhythm(book, ctx, passed = true) {
  const game = settleRhythmTime(book, ctx);
  return battleAction(
    book,
    currentAction(book, "rhythm_score", {
      taps: passed ? perfectTaps(game) : [],
    }),
    ctx,
  );
}

function useRhythm(book, ctx, extra) {
  return battleAction(book, currentAction(book, "rhythm_use", extra), ctx);
}

function assertCode(fn, code) {
  assert.throws(fn, (error) => error?.code === code);
}

test("节奏成功只开放现有咒语，稳定偷卡且不触发同轮 NPC 反击", () => {
  const book = makeBook();
  const ctx = makeCtx({ collection: { "1007|normal": 1 } });
  beginRhythm(book, ctx);

  scoreRhythm(book, ctx, true);
  const scored = battleView(book.adventure.battle, { ...ctx, bookState: book });
  assert.equal(scored.rhythm.phase, "attack");
  assert.deepEqual(scored.rhythm.choices, ["1007"]);

  const result = useRhythm(book, ctx, { spellId: "1007" });
  assert.equal(result.ended, false);
  assert.equal(result.battle.turn, 2);
  assert.equal(result.battle.loot.cards.length, 1);
  assert.equal(result.battle.loot.cards[0].id, LOOT_CARD.id);
  assert.equal(book.spellsUsed["1007"], 1);
  assert.equal(result.battle.rhythm.damage, 0);
  assert.ok(result.log.every((line) => line.who !== "npc"));
});

test("无效或过期的节奏提交不改变对决状态", () => {
  const book = makeBook();
  const ctx = makeCtx({ collection: { "1007|normal": 1 } });
  beginRhythm(book, ctx);

  const beforeInvalid = structuredClone(book.adventure.battle);
  assertCode(
    () =>
      battleAction(
        book,
        {
          kind: "rhythm_score",
          battleId: `${beforeInvalid.id}-stale`,
          turn: beforeInvalid.turn,
          taps: [],
        },
        ctx,
      ),
    "RHYTHM_STALE",
  );
  assert.deepEqual(book.adventure.battle, beforeInvalid);

  scoreRhythm(book, ctx, true);
  useRhythm(book, ctx, { spellId: "1007" });
  const beforeExpired = structuredClone(book.adventure.battle);
  assertCode(
    () =>
      battleAction(
        book,
        {
          kind: "rhythm_score",
          battleId: beforeExpired.id,
          turn: 1,
          taps: [],
        },
        ctx,
      ),
    "RHYTHM_STALE",
  );
  assert.deepEqual(book.adventure.battle, beforeExpired);
});

test("节奏失败分别走主动防壁、反射、被动护盾和硬接分支", () => {
  const wallBook = makeBook();
  const wallCtx = makeCtx({ collection: { "1003|normal": 1 } });
  beginRhythm(wallBook, wallCtx);
  scoreRhythm(wallBook, wallCtx, false);
  assert.deepEqual(battleView(wallBook.adventure.battle, { ...wallCtx, bookState: wallBook }).rhythm.choices, [
    "1003",
  ]);
  const wallResult = useRhythm(wallBook, wallCtx, { spellId: "1003" });
  assert.equal(wallResult.ended, false);
  assert.equal(wallResult.battle.rhythm.damage, 0);
  assert.equal(wallResult.battle.loot.cards.length, 0);
  assert.equal(wallResult.battle.rhythm.history[0].effect, "block");

  const reflectBook = makeBook();
  const reflectCtx = makeCtx({ collection: { "1004|normal": 1 } });
  beginRhythm(reflectBook, reflectCtx);
  scoreRhythm(reflectBook, reflectCtx, false);
  const reflectResult = useRhythm(reflectBook, reflectCtx, { spellId: "1004" });
  assert.equal(reflectResult.ended, false);
  assert.equal(reflectResult.battle.rhythm.damage, 0);
  assert.equal(reflectResult.battle.rhythm.history[0].effect, "reflect");
  assert.equal(reflectResult.battle.loot.cards.length, 1);

  const shieldBook = makeBook();
  const shieldCtx = makeCtx({ battleMods: { shields: 1 } });
  beginRhythm(shieldBook, shieldCtx);
  scoreRhythm(shieldBook, shieldCtx, false);
  const shieldView = battleView(shieldBook.adventure.battle, { ...shieldCtx, bookState: shieldBook });
  assert.equal(shieldView.rhythm.protection, "念甲防盾");
  assert.deepEqual(shieldView.rhythm.choices, []);
  const shieldResult = useRhythm(shieldBook, shieldCtx, { choice: "endure" });
  assert.equal(shieldResult.ended, false);
  assert.equal(shieldResult.battle.player.shields, 0);
  assert.equal(shieldResult.battle.rhythm.damage, 0);
  assert.equal(shieldResult.battle.loot.cards.length, 0);

  const endureBook = makeBook();
  const endureCtx = makeCtx();
  beginRhythm(endureBook, endureCtx);
  scoreRhythm(endureBook, endureCtx, false);
  const endureView = battleView(endureBook.adventure.battle, { ...endureCtx, bookState: endureBook });
  assert.equal(endureView.rhythm.protection, null);
  assert.deepEqual(endureView.rhythm.choices, []);
  const endureResult = useRhythm(endureBook, endureCtx, { choice: "endure" });
  assert.equal(endureResult.ended, false);
  assert.equal(endureResult.battle.rhythm.damage, 1);
  assert.equal(endureResult.battle.rhythm.history[0].effect, "hurt");
});

test("缺少库存时不能伪造咒语，但可以空手奇袭", () => {
  const book = makeBook();
  const ctx = makeCtx({ regularCards: [] });
  beginRhythm(book, ctx);
  scoreRhythm(book, ctx, true);

  const view = battleView(book.adventure.battle, { ...ctx, bookState: book });
  assert.deepEqual(view.rhythm.choices, []);
  const before = structuredClone(book.adventure.battle);
  assertCode(() => useRhythm(book, ctx, { spellId: "1007" }), "RHYTHM_CARD");
  assert.deepEqual(book.adventure.battle, before);

  const ambush = useRhythm(book, ctx, { choice: "strike" });
  assert.equal(ambush.ended, false);
  assert.equal(ambush.battle.rhythm.history[0].effect, "strike");
  assert.equal(ambush.battle.loot.coins, 10);
  assert.equal(book.spellsUsed["1007"] || 0, 0);
});

test("教程战与普通经典对战不进入节奏协议", () => {
  const tutorialBook = makeBook();
  const tutorialCtx = makeCtx({ collection: { "1001|normal": 1 } });
  startBattle(tutorialBook, { npcId: "arrogant_riverbank_collector" }, tutorialCtx);
  // The production tutorial constructor supplies this flag; set it here after
  // startBattle because the unit API intentionally has no tutorial option.
  tutorialBook.adventure.battle.tutorial = true;
  const tutorialBefore = structuredClone(tutorialBook.adventure.battle);
  assertCode(
    () => battleAction(tutorialBook, currentAction(tutorialBook, "rhythm_start"), tutorialCtx),
    "RHYTHM_STALE",
  );
  assert.deepEqual(tutorialBook.adventure.battle, tutorialBefore);
  assert.equal(
    battleView(tutorialBook.adventure.battle, { ...tutorialCtx, bookState: tutorialBook }).rhythm,
    undefined,
  );

  const classicBook = makeBook();
  const classicCtx = makeCtx({ collection: { "1001|normal": 1 } });
  startBattle(classicBook, { npcId: "pickpocket", mode: "magnet" }, classicCtx);
  const classicView = battleView(classicBook.adventure.battle, { ...classicCtx, bookState: classicBook });
  assert.equal(classicView.mode, "magnet");
  assert.equal(classicView.rhythm, undefined);
  const classicResult = battleAction(classicBook, { kind: "spell", spellId: "1001" }, classicCtx);
  assert.equal(classicResult.ended, false);
  assert.equal(classicResult.battle.rhythm, undefined);
});

test("三段成功正常收尾；两次无防护承伤则丢掉本局战利品", () => {
  const finishedBook = makeBook();
  const finishedCtx = makeCtx();
  beginRhythm(finishedBook, finishedCtx);
  for (let i = 0; i < 3; i += 1) {
    scoreRhythm(finishedBook, finishedCtx, true);
    const result = useRhythm(finishedBook, finishedCtx, { choice: "strike" });
    if (i < 2) assert.equal(result.ended, false);
    else {
      assert.equal(result.ended, true);
      assert.equal(result.outcome.result, "left");
      assert.equal(result.battle, null);
      assert.equal(finishedBook.adventure.battle, null);
    }
  }

  const lostBook = makeBook();
  const lostCtx = makeCtx({ collection: { "1007|normal": 1 } });
  beginRhythm(lostBook, lostCtx);
  scoreRhythm(lostBook, lostCtx, true);
  const stolen = useRhythm(lostBook, lostCtx, { spellId: "1007" });
  assert.equal(stolen.battle.loot.cards.length, 1);

  scoreRhythm(lostBook, lostCtx, false);
  const firstHit = useRhythm(lostBook, lostCtx, { choice: "endure" });
  assert.equal(firstHit.ended, false);
  assert.equal(firstHit.battle.rhythm.damage, 1);
  assert.equal(firstHit.battle.loot.cards.length, 0);

  scoreRhythm(lostBook, lostCtx, false);
  const lost = useRhythm(lostBook, lostCtx, { choice: "endure" });
  assert.equal(lost.ended, true);
  assert.equal(lost.outcome.result, "lost_loot");
  assert.deepEqual(lost.outcome.cards, []);
  assert.equal(lost.battle, null);
  assert.equal(lostBook.adventure.battle, null);
});

test("节奏对决锁定开场武装，不受另一页卡册保存影响", () => {
  const book = makeBook();
  const ctx = makeCtx({ collection: { "1003|normal": 1 } });
  ctx.activeArmory = [];
  ctx.duelPresetName = "开场配置";
  beginRhythm(book, ctx);
  ctx.activeArmory = [{ id: "084", name: "圣骑士的首饰" }];
  ctx.battleMods = { wallToReflect: true };
  ctx.duelPresetName = "另一个配置";
  const decision = scoreRhythm(book, ctx, false);
  assert.equal(decision.battle.player.wallToReflect, false);
  assert.deepEqual(decision.battle.activeArmory, []);
  assert.equal(decision.battle.duelPresetName, "开场配置");
  const result = useRhythm(book, ctx, { spellId: "1003" });
  assert.equal(result.battle.rhythm.history[0].effect, "block");
  assert.equal(result.battle.loot.cards.length, 0);
});

test("攻击牌与防守牌互斥，锁定目标必须可见", () => {
  const book = makeBook();
  const ctx = makeCtx({ collection: { "1003|normal": 1, "1007|normal": 1, "1039|normal": 1, "1001|normal": 1 } });
  const state = beginRhythm(book, ctx);
  state.pouch.cards = [
    { ...LOOT_CARD, revealed: false, variant: "normal" },
    { ...LOOT_CARD_TWO, variant: "normal", revealed: true },
  ];
  const res = scoreRhythm(book, ctx);
  assert.deepEqual(res.battle.rhythm.choices, ["1007"]);
  assertCode(() => useRhythm(book, ctx, { spellId: "1003" }), "RHYTHM_CARD");
  assertCode(() => useRhythm(book, ctx, { spellId: "1007", targetPouchIndex: 0 }), "RHYTHM_TARGET");
  assertCode(() => useRhythm(book, ctx, { spellId: "1007", choice: "strike" }), "RHYTHM_CARD");
  const used = useRhythm(book, ctx, { spellId: "1007", targetPouchIndex: 1 });
  assert.equal(used.battle.loot.cards[0].id, LOOT_CARD_TWO.id);
  assert.equal(used.battle.pouch.cards[0].hidden, true);
  scoreRhythm(book, ctx, false);
  assertCode(() => useRhythm(book, ctx, { choice: "strike" }), "RHYTHM_CHOICE");
  assert.equal(book.spellsUsed["1007"], 1);
});

test("只剩钱袋时过滤复制，空口袋仍可用投石破壁", () => {
  const book = makeBook();
  const ctx = makeCtx({ collection: { "1007|normal": 1, "1011|normal": 1, "1028|normal": 1 } });
  const state = beginRhythm(book, ctx);
  state.pouch.cards = [];
  state.pouch.coins = 19;
  const res = scoreRhythm(book, ctx);
  assert.deepEqual(res.battle.rhythm.choices, ["1007", "1028"]);
  state.pouch.coins = 0;
  state.npc.wall = 1;
  const view = battleView(state, { ...ctx, bookState: book });
  assert.deepEqual(view.rhythm.choices, ["1028"]);
  const used = useRhythm(book, ctx, { spellId: "1028" });
  assert.equal(used.battle.npcStatus.wall, false);
});

test("16 张可选咒语在正确阶段均能单次结算，攻击不会被已有防壁吞掉", () => {
  const offense = ["1006", "1007", "1021", "1018", "1011", "1005", "1008", "1029", "1028", "1022"];
  const defense = ["1003", "1004", "1019", "1026", "1035", "1025"];
  const stock = Object.fromEntries([...offense, ...defense].map((id) => [id + "|normal", 2]));
  for (const id of [...offense, ...defense]) {
    const book = makeBook();
    const ctx = makeCtx({ collection: stock, battleMods: { doubleCast: true } });
    const state = beginRhythm(book, ctx);
    state.pouch.cards = [LOOT_CARD, LOOT_CARD_TWO].map((c) => ({ ...c, variant: "normal", revealed: false }));
    state.pouch.coins = 60;
    state.npc.wall = 1;
    const attack = offense.includes(id);
    const scored = scoreRhythm(book, ctx, attack);
    const view = scored.battle;
    assert.equal(view.castsLeft, 1, id);
    assert.deepEqual(view.rhythm.choices, attack ? offense : defense, id);
    assert.ok(
      view.spells.some((s) => s.id === id),
      id,
    );
    const action = currentAction(book, "rhythm_use", { spellId: id });
    const used = battleAction(book, action, ctx);
    assert.equal(used.battle.turn, 2, id);
    assert.equal(used.battle.castsLeft, 0, id);
    const event = used.battle.rhythm.history[0];
    assert.equal(event.sid, id);
    assert.equal(used.battle.rhythm.damage, 0, id);
    if (!attack) assert.equal(event.effect, id === "1004" ? "reflect" : "block", id);
    else if (id === "1029" || id === "1028") assert.equal(event.coins, id === "1029" ? 20 : 15, id);
    else if (id === "1022") assert.equal(used.battle.npcStatus.stunned, true);
    else assert.equal(event.gained.length, 1, id);
    assertCode(() => battleAction(book, action, ctx), "RHYTHM_STALE");
    assert.deepEqual(book.spellsUsed, { [id]: 1 });
  }
});

test("城门、圣水和坚牢自动保护下一次失守，已经有保护时不会浪费下一张牌", () => {
  for (const id of ["1019", "1026", "1035"]) {
    const book = makeBook();
    const ctx = makeCtx({ collection: { [id + "|normal"]: 1, "1004|normal": 1 } });
    beginRhythm(book, ctx, { npcId: "bara" });
    scoreRhythm(book, ctx, false);
    useRhythm(book, ctx, { spellId: id });
    const { battle } = scoreRhythm(book, ctx, false);
    assert.ok(battle.rhythm.protection);
    assert.deepEqual(battle.rhythm.choices, []);
    assertCode(() => useRhythm(book, ctx, { spellId: "1004" }), "RHYTHM_CARD");
    const used = useRhythm(book, ctx, { choice: "endure" });
    assert.equal(used.battle.rhythm.damage, 0);
    assert.equal(used.battle.rhythm.history.at(-1).effect, "block");
    assert.deepEqual(book.spellsUsed, { [id]: 1 });
  }
});

test("主动暗幕只躲过这一次窃盗或强夺，无法抵御凶弹", () => {
  for (const npcId of ["rookie", "gang_boss", "bara"]) {
    const book = makeBook();
    const ctx = makeCtx({ collection: { "1025|normal": 1 } });
    beginRhythm(book, ctx, { npcId });
    ctx.random = () => 0.99;
    const { battle } = scoreRhythm(book, ctx, false);
    if (npcId === "bara") {
      assert.equal(battle.rhythm.threat, "break");
      assert.deepEqual(battle.rhythm.choices, []);
      assertCode(() => useRhythm(book, ctx, { spellId: "1025" }), "RHYTHM_CARD");
      assert.deepEqual(book.spellsUsed, {});
      continue;
    }
    assert.deepEqual(battle.rhythm.choices, ["1025"]);
    const used = useRhythm(book, ctx, { spellId: "1025" });
    assert.equal(used.battle.rhythm.damage, 0);
    assert.equal(used.battle.player.veil, 0);
    assert.equal(used.battle.rhythm.history[0].effect, "block");
    assert.equal(book.spellsUsed["1025"], 1);
    scoreRhythm(book, ctx, false);
    assert.equal(useRhythm(book, ctx, { choice: "endure" }).battle.rhythm.damage, 1);
  }
});

test("节奏对决开战后装备 086 挫折之弓可耗 1 支箭带已得战利品安全脱身", () => {
  const book = makeBook();
  book.consumables = { "086": { remaining: 2, max: 10, lockedByRepair: false } };
  const ctx = makeCtx({ collection: { "1006|normal": 1, "086|normal": 1 } });
  ctx.activeArmory = [{ id: "086" }];

  beginRhythm(book, ctx, { npcId: "rookie" });
  assert.equal(battleView(book.adventure.battle, { ...ctx, bookState: book }).player.bowArrows, 2);

  // Round 1: steal 1 card
  scoreRhythm(book, ctx, true);
  const stolen = useRhythm(book, ctx, { spellId: "1006" });
  assert.equal(stolen.ended, false);
  assert.equal(stolen.battle.loot.cards.length, 1);

  // Round 2: fail rhythm into guard phase, then pull 086 arrow to evacuate safely with stolen loot
  scoreRhythm(book, ctx, false);
  const escaped = battleAction(book, currentAction(book, "bow_arrow"), ctx);
  assert.equal(escaped.ended, true);
  assert.equal(escaped.outcome.result, "escaped");
  assert.equal(escaped.outcome.cards.length, 1);
  assert.equal(escaped.outcome.rhythm.history.length, 2);
  assert.equal(escaped.outcome.rhythm.history.at(-1).effect, "escape");
  assert.equal(book.consumables["086"].remaining, 1);
  assert.equal(book.adventure.battle, null);
});

test("019 checks the displayed chance once per rhythm exchange and keeps earned loot on success", () => {
  for (const [chance, roll, success] of [[80, 0.8, false], [80, 0.79, true], [100, 0.999, true]]) {
    const book = makeBook();
    const ctx = makeCtx({ battleMods: { soulEscapePct: chance } });
    const battle = beginRhythm(book, ctx, { npcId: "rookie" });
    battle.loot.coins = 12;
    ctx.random = () => roll;
    const action = currentAction(book, "soul_escape");
    const result = battleAction(book, action, ctx);
    assert.equal(result.ended, success);
    if (success) {
      assert.equal(result.outcome.coins, 12);
      assert.equal(result.delta.luck, 0);
    } else {
      assert.equal(result.battle.player.soulAttempted, true);
      assertCode(() => battleAction(book, action, ctx), "SOUL_ESCAPE_UNAVAILABLE");
    }
  }
});
