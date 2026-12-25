import React from "react";
import { useI18n } from "../i18n/react.jsx";
import { getParallaxCardAsset } from "../utils/parallax-cards.ts";
import { playClick } from "../utils/sound";
import { thumbURL } from "../game";

// The victory screen is also the next match lobby. Keep a way back to the
// prize without mounting a second foil / stereo scene after the reveal.
export default function MapPrizeButton({ reward, card, onInspect }) {
  const { t, cardNameById } = useI18n();
  if (!card || !onInspect) return null;
  const stereo = reward?.stereoCardId && getParallaxCardAsset(card.id);
  const print = reward?.canonCardVariant === "normal" ? "normal" : "alt";
  return (
    <button type="button" className="gi-btn gi-btn--paper map-prize-button" onClick={() => {
      playClick();
      onInspect(card, stereo ? "stereo" : print);
    }}>
      <img src={thumbURL(card.id, print)} alt="" draggable="false" />
      <span>{t("鉴赏卡面")} · {cardNameById(card.id, card.name)}</span>
    </button>
  );
}
