import { assetUrl } from "../shared/pwa/assets.js";

export const ILLUSTRATED_CARD_BACK_URL = "/art/book/card-back.webp";
export const ILLUSTRATED_FULL_FRAME_URL = "/art/templates/full-v2.webp";

export function illustratedCardBackURL() {
  return assetUrl(ILLUSTRATED_CARD_BACK_URL);
}

export function illustratedFullFrameURL() {
  return assetUrl(ILLUSTRATED_FULL_FRAME_URL);
}

const normalFrames = {
  slot: "/art/templates/slot.webp",
  spell: "/art/templates/spell.webp",
  item: "/art/templates/item.webp",
  gm: "/art/templates/gm.webp",
};

export function normalFrameURL(type) {
  return assetUrl(Object.hasOwn(normalFrames, type) ? normalFrames[type] : normalFrames.item);
}
