import { GM, canChallengeRazor, gmCards, heistState, PRIZES, regularComplete } from "./administrator.js";
export { GM, PRIZES, HEIST_TITLE, canChallengeRazor, heistComplete, regularComplete } from "./administrator.js";
import { invitations, mergedInvites } from "./catchup.js";
import { journal, mergeJournal, recordOuting } from "./achievements.js";
import { GUIDES, COURT, RIVALS, ALBUM_RIVALS, LESSONS, LADDER, RAZOR } from "./roster.js";

export const PROGRESS = "gi.nen.arena.v2";
const LEGACY = "gi.nen.arena.v1";
export const EQUIPMENT = [
  { id: "084", source: "sight", effect: "蓄念", text: "念气上限从 3 格增加到 4 格。开场多带 1 格。" },
  { id: "095", source: "range", effect: "回气", text: "每段第 5 招前多回 1 格念气。每段仅一次，不能超过上限。" },
  { id: "085", source: "basics", effect: "替身", text: "整场首次按错或超时，铠甲替你挡下。气和防线都保留。" },
  { id: "090", source: "basics", effect: "提示", text: "每招独立有 20% 机会提示按键顺序。指尖的数字仍要自己看。" },
  { id: "086", source: "sight", effect: "缓冲", text: "每次连招的衔接时间延长 0.18 秒。起手时间不变。" },
  { id: "094", source: "sight", effect: "瞄准", text: "用「发」击中破绽后，本段窃盗可以指定目标。管理员卡除外。" },
  { id: "087", source: "range", effect: "增援", text: "限量借牌的挑战中多带一张防壁。练习时防壁不限次数。" },
  { id: "083", source: "range", effect: "破势", text: "每段首次连中四招，第四招额外造成 1 点伤害。" },
  { id: "088", source: "range", effect: "重击", text: "每段首次用「发」击中，额外造成 1 点伤害。" },
  {
    id: "082",
    source: "range",
    effect: "追击",
    text: "每段每累计成功三次使出凝、坚或圆，额外造成 1 点伤害，最多额外 2 点。",
  },
];
export const gearFor = (profile) => EQUIPMENT.filter((e) => profile.done.includes(e.source));
export const MAP = [...GUIDES, COURT];
export const locations = (p) => (canChallengeRazor(p) ? MAP : GUIDES);
const gate = {
  rookie: "basics",
  pickpocket: "basics",
  collector: "basics",
  forger: "sight",
  wanderer: "range",
  bounty: "range",
  bara: "range",
  sub: "range",
  boss: "range",
  tsezguerra: "range",
  chrollo: "range",
};
// Book! discovers opponents in story encounters. The standalone practice
// build has no journey engine and keeps its original lesson-based progression.
export const canEnterLadder = (p) =>
  !p.journey || p.done.includes("arena") || LADDER.every((id) => p.known?.includes(id));
export function unlocked(p) {
  const foes = RIVALS.filter(
    (s) => p.known?.includes(s.id) || (!p.journey && p.done.includes(gate[s.id])) || LADDER.slice(0, p.seen).includes(s.id),
  );
  return p.done.includes("razor") ? [...foes, RAZOR] : foes;
}
export function allowed(p, stage) {
  return (
    !!stage &&
    (!!stage.lesson || (stage.boss ? canChallengeRazor(p) : unlocked(p).some((s) => s.id === stage.id)))
  );
}
// Derive completion from the earned pages and verified card IDs. Only
// pre-theft profiles inherit the old automatic milestone rewards.
export function normalize(raw) {
  const source = Array.isArray(raw) ? { done: raw } : raw || {};
  const requested = Array.isArray(source.done) ? source.done : [];
  const done = GUIDES.map((s) => s.id).filter((id) => requested.includes(id));
  const champion = done.includes("arena");
  const seen = champion
    ? LADDER.length
    : Number.isInteger(source.seen)
      ? Math.max(0, Math.min(LADDER.length, source.seen))
      : 0;
  const profile = { done, seen, wins: [], gear: null, ...invitations(source, done) };
  if (source.journey === true) profile.journey = true;
  if (source.legacySeal === true) profile.legacySeal = true;
  if (profile.journey && !canEnterLadder(profile)) {
    for (const key of ["invites", "read"]) {
      if (profile[key]) profile[key] = profile[key].filter((id) => id !== "arena");
      if (!profile[key]?.length) delete profile[key];
    }
  }
  if (Number.isInteger(source.firstDigit) && source.firstDigit >= 0 && source.firstDigit <= 9)
    profile.firstDigit = source.firstDigit;
  const claimed = Array.isArray(source.wins) ? source.wins : [];
  const known = unlocked(profile);
  profile.wins = RIVALS.filter(
    (s) => (champion && LADDER.includes(s.id)) || (claimed.includes(s.id) && known.includes(s)),
  ).map((s) => s.id);
  const hasStolenGm = gmCards(source.gmStolen).length > 0;
  if (requested.includes("razor") && (champion || regularComplete(profile) || (profile.journey && hasStolenGm)))
    done.push("razor");
  if (gearFor(profile).some((g) => g.id === source.gear)) profile.gear = source.gear;
  const previous = milestones(profile);
  const inherited = !Object.hasOwn(source, "gmStolen") ? previous :
    gmCards(source.legacyGm).filter((id) => previous.includes(id));
  const heist = heistState(done.includes("razor") ? source : null);
  return {
    ...profile, ...journal(source, profile, known),
    ...heist, ...(inherited.length ? { legacyGm: inherited } : {}),
  };
}
export function loadProfile(persist) {
  if (!persist) return normalize();
  for (const key of [PROGRESS, LEGACY]) {
    try {
      const raw = JSON.parse(localStorage.getItem(key));
      if (raw && typeof raw === "object") return normalize(raw);
    } catch {
      // An interrupted v2 write should not hide a readable legacy save.
    }
  }
  return normalize();
}
// Older open tabs may finish a different opponent before this one saves. Wins
// and discoveries only grow. Keep the local loadout and first recorded memory.
export function mergeProfiles(stored, incoming) {
  const stolen = gmCards([...(stored.gmStolen || []), ...(incoming.gmStolen || [])]);
  return normalize({
    ...mergedInvites(stored, incoming),
    gmStolen: stolen,
    gmRepeats: stored.gmStolen?.length === incoming.gmStolen?.length
      ? Math.max(stored.gmRepeats || 0, incoming.gmRepeats || 0)
      : stored.gmStolen?.length > incoming.gmStolen?.length ? stored.gmRepeats : incoming.gmRepeats,
    legacyGm: [...(stored.legacyGm || []), ...(incoming.legacyGm || [])],
    journey: stored.journey || incoming.journey,
    legacySeal: stored.legacySeal || incoming.legacySeal,
    ...mergeJournal(stored, incoming),
    done: [...stored.done, ...incoming.done],
    wins: [...stored.wins, ...incoming.wins],
    seen: Math.max(stored.seen, incoming.seen),
    gear: incoming.gear,
    firstDigit: stored.firstDigit ?? incoming.firstDigit,
  });
}
export function saveProfile(persist, profile) {
  if (!persist) return false;
  try {
    localStorage.setItem(PROGRESS, JSON.stringify(normalize(profile)));
    return true;
  } catch {
    return false;
  }
}
export function settle(profile, trial) {
  const { mode, won, wins, stage } = trial;
  if (mode === "ladder" ? !canEnterLadder(profile) : !allowed(profile, stage)) return profile;
  if (mode === "lesson" && !won) return profile;
  const recorded = recordOuting(profile, trial);
  if (mode === "ladder") {
    // Victory over each fighter is retained even if a later challenger wins.
    const seen = Math.max(profile.seen, Math.min(LADDER.length, wins + 1));
    return normalize({
      ...recorded,
      seen,
      wins: [...profile.wins, ...LADDER.slice(0, wins)],
      done: won ? [...profile.done, "arena"] : profile.done,
    });
  }
  if (!won) return normalize(recorded);
  if (mode === "spar") return normalize({ ...recorded, wins: [...profile.wins, stage.id] });
  if (mode === "boss") {
    const pick = trial.history?.at(-1);
    if (!trial.done || !pick?.attack || pick.id !== "1007" || !PRIZES.includes(pick.gained)) return profile;
    const { gmStolen } = heistState(profile);
    return normalize({
      ...recorded, done: [...profile.done, stage.id],
      gmStolen: [...gmStolen, pick.gained],
      gmRepeats: 0,
    });
  }
  return normalize({ ...recorded, done: [...profile.done, stage.id] });
}
export function milestones(p) {
  return [
    ...(p.done.includes("arena") ? [GM.champion] : []),
    ...(LESSONS.every((s) => p.done.includes(s.id)) ? [GM.apprentice] : []),
    ...(ALBUM_RIVALS.every((s) => p.wins.includes(s.id)) ? [GM.master] : []),
    ...(p.done.includes("razor") ? [GM.final] : []),
  ];
}
export function prizes(p) {
  return gmCards([...(p.legacyGm || []), ...(p.gmStolen || [])]);
}
export const collected = (p) => milestones(p).length === PRIZES.length && prizes(p).length === PRIZES.length;

// Regular pages are deterministic and do not require random thefts.
export function folios(cards) {
  const byType = (type) => cards.filter((c) => c.type === type);
  const items = byType("item"),
    slots = byType("slot"),
    spells = byType("spell");
  const pages = [
    ...LESSONS.map((s, i) => ({
      id: s.id,
      title: "修行 " + s.code + " · " + s.sub,
      kind: "道具",
      cards: items.slice(i * 9, i * 9 + 9),
    })),
    ...ALBUM_RIVALS.map((s, i) => ({
      id: s.id,
      title: s.name,
      kind: i < 10 ? "指定" : "咒语",
      cards: i < 10 ? slots.slice(i * 10, i * 10 + 10) : spells.slice((i - 10) * 20, (i - 9) * 20),
    })),
  ];
  return pages;
}
export const hasPage = (p, page) => p.done.includes(page.id) || p.wins.includes(page.id);
export function pageCount(p, pages) {
  const ids = new Set(p.finds || []);
  for (const page of pages) if (hasPage(p, page)) for (const c of page.cards) ids.add(c.id);
  return ids.size;
}
