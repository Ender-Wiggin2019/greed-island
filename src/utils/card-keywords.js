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
];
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
    const loreOnly = flavorCardId && ((kind === "creature" || kind === "gem")
      ? !hasCardTag(String(flavorCardId), kind) : kind === "relic");
    parts.push(loreOnly ? match[0] : { kind, text: match[0] });
    start = match.index + match[0].length;
  }
  if (start < value.length) parts.push(value.slice(start));
  return parts;
}
