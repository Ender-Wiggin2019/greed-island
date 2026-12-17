// The hosted game serves its existing art. The portable build embeds only
// the trial deck, the 13 opponents and the other assets this scene uses.
import { assetUrl } from "../../shared/pwa/assets.js";
const bundled = typeof __NEN_ART__ === "undefined" ? null : __NEN_ART__;
export const art = (key) => bundled?.[key] || assetUrl("/art/" + key + ".webp");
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
