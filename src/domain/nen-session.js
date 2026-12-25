import { ALL, RAZOR, byId, LADDER } from "../../experiments/nen-arena/roster.js";
import { allowed, canEnterLadder, gearFor, normalize, prizes, settle, unlocked } from "../../experiments/nen-arena/progress.js";
import { heistState } from "../../experiments/nen-arena/administrator.js";
import { RECORDS } from "../../experiments/nen-arena/achievements.js";
import { arenaOpen, normalizeInvitations, realNpc } from "./arena-encounters.js";
import { hasDreamMirror } from "./trade-shop.js";
import { REPLAY_WINDOW, Trial } from "../../experiments/nen-arena/trial.js";
import { reserveLimit } from "../../experiments/nen-arena/reserve.js";
import { replayRally } from "../../experiments/nen-arena/replay.js";

// Only signed Book! state is authoritative. This module never imports a
// standalone demo save. The training deck lives for one outing, not in Book!.
const stageIds = new Set(["arena", RAZOR.id, ...ALL.map((s) => s.id)]);
const gearAllowed = (profile, gear) => gear === null || gearFor(profile).some((item) => item.id === gear);
const validStage = (profile, id) => stageIds.has(id) && (id === "arena" ? canEnterLadder(profile) : allowed(profile, byId(id)));
const keys = new Set(["ten", "zetsu", "ren", "hatsu"]);

function invalid(code, message, status = 409) {
  throw Object.assign(new Error(message), { code: "ARENA_" + code, status, isRuleError: true });
}
function stepFor(data) {
  const { taps, card, target = 0 } = data || {};
  if (
    typeof card !== "string" ||
    !/^(?:hard|100[347]|1011|1021)$/.test(card) ||
    !Number.isInteger(target) ||
    target < 0 ||
    target > 8 ||
    !Array.isArray(taps) ||
    !taps.length ||
    taps.length > 48
  )
    return null;
  if (
    !taps.every(
      (row) =>
        Array.isArray(row) &&
        row.length <= 3 &&
        row.every(
          (entry) =>
            Array.isArray(entry) &&
            entry.length === 2 &&
            keys.has(entry[0]) &&
            Number.isInteger(entry[1]) &&
            entry[1] >= 0 &&
            entry[1] < 10000,
        ),
    )
  )
    return null;
  return { taps, card, target };
}
// Only a server-accepted practice window may be compacted. Keep the counters
// for feedback, resources and victory, never any spell stock or loot.
const practiceCounters = ["hits", "misses", "perfect", "saved", "seen", "read"];
function practiceCheckpoint(raw, stage, gear) {
  if (!raw) return null;
  const { through, wins, damage, aura, reserve, armorUsed, dealt } = raw;
  const within = (n, max) => Number.isSafeInteger(n) && n >= 0 && n <= max;
  if (
    !within(through, Number.MAX_SAFE_INTEGER - REPLAY_WINDOW) || !through || through % REPLAY_WINDOW ||
    !within(wins, stage.lesson ? 0 : 1) || !within(damage, 1) || !within(aura, 2) ||
    !within(reserve, reserveLimit(gear)) || !reserve || typeof armorUsed !== "boolean" ||
    !within(dealt, through * stage.need) ||
    !practiceCounters.every((key) => within(raw.stats?.[key], through * 48))
  ) return null;
  const stats = Object.fromEntries(practiceCounters.map((key) => [key, raw.stats[key]]));
  return { through, wins, damage, aura, reserve, armorUsed, dealt, stats };
}

function normalizeMatch(m, profile) {
  if (
    !m ||
    !validStage(profile, m.stageId) ||
    !gearAllowed(profile, m.gear) ||
    typeof m.id !== "string" ||
    !/^[a-z0-9-]{3,64}$/.test(m.id) ||
    !Number.isSafeInteger(m.seed) ||
    m.seed < 0 ||
    m.seed > 0xffffffff ||
    !Number.isSafeInteger(m.startedAt) ||
    m.startedAt < 0 ||
    !Array.isArray(m.steps) ||
    m.steps.length > REPLAY_WINDOW
  )
    return null;
  const steps = m.steps.map(stepFor);
  if (steps.includes(null)) return null;
  const stage = m.stageId === "arena" ? null : byId(m.stageId);
  // Honor a pre-update hand once an exchange has been accepted.
  // It may already contain a rare card that the player can still bring home.
  const practice = !!stage && !stage.boss && (m.practice === true || !steps.length);
  const checkpoint = practice ? practiceCheckpoint(m.checkpoint, stage, m.gear) : null;
  if (m.checkpoint && (!checkpoint || !steps.length)) return null;
  // Previously accepted rows retain the one-error/one-guard rule. New rows
  // always use the current economy. An unfinished three-set court ticket
  // instead resumes at the single new rally with all borrowed cards intact.
  const legacySteps = Number.isInteger(m.legacySteps)
    ? Math.min(steps.length, Math.max(0, m.legacySteps)) : steps.length;
  const restartCourt = m.stageId === "razor" && legacySteps > 0 && !m.finished;
  const encounters = [...stageIds].filter((id) => Array.isArray(m.encounters) && m.encounters.includes(id));
  return {
    id: m.id,
    stageId: m.stageId,
    seed: m.seed,
    gear: m.gear,
    startedAt: m.startedAt,
    encounters,
    steps: restartCourt ? [] : steps,
    ...(practice ? { practice: true } : {}),
    ...(checkpoint ? { checkpoint } : {}),
    legacySteps: restartCourt ? 0 : legacySteps,
    ...(m.stageId === "razor" ? heistState(m) : {}),
    finished: m.finished === true,
  };
}
export function normalizeArenaState(value) {
  let profile = normalize(value?.profile);
  if (!profile.journey) {
    // Only pre-story profiles inherit the opponents they already had. New
    // lesson wins can never issue invitations or reveal the next ladder rival.
    const known = unlocked(profile).map((s) => s.id).filter((id) => id !== "razor" && id !== "chrollo");
    const legacySeal = RECORDS.every((id) => id === "chrollo" || profile.clean?.includes(id));
    const ongoing = normalizeMatch(value?.match, profile);
    if (ongoing?.stageId === "arena" && !ongoing.finished) known.push(...LADDER);
    profile = normalize({ ...profile, journey: true, known, legacySeal });
  }
  return { profile, match: normalizeMatch(value?.match, profile), duels: normalizeInvitations(value?.duels) };
}
export function arenaProfile(book, ownedCardIds) {
  return {
    ...normalize({
      ...book.nenArena?.profile,
      journey: true,
      islandProgress: { bookState: { ...book, knownOpponents: [] }, facts: { ownedCardIds } },
    }),
    dreamMirror: hasDreamMirror(book),
  };
}

function playStep(trial, step, legacy = false) {
  const rally = trial.rally(0, false, legacy);
  const duration = replayRally(rally, step.taps);
  if (duration === null || !trial.offer(rally)) invalid("TAPS", "这段读招记录不完整，请重新挑战。");
  const result = trial.cast(step.card, step.target);
  if (!result) invalid("CARD", "请从本次可用的咒语和目标中选择。");
  return { result, duration };
}

// Rebuild from a small, bounded list of judged segments. A page reload
// resumes at the next segment and cannot refill armor, aura or spell stock.
export function resumeTrial(match) {
  const tournament = match.stageId === "arena";
  const trial = new Trial(byId(tournament ? LADDER[0] : match.stageId), {
    tournament,
    seed: match.seed,
    legacyDeck: !match.practice && match.steps.length > 0,
    gear: match.gear,
    encounters: new Set(match.encounters),
    ...heistState(match),
  });
  if (trial.practice && match.checkpoint) {
    const checkpoint = practiceCheckpoint(match.checkpoint, trial.stage, trial.gear);
    if (!checkpoint) invalid("STALE", "修行记录不完整，请重新开始。");
    const { through, ...state } = checkpoint;
    Object.assign(trial, state);
    trial.startPracticeWindow(through);
  }
  for (const [index, step] of match.steps.entries()) {
    playStep(trial, step, index < match.legacySteps);
    if (!trial.continue()) invalid("ENDED", "本场修行已结束。");
  }
  return trial;
}

export function arenaAction(book, route, input, { now, random, owned }) {
  if (!arenaOpen(book)) invalid("LOCKED", "先完成主线「比斯吉的试炼」，再从地图进入战斗场。");
  const state = normalizeArenaState(book.nenArena);
  let profile = normalize({
    ...state.profile,
    journey: true,
    islandProgress: { bookState: { ...book, knownOpponents: [] }, facts: { ownedCardIds: owned } },
  });
  let match = normalizeMatch(book.nenArena?.match, profile);
  if (route === "arena/settings") {
    const settings = {};
    if (Object.hasOwn(input, "gear")) {
      if (!gearAllowed(profile, input.gear)) invalid("GEAR", "这张修行装备尚未解锁。");
      settings.gear = input.gear;
    }
    if (input.read === true) settings.read = profile.invites || [];
    if (
      profile.firstDigit == null &&
      Number.isInteger(input.firstDigit) &&
      input.firstDigit >= 0 &&
      input.firstDigit <= 9
    )
      settings.firstDigit = input.firstDigit;
    profile = normalize({ ...profile, ...settings });
  } else if (route === "arena/start") {
    const { stageId } = input;
    if (!validStage(profile, stageId))
      invalid(
        "LOCKED",
        stageId === "razor"
          ? "集齐全部 166 张常规卡后，才能挑战灯塔隐藏首领。"
          : "先在岛屿旅途中结识对手，再到战斗场切磋。",
      );
    if (realNpc(stageId) && !hasDreamMirror(book)) {
      invalid(
        "DREAM_LOCKED",
        "仅比斯吉三课免消耗教学。前往安多奇拔道具商店购入「S03 幻梦演武镜」，即可开启无损梦境演练；正式交锋请从地图战斗场的战书赴约！",
      );
    }
    const seed = Math.floor(random() * 4294967296) >>> 0;
    const id = [now.toString(36), seed.toString(36), (book.rev || 0).toString(36)].join("-");
    const encounters = [...profile.wins, ...Object.keys(profile.rematches || {})];
    match = {
      id, stageId, seed, gear: profile.gear, startedAt: now, encounters, steps: [], finished: false, legacySteps: 0,
      ...(stageId === "razor" ? heistState(profile) : stageId === "arena" ? {} : { practice: true }),
    };
    if (stageId === "arena") profile = settle(profile, resumeTrial(match));
  } else if (route === "arena/turn") {
    if (!match || match.id !== input.matchId || !Number.isInteger(input.turn))
      invalid("STALE", "修行进度已更新，请返回地图继续。");
    const step = stepFor(input);
    if (!step) invalid("TAPS", "这段读招记录不完整。", 400);
    // Retrying the same request after a lost response is a read-only action.
    const through = (match.checkpoint?.through ?? 0) + match.steps.length;
    if (input.turn === through && JSON.stringify(step) === JSON.stringify(match.steps.at(-1)))
      return { profile: { ...profile, dreamMirror: hasDreamMirror(book) }, match, repeated: true };
    if (match.finished || input.turn !== through + 1)
      invalid("STALE", "这一段已经结算，请返回地图继续。");
    const trial = resumeTrial(match);
    // Roll over only as the next valid step arrives. The latest request is
    // always retained for idempotent retries, including across a boundary.
    if (trial.practice && match.steps.length === REPLAY_WINDOW) {
      const { wins, damage, aura, reserve, armorUsed, dealt, stats } = trial;
      match.checkpoint = { through, wins, damage, aura, reserve, armorUsed, dealt, stats: { ...stats } };
      match.steps = [];
      match.legacySteps = 0;
    }
    const { result, duration } = playStep(trial, step);
    if (now - match.startedAt + 140 < duration) invalid("TOO_SOON", "这一段尚未结束，请稍后重试。");
    match.steps.push(step);
    match.startedAt = now;
    match.finished = trial.done;
    if (
      profile.firstDigit == null &&
      Number.isInteger(input.firstDigit) &&
      input.firstDigit >= 0 &&
      input.firstDigit <= 9
    )
      profile.firstDigit = input.firstDigit;
    if (trial.done || result.promoted) profile = settle(profile, trial);
    if (trial.won) {
      // GM cards share the existing Book! unlock ledger. They are never
      // added to marketable inventory and an earlier unlock is preserved.
      book.gmUnlocked = [...new Set([...(book.gmUnlocked || []), ...prizes(profile)])];
    }
  } else invalid("ROUTE", "未知修行动作。", 400);
  book.nenArena = { profile, match, duels: state.duels };
  return { profile: { ...profile, dreamMirror: hasDreamMirror(book) }, match };
}
