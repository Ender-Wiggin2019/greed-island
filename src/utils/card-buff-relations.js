import { getCatalogCard } from "../domain/cards-catalog.ts";
import { supportsPrimaryBoost } from "../domain/widgets-engine.ts";

/*
 * Player-facing explanations for the card rules that are easiest to misread
 * from the one-line print.  The pipeline still owns the numbers; this table
 * only explains what is being targeted and where a value can travel.
 */
export const CARD_BUFF_RULES = Object.freeze({
  "001": Object.freeze({
    title: "密林的增益范围",
    detail: "增强右侧所有【生物】卡的主效果。密林受到左侧增幅后，会把提升后的效果传给右侧生物。",
  }),
  "030": Object.freeze({
    title: "愿望软垫的落点",
    detail: "不占页，垫在指定的 1 张【生物】卡下；只增强那张卡，不会扩散到旁边卡位。",
  }),
  "035": Object.freeze({
    title: "变色龙猫的拟态",
    detail: "固定多给 1 页，并复制选定的被动伙伴；不能复制工作台卡，也不会把增益传回左侧。",
  }),
  "048": Object.freeze({
    title: "香气少女的增幅范围",
    detail: "只向右增强紧邻的 2 张卡；每一跳使用香气少女当时已经吃到的增益，不向左回溯。",
  }),
  "058": Object.freeze({
    title: "秘密录像带的目标",
    detail: "只让右侧紧邻的主动秘宝有机会再触发；固定权限类卡不因此变成更高数值。",
  }),
  "062": Object.freeze({
    title: "国王俱乐部的目标",
    detail: "只让右侧紧邻的卡加速时间流速；它是时间效果，不会把右卡的其他规则复制回来。",
  }),
  "074": Object.freeze({
    title: "贤者的海蓝宝石的链式增幅",
    detail: "左侧每有 1 张生效中的卡，就增强右侧紧邻卡；最多计 8 张。右卡若是固定效果，仍会显示关系，但数值不会被放大。",
  }),
  "079": Object.freeze({
    title: "彩虹钻石的共享方向",
    detail: "把左侧紧邻卡已装备的副词条共享给右侧紧邻卡；共享只向右一跳，不会递归复制。",
  }),
  "080": Object.freeze({
    title: "浮游石的托起范围",
    detail: "托起右侧卡位使其不占页；白天 07:00–19:00 最多托起 2 张，夜间只托起 1 张。",
  }),
  "081": Object.freeze({
    title: "蓝色行星的增益范围",
    detail: "只增强右侧【宝石】卡；图鉴收录数带来的产金提升是全书共享效果，合计最多 +48%。",
  }),
  "7018": Object.freeze({
    title: "奇顿的目标",
    detail: "只提高右侧【生物】卡的双倍触发概率；不会改变左侧卡，也不会让固定权限变成倍率效果。",
  }),
  "047": Object.freeze({
    title: "睡眠少女的实际作用",
    detail: "全书定时产出与长蓄力速度基础加成 35%，增幅后最高 50%，离线储存上限翻倍。这是全书共享效果。",
  }),
  "unnumbered-holy-golden-flag": Object.freeze({
    title: "神圣金旗的结算范围",
    detail: "正面交锋获胜时，战斗结算金币基础加成 25%。逃跑、同行脱身、悬赏额外奖励不计入。另有旅途推进 +10%。",
  }),
});

function asId(value) {
  return value == null ? "" : String(value);
}

export function cardDisplayName(cardId, fallback = null) {
  const id = asId(cardId);
  return getCatalogCard(id)?.name || fallback || id;
}

function linksFromPipeline(pipeline) {
  const links = Array.isArray(pipeline?.auraLinks) ? pipeline.auraLinks : [];
  const seen = new Set();
  return links.filter((link) => {
    const from = asId(link?.fromCardId);
    const to = asId(link?.toCardId);
    if (!from || !to || from === to) return false;
    const key = `${from}>${to}:${String(link?.label || "")}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function slotFor(pipeline, cardId) {
  return pipeline?.byCardId?.get?.(asId(cardId)) || null;
}

/** Whether a target card's primary result can actually be numerically scaled. */
export function canReceiveNumericBuff(cardId, pipeline = null) {
  const id = asId(cardId);
  const slot = slotFor(pipeline, id);
  return supportsPrimaryBoost(asId(slot?.mimicCardId || id));
}

function pathToTarget(targetId, links, maxDepth = 8) {
  const incoming = new Map();
  for (const link of links) {
    const list = incoming.get(link.toCardId) || [];
    list.push(link);
    incoming.set(link.toCardId, list);
  }
  const paths = [];
  const walk = (id, cards, path, depth) => {
    if (depth >= maxDepth) return;
    const parents = incoming.get(id) || [];
    if (parents.length === 0) {
      if (cards.length > 1) paths.push({ cards: [...cards].reverse(), links: [...path].reverse() });
      return;
    }
    for (const link of parents) {
      if (cards.includes(link.fromCardId)) continue;
      walk(link.fromCardId, [...cards, link.fromCardId], [...path, link], depth + 1);
    }
  };
  walk(targetId, [targetId], [], 0);
  return paths;
}

/**
 * Normalized direct and chained relationships for one card.
 * The pipeline is intentionally read-only here: UI can explain the current
 * draft without reimplementing any multiplier math.
 */
export function getCardBuffRelations(cardId, pipeline = null) {
  const id = asId(cardId);
  const links = linksFromPipeline(pipeline);
  const incoming = links.filter((link) => link.toCardId === id);
  const outgoing = links.filter((link) => link.fromCardId === id);
  const chains = pathToTarget(id, links).filter((path) => path.cards.length > 2);
  return {
    incoming,
    outgoing,
    chains,
    receivesNumericBuff: canReceiveNumericBuff(id, pipeline),
    rule: CARD_BUFF_RULES[id] || null,
  };
}

export function buffRelationLabel(link, direction = "outgoing", pipeline = null) {
  const source = cardDisplayName(link?.fromCardId);
  const target = cardDisplayName(link?.toCardId);
  const label = String(link?.label || "增益");
  const noun = direction === "incoming" ? source : target;
  return direction === "incoming" ? `${noun} → 我：${label}` : `我 → ${noun}：${label}`;
}
