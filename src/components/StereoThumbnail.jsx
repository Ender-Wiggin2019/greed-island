import React from "react";
import { assetUrl } from "../../shared/pwa/assets.js";
import { getParallaxCardAsset } from "../utils/parallax-cards.ts";

// Precomposed at the resting camera scale. A full register should not decode
// three full-resolution planes per slot just to show a small thumbnail.
export default function StereoThumbnail({ cardId }) {
  const asset = getParallaxCardAsset(String(cardId));
  if (!asset) return null;
  return (
    <span className="stereo-thumbnail" aria-hidden="true">
      <img src={assetUrl(`/art/parallax/previews/${asset.cardId}.webp`)} alt="" loading="lazy" decoding="async" draggable="false" />
    </span>
  );
}
