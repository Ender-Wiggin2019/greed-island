import { ALL, RAZOR, byId, LADDER } from "../../experiments/nen-arena/roster.js";
import { allowed, canEnterLadder, gearFor, normalize, prizes, settle, unlocked } from "../../experiments/nen-arena/progress.js";
import { heistState } from "../../experiments/nen-arena/administrator.js";
import { RECORDS } from "../../experiments/nen-arena/achievements.js";
import { arenaOpen, normalizeInvitations } from "./arena-encounters.js";
import { Trial } from "../../experiments/nen-arena/trial.js";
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
    m.steps.length > 8
  )
    return null;
  const steps = m.steps.map(stepFor);
  if (steps.includes(null)) return null;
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
  return normalize({
    ...book.nenArena?.profile,
    journey: true,
    islandProgress: { bookState: { ...book, knownOpponents: [] }, facts: { ownedCardIds } },
  });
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
    gear: match.gear,
    encounters: new Set(match.encounters),
    ...heistState(match),
  });
  for (const [index, step] of match.steps.entries()) {
    playStep(trial, step, index < match.legacySteps);
    if (!trial.continue()) invalid("ENDED", "本场修行已结束。");
  }
  return trial;
}

export function arenaAction(book, route, input, { now, random, owned }) {
  if (!arenaOpen(book)) invalid("LOCKED", "先完成主线「比斯吉的试炼」，再从地图进入战斗场。");
  const state = normalizeArenaState(book.nenArena);
  let profile = arenaProfile(book, owned);
  let match = state.match;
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
    if (!validStage(profile, stageId)) invalid("LOCKED", "先在岛屿旅途中结识对手，再到战斗场切磋。");
    const seed = Math.floor(random() * 4294967296) >>> 0;
    const id = [now.toString(36), seed.toString(36), (book.rev || 0).toString(36)].join("-");
    const encounters = [...profile.wins, ...Object.keys(profile.rematches || {})];
    match = {
      id, stageId, seed, gear: profile.gear, startedAt: now, encounters, steps: [], finished: false, legacySteps: 0,
      ...(stageId === "razor" ? heistState(profile) : {}),
    };
    if (stageId === "arena") profile = settle(profile, resumeTrial(match));
  } else if (route === "arena/turn") {
    if (!match || match.id !== input.matchId || !Number.isInteger(input.turn))
      invalid("STALE", "修行进度已更新，请返回地图继续。");
    const step = stepFor(input);
    if (!step) invalid("TAPS", "这段读招记录不完整。", 400);
    // Retrying the same request after a lost response is a read-only action.
    if (input.turn === match.steps.length && JSON.stringify(step) === JSON.stringify(match.steps.at(-1)))
      return { profile, match, repeated: true };
    if (match.finished || input.turn !== match.steps.length + 1)
      invalid("STALE", "这一段已经结算，请返回地图继续。");
    const trial = resumeTrial(match);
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
  return { profile, match };
}
