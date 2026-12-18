// The hosted game serves its existing art. The portable build embeds only
// the trial deck, the 13 opponents and the other assets this scene uses.
import { assetUrl } from "../../shared/pwa/assets.js";
const bundled = typeof __NEN_ART__ === "undefined" ? null : __NEN_ART__;
// Keep static paths visible to the edition-specific release rewriter. Only
// the two existing, validated card directories need runtime lookup.
const fixed = {
  "brand/greed-island-512": "/art/brand/greed-island-512.webp",
  "book/card-back": "/art/book/card-back.webp",
  "intro/gon": "/art/intro/gon.webp",
  "intro/killua": "/art/intro/killua.webp",
  "duel/rookie": "/art/duel/rookie.webp",
  "duel/pickpocket": "/art/duel/pickpocket.webp",
  "duel/collector": "/art/duel/collector.webp",
  "duel/forger": "/art/duel/forger.webp",
  "duel/wanderer": "/art/duel/wanderer.webp",
  "duel/bounty-hunter": "/art/duel/bounty-hunter.webp",
  "duel/gang-boss": "/art/duel/gang-boss.webp",
};
export function art(key) {
  if (bundled?.[key]) return bundled[key];
  if (key.startsWith("island-thumbs/")) return assetUrl("/art/island-thumbs/" + key.slice(14) + ".webp");
  if (key.startsWith("island/")) return assetUrl("/art/island/" + key.slice(7) + ".webp");
  return fixed[key];
}
export const cardFace = (card) =>
  !card || card.hidden
    ? art("book/card-back")
    : art("island-thumbs/" + card.id + "-" + (card.variant === "alt" ? "full" : "normal"));

export const sheets = {
  rookie: "rookie",
  pickpocket: "pickpocket",
  arrogant_riverbank_collector: "collector",
  forger: "forger",
  wandering_hunter: "wanderer",
  bounty_hunter: "bounty-hunter",
  gang_boss: "gang-boss",
};
export const trialStock = { 1007: 2, 1021: 1, 1011: 1, 1003: 1, 1004: 1 };
export const trialLoot = [
  "051",
  "049",
  "050",
  "083",
  "037",
  "099",
  "046",
  "092",
  "048",
  "081",
  "059",
  "064",
  "096",
  "069",
  "017",
];
