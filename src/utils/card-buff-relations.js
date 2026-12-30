import { getCatalogCard } from "../domain/cards-catalog.ts";
import { acceptsDirectBoost } from "../domain/book-pipeline.ts";

/*
 * Player-facing explanations for the card rules that are easiest to misread
 * from the one-line print.  The pipeline still owns the numbers; this table
 * only explains what is being targeted and where a value can travel.
 */
export const CARD_BUFF_RULES = Object.freeze({
  "001": Object.freeze({
    title: "密林的增益范围",
    detail: "增强右侧生物。多份密林的加成相加，掌上人鱼、掌上恐龙等全队辅助只获得该加成的四分之一。",
  }),
  "030": Object.freeze({
    title: "愿望软垫的落点",
    detail: "不占页，自动增强第一张能受增幅的生物。点选可固定目标，再点一次恢复自动。",
  }),
  "035": Object.freeze({
    title: "变色龙猫的拟态",
    detail: "自身不占页，固定加 1 页。选 1 张被动伙伴，数值增幅从 50% 成长至 74%，加页和特殊权限照常生效。",
  }),
  "048": Object.freeze({
    title: "香气少女的增幅范围",
    detail: "增强右侧紧邻的 2 张卡。受到增益的光环不会把这份增益继续传下去。",
  }),
  "058": Object.freeze({
    title: "秘密录像带的目标",
    detail: "只让右侧紧邻的主动秘宝有机会再次触发；固定权限类卡不因此变成更高数值。",
  }),
  "062": Object.freeze({
    title: "国王俱乐部的目标",
    detail: "只让右侧紧邻的卡加速时间流速；它是时间效果，不会把右卡的其他规则复制回来。",
  }),
  "074": Object.freeze({
    title: "贤者的海蓝宝石的增幅",
    detail: "只增强右邻。左侧每张出战卡都按卡面比例增加右邻的主效果，不占页的卡也算。固定效果不变。",
  }),
  "079": Object.freeze({
    title: "彩虹钻石的共享方向",
    detail: "把左侧紧邻卡已装备的副词条共享给右侧紧邻卡；共享只向右一跳，不会递归复制。",
  }),
  "080": Object.freeze({
    title: "浮游石的托起范围",
    detail: "全天恒定生效（不区分昼夜）：托起右侧 2 张卡（满级 3 张）使其不占页，并直接提升其数值。",
  }),
  "081": Object.freeze({
    title: "蓝色行星的增益范围",
    detail: "增强右侧宝石。同类加成相加，绿宝石只获得宝石加成的四分之一。图鉴每收录 20 种另加 1% 全队产金。",
  }),
  "7018": Object.freeze({
    title: "奇顿的目标",
    detail: "只提高右侧【生物】卡的双倍触发概率；不会改变左侧卡，也不会让固定权限变成倍率效果。",
  }),
  "047": Object.freeze({
    title: "睡眠少女的实际作用",
    detail: "全书共享效果。所有产金卡和长蓄力都享受相同的提速。离线期间，按份储存的产金卡可多存一倍。",
  }),
  "unnumbered-holy-golden-flag": Object.freeze({
    title: "神圣金旗的结算范围",
    detail: "正面交锋获胜时，战斗结算金币获得倍率加成。逃跑、同行脱身、悬赏额外奖励不计入。另有旅途推进加成。",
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
  return acceptsDirectBoost(asId(slot?.mimicCardId || id));
}

/** Only direct links have a defined value. Showing paths suggests the same bonus travels twice. */
export function getCardBuffRelations(cardId, pipeline = null) {
  const id = asId(cardId);
  const links = linksFromPipeline(pipeline);
  const incoming = links.filter((link) => link.toCardId === id);
  const outgoing = links.filter((link) => link.fromCardId === id);
  return {
    incoming,
    outgoing,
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
