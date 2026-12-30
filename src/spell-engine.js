import { arenaOpen, pendingAntokibaBounty, hasMetStage, realNpc, rememberMeeting } from "./domain/arena-encounters.js";
import { completeExchange, prepareRhythm, rhythmView, THREATS } from "./domain/rhythm-battle.js";
import { ECONOMY } from "./domain/economy-config.ts";
import { describeSubAffix, rollSubAffixV5, SUB_AFFIX_IDS, upgradeSubAffixRank } from "./domain/sub-affixes.ts";
import { buildBattleStatusViews } from "./domain/battle-state-descriptions.js";

/* v4 spells / battles / events / relics (docs/gameplay-v4.md §7).
 *
 * Deterministic given ctx.random and the shared balance sheet. Every
 * outside table or helper arrives through `ctx`:
 *   ctx = { random, now, wallet, collection, owned, catalogById, regularCards,
 *           battleMods, eventMods, bookState?,
 *           helpers: { rollAffixesForPull, mergeRolledAffixes, upgradeAffixRank, cardMaxAffixSlots } }
 * Functions mutate the bookState they get (adventure / spellsUsed / effects /
 * wishesUsed / cardAffixes / shatteredLog / stats) and return a Delta that the
 * API layer persists atomically:
 *   Delta = { coins, luck, collection: [{cardId, variant, delta}], freePacks: {packId: n},
 *             adventureEvents: [{kind, amount}], text, cards: [{id, variant}], packs: [packId] }
 * Cards granted here (loot, event rewards, tool spells) already have their
 * universal affixes rolled + merged into bookState.cardAffixes via ctx.helpers. */

/* ====================================================================== */
/* Shared utilities                                                        */
/* ====================================================================== */

const RANK_ORDER = ["SS", "S", "A", "B", "C", "D", "E", "F", "G", "H"];
const NON_AFFIX_RANKS = new Set(["E", "F", "G", "H"]);
const AFFIX_RANKS = ["D", "B", "A", "S", "SS"];
const DECK_TYPES = ["slot", "item"];

const AFFIX_NAMES = Object.freeze({
  expand: "扩容", amplify: "增幅", haste: "迅捷", capacity: "丰饶",
  insight: "悟性", wander: "旅运", fortune: "吉兆",
  gilt: "增幅", radiance: "增幅", resound: "迅捷", extra_draw: "丰饶",
  encore: "旅运", foil: "吉兆", quest: "悟性", breaker: "增幅", ward: "扩容", keen: "旅运",
});

function fail(code, message, status = 400) {
  const err = new Error(message);
  err.code = code;
  err.status = status;
  return err;
}

function rng(ctx) {
  const source = typeof ctx?.random === "function" ? ctx.random : Math.random;
  return () => {
    const v = Number(source());
    if (!Number.isFinite(v)) return 0;
    return Math.min(0.999999, Math.max(0, v));
  };
}

function nowOf(ctx) {
  const n = Number(ctx?.now);
  return Number.isFinite(n) ? n : Date.now();
}

function walletOf(ctx, delta) {
  const w = Number(ctx?.wallet);
  if (!Number.isFinite(w)) return null;
  return Math.max(0, w + (delta ? Number(delta.coins) || 0 : 0));
}

function randInt(min, max, random) {
  return min + Math.floor(random() * (max - min + 1));
}

function pickOne(list, random) {
  if (!list || list.length === 0) return null;
  return list[Math.floor(random() * list.length)] ?? list[list.length - 1];
}

/** entries: [[item, weight], ...] */
function pickWeighted(entries, random) {
  const valid = entries.filter(([, w]) => Number(w) > 0);
  if (valid.length === 0) return null;
  const total = valid.reduce((s, [, w]) => s + Number(w), 0);
  let roll = random() * total;
  for (const [item, w] of valid) {
    roll -= Number(w);
    if (roll < 0) return item;
  }
  return valid[valid.length - 1][0];
}

function rankKey(cardOrRank) {
  const raw = typeof cardOrRank === "string" ? cardOrRank : cardOrRank?.rank;
  const r = String(raw ?? "").trim().toUpperCase();
  return r && r !== "-" && r !== "—" ? r : "—";
}

/** SS = 10 … H = 1, unranked = 0 */
function rankScore(rank) {
  const i = RANK_ORDER.indexOf(rankKey(rank));
  return i < 0 ? 0 : RANK_ORDER.length - i;
}

function entryScore(entry) {
  return rankScore(entry?.rank) * 2 + (entry?.variant === "alt" ? 1 : 0);
}

function catalogGet(ctx, id) {
  const map = ctx?.catalogById;
  const key = String(id);
  if (map instanceof Map) return map.get(key) || null;
  if (map && typeof map === "object") return map[key] || null;
  return null;
}

function catalogValues(ctx) {
  const map = ctx?.catalogById;
  if (map instanceof Map) return [...map.values()];
  if (map && typeof map === "object") return Object.values(map);
  return [];
}

function cardName(ctx, id) {
  return catalogGet(ctx, id)?.name || SPELLS[id]?.name || String(id);
}

function collectionGet(collection, key) {
  if (!collection) return 0;
  const v = collection instanceof Map ? collection.get(key) : collection[key];
  const n = Math.floor(Number(v) || 0);
  return n > 0 ? n : 0;
}

/** Copies of a card ("<id>|normal" + "<id>|alt"), or of one variant. */
function copiesOf(collection, id, variant = null) {
  if (variant) return collectionGet(collection, `${id}|${variant}`);
  return collectionGet(collection, `${id}|normal`) + collectionGet(collection, `${id}|alt`);
}

function ownsCard(ctx, id) {
  const key = String(id);
  if (copiesOf(ctx?.collection, key) > 0) return true;
  const owned = ctx?.owned;
  if (owned instanceof Set) return owned.has(key);
  if (Array.isArray(owned)) return owned.includes(key);
  return false;
}

/* ---------- Delta ---------- */

export function emptyDelta() {
  return { coins: 0, luck: 0, collection: [], freePacks: {}, adventureEvents: [], text: "", cards: [], packs: [] };
}

function addCollection(delta, cardId, variant, n) {
  const id = String(cardId);
  const v = variant === "alt" ? "alt" : "normal";
  const hit = delta.collection.find((c) => c.cardId === id && c.variant === v);
  if (hit) hit.delta += n;
  else delta.collection.push({ cardId: id, variant: v, delta: n });
  delta.collection = delta.collection.filter((c) => c.delta !== 0);
}

function addPack(delta, packId, n = 1) {
  delta.freePacks[packId] = (delta.freePacks[packId] || 0) + n;
  for (let i = 0; i < n; i += 1) delta.packs.push(packId);
}

function addEvent(delta, kind, amount = 1) {
  if (!(amount > 0)) return;
  const hit = delta.adventureEvents.find((e) => e.kind === kind);
  if (hit) hit.amount += amount;
  else delta.adventureEvents.push({ kind, amount });
}

function appendText(delta, text) {
  if (!text) return;
  delta.text = delta.text ? `${delta.text}${text}` : text;
}

function mergeDelta(into, from) {
  if (!from) return into;
  into.coins += Number(from.coins) || 0;
  into.luck += Number(from.luck) || 0;
  for (const c of from.collection || []) addCollection(into, c.cardId, c.variant, c.delta);
  for (const [packId, n] of Object.entries(from.freePacks || {})) into.freePacks[packId] = (into.freePacks[packId] || 0) + n;
  for (const e of from.adventureEvents || []) addEvent(into, e.kind, e.amount);
  into.cards.push(...(from.cards || []));
  into.packs.push(...(from.packs || []));
  appendText(into, from.text);
  return into;
}

/* ---------- bookState scaffolding ---------- */

function ensureBook(bookState) {
  if (!bookState || typeof bookState !== "object") throw fail("BOOK_STATE_REQUIRED", "缺少存档状态", 500);
  if (!bookState.spellsUsed || typeof bookState.spellsUsed !== "object") bookState.spellsUsed = {};
  if (!Number.isFinite(Number(bookState.wishesUsed))) bookState.wishesUsed = 0;
  if (!bookState.stats || typeof bookState.stats !== "object") bookState.stats = {};
  for (const k of ["battlesWon", "eventsDone", "spellsCast"]) {
    if (!Number.isFinite(Number(bookState.stats[k]))) bookState.stats[k] = 0;
  }
  const fx = bookState.effects && typeof bookState.effects === "object" ? bookState.effects : {};
  if (fx.signpost === undefined) fx.signpost = null;
  if (!fx.nextPack || typeof fx.nextPack !== "object") fx.nextPack = { extraCards: 0, unownedBoost: false };
  if (!Number.isFinite(Number(fx.nextPack.extraCards))) fx.nextPack.extraCards = 0;
  if (typeof fx.nextPack.unownedBoost !== "boolean") fx.nextPack.unownedBoost = false;
  if (fx.clue === undefined) fx.clue = null;
  bookState.effects = fx;
  const adv = bookState.adventure && typeof bookState.adventure === "object" ? bookState.adventure : {};
  if (adv.battle === undefined) adv.battle = null;
  if (adv.event === undefined) adv.event = null;
  if (!Array.isArray(adv.relics)) adv.relics = [];
  if (!Array.isArray(adv.visited)) adv.visited = [];
  if (!Array.isArray(adv.met)) adv.met = [];
  if (adv.lastNpc === undefined) adv.lastNpc = null;
  if (!Number.isFinite(Number(adv.goldDust))) adv.goldDust = 0;
  bookState.adventure = adv;
  return adv;
}

/* ---------- Cards & affixes ---------- */

function mergeAffixes(bookState, ctx, cardId, rolled, variant = "normal") {
  if (!rolled || rolled.length === 0) return null;
  const hasAlt = variant === "alt" || copiesOf(ctx?.collection, cardId, "alt") > 0;
  const h = ctx?.helpers;
  // Write into v5Affixes when v5 helpers/state are active so Book! & CardInspector see 1024 看破 immediately!
  const useV5Store = Boolean(h?.usesV5Affixes || (bookState.v5Affixes && typeof bookState.v5Affixes === "object"));
  if (!bookState.cardAffixes || typeof bookState.cardAffixes !== "object") bookState.cardAffixes = {};
  if (useV5Store && (!bookState.v5Affixes || typeof bookState.v5Affixes !== "object")) bookState.v5Affixes = {};
  const targetStore = useV5Store ? bookState.v5Affixes : bookState.cardAffixes;
  const prev = targetStore[cardId];
  if (h && typeof h.mergeRolledAffixes === "function") {
    const merged = h.mergeRolledAffixes(prev, rolled, hasAlt);
    const entry = merged && merged.entry ? merged.entry : merged;
    if (entry && typeof entry === "object") {
      targetStore[cardId] = entry;
      if (useV5Store) bookState.cardAffixes[cardId] = entry;
    }
    return merged?.outcomes || null;
  }
  // Fallback (no helpers): keep the higher rank, equip if a slot is free.
  const maxSlots = hasAlt ? 2 : 1;
  const unlocked = Array.isArray(prev?.unlocked) ? prev.unlocked.map((a) => ({ ...a })) : [];
  const equipped = Array.isArray(prev?.equipped) ? [...prev.equipped] : [];
  for (const r of rolled) {
    const hit = unlocked.find((a) => a.id === r.id);
    if (!hit) {
      unlocked.push({ id: r.id, rank: r.rank });
      if (equipped.length < maxSlots) equipped.push(r.id);
    } else if (AFFIX_RANKS.indexOf(r.rank) > AFFIX_RANKS.indexOf(hit.rank)) {
      hit.rank = r.rank;
    }
  }
  targetStore[cardId] = { unlocked, equipped };
  return null;
}

function cloneRolledAffixes(list) {
  if (!Array.isArray(list) || list.length === 0) return [];
  return list
    .filter((a) => a && typeof a.id === "string" && a.id)
    .map((a) => ({ id: a.id, rank: a.rank || "A" }));
}

function primarySubAffixDescriptor(rolled) {
  const list = cloneRolledAffixes(rolled);
  if (list.length === 0) return null;
  return describeSubAffix(list[0]) || {
    id: list[0].id,
    rank: list[0].rank,
    name: AFFIX_NAMES[list[0].id] || list[0].id,
    short: `${AFFIX_NAMES[list[0].id] || list[0].id} ${list[0].rank}`,
    text: "",
    detail: "",
    accent: "var(--rar-a)",
  };
}

function rollAffixes(ctx, card, variant, random) {
  const h = ctx?.helpers;
  if (!h || typeof h.rollAffixesForPull !== "function") return [];
  if (!DECK_TYPES.includes(card?.type) || NON_AFFIX_RANKS.has(rankKey(card))) return [];
  const rolled = h.rollAffixesForPull(card, variant, random);
  return Array.isArray(rolled) ? rolled.filter((a) => a && a.id) : [];
}

/** collection +1, delta.cards, and the pull's universal affixes. */
function grantCard(bookState, ctx, delta, cardId, variant = "normal", random = rng(ctx), preRolled = null) {
  const card = catalogGet(ctx, cardId);
  if (!card || card.type === "gm") return null;
  const v = variant === "alt" ? "alt" : "normal";
  addCollection(delta, card.id, v, 1);
  delta.cards.push({ id: String(card.id), variant: v });
  const pre = cloneRolledAffixes(preRolled);
  const rolled = pre.length > 0 ? pre : rollAffixes(ctx, card, v, random);
  const affixOutcomes = rolled.length ? (mergeAffixes(bookState, ctx, String(card.id), rolled, v) || []) : [];
  return {
    id: String(card.id),
    variant: v,
    rank: rankKey(card),
    type: card.type || "slot",
    name: cardName(ctx, card.id),
    rolledAffixes: rolled,
    v5SubAffix: primarySubAffixDescriptor(rolled),
    affixOutcomes,
  };
}

/** Regular pool (non-gm, non-reserved; API pre-filters 014 severed cards). */
function regularPool(ctx, types = DECK_TYPES) {
  const given = Array.isArray(ctx?.regularCards) && ctx.regularCards.length > 0
    ? ctx.regularCards.map((c) => (typeof c === "string" ? catalogGet(ctx, c) : c))
    : catalogValues(ctx);
  return given.filter((c) => c && types.includes(c.type) && !RESERVED_CARD_IDS.has(String(c.id)));
}

function pickByRank(pool, weights, random, exclude = null) {
  const avail = exclude ? pool.filter((c) => !exclude.has(String(c.id))) : pool;
  if (avail.length === 0) return null;
  if (!weights) return pickOne(avail, random);
  const byRank = new Map();
  for (const c of avail) {
    const r = rankKey(c);
    if (!byRank.has(r)) byRank.set(r, []);
    byRank.get(r).push(c);
  }
  const entries = [...byRank.entries()].map(([r, list]) => [list, Number(weights[r] || 0)]);
  const list = pickWeighted(entries, random) || avail;
  return pickOne(list, random);
}

const POOL_WEIGHTS = Object.freeze({ SS: 2, S: 6, A: 14, B: 40, C: 50, D: 60, E: 60, F: 60, G: 60, H: 60, "—": 40 });
const SPELL_RANK_WEIGHTS = Object.freeze({ SS: 1, S: 2, A: 4, B: 6, C: 8, D: 10, E: 11, F: 12, G: 13 });

function randomSpellId(random, ids = null) {
  const list = ids || SPELL_ORDER;
  return pickWeighted(list.map((id) => [id, SPELL_RANK_WEIGHTS[SPELLS[id].rank] || 5]), random);
}

/* ====================================================================== */
/* 1. Spell catalogue                                                      */
/* ====================================================================== */

const spell = (id, name, rank, phase, group, text, extra = {}) =>
  Object.freeze({ id, name, rank, phase, group, text, needsTarget: null, ...extra });

/** Whether a spell can be cast inside a duel (pure battle spells + dual-use movement/escape spells). */
export function isBattleSpellDef(def) {
  return Boolean(def && (def.phase === "battle" || def.battleGroup));
}

/** needsTarget: "ownedCard" (owned slot/item) | "duplicateCard" (owned slot/item with >=2 copies) | "regularCard" (any regular slot/item) */
export const SPELLS = Object.freeze({
  // tool (10)
  1024: spell("1024", "看破", "B", "tool", "tool", "优先觉醒 1 条未有的副词条，种类齐全后随机升 1 阶", { needsTarget: "ownedCard" }),
  1037: spell("1037", "再生", "E", "tool", "tool", "优先补满 B-H 耗材；否则留普通/异画各1张，余卡换金", { needsTarget: "ownedCard" }),
  1032: spell("1032", "宝签", "F", "tool", "tool", "随机变出一张常规卡"),
  1010: spell("1010", "拟态", "SS", "tool", "tool", "复制一张已持有的常规非 SS、非限定卡（突破 +1 张）", { needsTarget: "ownedCard" }),
  1020: spell("1020", "赝品", "B", "tool", "tool", "换指定包券和25金币，留手有45%机会挡盗并眩晕"),
  1034: spell("1034", "净化", "D", "tool", "tool", "净化岛上异常、修复故障或化解负面获 25 金币"),
  1030: spell("1030", "路标", "D", "tool", "tool", "接下来 3 包，指定那张卡更容易出现", { needsTarget: "regularCard" }),
  1031: spell("1031", "解析", "E", "tool", "tool", "得到一条保留卡事件线索，下一包多开 1 张"),
  1038: spell("1038", "名单", "F", "tool", "tool", "下次随机开包未收录卡权重 ×2，名单不叠加，可能获得线索"),
  1040: spell("1040", "通讯", "C", "tool", "tool", "获赠一张未收录的 B/A 级指定卡"),
  // start (6 — 1005/1039/1016/1009 are dual-use inside duels!)
  1005: spell("1005", "磁力", "B", "start", "start", "打开名单飞往目标猎人开战；对决中控住对手并震落 1 卡", {
    starts: "battle", mode: "magnet", battleGroup: "steal",
    battleText: "磁力 ON！控住对手 2 回合禁逃，并震落 1 张口袋卡",
  }),
  1017: spell("1017", "冲突", "C", "start", "start", "找上一名更强、口袋更鼓的对手", { starts: "battle", mode: "clash" }),
  1027: spell("1027", "追踪", "C", "start", "start", "再次找到上一次交手的对手，开局明牌（没有记录时无法施放）", { starts: "battle", mode: "track" }),
  1039: spell("1039", "同行", "A", "start", "start", "打开同行名单飞往玩家或人物；对决中必带战利品脱身", {
    starts: "event", mode: "accompany", battleGroup: "escape",
    battleText: "同行 ON！100% 带走全部战利品瞬移脱身，旅途 +50",
  }),
  1016: spell("1016", "漂流", "A", "start", "start", "优先未访事件（限定 ×4）；对决带战利品脱身并得 20 金币", {
    starts: "event", mode: "drift", battleGroup: "escape",
    battleText: "漂流 ON！100% 带走全部战利品脱身，并拾获 20 金币",
  }),
  1009: spell("1009", "再来", "B", "start", "start", "飞回曾到过的地方；对决中 100% 带卡传回商店", {
    starts: "event", mode: "revisit", battleGroup: "escape",
    battleText: "再来 ON！100% 带走全部战利品传回玛莎多拉",
  }),
  // battle · peek (5)
  1001: spell("1001", "偷窥", "E", "battle", "peek", "看穿对手钱袋并翻开 2 张口袋卡（可点击放大）"),
  1002: spell("1002", "透视", "C", "battle", "peek", "翻开对手整页口袋卡（全部可点击放大）"),
  1015: spell("1015", "念视", "A", "battle", "peek", "翻开全部卡页与钱袋，本场全程预知对手意图"),
  1033: spell("1033", "紧贴", "A", "battle", "peek", "看穿整页与意图，之后偷窃可精准指定或直取最稀有卡"),
  1036: spell("1036", "神眼", "SS", "battle", "peek", "翻开一切并震晕 1 回合，下次偷窃必取最稀有且不加警戒"),
  // battle · steal / disrupt (9)
  1006: spell("1006", "扒手", "B", "battle", "steal", "随机偷走对手 1 张口袋卡"),
  1007: spell("1007", "窃盗", "S", "battle", "steal", "精准偷取 1 张已翻开卡（暗牌优先偷指定卡）", { canTargetPouch: true }),
  1021: spell("1021", "强夺", "S", "battle", "steal", "无视防壁硬抢最稀有卡（已翻开时可指定目标）", { canTargetPouch: true }),
  1011: spell("1011", "复制", "S", "battle", "steal", "复制 1 张口袋卡收入战利品，不增加对手警戒", { canTargetPouch: true }),
  1008: spell("1008", "交换", "A", "battle", "steal", "战利品/石头/赝品换对手最稀有或指定的 1 张卡", { canTargetPouch: true }),
  1018: spell("1018", "征收", "S", "battle", "steal", "抄走对手一半钱袋并偷取 1 张口袋卡", { canTargetPouch: true }),
  1028: spell("1028", "投石", "C", "battle", "steal", "击碎防壁并砸落 15 金币；无壁时震翻 1 张暗牌"),
  1029: spell("1029", "凶弹", "B", "battle", "steal", "击穿防壁、震晕 1 回合并砸落 20 金币"),
  1022: spell("1022", "堕落", "B", "battle", "steal", "令对手震晕 1 回合，警戒直降 2 格"),
  // battle · guard (6)
  1003: spell("1003", "防壁", "D", "battle", "guard", "挡下对手下一次反抢或攻击"),
  1019: spell("1019", "城门", "C", "battle", "guard", "挡下对手接下来 2 次反抢或攻击"),
  1004: spell("1004", "反射", "A", "battle", "guard", "反弹下次攻击夺最稀有卡；破绽/蓄力时一击反杀"),
  1025: spell("1025", "暗幕", "D", "battle", "guard", "2 回合内窥探失效、反抢半数落空、徒步逃跑 +25%"),
  1026: spell("1026", "圣水", "A", "battle", "guard", "本场常驻护罩，自动挡下 3 次攻击"),
  1035: spell("1035", "坚牢", "S", "battle", "guard", "本场锁死战利品袋不被抢毁，且免疫左迁驱逐"),
  // battle · escape / banish (4)
  1023: spell("1023", "妥协", "A", "battle", "escape", "握手言和：100% 带走全部战利品与对手一半钱袋"),
  1014: spell("1014", "离开", "S", "battle", "escape", "把对手逐出岛屿，立即洗劫完胜并全收钱袋"),
  1012: spell("1012", "左迁", "B", "battle", "escape", "把对手送到岛上某处，100% 带着全部战利品脱身"),
  1013: spell("1013", "初心", "A", "battle", "escape", "把对手送回起点，他慌乱中额外掉下 1 张卡归你"),
});

export const SPELL_ORDER = Object.freeze([
  "1024", "1037", "1032", "1010", "1020", "1034", "1030", "1031", "1038", "1040",
  "1005", "1017", "1027", "1039", "1016", "1009",
  "1036", "1015", "1033", "1002", "1001",
  "1021", "1007", "1018", "1011", "1008", "1006", "1029", "1022", "1028",
  "1035", "1004", "1026", "1019", "1025", "1003",
  "1014", "1013", "1023", "1012",
]);

const MOVE_SPELLS = new Set(["1005", "1039", "1016"]);
const PEEK_SPELLS = ["1001", "1002", "1015"];

/** Available copies of one spell: every copy in the collection minus spellsUsed. */
function spellCount(bookState, ctx, spellId) {
  const used = Math.max(0, Math.floor(Number(bookState?.spellsUsed?.[spellId]) || 0));
  return copiesOf(ctx?.collection, spellId) - used;
}

export function spellInventory(collection, bookState, catalogById) {
  const used = bookState?.spellsUsed || {};
  const out = [];
  for (const id of SPELL_ORDER) {
    const def = SPELLS[id];
    const count = copiesOf(collection, id) - Math.max(0, Math.floor(Number(used[id]) || 0));
    if (count <= 0) continue;
    const card = catalogById instanceof Map ? catalogById.get(id) : catalogById?.[id];
    out.push({
      id,
      name: card?.name || def.name,
      count,
      phase: def.phase,
      group: def.group,
      battleGroup: def.battleGroup || (def.phase === "battle" ? def.group : null),
      text: def.text,
      battleText: def.battleText || def.text,
      needsTarget: def.needsTarget,
      canTargetPouch: Boolean(def.canTargetPouch),
      rank: card?.rank || def.rank,
    });
  }
  return out;
}

/** Consume one copy (spellsUsed only; the collection never regresses). */
function consumeSpell(bookState, spellId, ctx, delta, { free = false } = {}) {
  if (!free) bookState.spellsUsed[spellId] = Math.max(0, Math.floor(Number(bookState.spellsUsed[spellId]) || 0)) + 1;
  bookState.stats.spellsCast = (Number(bookState.stats.spellsCast) || 0) + 1;
  if (MOVE_SPELLS.has(spellId)) addEvent(delta, "moveSpell", 1);
  if (spellId === "1034") defuseCountdown(bookState, delta, "「净化」洗去了念弹，生命之音解除。");
}

function requireTarget(ctx, cardId, def, { owned = true, allowReserved = true } = {}) {
  if (cardId === undefined || cardId === null || cardId === "") {
    throw fail("SPELL_TARGET_REQUIRED", `「${def.name}」需要先选一张卡`, 400);
  }
  const card = catalogGet(ctx, cardId);
  if (!card || !DECK_TYPES.includes(card.type)) throw fail("SPELL_TARGET_INVALID", "这张卡不能作为目标", 400);
  if (!allowReserved && RESERVED_CARD_IDS.has(String(card.id))) {
    throw fail("SPELL_TARGET_INVALID", "事件限定卡不能作为目标", 400);
  }
  if (owned && !ownsCard(ctx, card.id)) throw fail("SPELL_TARGET_INVALID", "你还没有这张卡", 400);
  return card;
}

const RECYCLE_COINS = Object.freeze({ SS: 60, S: 40, A: 24, B: 14, C: 10, D: 8, E: 6, F: 6, G: 4, H: 4 });

/** Pick a reserved-card event as a clue (prefers ones not won yet). */
function pickClue(bookState, ctx, random) {
  const adv = bookState.adventure;
  const open = RESERVED_EVENT_IDS.filter((id) => !ownsCard(ctx, EVENTS[id].cardId) && id !== bookState.effects.clue);
  if (open.length === 0) return null;
  return pickWeighted(open.map((id) => [id, adv.visited.includes(id) ? 1 : 2]), random);
}

/**
 * Cast a tool or start spell.
 * @returns Delta & { spellId, battle?: BattleView, event?: EventView, affix?, signpost?, clue? }
 */
export function castSpell(bookState, { spellId, cardId = null, travelTarget = null } = {}, ctx = {}) {
  const adv = ensureBook(bookState);
  const id = String(spellId ?? "");
  const def = SPELLS[id];
  if (!def) throw fail("SPELL_UNKNOWN", "没有这张咒语", 400);
  if (def.phase === "battle") throw fail("SPELL_WRONG_PHASE", `「${def.name}」只能在对决中施放`, 400);
  if (spellCount(bookState, ctx, id) <= 0) throw fail("SPELL_UNAVAILABLE", `没有可用的「${def.name}」`, 409);
  if (def.phase === "start" && (adv.battle || adv.event)) {
    throw fail("ADVENTURE_BUSY", "先了结眼前的对决或事件", 409);
  }
  const random = rng(ctx);
  const delta = emptyDelta();
  const extra = {};
  const consume = () => consumeSpell(bookState, id, ctx, delta);

  switch (id) {
    case "1024": {
      const card = requireTarget(ctx, cardId, def);
      if (NON_AFFIX_RANKS.has(rankKey(card))) {
        throw fail("SPELL_TARGET_INVALID", "E 级及以下卡牌不带词条，无法使用「看破」", 400);
      }
      const v5Unlocked = bookState.v5Affixes?.[card.id]?.unlocked || [];
      const legacyUnlocked = bookState.cardAffixes?.[card.id]?.unlocked || [];
      const unlockedList = v5Unlocked.length ? v5Unlocked : legacyUnlocked;
      const have = new Set(unlockedList.map((a) => a.id));
      const allMaxed = SUB_AFFIX_IDS.every((id) => v5Unlocked.some((a) => a.id === id && a.rank === "SS"));
      if (allMaxed) {
        throw fail("SPELL_TARGET_INVALID", "这张卡的所有副词条均已满阶，无需再使用「看破」", 409);
      }
      const hasAlt = copiesOf(ctx.collection, card.id, "alt") > 0
        || (Array.isArray(bookState.catalogAltUnlocked) && bookState.catalogAltUnlocked.includes(String(card.id)));
      const variant = hasAlt ? "alt" : "normal";
      let pick = null;
      if (ctx.helpers?.usesV5Affixes) {
        const missing = SUB_AFFIX_IDS.filter((id) => !v5Unlocked.some((a) => a.id === id));
        if (missing.length) {
          pick = rollSubAffixV5({ variant, guaranteed: true, random, excludeIds: v5Unlocked.map((a) => a.id) });
        } else {
          const next = pickOne(v5Unlocked.filter((a) => a.rank !== "SS"), random);
          if (next) pick = { id: next.id, rank: upgradeSubAffixRank(next.rank) };
        }
      } else {
        // Keep the integrator's own legacy affix vocabulary.
        for (let i = 0; i < 8 && !pick; i += 1) {
          const rolled = rollAffixes(ctx, card, variant, random);
          pick = rolled.find((a) => !have.has(a.id)) || (i === 7 ? rolled[0] || null : null);
        }
      }
      consume();
      if (pick) {
        mergeAffixes(bookState, ctx, String(card.id), [pick], variant);
        extra.affix = { cardId: String(card.id), id: pick.id, rank: pick.rank };
        appendText(delta, `「${card.name}」刷出了 ${pick.rank} 阶「${AFFIX_NAMES[pick.id] || pick.id}」。`);
      } else {
        appendText(delta, `「${card.name}」没有显出新的词条。`);
      }
      break;
    }
    case "1037": {
      const card = requireTarget(ctx, cardId, def);
      const cStock = bookState.consumables?.[String(card.id)];
      const refillableRank = ["B", "C", "D", "E", "F", "G", "H"].includes(rankKey(card));
      const slimExhausted = String(card.id) === "066"
        && (bookState.activeOverlays || []).filter((o) => o?.kind === "slim_zero_page" && !o.expiresAt).length >= 3;
      if (cStock && refillableRank && !slimExhausted && cStock.remaining >= 0 && cStock.remaining < cStock.max && !cStock.lockedByRepair) {
        consume();
        cStock.remaining = cStock.max;
        appendText(delta, `再生生效！「${card.name}」恢复满额 ${cStock.max}/${cStock.max}！`);
        break;
      }
      const normal = copiesOf(ctx.collection, card.id, "normal");
      const alt = copiesOf(ctx.collection, card.id, "alt");
      const extraNormal = Math.max(0, normal - 1);
      const extraAlt = Math.max(0, alt - 1);
      if (extraNormal + extraAlt <= 0) throw fail("SPELL_TARGET_INVALID", "这张卡没有多余的重复副本（或可补满的 B 级及以下消耗品）", 400);
      consume();
      const per = RECYCLE_COINS[rankKey(card)] ?? 4;
      const coins = extraNormal * per + extraAlt * per * 2;
      if (extraNormal) addCollection(delta, card.id, "normal", -extraNormal);
      if (extraAlt) addCollection(delta, card.id, "alt", -extraAlt);
      delta.coins += coins;
      appendText(delta, `${extraNormal + extraAlt} 张多余的「${card.name}」换成了 ${coins} 金币。`);
      break;
    }
    case "1032": {
      consume();
      const card = pickByRank(regularPool(ctx), POOL_WEIGHTS, random);
      if (card && grantCard(bookState, ctx, delta, card.id, "normal", random)) {
        appendText(delta, `宝签化作了「${card.name}」。`);
      } else {
        delta.coins += 20;
        appendText(delta, "宝签化作了 20 金币。");
      }
      break;
    }
    case "1010": {
      const card = requireTarget(ctx, cardId, def, { allowReserved: false });
      if (rankKey(card) === "SS") throw fail("SPELL_TARGET_INVALID", "「拟态」不能复制 SS 级卡牌", 400);
      consume();
      grantCard(bookState, ctx, delta, card.id, "normal", random);
      appendText(delta, `拟态变出 1 张「${card.name}」（突破进度 +1 张）！`);
      break;
    }
    case "1020": {
      consume();
      addPack(delta, "pure_slot");
      delta.coins += 25;
      appendText(delta, "赝品换来指定包券 1 张与 25 金币。");
      break;
    }
    case "1034": {
      consume();
      let didSpecial = false;
      if ((cardId === "163" || !cardId) && ownsCard(ctx, "163") && !ownsCard(ctx, "263") && !bookState.villagerHealed) {
        bookState.villagerHealed = true;
        grantCard(bookState, ctx, delta, "263", "normal", random);
        delta.coins += 25;
        extra.healedVillager = true;
        appendText(delta, "「净化」驱散了怪疾！「163 生病的村民」痊愈蜕变为「263 健康的村民」，村民感恩送上 25 金币！");
        didSpecial = true;
      }
      if (bookState.widgets?.["072"]?.custom?.broken) {
        bookState.widgets["072"].custom.broken = false;
        extra.repairedMachine = true;
        if (!didSpecial) delta.coins += 25;
        appendText(delta, "「净化」修好了故障的疯狂博士整形机器，并获赠 25 金币！");
        didSpecial = true;
      }
      if (!didSpecial) {
        delta.coins += 25;
        appendText(delta, "清澄念光净化周身负面状态，获赠 25 金币。");
      }
      break;
    }
    case "1030": {
      const card = requireTarget(ctx, cardId, def, { owned: false, allowReserved: false });
      if (Array.isArray(ctx.regularCards) && ctx.regularCards.length > 0
        && !regularPool(ctx).some((c) => String(c.id) === String(card.id))) {
        throw fail("SPELL_TARGET_INVALID", "这张卡不在常规卡池里", 400);
      }
      consume();
      bookState.effects.signpost = { cardId: String(card.id), packsLeft: 3 };
      extra.signpost = { ...bookState.effects.signpost };
      appendText(delta, `路标指向「${card.name}」，接下来 3 包它更容易出现。`);
      break;
    }
    case "1031": {
      const prevExtra = Number(bookState.effects.nextPack.extraCards) || 0;
      if (prevExtra >= 3) {
        throw fail("SPELL_CAP_REACHED", "下一包多开已达上限（最多叠加 3 张），请先拆包后再施放「解析」。", 409);
      }
      consume();
      const clue = pickClue(bookState, ctx, random);
      if (clue) bookState.effects.clue = clue;
      const nextExtra = Math.min(3, prevExtra + 1);
      bookState.effects.nextPack.extraCards = nextExtra;
      if (nextExtra > prevExtra) {
        const sources = Array.isArray(bookState.effects.nextPack.extraSources)
          ? [...bookState.effects.nextPack.extraSources]
          : [];
        sources.push("咒语「解析」");
        bookState.effects.nextPack.extraSources = sources.slice(-5);
      }
      extra.clue = clue;
      appendText(delta, clue ? `解析出线索：${EVENTS[clue].title}。` : "保留卡的传闻都已查明。");
      appendText(delta, "下一包多开 1 张。");
      break;
    }
    case "1038": {
      consume();
      const clue = pickClue(bookState, ctx, random);
      if (clue) bookState.effects.clue = clue;
      bookState.effects.nextPack.unownedBoost = true;
      extra.clue = clue;
      appendText(delta, "下次随机开包时，未收录卡的权重翻倍，可与掌上恐龙配合。");
      appendText(delta, clue ? `名单上提到：${EVENTS[clue].title}。` : "");
      break;
    }
    case "1040": {
      consume();
      const pool = regularPool(ctx, ["slot"]).filter((c) => ["A", "B"].includes(rankKey(c)));
      const unlockedSet = new Set(Array.isArray(bookState?.catalogUnlocked) ? bookState.catalogUnlocked.map(String) : []);
      const unowned = pool.filter((c) => !ownsCard(ctx, c.id) && !unlockedSet.has(String(c.id)));
      const card = pickOne(unowned.length ? unowned : pool, random);
      if (card && grantCard(bookState, ctx, delta, card.id, "normal", random)) {
        appendText(delta, `通讯那头的猎人寄来了「${card.name}」。`);
      } else {
        delta.coins += 30;
        appendText(delta, "通讯那头的猎人寄来了 30 金币。");
      }
      break;
    }
    case "1005":
    case "1017":
    case "1027": {
      if (id === "1027" && (!adv.lastNpc || !NPCS[adv.lastNpc])) {
        throw fail("SPELL_NO_TARGET", "还没有上一次交手的对手，无法施放「追踪」", 409);
      }
      if (id === "1005" && travelTarget && travelTarget !== "random:battle") {
        resolveTravelTarget(bookState, id, String(travelTarget), consume, delta, extra, ctx);
        break;
      }
      consume();
      const state = startBattle(bookState, { mode: def.mode }, ctx);
      const npc = NPCS[state.npcId];
      extra.battle = battleView(state, { ...ctx, bookState });
      appendText(delta, `${npc.name}出现在你面前。`);
      break;
    }
    case "1039":
    case "1016":
    case "1009": {
      if (id === "1039" && travelTarget && travelTarget !== "random:event") {
        resolveTravelTarget(bookState, id, String(travelTarget), consume, delta, extra, ctx);
        break;
      }
      if (id === "1009" && adv.visited.filter((e) => EVENTS[e]).length === 0) {
        throw fail("SPELL_NO_TARGET", "还没有到过任何地方", 409);
      }
      consume();
      const state = startEvent(bookState, { mode: def.mode }, ctx);
      extra.event = eventView(state, { ...ctx, bookState });
      appendText(delta, `你来到了「${EVENTS[state.id].title}」。`);
      break;
    }
    default:
      throw fail("SPELL_UNKNOWN", "没有这张咒语", 400);
  }
  return Object.assign(delta, { spellId: id }, extra);
}

/* ====================================================================== */
/* 2. Battles (Pure 5-beat Hunter Heist Duels — no HP/resolve bar)        */
/* ====================================================================== */

export const DEFAULT_BATTLE_MODS = Object.freeze({
  shields: 0, reflectOnBlock: false, wallToReflect: false, seeIntent: false, revealCards: 0,
  fleeBonus: 0, alwaysFlee: false, dropLootOnFlee: false, hideStart: false, stealBonusCoins: 0,
  ignoreWall: false, firstSpellFreeChance: 0, npcWontSteal: false, counterOnSteal: false,
  immuneTeleport: false, rememberNpc: false, doubleCast: false, stealCount: 1, stealPriorityRare: false,
  startStun: false, firstRobImmune: false, swapBest: false, peekSpellAfter: false, shieldBreak: false,
  curseTransfer: false, allies: 0, probe: false, revengeReady: false, questStacks: 0,
  firstTurnRandomEnemy: false, stealChooseCard: false, stoneDecoy: false,
  muscleDuelBoost: false, firstStrikePierce: false, duelCoinMult: 1, startWolfWeaken: 0,
  walletProtect: false, fortressStart: false, fakeArmorDecoy: false, counterStunOnSteal: false,
  firstStrikeIgnoreWall: false, soulEscapePct: 0, paladinLuckBonus: 0, duelBonusCoins: {},
});

const BATTLE_MAX_TURNS = 5;
const MAX_ALERT = 3;
const WALLET_STEAL_PCT = 0.1;
const WALLET_STEAL_CAP = 30;

/** Eleven existing opponents plus two practice-only instructors. */
export const NPCS = Object.freeze({
  bisky: Object.freeze({
    id: "bisky", name: "比司吉", title: "念的导师", tier: 1, personality: "mentor",
    portraitKey: "npc-bisky", greet: "小杰、奇犽，先接住我的拳！",
    intents: { steal: 1 }, leaveAtCards: 0, leaveChance: 0, tutorialOnly: true,
  }),
  hisoka: Object.freeze({
    id: "hisoka", name: "西索", title: "魔术师", tier: 2, personality: "tricky",
    portraitKey: "npc-hisoka", greet: "你看见藏在牌后的念线了吗？",
    intents: { steal: 2, rob: 1 }, leaveAtCards: 0, leaveChance: 0, tutorialOnly: true,
  }),
  pickpocket: Object.freeze({
    id: "pickpocket", name: "河滩扒手", title: "专挑新手的扒手", tier: 1, personality: "greedy",
    portraitKey: "npc-pickpocket", greet: "哟，新来的？口袋挺鼓啊。",
    intents: { steal: 5, peek: 2, wall: 1 }, leaveAtCards: 1, leaveChance: 0.35,
  }),
  rookie: Object.freeze({
    id: "rookie", name: "落单的新手玩家", title: "刚登岛的新手", tier: 1, personality: "timid",
    portraitKey: "npc-rookie", greet: "别、别过来！我也是有咒语的！",
    intents: { wall: 4, steal: 2, peek: 1 }, leaveAtCards: 1, leaveChance: 0.5,
  }),
  forger: Object.freeze({
    id: "forger", name: "夜市赝品师", title: "以假乱真的摊主", tier: 1, personality: "tricky",
    portraitKey: "npc-forger", greet: "看看我的货？真的假的，你分得清吗。",
    intents: { wall: 3, steal: 2, peek: 2, break: 1 }, leaveAtCards: 1, leaveChance: 0.3,
  }),
  bounty_hunter: Object.freeze({
    id: "bounty_hunter", name: "磁力赏金猎人", title: "受雇抢卡的猎人", tier: 2, personality: "hunter",
    portraitKey: "npc-bounty-hunter", greet: "有人出钱买你的卡，抱歉了。",
    intents: { steal: 4, rob: 2, peek: 2, wall: 1, teleport: 0.5 }, leaveAtCards: 0, leaveChance: 0,
  }),
  bara: Object.freeze({
    id: "bara", name: "巴拉", title: "炸弹魔的同伙", tier: 2, personality: "brute",
    portraitKey: "npc-bara", greet: "根斯说了，见到落单的就动手。",
    intents: { break: 4, rob: 3, wall: 2 }, leaveAtCards: 0, leaveChance: 0,
  }),
  sub: Object.freeze({
    id: "sub", name: "萨布", title: "炸弹魔的同伙", tier: 2, personality: "schemer",
    portraitKey: "npc-sub", greet: "别紧张，只是想跟你交换点情报。",
    intents: { peek: 3, steal: 3, wall: 2, teleport: 1 }, leaveAtCards: 1, leaveChance: 0.25,
  }),
  gang_boss: Object.freeze({
    id: "gang_boss", name: "猎卡团首领", title: "盘踞城外的玩家团", tier: 3, personality: "boss",
    portraitKey: "npc-gang-boss", greet: "这片地盘上的卡，都得先过我的手。",
    intents: { rob: 3, steal: 3, wall: 2, teleport: 1 }, leaveAtCards: 0, leaveChance: 0,
  }),
  tsezguerra: Object.freeze({
    id: "tsezguerra", name: "绝兹绝拉", title: "受雇入岛的职业猎人", tier: 3, personality: "rival",
    portraitKey: "npc-tsezguerra", greet: "交易谈不拢，那就按岛上的规矩来。",
    intents: { wall: 3, steal: 3, peek: 3, rob: 1 }, leaveAtCards: 1, leaveChance: 0.3,
  }),
  genthru: Object.freeze({
    id: "genthru", name: "根斯", title: "炸弹魔", tier: 3, personality: "bomber",
    portraitKey: "npc-genthru", greet: "来，握个手吧。",
    intents: { charge: 3, rob: 2, steal: 2, break: 2, teleport: 1 }, leaveAtCards: 0, leaveChance: 0,
    intentLabels: { charge: "伸出手要和你握手，掌心的念正在凝聚" },
  }),
  arrogant_riverbank_collector: Object.freeze({
    id: "arrogant_riverbank_collector",
    name: "河滩上的傲慢集卡客",
    title: "带着稀有奇兽卡炫耀的同行",
    tier: 1,
    personality: "greedy",
    portraitKey: "npc-collector",
    greet: "河滩上的傲慢集卡客晃了晃卡册：「刚入手的 A 级奇兽伙伴，你连念视都没有吧？」",
    intents: { steal: 4, wall: 2, peek: 2 },
    leaveAtCards: 0,
    leaveChance: 0,
    tutorialOnly: true,
  }),
  wandering_hunter: Object.freeze({
    id: "wandering_hunter",
    name: "荒野巡游的集卡猎人",
    title: "正在清点口袋的对手",
    tier: 2,
    personality: "hunter",
    portraitKey: "npc-wanderer",
    greet: "荒野巡游的集卡猎人迎面走来，主动亮出了对决架势！",
    intents: { steal: 3, wall: 2, peek: 2, rob: 2 },
    leaveAtCards: 0,
    leaveChance: 0,
  }),
});

const NPC_IDS = Object.keys(NPCS);

const TIER_SETUP = Object.freeze({
  1: { coins: [15, 35], cards: [2, 3], types: ["slot", "item"], alt: 0.03,
    ranks: { B: 10, C: 22, D: 26, E: 22, F: 20, G: 18, H: 14, "—": 8 } },
  2: { coins: [35, 70], cards: [3, 3], types: ["slot"], alt: 0.06,
    ranks: { A: 10, B: 30, C: 30, D: 20, E: 10 } },
  3: { coins: [70, 130], cards: [3, 4], types: ["slot"], alt: 0.12,
    ranks: { SS: 3, S: 14, A: 33, B: 30, C: 12 } },
});

const MODE_TIERS = Object.freeze({
  magnet: { 1: 55, 2: 33, 3: 12 },
  clash: { 2: 45, 3: 55 },
  track: { 1: 55, 2: 33, 3: 12 },
});

const INTENT_LABELS = Object.freeze({
  steal: "准备施放「窃盗」",
  rob: "准备施放「强夺」",
  break: "准备施放「凶弹」",
  wall: "要竖起「防壁」",
  peek: "施放「透视」盯上你的战利品",
  charge: "掌心的念正在凝聚",
  teleport: "准备施放「左迁」",
  leave: "四处张望，想要开溜",
  idle: "按兵不动",
});

const HOSTILE = new Set(["steal", "rob", "break", "teleport"]);
/** Player spells an NPC wall stops (1021 强夺 pierces walls; 1028 投石 breaks walls directly!). */
const WALLED_SPELLS = new Set(["1005", "1006", "1007", "1011", "1008", "1018", "1022"]);

function ensureBattleFields(state) {
  if (!state || !state.npc) return;
  if (!Number.isFinite(Number(state.npc.alert))) state.npc.alert = 0;
  if (!Number.isFinite(Number(state.npc.maxAlert))) state.npc.maxAlert = MAX_ALERT;
  if (!Number.isFinite(Number(state.npc.pinned))) state.npc.pinned = 0;
  if (!state.flags || typeof state.flags !== "object") state.flags = {};
  // Backward compatibility: legacy saves created before resolve removal may hold a "heal" intent.
  if (state.intent?.kind === "heal") {
    state.intent = { kind: state.npc.wall > 0 ? "idle" : "wall" };
  }
}

function battleModsOf(state, ctx) {
  if (state?.rhythm && state.mods) return { ...DEFAULT_BATTLE_MODS, ...state.mods };
  const src = ctx?.battleMods && typeof ctx.battleMods === "object" ? ctx.battleMods : state?.mods || {};
  return { ...DEFAULT_BATTLE_MODS, ...src };
}

function duelBonusCoins(mods, cardId) {
  const table = mods?.duelBonusCoins;
  if (!table || typeof table !== "object") return 0;
  return Math.max(0, Math.floor(Number(table[cardId]) || 0));
}

function awardDuelBonusCoins(state, mods, cardId, say, text) {
  const amount = duelBonusCoins(mods, cardId);
  if (amount <= 0) return 0;
  state.loot.coins += amount;
  if (say && text) say("sys", `${text} +${amount} 金币。`);
  return amount;
}

/** Apply one-time opening effects after the pouch has been rolled. */
export function applyOpeningDuelBonuses(state, mods = {}, say = null) {
  if (!state?.pouch || !state?.loot) return { wolfSnatch: 0, hammerSnatch: 0 };
  const wolfCount = Math.max(0, Math.min(3, Math.floor(Number(mods.startWolfWeaken) || 0)));
  const wolfPer = duelBonusCoins(mods, "598") || 10;
  const wolfSnatch = Math.min(Math.max(0, Number(state.pouch.coins) || 0), wolfCount * wolfPer);
  if (wolfSnatch > 0) {
    state.pouch.coins -= wolfSnatch;
    state.loot.coins += wolfSnatch;
  }
  const hammer = duelBonusCoins(mods, "088");
  const hammerSnatch = Math.min(Math.max(0, Number(state.pouch.coins) || 0), hammer);
  if (hammerSnatch > 0) {
    state.pouch.coins -= hammerSnatch;
    state.loot.coins += hammerSnatch;
  }
  if (say && wolfCount > 0) {
    say(
      "sys",
      `狼群围猎压迫：控住对手 ${wolfCount} 回合${wolfSnatch > 0 ? `，震落 ${wolfSnatch} 金币` : ""}${wolfCount >= 2 ? "并逼露 1 张暗牌" : ""}。`,
    );
  }
  if (say && hammerSnatch > 0) say("sys", `不死的大金槌开局震落 ${hammerSnatch} 金币。`);
  return { wolfSnatch, hammerSnatch };
}

function pickNpc(mode, random) {
  const tiers = MODE_TIERS[mode] || MODE_TIERS.magnet;
  const tier = Number(pickWeighted(Object.entries(tiers).map(([t, w]) => [t, w]), random)) || 1;
  return pickOne(NPC_IDS.filter((id) => NPCS[id].tier === tier && !NPCS[id].tutorialOnly), random) || "pickpocket";
}

function deriveAffixRandom(seedText) {
  let h = 2166136261 >>> 0;
  const str = String(seedText || "gi-affix");
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  let state = (h || 0x9e3779b9) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function rollPouchCards(ctx, tier, count, random, affixSeed = null) {
  const cfg = TIER_SETUP[tier] || TIER_SETUP[1];
  let pool = regularPool(ctx, cfg.types);
  if (pool.length === 0) pool = regularPool(ctx);
  const taken = new Set();
  const cards = [];
  const affixRand = affixSeed ? deriveAffixRandom(affixSeed) : random;
  for (let i = 0; i < count; i += 1) {
    const card = pickByRank(pool, cfg.ranks, random, taken) || pickByRank(pool, null, random, taken);
    if (!card) break;
    taken.add(String(card.id));
    const variant = random() < cfg.alt ? "alt" : "normal";
    const rolledAffixes = rollAffixes(ctx, card, variant, affixRand);
    cards.push({
      id: String(card.id),
      variant,
      rank: rankKey(card),
      type: card.type,
      revealed: false,
      ...(rolledAffixes.length > 0 ? { rolledAffixes } : {}),
    });
  }
  return cards;
}

function rollIntent(state, mods, random) {
  ensureBattleFields(state);
  const npc = NPCS[state.npcId];
  const alert = Math.max(0, Math.min(MAX_ALERT, Math.floor(Number(state.npc.alert) || 0)));
  const hasLoot = (state.loot?.cards?.length || 0) > 0 || (Number(state.loot?.coins) || 0) > 0;
  if (state.npc.charged) return { kind: mods.npcWontSteal ? "break" : "rob", charged: true };
  if (
    alert < MAX_ALERT &&
    state.npc.pinned <= 0 &&
    (state.tally?.steals || 0) > 0 &&
    npc.leaveAtCards > 0 &&
    state.pouch.cards.length <= npc.leaveAtCards &&
    random() < npc.leaveChance
  ) {
    return { kind: "leave" };
  }
  const w = { ...npc.intents };
  delete w.heal;
  if (alert === 0) {
    // 0 松懈: cautious/probing, never launches heavy rob/break/teleport
    if (w.peek) w.peek *= 1.5;
    if (w.wall) w.wall *= 1.4;
    w.rob = 0;
    w.break = 0;
    w.teleport = 0;
  } else if (alert === 1) {
    w.teleport = 0;
  } else if (alert === 2) {
    if (w.rob) w.rob *= 1.5;
    if (w.break) w.break *= 1.4;
    if (w.charge) w.charge *= 1.4;
  } else if (alert >= MAX_ALERT) {
    // 3 破绽!: overextended — guaranteed hostile attack so Reflect counter-kill is deterministic and readable!
    const hostilePool = {};
    if (!mods.npcWontSteal) {
      hostilePool.rob = (w.rob || 1.5) * 2.4;
      hostilePool.steal = (w.steal || 1) * 1.4;
    }
    if (hasLoot) {
      if (w.break) hostilePool.break = w.break * 1.8;
      if (w.teleport && state.turn > 1) hostilePool.teleport = w.teleport * 1.2;
    }
    const kind = pickWeighted(Object.entries(hostilePool), random);
    return { kind: kind || (mods.npcWontSteal ? "break" : "rob") };
  }
  if (mods.npcWontSteal) { w.steal = 0; w.rob = 0; }
  if (state.turn <= 1) w.teleport = 0;
  if (!hasLoot) {
    w.break = 0;
    w.teleport = 0;
  }
  if (state.npc.wall > 0) w.wall = 0;
  const kind = pickWeighted(Object.entries(w), random);
  return { kind: kind || "idle" };
}

function intentKnown(state, mods) {
  return !!(
    mods.seeIntent ||
    state.flags.seeIntent ||
    state.flags.trackedIntentTurn === state.turn ||
    (state.npc?.alert || 0) >= MAX_ALERT ||
    state.npc?.charged
  );
}

function intentLabel(state, intent) {
  const npc = NPCS[state.npcId];
  if (intent.charged) return intent.kind === "break" ? "蓄满了念，准备连毁两件战利品" : "蓄满了念，准备连抢两次";
  return npc?.intentLabels?.[intent.kind] || INTENT_LABELS[intent.kind] || INTENT_LABELS.idle;
}

function revealPouch(state, n, random) {
  const hidden = state.pouch.cards.filter((c) => !c.revealed);
  for (let i = 0; i < n && hidden.length > 0; i += 1) {
    const idx = Math.floor(random() * hidden.length);
    hidden[idx].revealed = true;
    hidden.splice(idx, 1);
  }
}

function revealAll(state) {
  for (const c of state.pouch.cards) c.revealed = true;
  state.pouch.coinsRevealed = true;
}

function bestIndex(list) {
  let best = -1;
  let score = -1;
  list.forEach((c, i) => {
    const s = entryScore(c);
    if (s > score) { score = s; best = i; }
  });
  return best;
}

function worstIndex(list) {
  let worst = -1;
  let score = Infinity;
  list.forEach((c, i) => {
    const s = entryScore(c);
    if (s < score) { score = s; worst = i; }
  });
  return worst;
}

/** Player takes n pouch cards into loot (supports 034 万能问卷 chosenIndex!). */
function takeFromPouch(state, n, { best = false, slotFirst = false, chosenIndex = null } = {}, random) {
  const taken = [];
  let coins = 0;
  for (let i = 0; i < n; i += 1) {
    const cards = state.pouch.cards;
    if (cards.length > 0) {
      let candidates = cards.map((c, idx) => ({ c, idx }));
      let pick = null;
      if (i === 0 && typeof chosenIndex === "number" && Number.isInteger(chosenIndex) && chosenIndex >= 0 && chosenIndex < cards.length) {
        pick = { c: cards[chosenIndex], idx: chosenIndex };
      } else {
        if (slotFirst && candidates.some(({ c }) => c.type === "slot")) candidates = candidates.filter(({ c }) => c.type === "slot");
        pick = best
          ? candidates[bestIndex(candidates.map(({ c }) => c))]
          : candidates[Math.floor(random() * candidates.length)];
      }
      const [card] = cards.splice(pick.idx, 1);
      const rolledAffixes = cloneRolledAffixes(card.rolledAffixes);
      state.loot.cards.push({
        id: card.id,
        variant: card.variant,
        rank: card.rank,
        type: card.type,
        ...(rolledAffixes.length > 0 ? { rolledAffixes } : {}),
      });
      taken.push(card);
    } else if (state.pouch.coins > 0) {
      const amt = Math.min(state.pouch.coins, 15);
      state.pouch.coins -= amt;
      state.loot.coins += amt;
      coins += amt;
    }
  }
  return { cards: taken, coins };
}

/** Log writer for one action; say.nameOf(id) resolves card names for log lines. */
function makeSay(state, lines, ctx = null) {
  const say = (who, text) => {
    if (!text) return;
    const line = { who, text };
    lines.push(line);
    state.log.push(line);
    if (state.log.length > 24) state.log.splice(0, state.log.length - 24);
  };
  say.nameOf = (id) => cardName(ctx, id);
  return say;
}

/**
 * Start a duel. Stored at bookState.adventure.battle.
 * @param {{mode?: "magnet"|"clash"|"track", npcId?: string}} opts
 */
export function startBattle(bookState, { mode = "magnet", npcId = null } = {}, ctx = {}) {
  const adv = ensureBook(bookState);
  if (adv.battle || adv.event) throw fail("ADVENTURE_BUSY", "先了结眼前的对决或事件", 409);
  const random = rng(ctx);
  const mods = battleModsOf(null, ctx);
  const m = MODE_TIERS[mode] ? mode : "magnet";
  let id = npcId && NPCS[npcId] ? npcId : null;
  let tracked = false;
  if (!id && m === "track" && adv.lastNpc && NPCS[adv.lastNpc]) {
    id = adv.lastNpc;
    tracked = true;
  }
  if (!id) id = pickNpc(m, random);
  const npc = NPCS[id];
  const cfg = TIER_SETUP[npc.tier];
  const clash = m === "clash";
  let coins = randInt(cfg.coins[0], cfg.coins[1], random);
  let count = randInt(cfg.cards[0], cfg.cards[1], random);
  if (clash) {
    coins = Math.round(coins * 1.5);
    count = Math.min(4, count + 1);
  }
  const basePouchCoins = coins;
  const wolfCount = Math.max(0, Math.min(3, Math.floor(Number(mods.startWolfWeaken) || 0)));
  const now = nowOf(ctx);
  const battleId = `battle-${now.toString(36)}-${Math.floor(random() * 1e6).toString(36)}`;
  const state = {
    id: battleId,
    npcId: id,
    mode: m,
    tier: npc.tier,
    duelPresetId: ctx.duelPresetId || null,
    basePouchCoins,
    turn: 1,
    maxTurns: BATTLE_MAX_TURNS,
    startedAt: now,
    npc: {
      alert: clash ? 1 : 0,
      maxAlert: MAX_ALERT,
      pinned: wolfCount,
      stunned: mods.startStun ? 1 : 0,
      wall: 0,
      charged: false,
      aimed: false,
    },
    pouch: { coins, coinsRevealed: false, cards: rollPouchCards(ctx, npc.tier, count, random, `${battleId}:${id}`) },
    loot: { coins: 0, cards: [] },
    player: {
      shields: Math.max(0, Math.floor(Number(mods.shields) || 0)),
      wall: 0, reflect: 0, holyWater: 0, veil: mods.hideStart ? 2 : 0, fortress: !!mods.fortressStart,
    },
    flags: {
      seeIntent: false, lockBest: false, probe: !!mods.probe, freeRolled: false, robImmuneUsed: false,
      revengeUsed: false, revengeBonusAwarded: false, fleeFails: 0, castsThisTurn: 0, trackedIntentTurn: tracked ? 1 : 0,
      stealthNextSteal: false, fakeArmorTriggered: false, fakeDecoyUsed: false, stoneDecoyUsed: false,
      muscleExtraStealUsed: false, firstStrikeSilentUsed: false, firstStrikeBonusAwarded: false, bowEscapeUsed: false,
    },
    walletLost: 0,
    tally: { steals: 0, blocks: 0, deflects: 0, robbed: 0 },
    mods: { ...mods },
    intent: null,
    log: [],
  };
  const opening = applyOpeningDuelBonuses(state, mods);
  if (tracked || (mods.rememberNpc && adv.met.includes(id))) revealAll(state);
  else if (mods.revealCards > 0) revealPouch(state, Math.floor(mods.revealCards), random);
  if (wolfCount >= 2) revealPouch(state, 1, random);
  state.intent = rollIntent(state, mods, random);
  const say = makeSay(state, []);
  say("npc", npc.greet);
  if (tracked) say("sys", "你循着「追踪」的指引找到了他，开局明牌并看穿了他的第一步。");
  if (mods.startStun) say("sys", "不死的大金槌当头一震，对手开局陷入眩晕。");
  if (mods.hideStart) say("sys", "秘密斗篷展开暗幕，撤退通道已打开。");
  if (mods.fortressStart) say("sys", "信念之盾在身前张开坚牢，战利品已受守护。");
  if (wolfCount > 0) {
    say(
      "sys",
      `狼群围猎压迫：控住对手 ${wolfCount} 回合${opening.wolfSnatch > 0 ? `，震落 ${opening.wolfSnatch} 金币` : ""}${wolfCount >= 2 ? "并逼露 1 张暗牌" : ""}。`,
    );
  }
  if (opening.hammerSnatch > 0) say("sys", `不死的大金槌开局震落 ${opening.hammerSnatch} 金币。`);
  adv.battle = state;
  return state;
}

/** Player battle spell. Returns an end result or null. */
function applyPlayerSpell(state, spellId, mods, ctx, delta, random, say, opts = {}) {
  ensureBattleFields(state);
  const def = SPELLS[spellId];
  const npc = NPCS[state.npcId];
  const revenge = mods.revengeReady && !state.flags.revengeUsed ? 2 : 1;
  const baseStealN = Math.max(1, Math.floor(Number(mods.stealCount) || 1)) * revenge;
  const muscleBonusAvailable = Boolean(mods.muscleDuelBoost && !state.flags.muscleExtraStealUsed);
  const takeStealCount = () => {
    if (!muscleBonusAvailable) return baseStealN;
    state.flags.muscleExtraStealUsed = true;
    say("sys", "肌肉增强爆发：顺手多抢 1 张卡！");
    return baseStealN + 1;
  };
  const best = !!(mods.stealPriorityRare || state.flags.lockBest);
  const rawIdx = typeof opts.targetPouchIndex === "number" && Number.isInteger(opts.targetPouchIndex)
    ? opts.targetPouchIndex
    : null;
  const targetCard = rawIdx !== null ? state.pouch.cards[rawIdx] : null;
  const canTargetThisSpell = !!(def.canTargetPouch || mods.stealChooseCard || state.flags.lockBest);
  const chosenIndex = targetCard && (mods.stealChooseCard || opts.allowHiddenTarget || (canTargetThisSpell && targetCard.revealed))
    ? rawIdx
    : null;
  const raiseAlert = (n = 1) => {
    if (state.flags.stealthNextSteal) {
      state.flags.stealthNextSteal = false;
      say("sys", "神眼暗影掩护：这次顺手未惊动对手（警戒 +0）。");
      return;
    }
    if (mods.firstStrikePierce && state.turn === 1 && !state.flags.firstStrikeSilentUsed) {
      state.flags.firstStrikeSilentUsed = true;
      say("sys", "荣耀白枪静音首击：未惊动对手（警戒 +0）。");
      return;
    }
    if (mods.doubleCastZeroAlert && state.flags.castsThisTurn >= 1) {
      say("sys", "满级模型王加持：本回合第 2 张咒语未惊动对手（警戒 +0）。");
      return;
    }
    state.npc.alert = Math.min(state.npc.maxAlert || MAX_ALERT, (state.npc.alert || 0) + n);
  };
  const bonus = () => {
    const b = Math.max(0, Math.floor(Number(mods.stealBonusCoins) || 0));
    if (b > 0) {
      state.loot.coins += b;
      say("sys", `破甲加成：多抢了 ${b} 金币。`);
    }
  };
  const stole = (res) => {
    const stoleCards = res.cards.length > 0;
    if (stoleCards) {
      state.tally.steals += res.cards.length;
      addEvent(delta, "steal", res.cards.length);
    }
    // A full 055 charge is consumed by the first successful card theft only.
    // Empty pouches and coin-only hits must leave the charge untouched.
    if (stoleCards && revenge > 1 && !state.flags.revengeUsed) {
      state.flags.revengeUsed = true;
      say("sys", "复仇商店的怨气爆发，这次偷窃翻倍。");
      if (!state.flags.revengeBonusAwarded) {
        state.flags.revengeBonusAwarded = true;
        awardDuelBonusCoins(state, mods, "055", say, "怨气爆发，额外获得");
      }
    }
  };
  const lootNames = (res, ctxName) => res.cards.map((c) => `「${ctxName(c.id)}」`).join("");

  if (WALLED_SPELLS.has(spellId) && state.npc.wall > 0) {
    if (mods.shieldBreak || mods.muscleDuelBoost || ((mods.firstStrikePierce || mods.firstStrikeIgnoreWall) && state.turn === 1)) {
      state.npc.wall = 0;
      say("sys", "破壁一击：对手的防壁碎了。");
      awardDuelBonusCoins(state, mods, "083", say, "真实之剑破防，额外获得");
    } else if (mods.ignoreWall) {
      say("sys", "你无视了对手的防壁。");
      // Treat the first bypass as a real breach so a standing wall cannot be
      // farmed by repeating harmless attacks in the same turn/battle.
      state.npc.wall = 0;
      awardDuelBonusCoins(state, mods, "083", say, "真实之剑破防，额外获得");
    } else {
      state.npc.wall -= 1;
      say("npc", `「防壁」挡下了你的「${def.name}」。`);
      return null;
    }
  }

  const nameOf = say.nameOf;
  let didStealPouch = false;
  switch (spellId) {
    case "1001":
      revealPouch(state, 2, random);
      state.pouch.coinsRevealed = true;
      say("you", "偷窥得手：看清了他的钱袋和 2 张卡页藏牌，点击卡牌可放大端详。");
      break;
    case "1002":
      for (const c of state.pouch.cards) c.revealed = true;
      say("you", "透视之下，他的整页口袋卡一览无余。");
      break;
    case "1015":
      revealAll(state);
      state.flags.seeIntent = true;
      say("you", "念视看穿了他的整页藏牌与下一步意图！");
      break;
    case "1033":
      revealAll(state);
      state.flags.seeIntent = true;
      state.flags.lockBest = true;
      say("you", "紧贴锁定了他的卡页，之后偷窃直取最稀有卡，也可点卡指定目标。");
      break;
    case "1036":
      revealAll(state);
      state.flags.seeIntent = true;
      state.flags.lockBest = true;
      state.flags.stealthNextSteal = true;
      state.npc.stunned = Math.max(state.npc.stunned, 1);
      say("you", "神眼洞悉全局，他当场失神，你下次偷牌将零警戒得手！");
      break;
    case "1006": {
      const res = takeFromPouch(state, takeStealCount(), { best, chosenIndex }, random);
      if (res.cards.length || res.coins) {
        didStealPouch = true;
        stole(res); bonus(); raiseAlert(1);
        say("you", res.cards.length ? `扒手得手，摸走了${lootNames(res, nameOf)}。` : `扒手摸走了 ${res.coins} 金币。`);
      } else {
        say("you", "他的口袋空空，扒手扑了个空。");
      }
      break;
    }
    case "1007": {
      const res = takeFromPouch(state, takeStealCount(), { best, slotFirst: true, chosenIndex }, random);
      if (res.cards.length || res.coins) {
        didStealPouch = true;
        stole(res); bonus(); raiseAlert(1);
        say("you", res.cards.length ? `窃盗精准得手，偷走了${lootNames(res, nameOf)}！` : `窃盗偷走了 ${res.coins} 金币。`);
      } else {
        say("you", "他的口袋空空，窃盗扑了个空。");
      }
      break;
    }
    case "1021": {
      if (state.npc.wall > 0) {
        state.npc.wall = 0;
        say("sys", "S 级强夺硬生生撕碎了对手的防壁！");
      }
      const res = takeFromPouch(state, takeStealCount(), { best: true, chosenIndex }, random);
      if (state.tutorial && res.cards.length) {
        state.npc.stunned = Math.max(state.npc.stunned, 1);
      }
      if (res.cards.length || res.coins) {
        didStealPouch = true;
        stole(res); bonus(); raiseAlert(1);
        say("you", res.cards.length
          ? state.tutorial
            ? `强夺得手，一把夺走了${lootNames(res, nameOf)}！对手愣在原地，趁现在打出「同行」带卡脱身！`
            : `强夺得手，一把夺走了${lootNames(res, nameOf)}！`
          : `强夺抢走了 ${res.coins} 金币。`);
      } else {
        say("you", "强夺震得他连退几步，可口袋里已经没东西了。");
      }
      break;
    }
    case "1011": {
      const src = chosenIndex !== null && state.pouch.cards[chosenIndex]
        ? state.pouch.cards[chosenIndex]
        : best ? state.pouch.cards[bestIndex(state.pouch.cards)] : pickOne(state.pouch.cards, random);
      if (src) {
        src.revealed = true;
        const rolledAffixes = cloneRolledAffixes(src.rolledAffixes);
        state.loot.cards.push({
          id: src.id,
          variant: src.variant === "alt" ? "alt" : "normal",
          rank: src.rank,
          type: src.type,
          ...(rolledAffixes.length > 0 ? { rolledAffixes } : {}),
        });
        addEvent(delta, "steal", 1);
        state.tally.steals += 1;
        bonus();
        say("you", `无声复制出一张「${nameOf(src.id)}」，对手毫无察觉（警戒 +0）！`);
      } else {
        say("you", "他手上没有可复制的卡。");
      }
      break;
    }
    case "1008": {
      const res = takeFromPouch(state, 1, { best: true, chosenIndex }, random);
      if (res.cards.length) {
        didStealPouch = true;
        const taken = res.cards[0];
        const mine = state.loot.cards.slice(0, -1);
        const hasDecoyItem = ownsCard(ctx, "21449") || (ctx.bookState && spellCount(ctx.bookState, ctx, "1020") > 0);
        if (mine.length > 0 && !hasDecoyItem) {
          const wi = worstIndex(mine);
          const [given] = state.loot.cards.splice(wi, 1);
          state.pouch.cards.push({ ...given, revealed: true });
          say("you", `用「${nameOf(given.id)}」换走了「${nameOf(taken.id)}」。`);
        } else if (hasDecoyItem) {
          say("you", `顺手塞了张假货过去，白换走了「${nameOf(taken.id)}」！`);
        } else {
          say("you", `交换得手，换来了「${nameOf(taken.id)}」。`);
        }
        state.tally.steals += res.cards.length;
        addEvent(delta, "steal", res.cards.length);
        bonus(); raiseAlert(1);
      } else {
        say("you", res.coins ? `交换换来了 ${res.coins} 金币。` : "没有可交换的卡。");
      }
      break;
    }
    case "1018": {
      const half = Math.floor(state.pouch.coins / 2);
      state.pouch.coins -= half;
      state.loot.coins += half;
      const res = takeFromPouch(state, takeStealCount(), { best, chosenIndex }, random);
      didStealPouch = res.cards.length > 0;
      stole(res); bonus(); raiseAlert(1);
      say("you", `征收了 ${half + res.coins} 金币${res.cards.length ? `和${lootNames(res, nameOf)}` : ""}！`);
      break;
    }
    case "1028": {
      const hadWall = state.npc.wall > 0;
      if (hadWall) {
        state.npc.wall = 0;
        say("you", "投石砸碎了他的防壁！");
        awardDuelBonusCoins(state, mods, "083", say, "真实之剑破防，额外获得");
      }
      const hiddenBefore = state.pouch.cards.filter((c) => !c.revealed).length;
      if (!hadWall && hiddenBefore > 0) revealPouch(state, 1, random);
      const revealedOne = !hadWall && hiddenBefore > state.pouch.cards.filter((c) => !c.revealed).length;
      const amt = Math.min(15, state.pouch.coins);
      state.pouch.coins -= amt;
      state.loot.coins += amt;
      bonus(); raiseAlert(1);
      say(
        "you",
        amt > 0
          ? `投石正中，砸落 ${amt} 金币${revealedOne ? "并震翻 1 张暗牌" : ""}！`
          : revealedOne ? "投石震得他手一抖，翻开了 1 张暗牌！" : "投石正中，挑动了对手的神经。",
      );
      break;
    }
    case "1029": {
      const hadWall = state.npc.wall > 0;
      if (hadWall) {
        say("you", "凶弹击穿了他的防壁！");
        awardDuelBonusCoins(state, mods, "083", say, "真实之剑破防，额外获得");
      }
      state.npc.wall = 0;
      const hiddenBefore = state.pouch.cards.filter((c) => !c.revealed).length;
      if (!hadWall && hiddenBefore > 0) revealPouch(state, 1, random);
      const revealedOne = !hadWall && hiddenBefore > state.pouch.cards.filter((c) => !c.revealed).length;
      const amt = Math.min(20, state.pouch.coins);
      state.pouch.coins -= amt;
      state.loot.coins += amt;
      state.npc.stunned = Math.max(state.npc.stunned, 1);
      bonus();
      say(
        "you",
        amt > 0
          ? `凶弹命中！震晕对手并砸落 ${amt} 金币${revealedOne ? "、震翻 1 张暗牌" : ""}！`
          : `凶弹命中！对手被震晕在原地${revealedOne ? "，还震翻了 1 张暗牌" : ""}！`,
      );
      break;
    }
    case "1022":
      state.npc.stunned = Math.max(state.npc.stunned, 1);
      state.npc.alert = Math.max(0, (state.npc.alert || 0) - 2);
      bonus();
      say("you", "堕落缠上了他：下拍动弹不得，警戒也直降 2 格。");
      break;
    case "1005": {
      state.npc.pinned = Math.max(state.npc.pinned || 0, 2);
      const res = takeFromPouch(state, takeStealCount(), { best, chosenIndex }, random);
      if (res.cards.length || res.coins) {
        didStealPouch = res.cards.length > 0;
        stole(res); bonus(); raiseAlert(1);
        say("you", res.cards.length
          ? `磁力牵制住对手退路（2 回合禁逃），顺势吸走${lootNames(res, nameOf)}！`
          : `磁力牵制住对手退路，吸来 ${res.coins} 金币！`);
      } else {
        say("you", "磁力死死牵制住对手，2 回合内无法撤退！");
      }
      break;
    }
    case "1023":
      say("you", "你递出「妥协」，他犹豫片刻，握住了你的手。");
      return "truce";
    case "1003":
      if (mods.wallToReflect) { state.player.reflect += 1; say("you", "圣骑士的首饰让防壁化作反射。"); }
      else { state.player.wall += 1; say("you", "你竖起了防壁。"); }
      break;
    case "1019":
      if (mods.wallToReflect) { state.player.reflect += 2; say("you", "圣骑士的首饰让城门化作两层反射。"); }
      else { state.player.wall += 2; say("you", "城门在你身前落下。"); }
      break;
    case "1004":
      state.player.reflect += 1;
      say("you", "反射之光护在你身前，就等他撞上来。");
      break;
    case "1025":
      state.player.veil = Math.max(state.player.veil, 2);
      say("you", "暗幕笼罩了你（2 回合闪避与逃跑 +25%）。");
      break;
    case "1026":
      state.player.holyWater = Math.max(state.player.holyWater, 3);
      say("you", "圣水护住了你，本场还能挡 3 次。");
      break;
    case "1035":
      state.player.fortress = true;
      say("you", "坚牢封住了你的战利品袋，无人可夺。");
      break;
    case "1014":
      if (ctx?.bookState?.stats) {
        ctx.bookState.stats.opponentsBanished = (Number(ctx.bookState.stats.opponentsBanished) || 0) + 1;
      }
      say("you", `「离开」生效，${npc.name}被逐出了岛屿。`);
      return "win";
    case "1012":
      if (ctx?.bookState?.stats) {
        ctx.bookState.stats.opponentsBanished = (Number(ctx.bookState.stats.opponentsBanished) || 0) + 1;
      }
      say("you", `「左迁」生效，${npc.name}被送到了岛上某处。`);
      return "escaped";
    case "1039":
      delta.accompanyBonus = 50;
      say("you", "「同行」发动！你拎着全部战利品闪跃至下一据点（旅途事件进度 +50）！");
      return "escaped";
    case "1009":
      say("you", "「再来」发动！传送光幕瞬间带你带着全部战利品安全回城！");
      return "escaped";
    case "1016":
      state.loot.coins += 20;
      say("you", "「漂流」发动！你带着战利品随机脱身，落地意外拾获 20 金币！");
      return "escaped";
    case "1013": {
      const res = takeFromPouch(state, 1, {}, random);
      say("you", `「初心」生效，${npc.name}被送回了起点${res.cards.length ? `，慌乱中掉下了「${nameOf(res.cards[0].id)}」` : ""}。`);
      return "left";
    }
    default:
      break;
  }
  if (didStealPouch && chosenIndex !== null) {
    awardDuelBonusCoins(state, mods, "034", say, "万能问卷自选得手，额外获得");
  }
  if (didStealPouch && mods.firstStrikePierce && state.turn === 1 && !state.flags.firstStrikeBonusAwarded) {
    state.flags.firstStrikeBonusAwarded = true;
    awardDuelBonusCoins(state, mods, "unnumbered-white-spear-of-glory", say, "荣耀白枪首偷，额外获得");
  }
  if (didStealPouch && state.pouch.cards.length === 0 && state.tally.steals > 0) {
    say("sys", "对手卡页已被洗劫一空，只能丢下钱袋认栽！");
    return "win";
  }
  return null;
}

/** NPC took something back; loot first, then a little wallet coin (unless 057 walletProtect). */
function npcTake(state, mods, ctx, delta, random, say, budget) {
  const nameOf = say.nameOf;
  const npc = NPCS[state.npcId];
  if (state.loot.cards.length > 0) {
    const idx = state.npc.aimed ? bestIndex(state.loot.cards) : Math.floor(random() * state.loot.cards.length);
    const [card] = state.loot.cards.splice(idx, 1);
    state.pouch.cards.push({ ...card, revealed: true });
    say("npc", `${npc.name}抢回了「${nameOf(card.id)}」。`);
    return true;
  }
  if (state.loot.coins > 0) {
    const amt = Math.min(state.loot.coins, WALLET_STEAL_CAP);
    state.loot.coins -= amt;
    state.pouch.coins += amt;
    say("npc", `${npc.name}抢回了 ${amt} 金币战利品。`);
    return true;
  }
  if (mods.walletProtect) {
    say("sys", "藏身处不动产护住了你的钱袋，对手一分钱也没摸到。");
    return false;
  }
  // One NPC action may take at most min(30, 10% of the wallet it found) in total.
  const amt = budget.left;
  if (amt <= 0) {
    say("npc", `${npc.name}什么也没摸到。`);
    return false;
  }
  budget.left -= amt;
  delta.coins -= amt;
  state.pouch.coins += amt;
  state.walletLost += amt;
  say("npc", `${npc.name}从你钱袋里顺走了 ${amt} 金币。`);
  return true;
}

function deflect(state, kind, count, delta, random, say, { wasCharged = false, paladinLuckBonus = 0 } = {}) {
  ensureBattleFields(state);
  const nameOf = say.nameOf;
  state.tally.deflects += 1;
  addEvent(delta, "deflect", 1);
  if (paladinLuckBonus > 0) {
    const luck = Math.max(0, Math.floor(Number(paladinLuckBonus) || 0));
    delta.luck += luck;
    say("sys", `圣骑士的首饰反射成功，奇运 +${luck}。`);
  }
  if (kind === "teleport") {
    say("sys", "左迁被反射，对手自己被送走了。");
    return "left";
  }
  state.npc.stunned = Math.max(state.npc.stunned, 1);
  let tookCard = false;
  if (kind === "break") {
    state.npc.wall = 0;
    const amt = Math.min(20, state.pouch.coins);
    if (amt > 0) {
      state.pouch.coins -= amt;
      state.loot.coins += amt;
    }
    const res = takeFromPouch(state, 1, { best: true }, random);
    tookCard = res.cards.length > 0;
    if (tookCard) {
      state.tally.steals += res.cards.length;
      addEvent(delta, "steal", res.cards.length);
    }
    say("sys", tookCard
      ? `反射！凶弹反劈回去，顺势抢来${res.cards.map((c) => `「${nameOf(c.id)}」`).join("")}并震晕对手！`
      : amt > 0
        ? `反射！凶弹反劈回去，震落 ${amt} 金币并震晕对手！`
        : "凶弹被反射回去，正中他自己并震晕对手！");
  } else {
    const res = takeFromPouch(state, count, { best: true }, random);
    tookCard = res.cards.length > 0;
    if (tookCard) {
      state.tally.steals += res.cards.length;
      addEvent(delta, "steal", res.cards.length);
    }
    say("sys", res.cards.length
      ? `反射！你反手抢来了${res.cards.map((c) => `「${nameOf(c.id)}」`).join("")}并震晕对手！`
      : `反射！你反手抢来了 ${res.coins} 金币并震晕对手！`);
  }
  if ((state.npc.alert || 0) >= MAX_ALERT || wasCharged) {
    say("sys", "暴怒反杀！完美反射直接击溃对手防线，卡页与钱袋全归你！");
    return "win";
  }
  if (tookCard && state.pouch.cards.length === 0) {
    say("sys", "对手卡页已被洗劫一空，只能丢下钱袋认栽！");
    return "win";
  }
  return null;
}

function npcHostile(state, kind, mods, ctx, delta, random, say, reaction = null) {
  const npc = NPCS[state.npcId];
  const charged = !!state.npc.charged;
  state.npc.charged = false;
  const count = (kind === "rob" ? 2 : 1) * (charged ? 2 : 1);
  const p = state.player;
  if (kind === "teleport" && (mods.immuneTeleport || p.fortress)) {
    say("sys", p.fortress && !mods.immuneTeleport ? "坚牢护住了你的站位，「左迁」失效了。" : "信念之盾让「左迁」失效了。");
    return null;
  }
  if (p.reflect > 0) {
    p.reflect -= 1;
    return deflect(state, kind, count, delta, random, say, { wasCharged: charged, paladinLuckBonus: mods.paladinLuckBonus });
  }
  const block = (what) => {
    state.tally.blocks += 1;
    addEvent(delta, "block", 1);
    say("sys", `${what}挡下了这一击。`);
    if (mods.reflectOnBlock) return deflect(state, kind, count, delta, random, say, { wasCharged: charged, paladinLuckBonus: mods.paladinLuckBonus });
    return null;
  };
  // A veil played in direct response to theft covers this one strike.
  // Passive veils and the classic two-turn spell keep their usual odds.
  if (reaction === "1025" && (kind === "steal" || kind === "rob")) return block("暗幕");
  if (p.wall > 0) { p.wall -= 1; return block("防壁"); }
  if (p.shields > 0) {
    p.shields -= 1;
    if (kind === "steal" || kind === "rob") awardDuelBonusCoins(state, mods, "085", say, "替身之铠挡下盗窃，反击获得");
    return block("念甲防盾");
  }
  if (p.holyWater > 0) { p.holyWater -= 1; return block("圣水"); }
  if (p.fortress && kind !== "teleport") {
    state.tally.blocks += 1;
    addEvent(delta, "block", 1);
    say("sys", "坚牢护住了战利品，他什么也没拿到。");
    return null;
  }
  if (p.veil > 0 && (kind === "steal" || kind === "rob") && random() < 0.5) {
    say("sys", "暗幕之下，他扑了个空。");
    return null;
  }
  if (kind === "teleport") {
    const lost = state.loot.cards.length + (state.loot.coins > 0 ? 1 : 0);
    say("npc", lost > 0 ? `${npc.name}的「左迁」把你送走了，战利品散落一地。` : `${npc.name}的「左迁」把你送走了。`);
    return "lost_loot";
  }
  if (kind === "break") {
    if (mods.curseTransfer) {
      state.npc.wall = 0;
      state.npc.stunned = Math.max(state.npc.stunned, 1);
      const amt = Math.min(15, state.pouch.coins);
      if (amt > 0) {
        state.pouch.coins -= amt;
        state.loot.coins += amt;
      }
      say("sys", amt > 0
        ? `黑暗翡翠把凶弹转嫁回去：震晕对手并震落 ${amt} 金币！`
        : "黑暗翡翠把凶弹转嫁回他身上，对手当场震晕！");
      return null;
    }
    if (state.rhythm) state.rhythm.damage += 1;
    for (let i = 0; i < count; i += 1) {
      if (state.loot.cards.length > 0) {
        const idx = state.npc.aimed ? bestIndex(state.loot.cards) : Math.floor(random() * state.loot.cards.length);
        const [card] = state.loot.cards.splice(idx, 1);
        say("npc", `凶弹毁掉了战利品「${say.nameOf(card.id)}」。`);
      } else if (state.loot.coins > 0) {
        const amt = Math.ceil(state.loot.coins / 2);
        state.loot.coins -= amt;
        say("npc", `凶弹打散了 ${amt} 金币战利品。`);
      } else {
        say("npc", "凶弹落空了。");
        break;
      }
    }
    state.npc.aimed = false;
    return null;
  }
  if (mods.fakeArmorDecoy && !state.flags.fakeArmorTriggered) {
    state.flags.fakeArmorTriggered = true;
    say("sys", "遥控鼠窜出搅局替你挡下一击，你趁乱拉开撤退空当（徒步逃跑 +40%）！");
    return null;
  }
  if (mods.stoneDecoy && !state.flags.stoneDecoyUsed) {
    state.flags.stoneDecoyUsed = true;
    state.npc.stunned = Math.max(state.npc.stunned, 1);
    say("sys", "钓鱼成功！对手兴冲冲偷走的竟然是一块「21449 石头」，气急败坏愣住 1 回合！");
    return null;
  }
  if (!state.flags.fakeDecoyUsed && ctx.bookState && spellCount(ctx.bookState, ctx, "1020") > 0 && random() < 0.45) {
    state.flags.fakeDecoyUsed = true;
    state.npc.stunned = Math.max(state.npc.stunned, 1);
    say("sys", "随身「1020 赝品」暗中掉包，对手偷到一张假卡当场愣住！");
    return null;
  }
  // steal / rob
  if (mods.firstRobImmune && !state.flags.robImmuneUsed) {
    state.flags.robImmuneUsed = true;
    say("sys", "影武者替你挨了这一下，什么也没丢。");
    return null;
  }
  if (state.rhythm) state.rhythm.damage += 1;
  const walletNow = walletOf(ctx, delta) ?? 0;
  const budget = { left: Math.min(WALLET_STEAL_CAP, Math.floor(walletNow * WALLET_STEAL_PCT)) };
  let robbed = 0;
  for (let i = 0; i < count; i += 1) {
    if (npcTake(state, mods, ctx, delta, random, say, budget)) robbed += 1;
  }
  state.npc.aimed = false;
  if (robbed > 0) {
    state.tally.robbed += robbed;
    addEvent(delta, "robbed", robbed);
    if (mods.counterOnSteal) {
      const wasExposed = (state.npc.alert || 0) >= MAX_ALERT;
      const res = takeFromPouch(state, 1, { best: true }, random);
      if (res.cards.length) {
        state.tally.steals += res.cards.length;
        addEvent(delta, "steal", res.cards.length);
      }
      if (mods.counterStunOnSteal) {
        state.npc.stunned = Math.max(state.npc.stunned, 1);
      }
      state.npc.alert = Math.min(state.npc.maxAlert || MAX_ALERT, (state.npc.alert || 0) + 1);
      if (res.cards.length || res.coins) {
        awardDuelBonusCoins(state, mods, "082", say, "天罚之杖反击成功，额外获得");
        say("sys", res.cards.length
          ? `天罚之杖反劈，你反抢「${say.nameOf(res.cards[0].id)}」${mods.counterStunOnSteal ? "并震晕对手" : ""}！`
          : `天罚之杖反劈，你夺来 ${res.coins} 金币${mods.counterStunOnSteal ? "并震晕对手" : ""}！`);
      }
      if (wasExposed && mods.counterStunOnSteal) {
        say("sys", "破绽天罚！对手被一杖反杀，丢下钱袋认栽！");
        return "win";
      }
      if (res.cards.length && state.pouch.cards.length === 0) {
        say("sys", "对手卡页已被洗劫一空，只能丢下钱袋认栽！");
        return "win";
      }
    }
  }
  return null;
}

function npcTurn(state, mods, ctx, delta, random, say, { fleeFailed = false } = {}) {
  const npc = NPCS[state.npcId];
  let intent = state.intent || { kind: "idle" };
  let result = null;
  if (state.npc.stunned > 0) {
    state.npc.stunned -= 1;
    say("npc", `${npc.name}被震住了，这拍动弹不得。`);
  } else {
    if (state.turn === 1 && mods.firstTurnRandomEnemy && !fleeFailed) {
      const randomIntents = ["idle", "wall", "peek", "steal"];
      intent = { kind: pickOne(randomIntents, random) || "idle", charged: false };
      say("sys", "见异思迁遥控器扰乱了对手心绪，第一拍胡乱出牌！");
      awardDuelBonusCoins(state, mods, "028", say, "见异思迁遥控器干扰成功，额外获得");
    }
    if (fleeFailed && !HOSTILE.has(intent.kind) && !mods.npcWontSteal) {
      intent = { kind: "steal" };
      say("npc", `${npc.name}一把揪住想逃的你。`);
    }
    switch (intent.kind) {
      case "wall":
        state.npc.wall = 1;
        say("npc", `${npc.name}竖起了「防壁」。`);
        break;
      case "peek":
        if (state.player.veil > 0) {
          say("sys", "暗幕挡住了他的「透视」。");
        } else {
          state.npc.aimed = true;
          say("npc", `${npc.name}用「透视」盯上了你最值钱的战利品。`);
        }
        break;
      case "charge":
        state.npc.charged = true;
        say("npc", npc.id === "genthru" ? "根斯掌心的念越聚越浓。" : `${npc.name}正在蓄力，露出了破绽。`);
        break;
      case "leave":
        say("npc", `${npc.name}见势不妙，转身溜走了。`);
        result = "left";
        break;
      case "steal":
      case "rob":
      case "break":
      case "teleport":
        if (npc.id === "genthru" && intent.charged) say("npc", "「解放」！");
        result = npcHostile(state, intent.kind, mods, ctx, delta, random, say);
        break;
      default:
        say("npc", `${npc.name}按兵不动，盯着你。`);
        break;
    }
  }
  if (state.player.veil > 0) state.player.veil -= 1;
  if (state.npc.pinned > 0) state.npc.pinned -= 1;
  return result;
}

function fleeChancePct(state, mods) {
  if (mods.alwaysFlee) return 100;
  const calmBonus = (Number(state.npc?.alert) || 0) === 0 ? 15 : 0;
  const p = 35
    + calmBonus
    + (Number(mods.fleeBonus) || 0)
    + (state.player?.veil > 0 ? 25 : 0)
    + (state.flags?.fakeArmorTriggered ? 40 : 0)
    + (state.flags?.fleeFails || 0) * 15
    + (state.npc?.stunned > 0 ? 30 : 0)
    - (state.tier === 3 ? 10 : 0);
  return Math.max(10, Math.min(100, Number(mods.soulEscapePct) || 0), Math.min(95, Math.round(p)));
}

const RESULT_TEXT = {
  win: (npc) => `${npc.name}彻底栽了，丢下钱袋撤走了。`,
  escaped: () => "你带着战利品脱身了。",
  left: (npc) => `${npc.name}离开了，战利品归你。`,
  truce: () => "双方握手言和，各自离去。",
  lost_loot: () => "你被传到岛上某处，本场战利品没能带走。",
};

function finishBattle(bookState, state, result, mods, ctx, delta, random, say) {
  const adv = bookState.adventure;
  const npc = NPCS[state.npcId];
  let coins = 0;
  const cards = [];
  if (result !== "lost_loot") {
    coins += state.loot.coins;
    cards.push(
      ...state.loot.cards.map((c) => ({
        id: c.id,
        variant: c.variant,
        ...(Array.isArray(c.rolledAffixes) && c.rolledAffixes.length > 0
          ? { rolledAffixes: cloneRolledAffixes(c.rolledAffixes) }
          : {}),
      })),
    );
  }
  if (result === "win") {
    coins += state.pouch.coins;
    if (state.pouch.cards.length > 0) {
      const [dropped] = state.pouch.cards.splice(bestIndex(state.pouch.cards), 1);
      cards.push({
        id: dropped.id,
        variant: dropped.variant,
        ...(Array.isArray(dropped.rolledAffixes) && dropped.rolledAffixes.length > 0
          ? { rolledAffixes: cloneRolledAffixes(dropped.rolledAffixes) }
          : {}),
      });
      say("sys", `他还丢下了「${say.nameOf(dropped.id)}」。`);
    }
    bookState.stats.battlesWon = (Number(bookState.stats.battlesWon) || 0) + 1;
    addEvent(delta, "battleWin", 1);
    const muscleWin = duelBonusCoins(mods, "070");
    if (muscleWin > 0) {
      coins += muscleWin;
      say("sys", `肌肉增强剂胜战奖励 +${muscleWin} 金币。`);
    }
  } else if (result === "truce") {
    coins += Math.floor(state.pouch.coins / 2);
  }
  if (result === "escaped" && state.flags?.bowEscapeUsed) {
    const bowBonus = duelBonusCoins(mods, "086");
    if (bowBonus > 0) {
      coins += bowBonus;
      say("sys", `挫折之弓安全脱身奖励 +${bowBonus} 金币。`);
    }
  }
  if (result === "win" && mods.duelCoinMult && mods.duelCoinMult > 1) {
    coins = Math.round(coins * mods.duelCoinMult);
  }
  delta.coins += coins;

  // Snapshot previously owned / unlocked cards before settlement so we can
  // cleanly distinguish genuinely new cards for the post-duel pack showcase.
  const seenBefore = new Set();
  if (ctx?.owned instanceof Set) {
    for (const id of ctx.owned) seenBefore.add(String(id));
  } else if (Array.isArray(ctx?.owned)) {
    for (const id of ctx.owned) seenBefore.add(String(id));
  }
  if (ctx?.collection instanceof Map) {
    for (const [k, v] of ctx.collection.entries()) {
      if (Number(v) > 0) seenBefore.add(String(k).split("|")[0]);
    }
  } else if (ctx?.collection && typeof ctx.collection === "object") {
    for (const [k, v] of Object.entries(ctx.collection)) {
      if (Number(v) > 0) seenBefore.add(String(k).split("|")[0]);
    }
  }
  if (Array.isArray(bookState?.catalogUnlocked)) {
    for (const id of bookState.catalogUnlocked) seenBefore.add(String(id));
  }

  const granted = [];
  const newCards = [];
  const recordGrant = (id, variant, preRolled = null) => {
    const g = grantCard(bookState, ctx, delta, id, variant, random, preRolled);
    if (!g) return null;
    const isNew = !seenBefore.has(g.id);
    seenBefore.add(g.id);
    const entry = {
      id: g.id,
      variant: g.variant,
      rank: g.rank,
      type: g.type,
      name: g.name,
      isNew,
      ...(g.rolledAffixes.length > 0 ? { rolledAffixes: g.rolledAffixes } : {}),
      ...(g.v5SubAffix ? { v5SubAffix: g.v5SubAffix } : {}),
      ...(g.affixOutcomes.length > 0 ? { affixOutcomes: g.affixOutcomes } : {}),
    };
    granted.push(entry);
    if (isNew) newCards.push(entry);
    return entry;
  };

  for (const c of cards) recordGrant(c.id, c.variant, c.rolledAffixes);
  const contract = state.fromArena && result === "win" && pendingAntokibaBounty(bookState, state.npcId);
  if (contract && recordGrant(contract.reward.cardId, contract.reward.variant)) {
    adv.visited.push(contract.id);
    say("sys", `${contract.title}首胜，获得「${contract.reward.label}」。`);
  }
  if (mods.peekSpellAfter) {
    const sid = pickOne(PEEK_SPELLS, random);
    if (recordGrant(sid, "normal")) {
      say("sys", `千里眼之蛇吐出一张「${SPELLS[sid].name}」。`);
    }
  }
  if (!adv.met.includes(state.npcId)) adv.met.push(state.npcId);
  adv.lastNpc = state.npcId;
  adv.battle = null;
  const text = state.rhythm && result === "lost_loot" ? "两次失守，本场战利品落在了对手手里。" : RESULT_TEXT[result](npc);
  say("sys", text);
  appendText(delta, text);
  return {
    result,
    npcId: state.npcId,
    npcName: npc.name,
    coins,
    luck: 0,
    cards: granted,
    newCards,
    walletLost: state.walletLost,
    revengeUsed: !!state.flags.revengeUsed,
    text,
  };
}

function armoryHasCard(armory, cardId) {
  return (
    Array.isArray(armory) &&
    armory.some((c) => String(typeof c === "string" ? c : (c?.id ?? c?.cardId)) === String(cardId))
  );
}

function isBowEquipped(battle, ctx, bookState) {
  if (Array.isArray(battle?.rhythm?.armory)) return armoryHasCard(battle.rhythm.armory, "086");
  if (Array.isArray(ctx?.activeArmory)) return armoryHasCard(ctx.activeArmory, "086");
  return Array.isArray(bookState?.deck) && bookState.deck.map(String).includes("086");
}

function availableBowArrows(bookState, battle, ctx) {
  if (!isBowEquipped(battle, ctx, bookState)) return 0;
  const bowStock = bookState?.consumables?.["086"];
  if (!bowStock || bowStock.lockedByRepair || bowStock.repairLocked) return 0;
  return Math.max(0, Math.floor(Number(bowStock.remaining) || 0));
}

function consumeBowArrowForEscape(bookState, battle, ctx, say) {
  if (!isBowEquipped(battle, ctx, bookState)) {
    throw fail("BOW_NOT_EQUIPPED", "需将「挫折之弓」装备至本次对决出战页", 409);
  }
  const bowStock = bookState?.consumables?.["086"];
  if (!bowStock || bowStock.remaining <= 0 || bowStock.lockedByRepair || bowStock.repairLocked) {
    throw fail("BOW_NO_ARROWS", "挫折之弓没有可用箭矢", 409);
  }
  bowStock.remaining -= 1;
  if (!Array.isArray(bookState.catalogUnlocked)) bookState.catalogUnlocked = [];
  if (!bookState.catalogUnlocked.includes("086")) bookState.catalogUnlocked.push("086");
  if (bowStock.remaining <= 0) {
    say("you", "拉满挫折之弓射出最后一支「离开」之箭，带着战利品安全脱身！（箭筒已空，可在回收屋恢复）");
  } else {
    say("you", `拉满挫折之弓射出「离开」之箭（余 ${bowStock.remaining} 支），带着战利品安全脱身！`);
  }
  if (battle?.flags) battle.flags.bowEscapeUsed = true;
  return "escaped";
}

// A rhythm exchange has exactly one actor. A successful phrase cancels
// the NPC response. A failed phrase grants only a reaction to that attack.
// Reuse the normal inventory, armory, pouch, deflection and settlement paths.
function rhythmAction(bookState, state, action, ctx, mods, delta, random, lines, say) {
  const now = nowOf(ctx);
  const soulEscape = action?.kind === "soul_escape";
  if (soulEscape || action?.kind === "bow_arrow") {
    const round = state.rhythm;
    if (
      !round ||
      state.tutorial ||
      (action.battleId != null && state.id !== action.battleId) ||
      (action.turn != null && state.turn !== action.turn)
    ) {
      throw Object.assign(new Error("对决进度已更新，请重新进入。"), { code: "RHYTHM_STALE", status: 409 });
    }
    let ended;
    if (soulEscape) {
      if (!(mods.soulEscapePct > 0) || state.flags.soulAttemptTurn === state.turn) {
        throw fail("SOUL_ESCAPE_UNAVAILABLE", "本段无法再次使用游魂枕。", 409);
      }
      state.flags.soulAttemptTurn = state.turn;
      if (random() * 100 >= mods.soulEscapePct) {
        say("you", "游魂枕未能带你脱身，本段对决继续。");
        return { log: lines, ended: false, delta, battle: battleView(state, ctx) };
      }
      say("you", "游魂枕带你安全脱身了。");
      ended = "escaped";
    } else {
      ended = consumeBowArrowForEscape(bookState, state, ctx, say);
    }
    if (round.score) {
      round.history.push({
        turn: state.turn,
        score: round.score,
        sid: null,
        spellName: soulEscape ? "游魂枕" : "挫折之箭",
        enemy: null,
        protection: null,
        effect: "escape",
        gained: [],
        lost: [],
        coins: 0,
      });
    }
    const describe = (c) => {
      const v5SubAffix = c.v5SubAffix || primarySubAffixDescriptor(c.rolledAffixes);
      return {
        id: c.id,
        variant: c.variant,
        name: cardName(ctx, c.id),
        rank: c.rank,
        ...(typeof c.isNew === "boolean" ? { isNew: c.isNew } : { isNew: !ownsCard(ctx, c.id) }),
        ...(v5SubAffix ? { v5SubAffix } : {}),
      };
    };
    const outcome = finishBattle(bookState, state, ended, mods, ctx, delta, random, say);
    outcome.rhythm = {
      history: round.history,
      damage: round.damage,
      kept: outcome.cards.map((c) => describe({ ...c, rank: catalogGet(ctx, c.id)?.rank })),
    };
    return { log: lines, ended: true, outcome, delta, battle: null };
  }
  const choice = prepareRhythm(state, action, {
    now,
    random,
    mods,
    count: (id) => spellCount(bookState, ctx, id),
    activeArmory: ctx.activeArmory,
    duelPresetName: ctx.duelPresetName,
  });
  const next = () => ({ log: lines, ended: false, delta, battle: battleView(state, ctx) });
  if (!choice) return next();
  const { offense, sid, enemy, protection } = choice;
  const round = state.rhythm;
  const before = [...state.loot.cards];
  const coinsBefore = state.loot.coins;
  const deflects = state.tally.deflects;
  const hits = round.damage;
  let ended = null;
  if (sid) {
    let free = false;
    if (!state.flags.freeRolled && mods.firstSpellFreeChance > 0) {
      state.flags.freeRolled = true;
      free = random() < mods.firstSpellFreeChance;
    }
    consumeSpell(bookState, sid, ctx, delta, { free });
    say("you", `你施放了「${SPELLS[sid].name}」。`);
    if (free) say("sys", "通行回数券生效，这张咒语没有消耗。");
    // An earned attack is guaranteed. No second roll and no concurrent
    // enemy turn. A steal still chooses among the actual remaining cards.
    if (sid !== "1025") {
      ended = applyPlayerSpell(state, sid, { ...mods, ignoreWall: true }, ctx, delta, random, say, {
        targetPouchIndex: action.targetPouchIndex,
        allowHiddenTarget: choice.sneak,
      });
    }
  } else if (offense) {
    const amount = Math.min(state.pouch.coins, mods.muscleDuelBoost ? 20 : 10);
    state.pouch.coins -= amount;
    state.loot.coins += amount;
    if (!amount) state.npc.stunned = Math.max(1, state.npc.stunned);
    say("you", amount ? `趁隙奇袭，击落了 ${amount} 金币。` : "贴身一击，对手眩晕。");
  }
  if (!offense && !ended) {
    say("npc", `${NPCS[state.npcId].name}使出了「${THREATS[enemy].name}」！`);
    if (state.npc.stunned > 0) {
      state.npc.stunned--;
      say("sys", "对手仍在眩晕中，没能出手。");
    } else if (mods.npcWontSteal && enemy !== "break") {
      say("sys", "出战武装迫使对手收手。");
    } else {
      // Only this duel's bag is at stake. No outside wallet or collection loss.
      ended = npcHostile(state, enemy, mods, { ...ctx, wallet: 0 }, delta, random, say, sid);
    }
  }
  const taken = state.loot.cards.filter((c) => !before.includes(c));
  const lost = before.filter((c) => !state.loot.cards.includes(c));
  const describe = (c) => {
    const v5SubAffix = c.v5SubAffix || primarySubAffixDescriptor(c.rolledAffixes);
    return {
      id: c.id,
      variant: c.variant,
      name: cardName(ctx, c.id),
      rank: c.rank,
      ...(typeof c.isNew === "boolean" ? { isNew: c.isNew } : { isNew: !ownsCard(ctx, c.id) }),
      ...(v5SubAffix ? { v5SubAffix } : {}),
    };
  };
  const event = {
    sid: sid || null,
    spellName: sid ? SPELLS[sid].name : null,
    enemy: offense ? null : enemy,
    protection: offense ? null : protection,
    effect: ended === "escaped" ? "escape" : offense
      ? taken.length
        ? "take"
        : sid
          ? "spell"
          : "strike"
      : state.tally.deflects > deflects
        ? "reflect"
        : round.damage > hits
          ? "hurt"
          : "block",
    gained: taken.map(describe),
    lost: lost.map(describe),
    coins: state.loot.coins - coinsBefore,
  };
  ended = completeExchange(state, event, now, ended);
  if (!ended) return next();
  const outcome = finishBattle(bookState, state, ended, mods, ctx, delta, random, say);
  outcome.rhythm = {
    history: round.history,
    damage: round.damage,
    kept: outcome.cards.map((c) => describe({ ...c, rank: catalogGet(ctx, c.id)?.rank })),
  };
  return { log: lines, ended: true, outcome, delta, battle: null };
}

/**
 * Rhythm mode accepts rhythm_start, rhythm_score, rhythm_use or bow_arrow (after rhythm_start).
 * One classic battle turn: kind "spell" (spellId) | "strike" | "bow_arrow" | "flee" | "pass" (mid double-cast).
 * @returns {{ log, ended, outcome?, delta, battle: ReturnType<typeof battleView>|null }}
 */
export function battleAction(bookState, action = {}, ctx = {}) {
  const adv = ensureBook(bookState);
  const state = adv.battle;
  if (!state) throw fail("NO_BATTLE", "眼下没有进行中的对决", 409);
  ensureBattleFields(state);
  const random = rng(ctx);
  const mods = battleModsOf(state, ctx);
  const delta = emptyDelta();
  const lines = [];
  const say = makeSay(state, lines, ctx);
  const kind = action?.kind;
  const actCtx = { ...ctx, bookState };
  if (state.rhythm || ["rhythm_start", "rhythm_score", "rhythm_use"].includes(kind)) {
    return rhythmAction(bookState, state, action, actCtx, mods, delta, random, lines, say);
  }
  let ended = null;
  let fleeFailed = false;

  if (kind === "spell") {
    const sid = String(action.spellId ?? "");
    const def = SPELLS[sid];
    if (!def) throw fail("SPELL_UNKNOWN", "没有这张咒语", 400);
    if (!isBattleSpellDef(def)) throw fail("SPELL_WRONG_PHASE", `「${def.name}」不能在对决中施放`, 400);
    if (spellCount(bookState, ctx, sid) <= 0) throw fail("SPELL_UNAVAILABLE", `没有可用的「${def.name}」`, 409);
    if (sid === "1008") {
      const hasDecoyItem = ownsCard(ctx, "21449") || spellCount(bookState, ctx, "1020") > 0;
      if (state.loot.cards.length === 0 && !hasDecoyItem) {
        throw fail("SPELL_TARGET_INVALID", "「交换」需要一张战利品或诱饵（石头 / 未使用的「赝品」）", 409);
      }
    }
    let free = false;
    const chance = Number(mods.firstSpellFreeChance) || 0;
    if (!state.flags.freeRolled && chance > 0) {
      state.flags.freeRolled = true;
      free = random() < chance;
    }
    consumeSpell(bookState, sid, ctx, delta, { free });
    say("you", `你施放了「${def.name}」。`);
    if (free) say("sys", "通行回数券生效，这张咒语没有消耗。");
    ended = applyPlayerSpell(state, sid, mods, actCtx, delta, random, say, {
      targetPouchIndex: typeof action.targetPouchIndex === "number" ? action.targetPouchIndex : null,
    });
    state.flags.castsThisTurn += 1;
    if (mods.doubleCast && state.flags.castsThisTurn === 2) {
      awardDuelBonusCoins(state, mods, "091", say, "模型王完成连施，额外获得");
    }
    if (!ended && mods.doubleCast && state.flags.castsThisTurn < 2) {
      say("sys", "模型王加持：本回合还能再打 1 张咒语。");
      return { log: lines, ended: false, delta, battle: battleView(state, actCtx) };
    }
  } else if (kind === "strike") {
    const coinMult = mods.muscleDuelBoost ? 2 : 1;
    if (state.npc.wall > 0) {
      state.npc.wall = 0;
      state.npc.stunned = Math.max(state.npc.stunned, 1);
      say("you", "破壁奇袭！一记重拳砸碎了对手的「防壁」，对手当场失衡震晕！");
    } else {
      const amt = Math.min(state.pouch.coins, randInt(8, 12, random) * coinMult);
      if (amt > 0) {
        state.pouch.coins -= amt;
        state.loot.coins += amt;
      }
      if (mods.muscleDuelBoost) {
        state.npc.stunned = Math.max(state.npc.stunned, 1);
      }
      state.npc.alert = Math.min(state.npc.maxAlert || MAX_ALERT, (state.npc.alert || 0) + 1);
      const exposedNow = state.npc.alert >= MAX_ALERT;
      say("you", amt > 0
        ? `敲钱挑衅！趁隙撞落 ${amt} 金币${mods.muscleDuelBoost ? "并震晕对手" : ""}，对手警戒上升${exposedNow ? "，破绽彻底露出！" : "。"}`
        : `贴身挑衅！你逼近施压，对手警戒上升${exposedNow ? "，破绽彻底露出！" : "。"}`);
    }
  } else if (kind === "bow_arrow") {
    ended = consumeBowArrowForEscape(bookState, state, actCtx, say);
  } else if (kind === "flee") {
    const pct = fleeChancePct(state, mods);
    if (random() * 100 < pct) {
      if (mods.dropLootOnFlee) {
        const res = takeFromPouch(state, 1, {}, random);
        if (res.cards.length) say("sys", `挫折之弓一箭射落了「${say.nameOf(res.cards[0].id)}」。`);
      }
      say("you", "你转身就跑，成功甩开了他。");
      ended = "escaped";
    } else {
      state.flags.fleeFails += 1;
      fleeFailed = true;
      say("you", "你想逃，却被他拦住了去路。");
    }
  } else if (kind === "pass") {
    if (state.flags.castsThisTurn <= 0) throw fail("ACTION_INVALID", "这回合还没出手", 400);
    say("you", "你收手观望。");
  } else {
    throw fail("ACTION_INVALID", "只能施放咒语、奇袭或逃跑", 400);
  }

  if (!ended && mods.allies > 0) {
    const n = Math.min(3, Math.floor(Number(mods.allies) || 0));
    for (let i = 0; i < n; i += 1) {
      if (random() < 0.1) {
        const res = takeFromPouch(state, 1, {}, random);
        if (res.cards.length) {
          state.tally.steals += res.cards.length;
          addEvent(delta, "steal", res.cards.length);
          say("sys", `奇兽助战，叼来了「${say.nameOf(res.cards[0].id)}」。`);
          if (state.pouch.cards.length === 0) {
            say("sys", "对手卡页已被洗劫一空，只能丢下钱袋认栽！");
            ended = "win";
            break;
          }
        } else if (res.coins) say("sys", `奇兽助战，叼来了 ${res.coins} 金币。`);
      }
    }
  }
  if (!ended) ended = npcTurn(state, mods, actCtx, delta, random, say, { fleeFailed });
  if (!ended) {
    state.turn += 1;
    state.flags.castsThisTurn = 0;
    if (state.turn > state.maxTurns) {
      say("npc", `${NPCS[state.npcId].name}不耐烦了，转身离开。`);
      state.turn = state.maxTurns;
      ended = "left";
    } else {
      state.intent = rollIntent(state, mods, random);
    }
  }
  let outcome;
  if (ended) outcome = finishBattle(bookState, state, ended, mods, actCtx, delta, random, say);
  return {
    log: lines,
    ended: !!ended,
    outcome,
    delta,
    battle: ended ? null : battleView(state, actCtx),
  };
}

/**
 * What the player may see of a battle. ctx.bookState (for spell counts) and
 * ctx.collection / ctx.catalogById / ctx.battleMods / ctx.activeArmory are read when present.
 */
export function battleView(battle, ctx = {}) {
  if (!battle) return null;
  ensureBattleFields(battle);
  const npc = NPCS[battle.npcId];
  if (!npc) return null;
  const mods = battleModsOf(battle, ctx);
  const known = intentKnown(battle, mods);
  const intent = battle.npc.stunned > 0
    ? { kind: "stunned", label: "被震住了，下回合无法行动" }
    : known && battle.intent
      ? { kind: battle.intent.kind, label: intentLabel(battle, battle.intent), charged: !!battle.intent.charged }
      : null;
  const copiesOfCard = (id) => copiesOf(ctx.collection, id, "normal") + copiesOf(ctx.collection, id, "alt");
  const cardOut = (c) => {
    const rolledAffixes = cloneRolledAffixes(c.rolledAffixes);
    const v5SubAffix = primarySubAffixDescriptor(rolledAffixes);
    return {
      id: c.id,
      variant: c.variant,
      name: cardName(ctx, c.id),
      rank: c.rank,
      type: c.type || ctx.catalogById?.get(String(c.id))?.type || "slot",
      isNew: !ownsCard(ctx, c.id),
      ownedCopies: copiesOfCard(c.id),
      ...(rolledAffixes.length > 0 ? { rolledAffixes } : {}),
      ...(v5SubAffix ? { v5SubAffix } : {}),
    };
  };
  const topRank = battle.flags.probe && battle.pouch.cards.length
    ? battle.pouch.cards[bestIndex(battle.pouch.cards)].rank
    : null;
  const bookState = ctx.bookState || null;
  const p = battle.player;
  const statusViews = buildBattleStatusViews({
    player: p,
    npc: battle.npc,
    alert: battle.npc.alert,
    maxAlert: battle.npc.maxAlert,
    flags: battle.flags,
    fakeDecoyAvailable: !battle.flags?.fakeDecoyUsed && !!bookState && spellCount(bookState, ctx, "1020") > 0,
  });
  const status = statusViews.player;
  const spells = spellInventory(ctx.collection, bookState || {}, ctx.catalogById)
    .filter((s) => isBattleSpellDef(s))
    .map(({ id, name, count, text, battleText, group, battleGroup, rank, phase, canTargetPouch }) => ({
      id,
      name,
      count,
      text: battle.rhythm && id === "1025" ? "避开当次窃盗或强夺" : battleText || text,
      group: battleGroup || group,
      rank,
      phase,
      canTargetPouch: Boolean(canTargetPouch),
    }));
  const castsPerTurn = mods.doubleCast ? 2 : 1;
  return {
    id: battle.id,
    npcId: battle.npcId,
    tutorial: !!battle.tutorial,
    ...(battle.fromArena ? { fromArena: true } : {}),
    name: npc.name,
    title: npc.title,
    portraitKey: npc.portraitKey,
    mode: battle.mode,
    alert: battle.npc.alert || 0,
    maxAlert: battle.npc.maxAlert || MAX_ALERT,
    alertExposed: Boolean((battle.npc.alert || 0) >= MAX_ALERT || battle.npc.charged),
    pinned: battle.npc.pinned || 0,
    npcStatus: { wall: battle.npc.wall > 0, stunned: battle.npc.stunned > 0, pinned: (battle.npc.pinned || 0) > 0 },
    npcBuffs: statusViews.npc,
    pouch: {
      coins: battle.pouch.coinsRevealed ? battle.pouch.coins : null,
      hasNew: battle.pouch.cards.some((c) => !ownsCard(ctx, c.id)),
      cards: battle.pouch.cards.map((c) => (
        c.revealed
          ? cardOut(c)
          : {
              hidden: true,
              auraRank: c.rank || "C",
              isAlt: c.variant === "alt",
              isNew: !ownsCard(ctx, c.id),
              hasSubAffix: Array.isArray(c.rolledAffixes) && c.rolledAffixes.length > 0,
            }
      )),
      topRank,
    },
    intent,
    turn: battle.turn,
    maxTurns: battle.maxTurns,
    player: {
      shields: p.shields, wall: p.wall, reflect: p.reflect, holyWater: p.holyWater,
      veil: p.veil, fortress: !!p.fortress, status, buffs: statusViews.player,
      stealChooseCard: !!mods.stealChooseCard,
      canChooseRevealed: true,
      wallToReflect: !!mods.wallToReflect,
      stealthNextSteal: !!battle.flags?.stealthNextSteal,
      firstStrikeSilent: Boolean(mods.firstStrikePierce && battle.turn === 1 && !battle.flags?.firstStrikeSilentUsed),
      muscleExtraReady: Boolean(mods.muscleDuelBoost && !battle.flags?.muscleExtraStealUsed),
      hasFakeDecoy: !battle.flags?.fakeDecoyUsed && !!bookState && spellCount(bookState, ctx, "1020") > 0,
      soulEscapePct: Number(mods.soulEscapePct) || 0,
      soulAttempted: battle.flags?.soulAttemptTurn === battle.turn,
      bowArrows: availableBowArrows(bookState, battle, ctx),
    },
    activeArmory: battle.rhythm?.armory ?? (Array.isArray(ctx.activeArmory) ? ctx.activeArmory : []),
    duelPresetId: battle.duelPresetId || ctx.duelPresetId || null,
    duelPresetName: battle.rhythm ? battle.rhythm.presetName : ctx.duelPresetName || null,
    hasCloak: Boolean(mods.alwaysFlee || mods.hideStart),
    ...(battle.rhythm ? { rhythm: rhythmView(battle, mods, (id) => bookState ? spellCount(bookState, ctx, id) : 0) } : {}),
    canSwitchPreset: Boolean(!battle.rhythm && !battle.tutorial && battle.turn === 1 && (battle.flags?.castsThisTurn || 0) === 0),
    loot: { coins: battle.loot.coins, cards: battle.loot.cards.map(cardOut) },
    walletLost: battle.walletLost,
    spells,
    castsLeft: battle.rhythm ? (battle.rhythm.phase === "play" ? 0 : 1) : Math.max(0, castsPerTurn - battle.flags.castsThisTurn),
    canPass: battle.flags.castsThisTurn > 0,
    fleeChance: fleeChancePct(battle, mods),
    questStacks: Math.max(0, Math.floor(Number(mods.questStacks) || 0)),
    // The engine keeps at most 24 lines in the stored battle log. Expose all
    // of that bounded history so the stage can render a real battle review.
    log: battle.log.slice(-24),
  };
}

/* ====================================================================== */
/* 3. Events (Slay-the-Spire style)                                        */
/* ====================================================================== */

export const DEFAULT_EVENT_MODS = Object.freeze({ rareEventMult: 1, immuneNegative: false, markBest: false });

/*
 * Choice DSL:
 *   cost:   { coins?, spell? }        paid up front (spell = consume one copy)
 *   need:   { card?, spell?, flag? }  requirement, not consumed
 *   gain:   Effects                   deterministic result
 *   chance: { p, flags?: {flag: p}, win: Effects, lose: Effects }
 *   next:   node id (non-chance choices); chance branches carry their own `next`
 *   best:   flagged when eventMods.markBest (016)
 * Effects: { text, coins, luck, reserved, card, randomCard: {ranks, types}, pack, spell,
 *            randomSpell, relic, clue, extraCards, flag, penalty, next }
 */
const EVENT_LIST = [
  /* ---------- 14 reserved-card canon stories (000 is exclusively earned via 99/100 Limeiro Castle Quiz; 083 via Antokiba RPS) ---------- */
  {
    id: "razor_dodgeball", title: "磊札躲避球", kind: "reserved", cardId: "002",
    nodes: [
      { id: "team", text: "海盗们拦在海岸线前：想要这张卡，就在躲避球上赢过磊札。参赛要凑齐十五人。", choices: [
        { id: "hire", label: "花 30 金币雇齐队友", cost: { coins: 30 }, next: "serve", best: true, gain: { flag: "team", text: "临时队友到齐了。" } },
        { id: "trio", label: "只带同伴硬上", next: "serve", gain: { text: "人数勉强凑够，比赛开始。" } },
        { id: "quit", label: "放弃比赛", gain: { text: "你转身离开了海岸。" } },
      ] },
      { id: "serve", text: "磊札的念球呼啸而来，接球的手一阵发麻。", choices: [
        { id: "catch", label: "正面接住念球", best: true, chance: { p: 0.5, flags: { team: 0.75 },
          win: { next: "final", text: "球被你死死抱在怀里。" },
          lose: { coins: 15, text: "你被打出界外，海盗丢给你 15 金币。" } } },
        { id: "dodge", label: "满场游走拖住他", chance: { p: 0.35, flags: { team: 0.6 },
          win: { next: "final", text: "磊札投空了几球，轮到你们反攻。" },
          lose: { coins: 10, text: "你还是被打中了，海盗丢给你 10 金币。" } } },
        { id: "armor", label: "披上「替身之铠」接球", need: { card: "085" }, next: "final", gain: { text: "铠甲替你挡下了冲击。" } },
      ] },
      { id: "final", text: "最后一球。你和同伴叠起身形，准备合力反击。", choices: [
        { id: "strike", label: "三人合力击球", best: true, chance: { p: 0.6, flags: { team: 0.8 },
          win: { reserved: true, text: "球砸穿了磊札的防守。海盗交出了「一坪的海岸线」。" },
          lose: { coins: 30, text: "球被磊札接住。海盗敬你是条汉子，送上 30 金币。" } } },
        { id: "concede", label: "认输离场", gain: { coins: 20, text: "磊札笑着放你离开，还塞给你 20 金币。" } },
      ] },
    ],
  },
  {
    id: "cliff_village", title: "悬崖孤村救人", kind: "reserved", cardId: "017",
    nodes: [
      { id: "climb", text: "悬崖顶的孤村里，一个村民高烧不退。村长说，只有天使的一口气能救他。", choices: [
        { id: "up", label: "攀上悬崖去看看", next: "watch", best: true, gain: { text: "你抓着岩缝爬进了村子。" } },
        { id: "medicine", label: "留下 20 金币买药就走", cost: { coins: 20 }, gain: { luck: 6, text: "村长连声道谢，你觉得运气好了一些。" } },
      ] },
      { id: "watch", text: "病人的呼吸越来越弱。传说天使只为真心救人的人现身一次。", choices: [
        { id: "purify", label: "施放「净化」驱散病气", cost: { spell: "1034" }, next: "angel", best: true, gain: { text: "病气散去，天边亮起一道白光。" } },
        { id: "nurse", label: "花 30 金币守夜照料", cost: { coins: 30 }, chance: { p: 0.5,
          win: { next: "angel", text: "天快亮时，天边亮起一道白光。" },
          lose: { luck: 5, text: "病情稳住了，天使却没有出现。" } } },
        { id: "leave", label: "下山离开", gain: { text: "你回头望了一眼，村子隐进了云里。" } },
      ] },
      { id: "angel", text: "天使从白光中走出，俯身看着病人。", choices: [
        { id: "save", label: "请天使救下村民", best: true, gain: { reserved: true, text: "天使吹出一口气，村民睁开了眼。她把余下的气息封进卡片交给了你。" } },
        { id: "village", label: "请她把祝福留给全村", gain: { coins: 60, luck: 10, text: "村民们凑了 60 金币谢你，天使微笑着消失了。" } },
      ] },
    ],
  },
  {
    id: "spirited_cave", title: "神隐之洞", kind: "reserved", cardId: "005",
    nodes: [
      { id: "mouth", text: "山脚有个无人看守的洞口。走进去的人，会从本国某个无人之地走出来。", choices: [
        { id: "mark", label: "花 10 金币买白漆，沿路做记号", cost: { coins: 10 }, next: "wild", best: true, gain: { flag: "mark", text: "你在洞壁上留下了一串记号。" } },
        { id: "walk", label: "直接走进洞窟", next: "wild", gain: { text: "黑暗里走了很久，前方忽然透出光。" } },
        { id: "skip", label: "绕道离开", gain: { text: "你没有冒这个险。" } },
      ] },
      { id: "wild", text: "你站在一片陌生的荒原上，四下无人。", choices: [
        { id: "back", label: "循着记号回到洞口", need: { flag: "mark" }, best: true, gain: { reserved: true, text: "记号把你带回洞口，石台上放着「神隐之洞」。" } },
        { id: "explore", label: "四处寻找回去的路", chance: { p: 0.4,
          win: { reserved: true, text: "你凭直觉找回洞口，在石台上发现了「神隐之洞」。" },
          lose: { coins: 20, text: "你绕回了城镇，只捡到旅人遗落的 20 金币。" } } },
        { id: "again", label: "施放「再来」飞回洞口", cost: { spell: "1009" }, gain: { reserved: true, text: "一道光把你送回洞口，「神隐之洞」就在石台上。" } },
      ] },
    ],
  },
  {
    id: "wonder_pond", title: "不可思议之池", kind: "reserved", cardId: "008",
    nodes: [
      { id: "pond", text: "林间小池边，老渔夫说：放进一条鱼，明天就会多出一条。", choices: [
        { id: "fish", label: "花 15 金币买鱼放进去", cost: { coins: 15 }, next: "deal", best: true, gain: { text: "鱼摆了摆尾巴，沉进了池底。" } },
        { id: "wait", label: "空着手等一夜", chance: { p: 0.3,
          win: { next: "deal", text: "天亮时，池里竟游着两条鱼。" },
          lose: { text: "池面平静如镜，什么也没发生。" } } },
      ] },
      { id: "deal", text: "第二天池里果然多了一条一样的鱼。老渔夫想把池子转让出去。", choices: [
        { id: "buy", label: "掏 60 金币买下池子", cost: { coins: 60 }, best: true, gain: { reserved: true, text: "老渔夫把「不可思议之池」交给了你。" } },
        { id: "net", label: "帮他补渔网换池子", chance: { p: 0.5,
          win: { reserved: true, text: "渔网补得结实，老渔夫爽快地把池子让给了你。" },
          lose: { coins: 15, text: "渔网补好了，他付了你 15 金币工钱。" } } },
        { id: "sell", label: "捞两条鱼去卖", gain: { coins: 30, text: "鱼卖了 30 金币。" } },
      ] },
    ],
  },
  {
    id: "genie_list", title: "任性魔神的愿望单", kind: "reserved", cardId: "015",
    nodes: [
      { id: "lamp", text: "瓶里的魔神打着哈欠：列出一千个不同的愿望，我挑三个替你实现。", choices: [
        { id: "write", label: "熬夜写满一千个愿望", next: "review", best: true, gain: { text: "天亮时，你交上厚厚一叠清单。" } },
        { id: "lazy", label: "只写最想要的那一个", gain: { coins: 40, text: "魔神嫌你偷懒，随手丢下 40 金币。" } },
      ] },
      { id: "review", text: "魔神翻着清单，眉头越皱越紧：只改金额的愿望不算数。", choices: [
        { id: "rewrite", label: "花 20 金币买纸墨重新誊写", cost: { coins: 20 }, best: true, gain: { reserved: true, text: "魔神挑出三个愿望点点头，钻回瓶中跟你走了。" } },
        { id: "bluff", label: "赌他挑不出毛病", chance: { p: 0.45,
          win: { reserved: true, text: "魔神找不出破绽，只好认输跟你走。" },
          lose: { text: "魔神把清单撕了，钻回瓶里不再理你。" } } },
        { id: "check", label: "施放「解析」逐条核对", cost: { spell: "1031" }, gain: { reserved: true, text: "清单无懈可击，魔神心服口服地跟你走了。" } },
      ] },
    ],
  },
  {
    id: "dead_postcard", title: "寄往彼岸的明信片", kind: "reserved", cardId: "031",
    nodes: [
      { id: "post", text: "邮局柜台的老人递来一张明信片：写上逝者的名字，明天就有回信。", choices: [
        { id: "write", label: "写给一位故人", next: "reply", best: true, gain: { text: "你写下名字，把明信片投进了邮筒。" } },
        { id: "help", label: "帮老人整理信件", gain: { coins: 20, text: "老人付了你 20 金币。" } },
      ] },
      { id: "reply", text: "第二天清晨，回信真的到了。字迹熟悉得让人发愣。", choices: [
        { id: "buy", label: "花 50 金币请老人转让整套", cost: { coins: 50 }, best: true, gain: { reserved: true, text: "老人把一整套「给死者的往返明信片」交给了你。" } },
        { id: "deliver", label: "替老人送完今天的信", chance: { p: 0.5,
          win: { reserved: true, text: "信全部送达，老人把明信片送给了你。" },
          lose: { coins: 20, text: "信送完了，老人付了你 20 金币。" } } },
        { id: "keep", label: "把回信珍藏起来", gain: { luck: 12, text: "你把回信贴身收好，心里踏实了许多。" } },
      ] },
    ],
  },
  {
    id: "chameleon_cat", title: "驯服变色龙猫", kind: "reserved", cardId: "035",
    nodes: [
      { id: "spot", text: "草丛里窜出一头小象，转眼又变成了巨大的仓鼠。是变色龙猫。", choices: [
        { id: "follow", label: "悄悄跟上去", next: "creek", gain: { text: "你压低身子跟在后面。" } },
        { id: "peek", label: "施放「偷窥」看清它的真身", cost: { spell: "1001" }, next: "creek", best: true, gain: { flag: "seen", text: "你看清了它的真身：一只怕生的小猫。" } },
        { id: "leave", label: "不去打扰它", gain: { luck: 3, text: "它变成一只鸟飞走了。" } },
      ] },
      { id: "creek", text: "它停在溪边警惕地盯着你，随时会再变个样子逃走。", choices: [
        { id: "hand", label: "蹲下来慢慢伸出手", best: true, chance: { p: 0.45, flags: { seen: 0.85 },
          win: { reserved: true, text: "它嗅了嗅你的手指，蹭了上来。「变色龙猫」跟你走了。" },
          lose: { luck: 4, text: "它变成一只鸟飞走了。" } } },
        { id: "bait", label: "花 25 金币买鱼干引诱", cost: { coins: 25 }, chance: { p: 0.7, flags: { seen: 0.95 },
          win: { reserved: true, text: "鱼干还没吃完，它已经趴在你脚边。" },
          lose: { text: "它叼走鱼干，变成一只狐狸溜了。" } } },
      ] },
    ],
  },
  {
    id: "gold_dust_girl", title: "害羞的金粉少女", kind: "reserved", cardId: "046",
    nodes: [
      { id: "door", text: "一栋门窗紧闭的小屋里，住着全身会析出金粉的少女。她很怕生。", choices: [
        { id: "greet", label: "在门外轻声打招呼", next: "bath", best: true, gain: { text: "门开了一条缝。" } },
        { id: "knock", label: "用力敲门", chance: { p: 0.3,
          win: { next: "bath", text: "门开了一条缝。" },
          lose: { text: "屋里没有回应，窗帘拉得更紧了。" } } },
      ] },
      { id: "bath", text: "少女隔着门缝看你。她说，每天都要有人帮她烧好洗澡水。", choices: [
        { id: "firewood", label: "花 40 金币备足柴火", cost: { coins: 40 }, best: true, gain: { reserved: true, text: "热水烧好了。少女红着脸，决定跟你走。" } },
        { id: "scent", label: "请「香气少女」陪她聊天", need: { card: "048" }, gain: { reserved: true, text: "两个少女很快熟络起来，她答应跟你走。" } },
        { id: "dust", label: "收集门口的金粉", gain: { coins: 35, text: "门口的金粉换了 35 金币。" } },
      ] },
    ],
  },
  {
    id: "white_beetle", title: "傍晚散步的白甲虫", kind: "reserved", cardId: "053",
    nodes: [
      { id: "nest", text: "巨大的虫巢外，只有虫王白大甲虫会在傍晚独自出来散步。", choices: [
        { id: "ambush", label: "等到傍晚，收敛气息埋伏", next: "dusk", best: true, gain: { text: "你屏住呼吸，伏在草丛里。" } },
        { id: "honey", label: "掏巢里的虫蜜换钱", chance: { p: 0.6,
          win: { coins: 40, text: "虫蜜卖了 40 金币。" },
          lose: { coins: -15, penalty: true, text: "虫群蜂拥而出，你丢下 15 金币才脱身。" } } },
      ] },
      { id: "dusk", text: "夕阳下，雪白的甲虫慢悠悠爬出巢穴，离你只有几步。", choices: [
        { id: "grab", label: "一把扣住它", chance: { p: 0.55,
          win: { reserved: true, text: "白甲虫在你掌心收起了翅膀。" },
          lose: { luck: 4, text: "它察觉到你，振翅飞回了巢里。" } } },
        { id: "stick", label: "施放「紧贴」锁定它的行踪", cost: { spell: "1033" }, best: true, gain: { reserved: true, text: "无论它爬向哪里，你都先一步等在那儿。" } },
        { id: "syrup", label: "花 30 金币用蜜糖引它过来", cost: { coins: 30 }, chance: { p: 0.8,
          win: { reserved: true, text: "它循着甜味爬进了你的手心。" },
          lose: { text: "它吃完蜜糖，慢悠悠爬回了巢。" } } },
      ] },
    ],
  },
  {
    id: "phoenix_moth", title: "千年凤蝶羽化之夜", kind: "reserved", cardId: "054",
    nodes: [
      { id: "tree", text: "老树上挂着一枚金色的蛹。传说捕获千年凤蝶的家族会世代繁荣。", choices: [
        { id: "wait", label: "守在树下等它羽化", next: "wings", best: true, gain: { text: "夜深了，蛹壳轻轻颤动。" } },
        { id: "sell", label: "把位置卖给收集家", gain: { coins: 45, text: "收集家付了 45 金币。" } },
      ] },
      { id: "wings", text: "蛹壳裂开，一对流光的翅膀缓缓展开。", choices: [
        { id: "net", label: "张网罩住它", chance: { p: 0.5,
          win: { reserved: true, text: "凤蝶落进网里，翅膀映亮了整片林子。" },
          lose: { luck: 5, text: "它在月光里飞远了。" } } },
        { id: "nectar", label: "花 25 金币献上花蜜", cost: { coins: 25 }, best: true, gain: { reserved: true, text: "凤蝶停在花蜜上，再也不肯飞走。" } },
      ] },
    ],
  },
  {
    id: "beauty_emerald", title: "美容名家的寻宝", kind: "reserved", cardId: "077",
    nodes: [
      { id: "town", text: "一群美容名家在城里四处打听：谁见过那颗会召集他们的绿宝石？", choices: [
        { id: "search", label: "帮他们寻找宝石", next: "fountain", best: true, gain: { text: "你在喷泉边看见一抹绿光。" } },
        { id: "errand", label: "替他们跑腿打杂", gain: { coins: 25, text: "名家们付了 25 金币跑腿费。" } },
      ] },
      { id: "fountain", text: "宝石卡在喷泉的石缝里。名家们屏住呼吸看着你。", choices: [
        { id: "pry", label: "小心把它撬出来", chance: { p: 0.6,
          win: { reserved: true, text: "宝石落进掌心，名家们当场认你做了主人。" },
          lose: { coins: 15, text: "宝石滑进了水道。名家们给了你 15 金币辛苦费。" } } },
        { id: "see", label: "施放「看破」辨认真伪", cost: { spell: "1024" }, best: true, gain: { reserved: true, text: "假宝石一一现形，真的那颗归你了。" } },
        { id: "mason", label: "花 35 金币请石匠帮忙", cost: { coins: 35 }, gain: { reserved: true, text: "石匠撬开石缝，「召唤美的绿宝石」完好无损。" } },
      ] },
    ],
  },
  {
    id: "rainbow_proposal", title: "彩虹钻石的求婚", kind: "reserved", cardId: "079",
    nodes: [
      { id: "nervous", text: "一个年轻人攥着彩虹钻石，紧张得说不出话。他想今晚向恋人求婚。", choices: [
        { id: "rehearse", label: "陪他排练求婚词", next: "square", best: true, gain: { text: "排练到第十遍，他终于不结巴了。" } },
        { id: "sell", label: "劝他把钻石卖了", gain: { coins: 30, text: "他犹豫着卖了钻石，分你 30 金币谢礼。" } },
      ] },
      { id: "square", text: "广场亮起灯火，恋人已经到了。他回头看你，手心全是汗。", choices: [
        { id: "push", label: "推他一把", chance: { p: 0.7,
          win: { reserved: true, text: "求婚成功。他把另一颗「彩虹钻石」送给你作谢礼。" },
          lose: { luck: 5, text: "他还是没敢开口。" } } },
        { id: "flowers", label: "花 30 金币布置花路", cost: { coins: 30 }, best: true, gain: { reserved: true, text: "花路尽头，她点了头。他把另一颗「彩虹钻石」托付给你。" } },
      ] },
    ],
  },
  {
    id: "stand_in", title: "影武者的一天", kind: "reserved", cardId: "092",
    nodes: [
      { id: "offer", text: "一位贵族撕下一张票塞给你：请代替我生活二十四小时。", choices: [
        { id: "accept", label: "答应当替身", next: "night", best: true, gain: { text: "你换上礼服，成了宅邸的主人。" } },
        { id: "decline", label: "婉言谢绝", gain: { text: "贵族失望地收回了票。" } },
      ] },
      { id: "night", text: "傍晚，几个刺客摸进了宅邸。现在你就是贵族本人。", choices: [
        { id: "wall", label: "施放「防壁」挡下暗算", cost: { spell: "1003" }, best: true, gain: { reserved: true, text: "暗器全被弹开。贵族回来后，把整册「影武者套票」送给了你。" } },
        { id: "endure", label: "硬撑到天亮", chance: { p: 0.5,
          win: { reserved: true, text: "你撑到了天亮。贵族把「影武者套票」送给了你。" },
          lose: { coins: -20, penalty: true, text: "你翻窗逃走，钱袋里掉了 20 金币。" } } },
        { id: "slip", label: "领了报酬趁乱溜走", gain: { coins: 15, text: "你揣着 15 金币报酬，消失在夜色里。" } },
      ] },
    ],
  },
  {
    id: "panda_nanny", title: "佣人熊猫的托儿所", kind: "reserved", cardId: "099",
    nodes: [
      { id: "nursery", text: "一只系着围裙的熊猫，正手忙脚乱地照看一群孩子。", choices: [
        { id: "help", label: "帮它哄孩子睡觉", next: "home", gain: { text: "孩子们一个个打起了呵欠。" } },
        { id: "snack", label: "花 20 金币给孩子买点心", cost: { coins: 20 }, next: "home", best: true, gain: { flag: "snack", text: "孩子们吃饱了，很快睡着。" } },
        { id: "pass", label: "路过", gain: { text: "你没有打扰它们。" } },
      ] },
      { id: "home", text: "孩子们睡着了。熊猫打量着你，像是在挑选新主人。", choices: [
        { id: "adopt", label: "邀请它跟你走", best: true, chance: { p: 0.6, flags: { snack: 0.95 },
          win: { reserved: true, text: "熊猫解下围裙，跟在了你身后。" },
          lose: { luck: 5, text: "熊猫摇摇头，继续去晾衣服了。" } } },
        { id: "meal", label: "请它做一顿饭", gain: { coins: 20, luck: 8, text: "饭菜香得惊人。临走时它塞给你 20 金币。" } },
      ] },
    ],
  },

  /* ---------- 12 daily / gamble / ambush events ---------- */
  {
    id: "dorias_dice", title: "多利亚斯", kind: "gamble", cardId: "025",
    nodes: [
      { id: "bet", text: "掌柜递来一枚骰子，十九面大吉，一面大凶。掷出大凶，这一掷花的金币就拿不回来了。", choices: [
        { id: "roll", label: "花 25 金币掷一次", cost: { coins: 25 }, best: true, chance: { p: 0.95,
          win: { coins: 45, next: "again", text: "大吉！你获得了 45 金币。" },
          lose: { text: "大凶。这一掷消耗了 25 金币。" } } },
        { id: "leave", label: "看一眼就走", gain: { text: "你摸了摸钱袋，转身离开。" } },
      ] },
      { id: "again", text: "掌柜指了指那 45 金币：「带走，还是用它们再掷一次？」", choices: [
        { id: "double", label: "花 45 金币再掷一次", cost: { coins: 45 }, chance: { p: 0.95,
          win: { coins: 90, next: "third", text: "又是大吉！围观的人越来越多。" },
          lose: { text: "大凶。刚才的 45 金币用完了。" } } },
        { id: "stop", label: "带走金币", best: true, gain: { text: "你把金币收进口袋，转身离开。" } },
      ] },
      { id: "third", text: "连续两次大吉！掌柜竖起一根手指：「还剩最后一掷，要用这 90 金币试试吗？」", choices: [
        { id: "all", label: "花 90 金币掷最后一次", cost: { coins: 90 }, chance: { p: 0.95,
          win: { coins: 180, luck: 5, text: "三连大吉！四周响起欢呼。" },
          lose: { text: "大凶。最后一掷用掉了 90 金币。" } } },
        { id: "stop", label: "收好金币，离开", best: true, gain: { text: "你在欢呼声中走出暗室。" } },
      ] },
    ],
  },
  {
    id: "spell_market", title: "玛莎多拉咒语市集", kind: "daily", cardId: "1032",
    nodes: [
      { id: "stall", text: "玛莎多拉的街角摆出了咒语摊。摊主压低声音说，今天有折扣。", choices: [
        { id: "single", label: "花 12 金币买一张随机咒语", cost: { coins: 12 }, best: true, gain: { randomSpell: true, text: "摊主从柜台下摸出一张咒语卡。" } },
        { id: "pack", label: "花 38 金币买咒语包券", cost: { coins: 38 }, gain: { pack: "spell", text: "你拿到一张咒语包券。" } },
        { id: "browse", label: "只是看看", gain: { text: "你记下了几种咒语的名字。" } },
      ] },
    ],
  },
  {
    id: "bomber_handshake", title: "炸弹魔的握手", kind: "ambush", cardId: "1029",
    nodes: [
      { id: "smile", text: "一个笑容满面的玩家递来一张 A 级卡，说想交个朋友，伸手要握。", choices: [
        { id: "shake", label: "握手收下礼物", gain: { randomCard: { ranks: ["A"], types: ["slot"] }, relic: "countdown",
          text: "他贴着你耳边说了句「解放」。你的手腕上浮现出倒数的念弹。" } },
        { id: "purify", label: "施放「净化」后再握手", cost: { spell: "1034" }, best: true, gain: { randomCard: { ranks: ["A"], types: ["slot"] },
          text: "念弹刚成形就被净化，他脸色一变，扔下卡跑了。" } },
        { id: "refuse", label: "放弃，转身离开", gain: { text: "你没有握那只手。" } },
      ] },
    ],
  },
  {
    id: "bounty_notice", title: "绝兹绝拉的悬赏令", kind: "daily", cardId: "1038",
    nodes: [
      { id: "board", text: "职业猎人绝兹绝拉在酒馆贴出悬赏：谁能赢下三场对决，就付一笔重金。", choices: [
        { id: "take", label: "揭下悬赏令", best: true, gain: { relic: "bounty", text: "悬赏令收进了旅途信物栏。" } },
        { id: "drink", label: "花 10 金币请他喝一杯", cost: { coins: 10 }, gain: { clue: true, text: "他随口提起一条保留卡的传闻。" } },
        { id: "pass", label: "放弃", gain: { text: "你没有揭下悬赏令。" } },
      ] },
    ],
  },
  {
    id: "bisky_training", title: "比司吉的修行笔记", kind: "daily", cardId: "037",
    nodes: [
      { id: "notes", text: "一位看似少女的念能力者递来手抄笔记：照着练，Book! 里的卡会长得更快。", choices: [
        { id: "take", label: "收下修行笔记", best: true, gain: { relic: "bisky_notes", text: "修行笔记收进了旅途信物栏。" } },
        { id: "spar", label: "陪她对练一场", gain: { luck: 6, text: "你被摔得七荤八素，气息却顺畅了许多。" } },
        { id: "pass", label: "放弃", gain: { text: "她耸耸肩，把笔记收了回去。" } },
      ] },
    ],
  },
  {
    id: "sealed_wine", title: "酒馆的封坛酒", kind: "daily", cardId: "006",
    nodes: [
      { id: "tavern", text: "酒馆老板搬出一坛封口的生酒：等上一阵再开封，能卖出好价钱。", choices: [
        { id: "buy", label: "花 20 金币买下封坛酒券", cost: { coins: 20 }, best: true, gain: { relic: "sealed_wine", text: "封坛生酒券收进了旅途信物栏。" } },
        { id: "taste", label: "当场喝一杯", gain: { luck: 5, text: "酒很烈，你觉得运气好了一些。" } },
        { id: "pass", label: "放弃", gain: { text: "你谢过老板，离开了酒馆。" } },
      ] },
    ],
  },
  {
    id: "gold_dust_trader", title: "金粉商人", kind: "daily", cardId: "046",
    nodes: [
      { id: "scale", text: "一个背着秤的商人说，他收重复的卡，按成色换成金粉。", choices: [
        { id: "bag", label: "收下他的金粉袋子", best: true, gain: { relic: "gold_dust_bag", text: "金粉袋子收进了旅途信物栏。" } },
        { id: "weigh", label: "帮他称一批货", gain: { coins: 20, text: "商人付了你 20 金币。" } },
        { id: "pass", label: "放弃", gain: { text: "商人背着秤走远了。" } },
      ] },
    ],
  },
  {
    id: "magnet_ambush", title: "伏击：磁力来袭", kind: "ambush", cardId: "1005",
    nodes: [
      { id: "land", text: "一道光落在你面前。一名赏金猎人用「磁力」追了过来。", choices: [
        { id: "fight", label: "收下战书，改日赴约", best: true, gain: { text: "赏金猎人收起磁力卡。战书已收好，想交手时再去地图上的岩石荒地战斗场。" } },
        { id: "pay", label: "交出 20 金币了事", cost: { coins: 20 }, gain: { text: "他掂了掂钱袋，飞走了。" } },
        { id: "relegate", label: "施放「左迁」把他送走", cost: { spell: "1012" }, gain: { coins: 15, text: "他被送到岛上某处，掉下了 15 金币。" } },
      ] },
    ],
  },
  {
    id: "bubble_horse", title: "浅滩泡泡马", kind: "daily", cardId: "585",
    nodes: [
      { id: "shoal", text: "浅滩上一匹泡泡马吐着红白两色的泡泡。泡泡在哪边破，它就往反方向跑。", choices: [
        { id: "corral", label: "弹石子戳红泡，赶它进围栏", best: true, chance: { p: 0.55,
          win: { card: "585", text: "泡泡马一头冲进了围栏。" },
          lose: { luck: 3, text: "它冲进了芦苇丛。" } } },
        { id: "ferry", label: "放念气震白泡，引它去渡口", gain: { coins: 20, clue: true, text: "船夫谢你帮忙，付了 20 金币，还告诉你一条线索。" } },
      ] },
    ],
  },
  {
    id: "rock_field", title: "岩石地带", kind: "gamble", cardId: "21449",
    nodes: [
      { id: "slope", text: "碎石坡上散落着几百块石头。据说其中几块底下压着卡片。", choices: [
        { id: "flip", label: "随手翻几块", chance: { p: 0.5,
          win: { randomCard: { ranks: ["C", "D", "E", "F", "G", "H"], types: ["slot", "item"] }, text: "石头底下压着一张卡。" },
          lose: { card: "21449", text: "翻了半天，只捡到一块「石头」。" } } },
        { id: "crew", label: "花 25 金币雇人一起翻", cost: { coins: 25 }, best: true, gain: { randomCard: { ranks: ["B", "A"], types: ["slot"] }, text: "众人合力翻开大石，底下是一张好卡。" } },
        { id: "xray", label: "施放「透视」看穿岩层", cost: { spell: "1002" }, gain: { randomCard: { ranks: ["A", "S"], types: ["slot"] }, text: "你一眼看到了最深处那张卡。" } },
      ] },
    ],
  },
  {
    id: "lost_rookie", title: "迷路的新手玩家", kind: "daily", cardId: "100",
    nodes: [
      { id: "road", text: "一个刚登岛的新手抱着书发呆：咒语卡到底去哪里买？", choices: [
        { id: "guide", label: "带他去玛莎多拉", best: true, gain: { randomSpell: true, text: "他买到第一包咒语，分了你一张。" } },
        { id: "teach", label: "教他怎么用「防壁」", gain: { coins: 10, luck: 5, text: "他塞给你 10 金币学费。" } },
        { id: "ignore", label: "不理他", gain: { text: "你从他身边走了过去。" } },
      ] },
    ],
  },
  {
    id: "cursed_statue", title: "幸运女神的诅咒雕像", kind: "gamble", cardId: "unnumbered-cursed-statue-of-lady-luck",
    nodes: [
      { id: "statue", text: "路边立着一尊幸运女神像。底座刻着：摸我者，福祸各半。", choices: [
        { id: "touch", label: "伸手摸一下", chance: { p: 0.5,
          win: { luck: 15, coins: 30, text: "神像泛起金光，30 金币从底座滚了出来。" },
          lose: { luck: -10, penalty: true, text: "一阵寒意袭来，奇运散去了一些。" } } },
        { id: "purify", label: "施放「净化」后再摸", cost: { spell: "1034" }, best: true, gain: { luck: 15, coins: 30, text: "诅咒被洗去，神像只留下祝福。" } },
        { id: "avoid", label: "绕开它", gain: { text: "你没有碰那尊雕像。" } },
      ] },
    ],
  },
];

const SPECIAL_EVENTS = Object.freeze({
  // A lead in the Accompany list, never a random detour. The training
  // silhouette stays separate from the player who borrowed the name.
  exorcist_trail: Object.freeze({
    id: "exorcist_trail", title: "旅团的线索 · 寻找除念师", kind: "daily", cardId: "1034",
    artKey: "event-exorcist_trail",
    nodes: [
      { id: "lead", text: "西索借用了库洛洛的名字，旅团在岛上寻找除念师。你打算从哪条线索查起？", choices: [
        { id: "trace", label: "追查生命之音的解除条件", next: "echo", gain: { text: "你对照了幸存玩家的说法。握手时留下的念弹，和贴在卡上的咒语，是两回事。" } },
        { id: "alias", label: "核对名单上的同名玩家", gain: { spell: "1015", text: "你在笔记里标明了西索用过的名字，收好一张「念视」。战斗场里的团长是比斯吉重现的念影。" } },
      ] },
      { id: "echo", text: "带着生命之音的人不能久等。你想现在处理身上的念弹，还是带一张净化回去备用？", choices: [
        { id: "disarm", label: "请除念师解除身上的生命之音", need: { relic: "countdown" }, gain: { disarm: true, text: "手腕的倒数停了。" } },
        { id: "supply", label: "带走一张净化", gain: { spell: "1034", text: "你收好「净化」。回到商店点「咒语」，在倒计时归零前施放就能拆弹。" } },
      ] },
    ],
  }),
  hisoka_alias_reveal: Object.freeze({
    id: "hisoka_alias_reveal",
    title: "同行名单 · 「库洛洛」的真面目",
    kind: "daily",
    cardId: "1039",
    artKey: "event-hisoka_alias_reveal",
    nodes: [
      {
        id: "reveal",
        text: "金色光环散去，转过身来的却是一张画着星星与泪滴的脸——竟是借用「库洛洛·鲁西鲁」假名进岛的西索！「哎呀呀～原来是找团长的吗？真遗憾，是我借用了他的名字哦～」",
        choices: [
          {
            id: "remember",
            label: "记住西索的气息，改日再战",
            best: true,
            gain: {
              luck: 6,
              text: "西索收起扑克牌，笑着向你挥了挥手。「青涩的果实总是令人垂涎三尺～岩石荒地战斗场开放后，随时来找我玩哦～」",
            },
          },
          {
            id: "trade_tip",
            label: "追问真正的库洛洛在哪里",
            gain: {
              coins: 15,
              text: "西索神秘一笑，弹给你一枚硬币。「等你在岛上见识过『炸弹魔』之后，再翻开同行名单看看吧～」",
            },
          },
        ],
      },
    ],
  }),
});

export const EVENTS = Object.freeze({
  ...Object.fromEntries(EVENT_LIST.map((ev) => [ev.id, Object.freeze({ ...ev, artKey: `event-${ev.id}` })])),
  ...SPECIAL_EVENTS,
});
export const EVENT_IDS = Object.freeze(EVENT_LIST.map((ev) => ev.id));

const TRAVEL_EVENT_CONTACTS = Object.freeze([
  { eventId: "bisky_training", person: "比司吉", subtitle: "修行笔记 · 加速 Book! 成长", cardId: "037" },
  { eventId: "bounty_notice", person: "绝兹绝拉（酒馆）", subtitle: "悬赏令 · 累计赢下三场夺卡对决", cardId: "1038" },
  { eventId: "sealed_wine", person: "酒馆老板", subtitle: "封坛生酒券 · 拆包酿酒", cardId: "006" },
  { eventId: "bomber_handshake", person: "自称送礼的玩家", subtitle: "炸弹魔的握手 · 当心生命之音", cardId: "1029" },
  { eventId: "spell_market", person: "玛莎多拉摊主", subtitle: "咒语市集 · 折扣购入咒语卡", cardId: "1032" },
  { eventId: "dorias_dice", person: "多利亚斯的掌柜", subtitle: "风险骰子 · 三次投掷", cardId: "025" },
  { eventId: "gold_dust_trader", person: "金粉商人", subtitle: "称重收卡 · 领取金粉袋信物", cardId: "046" },
  { eventId: "gold_dust_girl", person: "金粉少女", subtitle: "保留卡奇遇 · 046 金粉少女", cardId: "046" },
  { eventId: "panda_nanny", person: "佣人熊猫", subtitle: "保留卡奇遇 · 099 佣人熊猫", cardId: "099" },
  { eventId: "stand_in", person: "影武者贵族", subtitle: "保留卡奇遇 · 092 影武者套票", cardId: "092" },
  { eventId: "bubble_horse", person: "浅滩渡口船夫", subtitle: "浅滩泡泡马 · 捕获或换线索", cardId: "585" },
  { eventId: "lost_rookie", person: "迷路的新手", subtitle: "带路玛莎多拉 · 赠随机咒语", cardId: "100" },
]);

const NPC_ROSTER_ORDER = [
  "genthru", "tsezguerra", "gang_boss", "bara", "sub",
  "bounty_hunter", "wandering_hunter", "forger", "pickpocket", "rookie",
];

/**
 * Canon Greed Island Accompany (1039) / Magnetic Force (1005) player & destination roster.
 * - Before meeting Hisoka: lists "库洛洛·鲁西鲁" (warping immediately reveals & meets Hisoka).
 * - After Hisoka, before Genthru: lists "库洛洛（西索）".
 * - After Hisoka + Genthru: lists BOTH "库洛洛（西索）" and "库洛洛·鲁西鲁" (unlocks & fights Chrollo).
 * - Also includes previously encountered NPCs and (for 1039 Accompany) iconic island event characters.
 */
export function buildTravelRoster(bookState, spellId = "1039") {
  const sid = String(spellId);
  if (sid !== "1039" && sid !== "1005") return [];
  const metHisoka = hasMetStage(bookState, "hisoka");
  const metGenthru = hasMetStage(bookState, "genthru");
  const metChrollo = hasMetStage(bookState, "chrollo");
  const excluded = new Set(Array.isArray(bookState?.gmExcludedIds) ? bookState.gmExcludedIds.map(String) : []);
  const roster = [];

  // 1. Special players (Chrollo / Hisoka canon alias progression)
  const canDuel = arenaOpen(bookState);
  if (!metHisoka) {
    roster.push({
      id: "player:chrollo_alias",
      group: "special",
      kind: "hisoka_impostor",
      name: "库洛洛·鲁西鲁",
      subtitle: "名单上的陌生名字 · 飞往一探究竟",
      badge: "神秘玩家",
      cardId: "1039",
      stageId: "hisoka",
    });
  } else {
    roster.push({
      id: "player:hisoka",
      group: "special",
      kind: "arena_duel",
      name: "库洛洛（西索）",
      subtitle: canDuel
        ? "魔术师 · 借用假名进岛的西索"
        : "魔术师 · 完成比斯吉试炼后可念力对决",
      badge: canDuel ? "念力对决" : "奇遇",
      stageId: "hisoka",
      portraitId: "hisoka",
      cardId: "1007",
    });
    if (metGenthru || metChrollo) {
      roster.push({
        id: "player:chrollo",
        group: "special",
        kind: "arena_duel",
        name: "库洛洛·鲁西鲁",
        subtitle: metChrollo ? "比斯吉重现的团长念影 · 盗贼的极意" : "比斯吉的念影训练 · 模拟团长的招式",
        badge: metChrollo ? "念力对决" : "幻影旅团",
        stageId: "chrollo",
        portraitId: "chrollo",
        cardId: "1011",
      });
    }
  }
  if (!metHisoka && metChrollo) {
    roster.push({
      id: "player:chrollo",
      group: "special",
      kind: "arena_duel",
      name: "库洛洛·鲁西鲁",
      subtitle: "比斯吉重现的团长念影 · 盗贼的极意",
      badge: "念力对决",
      stageId: "chrollo",
      portraitId: "chrollo",
      cardId: "1011",
    });
  }

  // 2. Previously encountered hunter NPCs
  const metNpcs = new Set();
  for (const rawId of [
    ...(Array.isArray(bookState?.knownOpponents) ? bookState.knownOpponents : []),
    ...(Array.isArray(bookState?.adventure?.met) ? bookState.adventure.met : []),
    ...(Array.isArray(bookState?.nenArena?.profile?.known) ? bookState.nenArena.profile.known : []),
  ]) {
    const mapped = realNpc(rawId) || String(rawId);
    const npc = NPCS[mapped];
    if (npc && !npc.tutorialOnly && !excluded.has(mapped)) metNpcs.add(mapped);
  }
  const orderedNpcs = [
    ...NPC_ROSTER_ORDER.filter((id) => metNpcs.has(id)),
    ...[...metNpcs].filter((id) => !NPC_ROSTER_ORDER.includes(id)),
  ];
  for (const npcId of orderedNpcs) {
    const npc = NPCS[npcId];
    roster.push({
      id: "npc:" + npcId,
      group: "npc",
      kind: "battle",
      name: npc.name,
      subtitle: npc.title,
      badge: npc.tier >= 3 ? "强敌" : "曾相遇",
      npcId,
    });
  }
  if (sid === "1005") {
    roster.push({
      id: "random:battle",
      group: "npc",
      kind: "random_battle",
      name: "随机追踪岛上猎人",
      subtitle: "自动飞往附近一名猎人身边开战",
      badge: "随机",
      cardId: "1005",
    });
  }

  // 3. Island event characters & destinations (1039 Accompany)
  if (sid === "1039") {
    if (metHisoka) roster.push({
      id: "event:exorcist_trail", group: "event", kind: "event", eventId: "exorcist_trail",
      name: "旅团的线索 · 除念师", subtitle: "追查假名、解除生命之音或领取净化", badge: "调查", cardId: "1034",
    });
    roster.push({
      id: "random:event",
      group: "event",
      kind: "random_event",
      name: "随机前往未探索之地",
      subtitle: "优先触发尚未到访的岛上奇遇",
      badge: "随机",
      cardId: "1039",
    });
    const addedEvents = new Set();
    const clue = bookState?.effects?.clue;
    if (clue && EVENTS[clue] && !SPECIAL_EVENTS[clue]) {
      addedEvents.add(clue);
      roster.push({
        id: "event:" + clue,
        group: "event",
        kind: "event",
        name: EVENTS[clue].title,
        subtitle: "情报线索 · 指向这处奇遇",
        badge: "线索",
        eventId: clue,
        cardId: EVENTS[clue].cardId,
      });
    }
    const visited = new Set(Array.isArray(bookState?.adventure?.visited) ? bookState.adventure.visited : []);
    for (const contact of TRAVEL_EVENT_CONTACTS) {
      if (addedEvents.has(contact.eventId) || !EVENTS[contact.eventId]) continue;
      addedEvents.add(contact.eventId);
      roster.push({
        id: "event:" + contact.eventId,
        group: "event",
        kind: "event",
        name: contact.person,
        subtitle: contact.subtitle,
        badge: visited.has(contact.eventId) ? "去过" : "人物",
        eventId: contact.eventId,
        cardId: contact.cardId,
      });
    }
    for (const evId of visited) {
      if (addedEvents.has(evId) || !EVENTS[evId] || SPECIAL_EVENTS[evId]) continue;
      addedEvents.add(evId);
      roster.push({
        id: "event:" + evId,
        group: "event",
        kind: "event",
        name: EVENTS[evId].title,
        subtitle: "已到访过的岛上地点",
        badge: "去过",
        eventId: evId,
        cardId: EVENTS[evId].cardId,
      });
    }
  }
  return roster;
}

function resolveTravelTarget(bookState, spellId, travelTarget, consume, delta, extra, ctx) {
  const roster = buildTravelRoster(bookState, spellId);
  const entry = roster.find((item) => item.id === travelTarget);
  if (!entry) throw fail("SPELL_TARGET_INVALID", "名单里没有这个目标", 400);
  const verb = spellId === "1005" ? "磁力" : "同行";

  if (entry.kind === "hisoka_impostor") {
    consume();
    rememberMeeting(bookState, "hisoka");
    if (arenaOpen(bookState)) {
      extra.arena = { stageId: "hisoka", entry: "brief", revealedImpostor: true };
      appendText(delta, `${verb} ON！光环散去，名单上的「库洛洛」却晃起了扑克牌——竟是借用假名的西索！`);
    } else {
      const state = startEvent(bookState, { mode: "accompany", eventId: "hisoka_alias_reveal" }, ctx);
      extra.event = eventView(state, { ...ctx, bookState });
      appendText(delta, `${verb} ON！眼前的「库洛洛」竟然是冒名进岛的西索！`);
    }
    return;
  }

  if (entry.kind === "arena_duel") {
    const unlockedChrollo = entry.stageId === "chrollo";
    if (!arenaOpen(bookState)) {
      if (entry.stageId === "hisoka") {
        consume();
        rememberMeeting(bookState, "hisoka");
        const state = startEvent(bookState, { mode: "accompany", eventId: "hisoka_alias_reveal" }, ctx);
        extra.event = eventView(state, { ...ctx, bookState });
        appendText(delta, `${verb} ON！借用假名的魔术师正晃着扑克牌向你招手～♠`);
        return;
      }
      throw fail("ARENA_LOCKED", "先完成主线「比斯吉的试炼」解锁战斗场，再挑战团长的念影。", 409);
    }
    consume();
    rememberMeeting(bookState, entry.stageId);
    extra.arena = { stageId: entry.stageId, entry: "brief", unlockedChrollo };
    appendText(
      delta,
      unlockedChrollo
        ? `${verb} ON！穿越星辰光环，比斯吉重现的「团长」念影翻开了《盗贼的极意》！`
        : `${verb} ON，目的地——库洛洛（西索）！魔术师笑着迎了上来～♠`,
    );
    return;
  }

  if (entry.kind === "battle") {
    consume();
    const state = startBattle(bookState, { mode: spellId === "1005" ? "magnet" : "clash", npcId: entry.npcId }, ctx);
    extra.battle = battleView(state, { ...ctx, bookState });
    appendText(delta, `${verb} ON！你飞到了${NPCS[state.npcId].name}面前。`);
    return;
  }

  if (entry.kind === "event") {
    consume();
    const state = startEvent(bookState, { mode: "accompany", eventId: entry.eventId }, ctx);
    extra.event = eventView(state, { ...ctx, bookState });
    appendText(delta, `${verb} ON！你来到了「${EVENTS[state.id].title}」。`);
    return;
  }

  throw fail("SPELL_TARGET_INVALID", "名单里没有这个目标", 400);
}
const RESERVED_EVENT_IDS = EVENT_IDS.filter((id) => EVENTS[id].kind === "reserved");
/** The 16 event/map-only cards (mirrors pack-ladder RESERVED_EVENT_CARD_IDS without importing it). */
export const RESERVED_CARD_IDS = new Set([...RESERVED_EVENT_IDS.map((id) => EVENTS[id].cardId), "000", "083"]);

const CONSOLATION = Object.freeze({ SS: 150, S: 100, A: 70 });

function nodeOf(ev, nodeId) {
  return ev.nodes.find((n) => n.id === nodeId) || null;
}

function eventModsOf(ctx) {
  return { ...DEFAULT_EVENT_MODS, ...(ctx?.eventMods || {}) };
}

function reservedConsolation(ctx, ev) {
  return CONSOLATION[rankKey(catalogGet(ctx, ev.cardId))] ?? 70;
}

function pickEventId(bookState, mode, ctx, random) {
  const adv = bookState.adventure;
  const mods = eventModsOf(ctx);
  const visited = new Set(adv.visited.filter((id) => EVENTS[id]));
  const clue = bookState.effects.clue;
  if (clue && EVENTS[clue] && (mode !== "revisit" || visited.has(clue))) {
    bookState.effects.clue = null;
    return clue;
  }
  const rareMult = Math.max(0, Number(mods.rareEventMult) || 1);
  let pool;
  if (mode === "revisit") pool = EVENT_IDS.filter((id) => visited.has(id));
  else {
    pool = EVENT_IDS.filter((id) => !visited.has(id));
    if (pool.length === 0) pool = [...EVENT_IDS];
  }
  const weight = (id) => {
    const ev = EVENTS[id];
    if (ev.kind !== "reserved") return mode === "drift" ? 1 : 1.5;
    if (ownsCard(ctx, ev.cardId)) return 0.25;
    const base = mode === "drift" ? 4 : mode === "revisit" ? 2 : 2.2;
    return base * rareMult;
  };
  return pickWeighted(pool.map((id) => [id, weight(id)]), random);
}

/**
 * Start an event: "accompany" (1039, unseen), "drift" (1016, unseen, reserved-heavy),
 * "revisit" (1009, visited). A pending clue (1031/1038) wins the draw.
 */
export function startEvent(bookState, { mode = "accompany", eventId = null } = {}, ctx = {}) {
  const adv = ensureBook(bookState);
  if (adv.battle || adv.event) throw fail("ADVENTURE_BUSY", "先了结眼前的对决或事件", 409);
  const random = rng(ctx);
  const m = ["accompany", "drift", "revisit"].includes(mode) ? mode : "accompany";
  const id = eventId && EVENTS[eventId] ? eventId : pickEventId(bookState, m, ctx, random);
  if (!id) throw fail("NO_EVENT_AVAILABLE", "没有可以前往的地方", 409);
  const ev = EVENTS[id];
  if (!adv.visited.includes(id)) adv.visited.push(id);
  adv.event = {
    id, node: ev.nodes[0].id, step: 1, steps: ev.nodes.length, mode: m, flags: [], startedAt: nowOf(ctx),
  };
  return adv.event;
}

function relicOf(choice) {
  return choice.gain?.relic || choice.chance?.win?.relic || null;
}

function choiceAvailability(bookState, choice, ctx, state) {
  const need = choice.need || {};
  const adv = bookState?.adventure || {};
  if (need.relic && !adv.relics?.some((r) => r.id === need.relic)) {
    return { enabled: false, reason: "身上没有生命之音" };
  }
  if (need.flag && !(state?.flags || []).includes(need.flag)) {
    return { enabled: false, reason: need.flag === "mark" ? "进洞前没有留下记号" : "条件未满足" };
  }
  if (need.card && !ownsCard(ctx, need.card)) return { enabled: false, reason: `需要持有「${cardName(ctx, need.card)}」` };
  for (const sid of [need.spell, choice.cost?.spell].filter(Boolean)) {
    if (spellCount(bookState, ctx, sid) <= 0) return { enabled: false, reason: `需要咒语「${SPELLS[sid]?.name || sid}」` };
  }
  const cost = Number(choice.cost?.coins) || 0;
  const wallet = walletOf(ctx);
  if (cost > 0 && wallet !== null && wallet < cost) return { enabled: false, reason: "金币不足" };
  const relicId = relicOf(choice);
  if (relicId) {
    const relics = Array.isArray(adv.relics) ? adv.relics : [];
    if (relics.some((r) => r.id === relicId)) return { enabled: false, reason: "已持有这件信物" };
    if (relics.length >= MAX_RELICS) return { enabled: false, reason: `信物栏已满（最多 ${MAX_RELICS} 件）` };
  }
  return { enabled: true, reason: null };
}

function effectTags(eff, ev, ctx, pct) {
  const rewards = [];
  const costs = [];
  if (!eff) return { rewards, costs };
  const c = pct !== null && pct < 100 ? { chance: pct } : {};
  if (eff.coins > 0) rewards.push({ kind: "coins", amount: eff.coins, ...c });
  if (eff.coins < 0) costs.push({ kind: "coins", amount: -eff.coins, penalty: true, ...c });
  if (eff.luck > 0) rewards.push({ kind: "luck", amount: eff.luck, ...c });
  if (eff.luck < 0) costs.push({ kind: "luck", amount: -eff.luck, penalty: true, ...c });
  if (eff.reserved) {
    if (ownsCard(ctx, ev.cardId)) rewards.push({ kind: "coins", amount: reservedConsolation(ctx, ev), consolation: true, ...c });
    else rewards.push({ kind: "card", cardId: ev.cardId, reserved: true, ...c });
  }
  if (eff.card) rewards.push({ kind: "card", cardId: eff.card, ...c });
  if (eff.randomCard) rewards.push({ kind: "randomCard", ranks: [...eff.randomCard.ranks], ...c });
  if (eff.pack) rewards.push({ kind: "pack", packId: eff.pack, ...c });
  if (eff.spell) rewards.push({ kind: "spell", spellId: eff.spell, ...c });
  if (eff.randomSpell) rewards.push({ kind: "spell", spellId: null, ...c });
  if (eff.relic) rewards.push({ kind: "relic", relicId: eff.relic, ...c });
  if (eff.clue) rewards.push({ kind: "clue", ...c });
  if (eff.extraCards) rewards.push({ kind: "extraCard", amount: eff.extraCards, ...c });
  return { rewards, costs };
}

function chanceP(chance, flags) {
  let p = Number(chance.p) || 0;
  for (const [flag, fp] of Object.entries(chance.flags || {})) if ((flags || []).includes(flag)) p = Math.max(p, fp);
  return Math.max(0, Math.min(1, p));
}

function choiceView(bookState, ev, choice, ctx, state, mods) {
  const costs = [];
  if (choice.cost?.coins) costs.push({ kind: "coins", amount: choice.cost.coins });
  if (choice.cost?.spell) costs.push({ kind: "spell", spellId: choice.cost.spell });
  let rewards = [];
  let continues = !!choice.next;
  let chance = null;
  if (choice.chance) {
    const pct = Math.round(chanceP(choice.chance, state?.flags) * 100);
    chance = pct;
    const win = effectTags(choice.chance.win, ev, ctx, pct);
    const lose = effectTags(choice.chance.lose, ev, ctx, 100 - pct);
    rewards = win.rewards;
    costs.push(...win.costs, ...lose.costs);
    continues = !!choice.chance.win?.next;
  } else {
    const t = effectTags(choice.gain, ev, ctx, null);
    rewards = t.rewards;
    costs.push(...t.costs);
  }
  const avail = choiceAvailability(bookState, choice, ctx, state);
  return {
    id: choice.id,
    label: choice.label,
    costs,
    rewards,
    chance,
    continues,
    enabled: avail.enabled,
    reason: avail.reason,
    recommended: !!(mods.markBest && choice.best),
  };
}

/** What the player sees of an event (ctx.bookState lets the view check spells/relics). */
export function eventView(event, ctx = {}) {
  if (!event || event.engine === "journey") return null;
  const ev = EVENTS[event.id];
  if (!ev) return null;
  const node = nodeOf(ev, event.node) || ev.nodes[0];
  const bookState = ctx.bookState || { adventure: { relics: [] }, spellsUsed: {} };
  const mods = eventModsOf(ctx);
  return {
    id: ev.id,
    title: ev.title,
    kind: ev.kind,
    cardId: ev.cardId,
    artKey: ev.artKey,
    narration: node.text,
    step: event.step,
    steps: event.steps,
    mode: event.mode,
    choices: node.choices.map((choice) => choiceView(bookState, ev, choice, ctx, event, mods)),
  };
}

function applyEventEffects(bookState, ev, eff, ctx, delta, state, random) {
  if (!eff) return;
  const mods = eventModsOf(ctx);
  const shielded = !!(eff.penalty && mods.immuneNegative);
  if (eff.text) appendText(delta, eff.text);
  if (shielded) {
    appendText(delta, "游魂枕护住了你，没有任何损失。");
  } else {
    if (eff.coins > 0) delta.coins += eff.coins;
    if (eff.coins < 0) {
      const w = walletOf(ctx, delta);
      delta.coins -= w === null ? 0 : Math.min(-eff.coins, w);
    }
    if (eff.luck) delta.luck += eff.luck;
  }
  if (eff.reserved) {
    if (ownsCard(ctx, ev.cardId)) {
      const coins = reservedConsolation(ctx, ev);
      delta.coins += coins;
      appendText(delta, `你已持有「${cardName(ctx, ev.cardId)}」，对方改赠 ${coins} 金币。`);
    } else if (!grantCard(bookState, ctx, delta, ev.cardId, "normal", random)) {
      delta.coins += reservedConsolation(ctx, ev);
    }
  }
  if (eff.card && !grantCard(bookState, ctx, delta, eff.card, "normal", random)) delta.coins += 10;
  if (eff.randomCard) {
    const weights = Object.fromEntries(eff.randomCard.ranks.map((r) => [r, 1]));
    const card = pickByRank(regularPool(ctx, eff.randomCard.types || DECK_TYPES), weights, random);
    if (card) grantCard(bookState, ctx, delta, card.id, "normal", random);
    else delta.coins += 20;
  }
  if (eff.pack) addPack(delta, eff.pack);
  if (eff.spell) grantCard(bookState, ctx, delta, eff.spell, "normal", random);
  if (eff.randomSpell) grantCard(bookState, ctx, delta, randomSpellId(random), "normal", random);
  if (eff.relic) addRelic(bookState, eff.relic, ctx);
  if (eff.disarm) defuseCountdown(bookState, delta, "生命之音已解除。");
  if (eff.clue) {
    const clue = pickClue(bookState, ctx, random);
    if (clue) {
      bookState.effects.clue = clue;
      appendText(delta, `线索：${EVENTS[clue].title}。`);
    }
  }
  if (eff.extraCards) {
    const prevExtra = Number(bookState.effects.nextPack.extraCards) || 0;
    const nextExtra = Math.min(3, prevExtra + eff.extraCards);
    bookState.effects.nextPack.extraCards = nextExtra;
    const added = nextExtra - prevExtra;
    if (added > 0) {
      const sources = Array.isArray(bookState.effects.nextPack.extraSources)
        ? [...bookState.effects.nextPack.extraSources]
        : [];
      const srcLabel = ev?.title ? `岛屿奇遇「${ev.title}」` : "岛屿奇遇";
      for (let i = 0; i < added; i += 1) sources.push(srcLabel);
      bookState.effects.nextPack.extraSources = sources.slice(-5);
    }
  }
  if (eff.flag && state && !state.flags.includes(eff.flag)) state.flags.push(eff.flag);
}

/**
 * Resolve one choice of the active event.
 * @returns {{ outcome: { text, delta }, ended, event: ReturnType<typeof eventView>|null, battle: null }}
 */
export function chooseEvent(bookState, { choiceId } = {}, ctx = {}) {
  const adv = ensureBook(bookState);
  const state = adv.event;
  if (!state) throw fail("NO_EVENT", "眼下没有进行中的事件", 409);
  const ev = EVENTS[state.id];
  if (!ev) {
    adv.event = null;
    throw fail("NO_EVENT", "这个事件已经消失了", 409);
  }
  const node = nodeOf(ev, state.node) || ev.nodes[0];
  if (choiceId === "safe_bypass") {
    const delta = emptyDelta();
    delta.coins += 8;
    appendText(delta, "你见好就收、稳妥绕开正面冲突，顺路拾得 8 金币。");
    finishEvent(bookState, delta);
    return {
      outcome: { text: delta.text, delta, won: true },
      ended: true,
      event: null,
      battle: null,
    };
  }
  const choice = node.choices.find((c) => c.id === choiceId);
  if (!choice) throw fail("CHOICE_INVALID", "没有这个选项", 400);
  const avail = choiceAvailability(bookState, choice, ctx, state);
  if (!avail.enabled) throw fail("CHOICE_DISABLED", avail.reason, 409);

  const random = rng(ctx);
  const delta = emptyDelta();
  if (choice.cost?.coins) delta.coins -= choice.cost.coins;
  if (choice.cost?.spell) consumeSpell(bookState, choice.cost.spell, ctx, delta);
  let eff = choice.gain || null;
  let next = choice.next || null;
  let won = null;
  if (choice.chance) {
    won = random() < chanceP(choice.chance, state.flags);
    eff = won ? choice.chance.win : choice.chance.lose;
    next = eff?.next || null;
  }
  applyEventEffects(bookState, ev, eff, ctx, delta, state, random);
  if (ev.id === "magnet_ambush") rememberMeeting(bookState, "bounty", choice.id === "fight" ? "magnet" : null);

  let ended = false;
  if (next && nodeOf(ev, next)) {
    state.node = next;
    state.step = Math.min(state.steps, state.step + 1);
  } else {
    ended = true;
    finishEvent(bookState, delta);
  }
  return {
    outcome: { text: delta.text, delta, won,
      ...(ev.id === "magnet_ambush" && arenaOpen(bookState)
        ? { unlocksMap: true, unlockedSiteId: "nen_arena", unlockedSiteName: "岩石荒地战斗场" } : {}),
    },
    ended,
    event: ended ? null : eventView(state, { ...ctx, bookState }),
    battle: null,
  };
}

function finishEvent(bookState, delta) {
  bookState.adventure.event = null;
  bookState.stats.eventsDone = (Number(bookState.stats.eventsDone) || 0) + 1;
  addEvent(delta, "eventDone", 1);
}

/* ====================================================================== */
/* 4. Relics (deferred rewards, max 3)                                     */
/* ====================================================================== */

export const MAX_RELICS = 3;

export const RELICS = Object.freeze({
  gold_dust_bag: Object.freeze({ id: "gold_dust_bag", name: "金粉袋子", max: ECONOMY.dustPerVoucher, start: 0,
    text: `重复卡可分解成金粉，每 ${ECONOMY.dustPerVoucher} 克换 1 张指定包券` }),
  bounty: Object.freeze({ id: "bounty", name: "绝兹绝拉悬赏令", max: 3, start: 0,
    text: "再赢 3 场对决，兑现 200 金币与稀有包券" }),
  bisky_notes: Object.freeze({ id: "bisky_notes", name: "比司吉修行笔记", max: 5, start: 0,
    text: "接下来 5 次照料秘宝，Book! 成长卡基础经验 +2" }),
  sealed_wine: Object.freeze({ id: "sealed_wine", name: "封坛生酒券", max: 8, start: 0,
    text: "累计拆满 8 包后开封，按返奖额度最多获得 260 金币" }),
  countdown: Object.freeze({ id: "countdown", name: "生命之音倒计时", max: 4, start: 4,
    text: "4 包内赢 1 场对决或施放「净化」拆弹，否则爆炸" }),
});

const GOLD_DUST_GRAMS = Object.freeze({ SS: 30, S: 22, A: 15, B: 10, C: 8, D: 6, E: 5, F: 5, G: 4, H: 4 });
const GOLD_DUST_BURST = ECONOMY.dustPerVoucher;

function addRelic(bookState, relicId, ctx) {
  const adv = bookState.adventure;
  const def = RELICS[relicId];
  if (!def || adv.relics.length >= MAX_RELICS || adv.relics.some((r) => r.id === relicId)) return false;
  adv.relics.push({ id: relicId, value: relicId === "gold_dust_bag" ? Math.floor(Number(adv.goldDust) || 0) : def.start, since: nowOf(ctx) });
  return true;
}

function removeRelic(bookState, relicId) {
  const adv = bookState.adventure;
  adv.relics = adv.relics.filter((r) => r.id !== relicId);
}

export function defuseCountdown(bookState, delta, text) {
  const adv = bookState.adventure;
  if (!adv || !Array.isArray(adv.relics) || !adv.relics.some((r) => r.id === "countdown")) return false;
  removeRelic(bookState, "countdown");
  addPack(delta, "full_art");
  appendText(delta, `${text}拆弹奖励：全幅包券 1 张。`);
  delta.relicEvents = [...(delta.relicEvents || []), { id: "countdown", kind: "defused" }];
  return true;
}

/** RelicView = { id, name, text, progress: { value, max }, danger } */
export function relicView(relic) {
  const def = RELICS[relic?.id];
  if (!def) return null;
  const value = Math.max(0, Math.floor(Number(relic.value) || 0));
  return {
    id: def.id,
    name: def.name,
    text: def.text,
    progress: { value: Math.min(value, def.max), max: def.max },
    danger: def.id === "countdown",
  };
}

/** Call once per opened pack: sealed wine counts up, the countdown ticks / explodes. */
export function relicsOnPackOpen(bookState, ctx = {}) {
  const adv = ensureBook(bookState);
  const delta = emptyDelta();
  delta.relicEvents = [];
  for (const relic of [...adv.relics]) {
    if (relic.id === "sealed_wine") {
      relic.value = (Number(relic.value) || 0) + 1;
      if (relic.value >= RELICS.sealed_wine.max) {
        const sale = ctx.awardCoins ? ctx.awardCoins(260) : 260;
        delta.coins += sale;
        removeRelic(bookState, relic.id);
        appendText(delta, `封坛生酒开封，卖得 ${sale} 金币。`);
        delta.relicEvents.push({ id: relic.id, kind: "complete" });
      } else {
        delta.relicEvents.push({ id: relic.id, kind: "progress", value: relic.value });
      }
    } else if (relic.id === "countdown") {
      relic.value = (Number(relic.value) || 0) - 1;
      if (relic.value <= 0) {
        const wallet = walletOf(ctx, delta) ?? 0;
        const loss = Math.min(120, Math.floor(wallet * 0.15));
        delta.coins -= loss;
        removeRelic(bookState, relic.id);
        appendText(delta, `生命之音引爆，炸飞了 ${loss} 金币。`);
        delta.relicEvents.push({ id: relic.id, kind: "exploded", coins: loss });
      } else {
        delta.relicEvents.push({ id: relic.id, kind: "progress", value: relic.value });
      }
    }
  }
  return delta;
}

/** Call after each harvest. growthBonus > 0 => API fires onAdventureEvent(kind:"growthBonus"). */
export function relicsOnHarvest(bookState) {
  const adv = ensureBook(bookState);
  const delta = emptyDelta();
  delta.relicEvents = [];
  let growthBonus = 0;
  const notes = adv.relics.find((r) => r.id === "bisky_notes");
  if (notes) {
    growthBonus = 2;
    notes.value = (Number(notes.value) || 0) + 1;
    if (notes.value >= RELICS.bisky_notes.max) {
      removeRelic(bookState, notes.id);
      appendText(delta, "比司吉的修行笔记练完了。");
      delta.relicEvents.push({ id: notes.id, kind: "complete" });
    } else {
      appendText(delta, "照着修行笔记练习，成长卡基础经验 +2。");
      delta.relicEvents.push({ id: notes.id, kind: "progress", value: notes.value });
    }
  }
  return Object.assign(delta, { growthBonus });
}

/** Call after a battle win (battleAction does NOT call this itself). */
export function relicsOnBattleWin(bookState) {
  const adv = ensureBook(bookState);
  const delta = emptyDelta();
  delta.relicEvents = [];
  const bounty = adv.relics.find((r) => r.id === "bounty");
  if (bounty) {
    bounty.value = (Number(bounty.value) || 0) + 1;
    if (bounty.value >= RELICS.bounty.max) {
      delta.coins += 200;
      addPack(delta, "rare");
      removeRelic(bookState, bounty.id);
      appendText(delta, "悬赏令兑现：200 金币与稀有包券。");
      delta.relicEvents.push({ id: bounty.id, kind: "complete" });
    } else {
      delta.relicEvents.push({ id: bounty.id, kind: "progress", value: bounty.value });
    }
  }
  defuseCountdown(bookState, delta, "完胜的念压震散了念弹，生命之音解除。");
  return delta;
}

/**
 * Gold dust bag: turn duplicate copies into gold dust (keeps >= 1 copy of the card).
 * @returns Delta & { grams, goldDust, burst: { coins, packId, times } | null }
 */
export function salvageDuplicates(bookState, { cardId, variant = "normal", count = 1, rank = null } = {}, ctx = {}) {
  const adv = ensureBook(bookState);
  if (!adv.relics.some((r) => r.id === "gold_dust_bag")) throw fail("RELIC_REQUIRED", "需要信物「金粉袋子」", 409);
  const card = catalogGet(ctx, cardId);
  if (!card || !DECK_TYPES.includes(card.type)) throw fail("SALVAGE_INVALID", "这张卡不能分解", 400);
  const v = variant === "alt" ? "alt" : "normal";
  const n = Math.floor(Number(count) || 0);
  if (n < 1) throw fail("SALVAGE_INVALID", "分解数量无效", 400);
  const have = copiesOf(ctx.collection, card.id, v);
  const total = copiesOf(ctx.collection, card.id);
  if (have < n || total - n < 1) throw fail("SALVAGE_INVALID", "至少要保留 1 张", 400);
  const per = Math.min(30, Math.round((GOLD_DUST_GRAMS[rankKey(card.rank || rank)] ?? 4) * (v === "alt" ? 1.5 : 1)));
  const grams = per * n;
  const delta = emptyDelta();
  addCollection(delta, card.id, v, -n);
  let dust = (Math.floor(Number(adv.goldDust) || 0)) + grams;
  let times = 0;
  while (dust >= GOLD_DUST_BURST) {
    dust -= GOLD_DUST_BURST;
    times += 1;
  }
  adv.goldDust = dust;
  const bag = adv.relics.find((r) => r.id === "gold_dust_bag");
  if (bag) bag.value = dust;
  let burst = null;
  appendText(delta, `${n} 张「${card.name}」化作 ${grams} 克金粉。`);
  if (times > 0) {
    addPack(delta, "pure_slot", times);
    burst = { coins: 0, packId: "pure_slot", times };
    appendText(delta, `金粉袋子装满了，获得指定包券 ×${times}。`);
  }
  return Object.assign(delta, { grams, goldDust: dust, burst });
}

/* ====================================================================== */
/* 5. Genie 015 (one-shot wishes)                                          */
/* ====================================================================== */

export function genieWishes(bookState, ctx = {}) {
  return Math.max(0, copiesOf(ctx?.collection, "015") - Math.max(0, Math.floor(Number(bookState?.wishesUsed) || 0)));
}

/**
 * choice: "coins" (+260, +520 with the 015 full-art) | "pack" (rare, 20% full_art) | "affix" (cardId + equipped affixId +1 rank)
 * @returns Delta & { wish: { choice, coins?, packId?, affix? } }
 */
export function genieWish(bookState, { choice, cardId = null, affixId = null } = {}, ctx = {}) {
  ensureBook(bookState);
  if (genieWishes(bookState, ctx) <= 0) throw fail("GENIE_NO_WISH", "没有可许的愿望了", 409);
  const random = rng(ctx);
  const delta = emptyDelta();
  let wish;
  if (choice === "coins") {
    const coins = copiesOf(ctx.collection, "015", "alt") > 0 ? 520 : 260;
    delta.coins += coins;
    wish = { choice, coins };
    appendText(delta, `魔神打了个响指，${coins} 金币从天而降。`);
  } else if (choice === "pack") {
    const packId = random() < 0.2 ? "full_art" : "rare";
    addPack(delta, packId);
    wish = { choice, packId };
    appendText(delta, packId === "full_art" ? "魔神变出一张全幅包券。" : "魔神变出一张稀有包券。");
  } else if (choice === "affix") {
    if (!cardId || !affixId) throw fail("GENIE_TARGET_REQUIRED", "请选择一张卡和一条已装备的词条", 400);
    const v5Entry = bookState.v5Affixes?.[cardId];
    const v5Hit = Array.isArray(v5Entry?.unlocked) ? v5Entry.unlocked.find((a) => a.id === affixId) : null;
    const useV5 = Boolean(v5Hit && Array.isArray(v5Entry?.equipped) && v5Entry.equipped.includes(affixId));
    const entry = useV5 ? v5Entry : bookState.cardAffixes?.[cardId];
    const equipped = Array.isArray(entry?.equipped) ? entry.equipped : [];
    const unlocked = Array.isArray(entry?.unlocked) ? entry.unlocked : [];
    const hit = unlocked.find((a) => a.id === affixId);
    if (!hit || !equipped.includes(affixId)) throw fail("AFFIX_NOT_EQUIPPED", "这条词条没有装备在这张卡上", 400);
    const prev = String(hit.rank || (useV5 ? "A" : "D")).toUpperCase();
    if (prev === "SS") throw fail("AFFIX_MAXED", "这条词条已是最高阶", 400);
    const h = ctx.helpers;
    const next = useV5
      ? (prev === "A" ? "S" : "SS")
      : h && typeof h.upgradeAffixRank === "function"
        ? h.upgradeAffixRank(prev, 1)
        : AFFIX_RANKS[Math.min(AFFIX_RANKS.length - 1, Math.max(0, AFFIX_RANKS.indexOf(prev)) + 1)];
    entry.unlocked = unlocked.map((a) => (a.id === affixId ? { ...a, rank: next } : a));
    wish = { choice, affix: { cardId: String(cardId), id: affixId, rank: next, previousRank: prev } };
    appendText(delta, `「${cardName(ctx, cardId)}」的「${AFFIX_NAMES[affixId] || affixId}」升到了 ${next} 阶。`);
  } else {
    throw fail("GENIE_CHOICE_INVALID", "请选择一个愿望", 400);
  }
  bookState.wishesUsed = Math.max(0, Math.floor(Number(bookState.wishesUsed) || 0)) + 1;
  return Object.assign(delta, { wish });
}

/* ====================================================================== */
/* 6. Session panel                                                        */
/* ====================================================================== */

/** { spells, relics, genie: { wishes }, battle, event, goldDust } — read-only. */
export function buildAdventurePanel(bookState, ctx = {}) {
  const adv = bookState?.adventure || {};
  const vctx = { ...ctx, bookState };
  return {
    spells: spellInventory(ctx.collection, bookState || {}, ctx.catalogById),
    relics: (Array.isArray(adv.relics) ? adv.relics : []).map(relicView).filter(Boolean),
    genie: { wishes: genieWishes(bookState, ctx) },
    battle: adv.battle ? battleView(adv.battle, vctx) : null,
    event: adv.event ? eventView(adv.event, vctx) : null,
    goldDust: Math.max(0, Math.floor(Number(adv.goldDust) || 0)),
  };
}
