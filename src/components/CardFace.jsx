import React, { useCallback, useEffect, useRef } from "react";
import { Diamond, Lock } from "lucide-react";
import { cardLabels } from "../card-language";
import { useCardFrame } from "../card-frame";
import { ILLUSTRATED_CARD_BACK_URL, ILLUSTRATED_FULL_FRAME_URL, normalFrameURL } from "../card-frames";
import { formatRankLimit, getRarityTier } from "../utils/rarity";
import { getFoilCanvasSize, renderCardFoilToCanvas } from "../utils/foilShader";
import useSpringTilt from "../utils/useSpringTilt";
import CardImage from "./CardImage";
import "../styles/card-artwork.css";

/* Embossed Greed Island Card Back (supports both classic emerald brass & illustrated frame) */
export function CardBack({ auraTier = null, isAlt = false, hint = "", compact = false, previewFrame }) {
  const { frame: activeFrame } = useCardFrame();
  const frame = previewFrame || activeFrame;
  const tierClass = auraTier ? `aura-${auraTier.id}` : "";

  if (frame === "illustrated") {
    return (
      <div
        className={
          "gi-card-back " +
          tierClass +
          (isAlt ? " aura-alt" : "") +
          (compact ? " compact" : "")
        }
      >
        <img
          className="island-back-print"
          src={ILLUSTRATED_CARD_BACK_URL}
          alt=""
          decoding="async"
          draggable="false"
        />
        {hint && <span className="gi-back-hint island-back-hint">{hint}</span>}
        <div className="gi-back-sheen" aria-hidden="true" />
      </div>
    );
  }

  return (
    <div
      className={
        "gi-card-back " +
        tierClass +
        (isAlt ? " aura-alt" : "") +
        (compact ? " compact" : "")
      }
    >
      <div className="gi-back-frame">
        <div className="gi-back-corner tl" />
        <div className="gi-back-corner tr" />
        <div className="gi-back-corner bl" />
        <div className="gi-back-corner br" />
        <div className="gi-back-ring ring-outer" />
        <div className="gi-back-ring ring-inner" />
        <span className="gi-back-top">HUNTER × HUNTER</span>
        <div className="gi-back-emblem">
          <img src="/art/brand/island-mark-180.png" alt="" draggable="false" />
        </div>
        <b className="gi-back-title">GREED ISLAND</b>
        {hint ? (
          <span className="gi-back-hint">{hint}</span>
        ) : (
          <i className="gi-back-sub">G · I · CARD</i>
        )}
      </div>
      <div className="gi-back-sheen" aria-hidden="true" />
    </div>
  );
}

/* Zero-Spoiler Unknown Card Pocket (shown for undiscovered cards in BOOK & Pool) */
export function UnknownCardSlot({ number, label = "未知卡牌" }) {
  const displayNo = number && number !== "—" ? `№ ${number}` : "FREE SLOT";
  return (
    <div className="gi-unknown-card" aria-hidden="true">
      <div className="gi-unknown-inner">
        <span className="gi-unknown-num">{displayNo}</span>
        <div className="gi-unknown-sigil">
          <Lock size={18} />
        </div>
        <strong className="gi-unknown-title">？ ？ ？</strong>
        <span className="gi-unknown-sub">{label}</span>
      </div>
    </div>
  );
}

const FOIL_SIZE = getFoilCanvasSize();

export default React.memo(function CardFace({
  card,
  variant = "normal",
  tilt = false,
  idleWobble = false,
  showcase = false,
  flipped = false,
  compact = false,
  lite = false,
  thumbnail = false,
  previewFrame,
  phase = 0,
  className = "",
}) {
  const { frame: activeFrame } = useCardFrame();
  const frame = previewFrame || activeFrame;
  const full = variant === "alt";
  const tier = getRarityTier(card);
  const rankLimit = formatRankLimit(card);
  const language = card?.language || "zh";
  const labels = cardLabels[language] || cardLabels.zh;
  const ambientGlow = full || tier.id === "mythic" || tier.id === "cosmos" || tier.id === "gm";

  const textLength = Array.from(card?.description || "").reduce(
    (length, char) => length + (char.codePointAt(0) > 255 ? 1 : 0.54),
    0,
  );
  const effectSize = Math.min(4.2, Math.max(2.0, Math.sqrt(0.2 / Math.max(1, textLength)) * 100));
  const nameSize = Math.min(5.5, Math.max(2.6, (language === "en" ? 103 : 74) / Math.max(1, (card?.name || "").length)));

  const foilCanvasRef = useRef(null);
  const useWebGLFoil = !lite || tilt || showcase || idleWobble;

  const paintFoil = useCallback(
    ({ px, py, op, time }) => {
      const canvas = foilCanvasRef.current;
      if (!canvas) return;
      renderCardFoilToCanvas(canvas, {
        px,
        py,
        intensity: op,
        tierId: tier.id,
        isFull: full,
        time,
      });
    },
    [full, tier.id],
  );

  // Initial resting foil paint for Full-Art / SS / S cards when mounted with WebGL foil
  useEffect(() => {
    if (!useWebGLFoil) return;
    if (ambientGlow) {
      paintFoil({ px: 0.36, py: 0.32, op: 0.42, time: phase });
    } else if (foilCanvasRef.current) {
      const ctx = foilCanvasRef.current.getContext("2d");
      ctx?.clearRect(0, 0, FOIL_SIZE.width, FOIL_SIZE.height);
    }
  }, [ambientGlow, paintFoil, phase, useWebGLFoil, card?.id, variant]);

  const { ref, handlers } = useSpringTilt({
    enabled: tilt || idleWobble || showcase,
    maxTilt: compact ? 11 : 16,
    idleWobble,
    showcase,
    baseOpacity: ambientGlow ? 0.38 : 0,
    phase,
    onFrame: useWebGLFoil ? paintFoil : null,
  });

  const classes = [
    "gi-card-root",
    full ? "variant-full" : "variant-normal",
    "type-" + (card?.type || "slot"),
    tier.key,
    compact ? "is-compact" : "",
    lite ? "is-lite" : "",
    flipped ? "is-flipped" : "",
    tilt ? "is-tiltable" : "",
    showcase ? "is-showcase" : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div
      ref={ref}
      className={classes}
      data-rarity={tier.id}
      data-variant={variant}
      data-type={card?.type || "slot"}
      data-frame={frame}
      lang={language === "zh" ? "zh-Hans" : language}
      style={{
        "--effect-size": effectSize + "cqi",
        "--card-name-size": nameSize + "cqi",
      }}
      {...handlers}
    >
      <div className="gi-card-rotator">
        {/* FRONT FACE */}
        <article className="gi-card-face gi-card-front">
          {full ? (
            <>
              <CardImage
                key={card.id + "-alt"}
                className="gi-full-art"
                card={card}
                variant="alt"
                thumbnail={thumbnail}
              />
              <div className="gi-full-vignette" aria-hidden="true" />
              {frame === "illustrated" ? (
                <img className="gi-full-border gi-printed-border" src={ILLUSTRATED_FULL_FRAME_URL}
                  alt="" draggable="false" decoding="async" />
              ) : <div className="gi-full-border" aria-hidden="true" />}

              <header className="gi-full-header">
                <span className="gi-full-num"><small>№</small> {card.number}</span>
                <span className="gi-full-rank">{rankLimit}</span>
              </header>

              <footer className="gi-full-footer">
                <div className="gi-full-imprint">
                  <span>{labels[card.type]}</span>
                  <span className="gi-full-edition">{labels.alt}</span>
                </div>
                <strong className="gi-full-name">{card.name}</strong>
                <p className="gi-full-effect">{card.description}</p>
              </footer>
            </>
          ) : (
            <div className={"gi-normal-shell" + (frame === "illustrated" ? " island-print" : "")}>
              {frame === "illustrated" && (
                <img className="gi-normal-print" src={normalFrameURL(card.type)}
                  alt="" draggable="false" decoding="async" />
              )}
              {/* Authentic Greed Island 3-Panel Top Cartouche */}
              <header className="gi-cartouche">
                <span className="gi-c-num">{card.number}</span>
                <span className="gi-c-name" title={card.name}>
                  {card.name}
                </span>
                <span className={"gi-c-rank " + tier.key}>{rankLimit}</span>
              </header>

              {/* Center 4:3 Illustration Window */}
              <div className="gi-art-frame">
                <CardImage
                  key={card.id + "-normal"}
                  className="gi-normal-art"
                  card={card}
                  variant="normal"
                  thumbnail={thumbnail}
                />
              </div>

              {/* Bottom Marbled Type Mat + Parchment Effect Panel */}
              <div className="gi-lower-mat">
                <div className="gi-effect-box">
                  <div className="gi-effect-meta">
                    <span className="gi-effect-type">
                      <Diamond size={9} /> {labels[card.type]}
                    </span>
                    {card.en && card.en !== card.name && (
                      <i className="gi-effect-en" lang="en">
                        {card.en}
                      </i>
                    )}
                  </div>
                  <p className="gi-effect-desc">{card.description}</p>
                </div>
              </div>
            </div>
          )}

          {/* Single GPU-accelerated WebGL Foil Shader Overlay (replaces 5 heavy CSS blend layers!) */}
          {useWebGLFoil && (
            <canvas
              ref={foilCanvasRef}
              width={FOIL_SIZE.width}
              height={FOIL_SIZE.height}
              className="gi-foil-canvas"
              aria-hidden="true"
            />
          )}
          <div className="gi-static-rim" aria-hidden="true" />
        </article>

        {/* BACK FACE (for 3D flip inspection) */}
        <div className="gi-card-face gi-card-back-side" aria-hidden={!flipped}>
          <CardBack compact={compact} previewFrame={frame} />
        </div>
      </div>
    </div>
  );
});
