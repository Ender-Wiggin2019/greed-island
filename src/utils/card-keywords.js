import { hasCardTag } from "../domain/card-tags.ts";

// Match complete rules terms after localization. Keep the original text intact
// for copy, accessibility, and card-print sizing. "消耗 1 张" is a verb.
const terms = [
  ["creature", /生物|\bcreatures?\b/giu],
  ["relic", /(?:短周期|计时|主动|主動|発動|アクティブ)?秘宝|(?:短周期|アクティブ|タイマー系)アイテム|\b(?:short[- ]cycle (?:items?|relics?|cards?)|active (?:cards?|relics?)|timed (?:items?|relics?)|relics?)\b/giu],
  ["gem", /宝石|\bgems?\b/giu],
  ["egg", /奇蛋|奇卵|大师蛋|\beggs?\b/giu],
  ["armory", /武装|\b(?:armory|armoury)\b/giu],
  ["consumable", /消耗(?:品|道具|卡牌?|型)|消耗(?=】)|\bconsumables?\b/giu],
  ["spell", /咒语|呪文|\bspells?\b/giu],
  ["glossary", /全幅异画|副词条|时间加速|书页|奇运|扩容|护盾|防壁|警戒|旅途/gu],
];

export const KEYWORD_DEFINITIONS = Object.freeze({
  全幅异画: "稀有外观版本：基础主效果 +15%，并解锁第 2 个副词条装备槽。",
  副词条: "附着在卡牌上的 A/S/SS 辅助能力，普通卡可装备 1 条，全幅异画可装备 2 条。",
  时间加速: "加快定时产出、冷却恢复与长蓄力的时间流逝速度（加法叠加）。",
  书页: "Book! 出战页容量单位，每张卡牌默认占用 1 页，可通过扩容或浮游石减免。",
  奇运: "开包时累积的幸运能量，奇运越高越容易抽到高稀有度卡牌。",
  扩容: "副词条：A 阶只占半页，S 阶不占页，SS 阶不占页且额外增加 1 页容量。",
  护盾: "猎人对决开局护盾，可抵挡敌方攻击伤害。",
  防壁: "猎人对决防御壁垒，需先击破防壁才能偷取对手手牌。",
  警戒: "对决中使用咒语会累积对手警戒值，满警戒将触发敌方强力反制。",
  旅途: "岛屿探索进度条，满值后可开启新奇遇、限定事件与剧情对决。",
});

const pattern = new RegExp(terms.map(([, re]) => '(' + re.source + ')').join('|'), 'giu');

export function splitCardKeywords(text, flavorCardId) {
  const value = String(text ?? "");
  const parts = [];
  let start = 0;
  for (const match of value.matchAll(pattern)) {
    if (match.index > start) parts.push(value.slice(start, match.index));
    const group = match.slice(1).findIndex((word) => word !== undefined);
    const kind = terms[group][0];
    // An animal in the story is not necessarily playable as a Creature.
    // Rule text can mention a different target, whereas lore describes this card.
    const loreOnly = flavorCardId && (
      kind === "glossary" ||
      ((kind === "creature" || kind === "gem") ? !hasCardTag(String(flavorCardId), kind) : kind === "relic")
    );
    parts.push(
      loreOnly
        ? match[0]
        : {
            kind,
            text: match[0],
            ...(kind === "glossary" && KEYWORD_DEFINITIONS[match[0]]
              ? { tip: KEYWORD_DEFINITIONS[match[0]] }
              : null),
          },
    );
    start = match.index + match[0].length;
  }
  if (start < value.length) parts.push(value.slice(start));
  return parts;
}
