import { GUIDES, LESSONS, RIVALS, LADDER, byId, RAZOR } from "./roster.js";
import { canChallengeRazor } from "./administrator.js";
import { LOOT_IDS, byRarity } from "./spoils.js";

export const RECORDS = [...GUIDES.map((g) => g.id), ...RIVALS.map((s) => s.id), RAZOR.id];
export const SEAL = "风过无痕";
export const hasClean = (p, id) => !!p.clean?.includes(id);
export const flawless = (p) =>
  RECORDS.every((id) => hasClean(p, id) || (id === "chrollo" && p.legacySeal === true));
const MEDALS = [
  ["hisoka", "看穿魔术", "战胜西索，识破藏在飞牌后的念线。"],
  ["chrollo", "合上盗贼的书", "战胜团长的念影，封住翻页的时机。"],
  ["genthru", "倒计时归零", "战胜炸弹魔，闯过最后一次爆破。"],
  ["razor", "越过灯塔的球", "在灯塔球场打回磊扎的最后一球。"],
];
// Signed victories also light up medals for returning players. Never expose a
// hidden identity just because the list of achievements was opened.
export function bossMedals(p) {
  return MEDALS.flatMap(([id, label, detail]) => {
    const earned = id === "razor" ? p.done.includes(id) : p.wins.includes(id) || !!p.duelMedals?.includes(id);
    if (!earned && (id === "razor" ? !canChallengeRazor(p) :
        !p.known?.includes(id) && !LADDER.slice(0, p.seen).includes(id))) return [];
    return [{ id, label, detail, earned }];
  });
}
export const recordId = (trial) => (trial.mode === "ladder" ? "arena" : trial.stage.id);
export const labelFor = (id) =>
  id === "arena" ? "三人连擂" : byId(id).lesson ? "第 " + byId(id).lesson + " 课 · " + byId(id).sub : byId(id).name;
export const pending = (p) => Object.entries(p.rematches || {}).filter(([, record]) => record.pending);
const array = (a) => (Array.isArray(a) ? a : []);
const onlyLoot = (ids) => [...new Set(array(ids).filter((id) => LOOT_IDS.includes(id)))].sort(byRarity);
const flags = (keys, list) => keys.filter((id) => array(list).includes(id));
export const clearTargets = (t) => (t.mode === "ladder" ? LADDER : [t.stage.id]);
export function returnsFor(p, t) {
  if (!t.won || !t.done) return [];
  return onlyLoot(clearTargets(t).flatMap((id) => p.rematches?.[id]?.cards || []));
}
export function journal(raw, profile, foes) {
  // A real Book! victory can earn the same medal as sparring. Keep this
  // separate from training wins, which also unlock an album page and gear.
  const duelMedals = flags(MEDALS.map(([id]) => id), raw.duelMedals)
    .filter((id) => id !== "razor" && profile.known?.includes(id));
  const clean = flags(RECORDS, raw.clean).filter((id) => profile.done.includes(id) || profile.wins.includes(id));
  // Restore anything a previous ruleset withheld on a training loss.
  const finds = onlyLoot([...array(raw.finds), ...LESSONS.flatMap((s) =>
    raw.rematches?.[s.id]?.pending ? array(raw.rematches[s.id].cards) : [])]);
  const rematches = {};
  const candidates = [...LESSONS, ...foes];
  if (canChallengeRazor(profile)) candidates.push(RAZOR);
  for (const s of candidates) {
    const entry = raw.rematches?.[s.id];
    if (!entry || !Number.isSafeInteger(entry.n) || entry.n < 1) continue;
    if (s.lesson) continue;
    const pending = entry.pending === true;
    rematches[s.id] = { n: entry.n, pending, cards: pending ? onlyLoot(entry.cards) : [] };
  }
  return {
    ...(duelMedals.length ? { duelMedals } : {}),
    ...(finds.length ? { finds } : {}),
    ...(clean.length ? { clean } : {}),
    ...(Object.keys(rematches).length ? { rematches } : {}),
  };
}

export function mergeJournal(stored, incoming) {
  const rematches = { ...stored.rematches };
  for (const [id, record] of Object.entries(incoming.rematches || {})) {
    const prev = rematches[id];
    if (!prev || record.n > prev.n || (record.n === prev.n && !record.pending)) {
      rematches[id] = record;
    } else if (record.n === prev.n && prev.pending && record.pending) {
      // Two tabs lost to the same opponent before either saw the other result.
      rematches[id] = { ...prev, cards: onlyLoot([...prev.cards, ...record.cards]) };
    }
  }
  return {
    rematches,
    finds: [...array(stored.finds), ...array(incoming.finds)],
    clean: [...array(stored.clean), ...array(incoming.clean)],
    duelMedals: [...array(stored.duelMedals), ...array(incoming.duelMedals)],
  };
}

// Only finish a record when the whole outing is settled. A first encounter,
// resuming an old save, or blocking one attack is not a flawless victory.
export function recordOuting(profile, t) {
  if (!t.done || ((t.mode === "lesson" || t.practice) && !t.won)) return profile;
  const rematches = { ...profile.rematches };
  if (!t.won) {
    const id = t.stage.id,
      prev = rematches[id];
    const lost = array(t.history).map((item) => item.lost);
    rematches[id] = { n: (prev?.n || 0) + 1, pending: true, cards: onlyLoot([...(prev?.cards || []), ...lost]) };
    return { ...profile, rematches };
  }
  const finds = onlyLoot([...array(profile.finds), ...(t.practice ? [] : array(t.loot)), ...returnsFor(profile, t)]);
  for (const id of clearTargets(t)) {
    const record = rematches[id];
    if (record?.pending) rematches[id] = { n: record.n + 1, pending: false, cards: [] };
  }
  const clean = t.damage === 0 ? flags(RECORDS, [...array(profile.clean), recordId(t)]) : array(profile.clean);
  return { ...profile, clean, finds, rematches };
}
