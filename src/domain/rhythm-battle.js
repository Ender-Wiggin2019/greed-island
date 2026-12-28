import { EXCHANGES, RhythmGame, replayPhrase, stageFor, THREATS } from "./nen-rhythm.js";
import { Moves, randomFor, Rally } from "../../experiments/nen-arena/engine.js";
import { opponentAlias } from "../../experiments/nen-arena/catchup.js";
import { reserveAtStart, reserveLimit } from "../../experiments/nen-arena/reserve.js";
import { replayRally } from "../../experiments/nen-arena/replay.js";
import { RIVALS, byId } from "../../experiments/nen-arena/roster.js";

// All options describe effects implemented by the existing spell engine.
// Opening a page, replaying a beat, or requesting a reward never grants a card.
const OFFENSE = ["1006", "1007", "1021", "1018", "1011", "1005", "1008", "1029", "1028", "1022"];
const DEFENSE = ["1003", "1004", "1019", "1026", "1035", "1025"];
const TAKE = new Set(["1006", "1007", "1021", "1018", "1011", "1005", "1008"]);
const LIVE_GEAR = Object.freeze(["085", "090", "086", "094", "083", "088", "082", "084", "095"]);
const ARENA_RIVAL_IDS = new Set(RIVALS.map((stage) => stage.id));

function invalid(message, code = "RHYTHM_STALE") {
  throw Object.assign(new Error(message), { code, status: 409 });
}

function arenaStageFor(npcId) {
  const id = opponentAlias[npcId] || npcId;
  if (!ARENA_RIVAL_IDS.has(id)) return null;
  return byId(id);
}

// Fresh encounters use the arena chart. An already-started save must resume
// its original judge without discarding its turn, loot, spells or timing.
export function usesRhythmDuel(view) {
  return Boolean(view?.rhythm || (view?.canSwitchPreset && !view.tutorial && arenaStageFor(view.npcId)));
}

function battleStage(state) {
  return state.rhythm?.rule === "nen-v2" ? arenaStageFor(state.npcId) : stageFor(state.npcId);
}

function threat(state) {
  const stage = battleStage(state);
  return stage?.threats?.[(state.turn - 1) % stage.threats.length];
}

function armoryId(card) {
  return typeof card === "string" ? card : (card?.id ?? card?.cardId);
}

export function firstLiveGear(activeArmory) {
  return (
    (activeArmory || [])
      .map(armoryId)
      .map((id) => (id == null ? null : String(id)))
      .find((id) => LIVE_GEAR.includes(id)) || null
  );
}

/** Build one deterministic server-side rally for a production duel turn. */
export function liveRally(npcId, rhythm, turn, origin = 0) {
  if (!Number.isInteger(turn) || turn < 1) return null;
  const stage = arenaStageFor(npcId);
  if (!stage) return null;
  const seed = Number.isSafeInteger(rhythm?.seed) ? rhythm.seed >>> 0 : 0;
  const turnSeed = (seed + Math.imul(turn >>> 0, 0x9e3779b9)) >>> 0;
  const gear = LIVE_GEAR.includes(String(rhythm?.gear)) ? String(rhythm.gear) : null;
  const timedStage = gear === "086" ? { ...stage, combo: stage.combo + 180 } : stage;
  return new Rally(timedStage, {
    origin: Number.isFinite(Number(origin)) ? Number(origin) : 0,
    bag: new Moves(timedStage, turnSeed, turn === 1),
    gear,
    armorUsed: Boolean(rhythm?.armorUsed),
    reserve: reserveAtStart(rhythm?.reserve, gear),
    aura: Math.max(0, Math.min(2, Math.floor(Number(rhythm?.aura) || 0))),
    hintRoll: randomFor((turnSeed ^ 0x090a5e) >>> 0),
    quizSeed: (turnSeed ^ 0x086094) >>> 0,
  });
}

export function activeGuard(state, mods) {
  const p = state.player;
  if (state.npc.stunned > 0) return "对手眩晕";
  if (threat(state) !== "break" && mods.npcWontSteal) return "免遭偷窃";
  if (p.reflect > 0) return "反射";
  if (p.wall > 0) return "防壁";
  if (p.shields > 0) return "念甲防盾";
  if (p.holyWater > 0) return "圣水";
  if (p.fortress) return "坚牢";
  if (threat(state) === "break") return mods.curseTransfer ? "黑暗翡翠" : null;
  if (mods.fakeArmorDecoy && !state.flags.fakeArmorTriggered) return "遥控鼠";
  if (mods.stoneDecoy && !state.flags.stoneDecoyUsed) return "石头诱饵";
  if (mods.firstRobImmune && !state.flags.robImmuneUsed) return "影武者";
  return null;
}

// Never offer a spent spell, a redundant reveal, or a defence on a free block.
// The same allowlist is checked again on submission against current inventory.
export function rhythmChoices(state, mods, count) {
  const r = state.rhythm;
  if (!r || r.phase === "play") return [];
  // With no separate hand screen, a held Accompany can be used between
  // phrases to leave with loot. Never spend it just by opening the roster.
  const retreat = r.rule === "nen-v2" && (state.loot.cards.length || state.loot.coins > 0) && count("1039") > 0 ? ["1039"] : [];
  if (r.phase === "guard") {
    if (activeGuard(state, mods)) return retreat;
    const incoming = threat(state);
    return DEFENSE.filter((id) => count(id) > 0 && (id !== "1025" || incoming !== "break")).concat(retreat);
  }
  return OFFENSE.filter((id) => {
    if (count(id) <= 0) return false;
    if (id === "1011" && !state.pouch.cards.length) return false;
    if (TAKE.has(id) && !state.pouch.cards.length && !state.pouch.coins) return false;
    if (id === "1022" && (state.turn === EXCHANGES || state.npc.stunned)) return false;
    if (id === "1028" && !state.npc.wall && !state.pouch.coins && !state.pouch.cards.some((c) => !c.revealed))
      return false;
    if (id === "1029" && state.turn === EXCHANGES && !state.pouch.coins && !state.npc.wall) return false;
    return true;
  }).concat(retreat);
}

export function rhythmView(state, mods, count) {
  const r = state.rhythm;
  if (!r) return null;
  return {
    phase: r.phase,
    seed: r.seed,
    damage: r.damage,
    history: r.history.slice(),
    score: r.score,
    threat: threat(state),
    protection: activeGuard(state, mods),
    choices: rhythmChoices(state, mods, count),
    ...(r.rule === "nen-v2"
      ? {
          rule: "nen-v2",
          gear: r.gear || null,
          armorUsed: Boolean(r.armorUsed),
          reserve: reserveAtStart(r.reserve, r.gear),
          capacity: reserveLimit(r.gear),
          aura: Math.max(0, Math.min(2, Math.floor(Number(r.aura) || 0))),
          sneak: Boolean(r.sneak),
        }
      : {}),
  };
}

// The adventure transaction serializes this three-step protocol. Battle ID,
// turn and phase must all match, including after a reconnect or a second tab.
export function prepareRhythm(state, action, { now, random, mods, count, activeArmory, duelPresetName }) {
  const stage = action.kind === "rhythm_start" && action.rule === "nen-v2"
    ? arenaStageFor(state.npcId) : battleStage(state);
  if (!stage || state.tutorial || state.id !== action.battleId || state.turn !== action.turn)
    invalid("对决进度已更新，请重新进入。");
  const r = state.rhythm;
  if (action.kind === "rhythm_start") {
    if (r || state.turn !== 1 || state.flags.castsThisTurn) invalid("对决已经开始。");
    state.maxTurns = EXCHANGES;
    // A deck edited elsewhere may affect future encounters only.
    state.mods = { ...mods };
    if (action.rule === "nen-v2") {
      const gear = firstLiveGear(activeArmory);
      state.rhythm = {
        rule: "nen-v2",
        phase: "play",
        armory: (activeArmory || []).map((card) => (card && typeof card === "object" ? { ...card } : card)),
        gear,
        reserve: reserveLimit(gear),
        presetName: duelPresetName || null,
        seed: Math.floor(random() * 4294967296) >>> 0,
        startedAt: now,
        damage: 0,
        score: null,
        history: [],
        armorUsed: false,
        aura: 0,
        sneak: false,
        targetedBySword: false,
      };
      return null;
    }
    state.rhythm = {
      phase: "play",
      armory: (activeArmory || []).map((card) => ({ ...card })),
      presetName: duelPresetName || null,
      seed: Math.floor(random() * 4294967296),
      startedAt: now,
      damage: 0,
      score: null,
      history: [],
    };
    return null;
  }
  if (!r) invalid("请先开始节奏对决。");
  if (action.kind === "rhythm_score") {
    if (r.phase !== "play") invalid("这一段已经结算过了。");
    if (r.rule === "nen-v2") {
      const game = liveRally(state.npcId, r, state.turn, 0);
      if (!game) invalid("这位对手暂时无法开始念力修行。", "RHYTHM_STALE");
      const durationMs = replayRally(game, action.taps);
      if (durationMs === null) invalid("这段读招记录不完整。", "RHYTHM_TAPS");
      if (now - r.startedAt + 140 < durationMs) invalid("音乐还没有结束，请稍后重试。", "RHYTHM_TOO_SOON");
      const score = {
        hits: game.hits,
        total: game.attempts.length,
        need: game.stage.need,
        misses: game.misses,
        guardLoss: game.guardLoss,
        guardLeft: game.guardLeft,
        reserve: game.reserve,
        capacity: game.capacity,
        waste: game.waste,
        limit: game.stage.limit,
        perfect: game.perfect,
        numbers: game.read,
        passed: game.won === true,
        saved: game.saved,
        seen: game.seen,
        read: game.read,
        bonus: game.bonus,
        progress: game.progress,
        sneak: Boolean(game.sneak),
        targetedBySword: Boolean(game.targetedBySword),
        durationMs,
      };
      r.score = score;
      r.armorUsed = Boolean(game.armorUsed);
      r.reserve = game.nextReserve;
      r.aura = Math.max(0, Math.min(2, Math.floor(Number(game.aura) || 0)));
      r.sneak = Boolean(game.sneak);
      r.targetedBySword = Boolean(game.targetedBySword);
      r.phase = score.passed ? "attack" : "guard";
      return null;
    }
    const game = new RhythmGame(stage.index, r.seed, state.turn);
    const score = replayPhrase(game, action.taps);
    if (!score) invalid("这段节奏记录不完整。", "RHYTHM_TAPS");
    if (now - r.startedAt + 140 < game.durationMs) invalid("音乐还没有结束，请稍后重试。", "RHYTHM_TOO_SOON");
    r.score = score;
    r.phase = score.passed ? "attack" : "guard";
    return null;
  }
  if (action.kind !== "rhythm_use" || r.phase === "play") invalid("请先完成这一段节奏。");
  const offense = r.phase === "attack";
  const sid = action.spellId;
  if (sid != null) {
    if (typeof sid !== "string" || !rhythmChoices(state, mods, count).includes(sid) || action.choice != null)
      invalid("当前无法使用这张咒语。", "RHYTHM_CARD");
    if (action.targetPouchIndex != null) {
      const index = action.targetPouchIndex;
      const card = state.pouch.cards[index];
      if (
        !offense ||
        !Number.isInteger(index) ||
        !card ||
        (!card.revealed && !mods.stealChooseCard && !(r.rule === "nen-v2" && r.sneak && sid === "1007")) ||
        !((mods.stealChooseCard ? TAKE.has(sid) : ["1007", "1021", "1018", "1011", "1008"].includes(sid)))
      )
        invalid("请选择可见的口袋卡。", "RHYTHM_TARGET");
    }
  } else if (action.choice !== (offense ? "strike" : "endure") || action.targetPouchIndex != null)
    invalid("请从当前可用的行动中选择。", "RHYTHM_CHOICE");
  return {
    offense,
    sid,
    enemy: threat(state),
    protection: activeGuard(state, mods),
    sneak: r.rule === "nen-v2" && r.sneak && sid === "1007",
  };
}

export function completeExchange(state, entry, now, ended) {
  const r = state.rhythm;
  r.history.push({ ...entry, turn: state.turn, score: r.score });
  if (ended) return ended;
  if (r.damage >= 2) return "lost_loot";
  // A clash can start with four cards but has only three exchanges. A
  // perfect live duel is also a win when the last card is still in the pouch.
  if (state.turn >= EXCHANGES) {
    const swept = r.rule === "nen-v2" && r.history.length === EXCHANGES && r.history.every((e) => e.score?.passed);
    return swept ? "win" : "left";
  }
  state.turn++;
  state.flags.castsThisTurn = 0;
  if (state.player.veil > 0) state.player.veil--;
  if (state.npc.pinned > 0) state.npc.pinned--;
  r.phase = "play";
  r.score = null;
  if (r.rule === "nen-v2") {
    r.sneak = false;
    r.targetedBySword = false;
  }
  r.startedAt = now;
  return null;
}

export { THREATS };
