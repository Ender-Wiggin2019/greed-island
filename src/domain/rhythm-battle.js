import { EXCHANGES, RhythmGame, replayPhrase, stageFor, THREATS } from "./nen-rhythm.js";

// All options describe effects implemented by the existing spell engine.
// Opening a page, replaying a beat, or requesting a reward never grants a card.
const OFFENSE = ["1006", "1007", "1021", "1018", "1011", "1005", "1008", "1029", "1028", "1022"];
const DEFENSE = ["1003", "1004", "1019", "1026", "1035", "1025"];
const TAKE = new Set(["1006", "1007", "1021", "1018", "1011", "1005", "1008"]);

function invalid(message, code = "RHYTHM_STALE") {
  throw Object.assign(new Error(message), { code, status: 409 });
}

function threat(state) {
  return stageFor(state.npcId).threats[state.turn - 1];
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
  if (r.phase === "guard") {
    if (activeGuard(state, mods)) return [];
    const incoming = threat(state);
    return DEFENSE.filter((id) => count(id) > 0 && (id !== "1025" || incoming !== "break"));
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
  });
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
  };
}

// The adventure transaction serializes this three-step protocol. Battle ID,
// turn and phase must all match, including after a reconnect or a second tab.
export function prepareRhythm(state, action, { now, random, mods, count, activeArmory, duelPresetName }) {
  const stage = stageFor(state.npcId);
  if (!stage || state.tutorial || state.id !== action.battleId || state.turn !== action.turn)
    invalid("对决进度已更新，请重新进入。");
  const r = state.rhythm;
  if (action.kind === "rhythm_start") {
    if (r || state.turn !== 1 || state.flags.castsThisTurn) invalid("对决已经开始。");
    state.maxTurns = EXCHANGES;
    // A deck edited elsewhere may affect future encounters only.
    state.mods = { ...mods };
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
        (!card.revealed && !mods.stealChooseCard) ||
        !["1007", "1021", "1018", "1011", "1008"].includes(sid)
      )
        invalid("请选择可见的口袋卡。", "RHYTHM_TARGET");
    }
  } else if (action.choice !== (offense ? "strike" : "endure") || action.targetPouchIndex != null)
    invalid("请从当前可用的行动中选择。", "RHYTHM_CHOICE");
  return { offense, sid, enemy: threat(state), protection: activeGuard(state, mods) };
}

export function completeExchange(state, entry, now, ended) {
  const r = state.rhythm;
  r.history.push({ ...entry, turn: state.turn, score: r.score });
  if (ended) return ended;
  if (r.damage >= 2) return "lost_loot";
  if (state.turn >= EXCHANGES) return "left";
  state.turn++;
  state.flags.castsThisTurn = 0;
  if (state.player.veil > 0) state.player.veil--;
  if (state.npc.pinned > 0) state.npc.pinned--;
  r.phase = "play";
  r.score = null;
  r.startedAt = now;
  return null;
}

export { THREATS };
