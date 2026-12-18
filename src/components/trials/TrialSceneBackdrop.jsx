import React, { useMemo } from "react";
import { getParallaxCardAsset } from "../../utils/parallax-cards.ts";
import { stereoImageUrls } from "../../utils/stereo-images.js";
import { displayURL } from "../../game";

/**
 * Resolves the real multi-plane parallax art URLs (`far`, `mid`, `near`) + card
 * illustrations for any Greed Island trial card, automatically using the mobile
 * compact tier and hashed release URLs via `stereoImageUrls`.
 */
export function useTrialParallaxArt(cardId) {
  return useMemo(() => {
    const id = String(cardId || "");
    const asset = getParallaxCardAsset(id);
    const planes = asset ? stereoImageUrls(asset) : null;
    return {
      far: planes?.far || displayURL(id, "alt"),
      mid: planes?.mid || null,
      near: planes?.near || null,
      normal: displayURL(id, "normal"),
      full: displayURL(id, "alt"),
      accent: asset?.themeAccent || "#ffd23f",
    };
  }, [cardId]);
}

/**
 * Rich layered scenic backdrop using the card's actual `far` + optional `mid` +
 * `near` WebP parallax planes so every mini-game arena looks like a bespoke
 * illustrated Greed Island scene rather than a bare dark box.
 */
export function TrialSceneBackdrop({
  cardId,
  showMid = false,
  showNear = true,
  dim = 0.36,
  midOpacity = 0.55,
  nearOpacity = 0.72,
  midStyle = undefined,
  farClassName = "",
  midClassName = "",
  nearClassName = "",
}) {
  const art = useTrialParallaxArt(cardId);
  return (
    <div className="dt-scene-bg" aria-hidden="true">
      <img
        src={art.far}
        alt=""
        draggable="false"
        className={"dt-scene-layer is-far " + farClassName}
      />
      {showMid && art.mid && (
        <img
          src={art.mid}
          alt=""
          draggable="false"
          className={"dt-scene-layer is-mid " + midClassName}
          style={{ opacity: midOpacity, ...midStyle }}
        />
      )}
      <div
        className="dt-scene-scrim"
        style={{ background: `linear-gradient(180deg, rgba(14,10,42,${(dim * 0.82).toFixed(2)}) 0%, rgba(14,10,42,${dim.toFixed(2)}) 55%, rgba(12,8,34,${Math.min(0.85, dim + 0.24).toFixed(2)}) 100%)` }}
      />
      {showNear && art.near && (
        <img
          src={art.near}
          alt=""
          draggable="false"
          className={"dt-scene-layer is-near " + nearClassName}
          style={{ opacity: nearOpacity }}
        />
      )}
    </div>
  );
}

/**
 * Renders the card's actual transparent RGBA `mid` hero artwork as an animated
 * interactive game sprite (beetle, moth, emerald, genie, panda, chameleon cat, etc.).
 */
export function TrialArtSprite({ cardId, layer = "mid", className = "", style = undefined, alt = "" }) {
  const art = useTrialParallaxArt(cardId);
  const src = art[layer] || art.full || art.normal;
  return (
    <img
      src={src}
      alt={alt}
      draggable="false"
      className={"dt-art-sprite " + className}
      style={style}
    />
  );
}
