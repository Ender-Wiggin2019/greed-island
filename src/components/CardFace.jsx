import { CardKeywords } from "./CardKeywords";
import React, { useCallback, useLayoutEffect, useRef } from "react";
import { Diamond, Lock } from "lucide-react";
import { useI18n } from "../i18n/react.jsx";
import { cardLabels } from "../card-language";
import { useCardFrame } from "../card-frame";
import { ILLUSTRATED_CARD_BACK_URL, ILLUSTRATED_FULL_FRAME_URL, normalFrameURL } from "../card-frames";
import { formatRankLimit, getRarityTier, hasAutoShimmer } from "../utils/rarity";
import { getFoilCanvasSize, renderCardFoilToCanvas } from "../utils/foilShader";
import useSpringTilt from "../utils/useSpringTilt";
import { useRenderQuality } from "../utils/render-quality";
import CardImage from "./CardImage";
import { observeCardPrint } from "../utils/card-print";
import { isGameDeckCard } from "../book-engine";
import { getSpecialCardEffect } from "../game-rules";
import { getPrimaryAffixView } from "../domain/widgets-engine.ts";
import { getCardRoleBadge } from "../domain/onboarding-script.ts";
import "../styles/card-artwork.css";
import "../styles/card-print.css";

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
export function UnknownCardSlot({ number, label }) {
  const { t } = useI18n();
  const resolvedLabel = label !== undefined ? label : t("未知卡牌");
  const displayNo = number && number !== "—" ? `№ ${number}` : "FREE SLOT";
  return (
    <div className="gi-unknown-card" aria-hidden="true">
      <div className="gi-unknown-inner">
        <span className="gi-unknown-num">{displayNo}</span>
        <div className="gi-unknown-sigil">
          <Lock size={18} />
        </div>
        <strong className="gi-unknown-title">？ ？ ？</strong>
        <span className="gi-unknown-sub">{resolvedLabel}</span>
      </div>
    </div>
  );
}

const FOIL_SIZE = getFoilCanvasSize();

export default React.memo(function CardFace({
  card,
  variant = "normal",
  tilt: wantsTilt = false,
  idleWobble: wantsWobble = false,
  autoShimmer: wantsShimmer = undefined,
  showcase: wantsShowcase = false,
  flipped = false,
  compact = false,
  lite: wantsLite = false,
  thumbnail = false,
  openingArt,
  previewFrame,
  phase = 0,
  className = "",
  // CardFace is frequently rendered inside a gallery/deck button. Keep the
  // printed description passive there; the surrounding card detail sheet
  // exposes the interactive buff disclosure outside that button boundary.
  showBuffDetails = false,
  pipeline = null,
}) {
  const { frame: activeFrame } = useCardFrame();
  const { tx } = useI18n();
  const frame = previewFrame || activeFrame;
  // 画质「流畅」 prints every card flat, wherever it is shown.
  const quality = useRenderQuality();
  const flat = quality === "low";
  const lite = flat || wantsLite;
  const tilt = !flat && wantsTilt;
  const idleWobble = !flat && wantsWobble;
  const showcase = !flat && wantsShowcase;
  const autoShimmer = flat ? false : wantsShimmer;
  const full = variant === "alt";
  const tier = getRarityTier(card);
  const rankLimit = formatRankLimit(card);
  const language = card?.language || "zh";
  const labels = cardLabels[language] || cardLabels.zh;
  const roleBadge = !full && card ? getCardRoleBadge(card) : null;
  const primaryEffect = !full && card && isGameDeckCard(card) ? getPrimaryAffixView(card, { hasAltArt: full }) : null;
  const specialEffect = !full && !primaryEffect && card?.id ? getSpecialCardEffect(card.id) : null;
  const rawGameplayLine = primaryEffect?.effectLine || (card?.id === "607" ? "抽到时立刻兑付 +15 金币现钞。" : specialEffect?.summary) || "";
  const faceDescription = rawGameplayLine
    ? (language === "zh" ? rawGameplayLine : tx(rawGameplayLine))
    : (card?.description || "");
  const printCard = faceDescription === card?.description ? card : { ...card, description: faceDescription };
  const innateShimmer = hasAutoShimmer(card, variant);
  const liveAutoShimmer = autoShimmer ?? (!lite && innateShimmer);
  const ambientGlow = full || tier.id !== "matte";
  // A pocket-sized print is never turned over or tilted. Without its back and
  // its 3D scene it is part of the page instead of a GPU layer of its own.
  const printed = thumbnail && lite && !tilt && !flipped;

  const foilCanvasRef = useRef(null);
  const rotatorRef = useRef(null);
  const useWebGLFoil = !lite || tilt || showcase || idleWobble || liveAutoShimmer;
  const usePhysicalLayers = !lite && (full || tier.order >= 3);
  const useSparkleLayer = !lite && (full || tier.order >= 4);
  const isSupremeFull = full && (tier.id === "mythic" || tier.id === "cosmos" || tier.id === "gm");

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

  const baseRestOpacity = isSupremeFull
    ? 0.82
    : full
      ? 0.74
      : tier.id === "mythic" || tier.id === "gm"
        ? 0.66
        : tier.id === "cosmos"
          ? 0.58
          : tier.id === "holo"
            ? 0.50
            : tier.id === "satin"
              ? 0.36
              : 0.22;

  const { ref, handlers } = useSpringTilt({
    enabled: tilt || idleWobble || liveAutoShimmer || showcase,
    maxTilt: compact ? 11 : 16,
    idleWobble,
    autoShimmer: liveAutoShimmer,
    showcase,
    baseOpacity: ambientGlow ? baseRestOpacity : 0.22,
    phase,
    lean: quality !== "high",
    tiltRef: rotatorRef,
    onFrame: useWebGLFoil ? paintFoil : null,
  });

  useLayoutEffect(() => observeCardPrint(ref.current, printCard, full, compact, frame, Boolean(openingArt)),
    [ref, card.name, faceDescription, card.language, card.en, card.type, card.number, card.rank,
      full, compact, frame, openingArt]);

  const classes = [
    "gi-card-root",
    full ? "variant-full" : "variant-normal",
    isSupremeFull ? "is-supreme-full" : "",
    "type-" + (card?.type || "slot"),
    tier.key,
    compact ? "is-compact" : "",
    lite ? "is-lite" : "",
    printed ? "is-print" : "",
    flipped ? "is-flipped" : "",
    tilt ? "is-tiltable" : "",
    innateShimmer ? "has-auto-shimmer" : "",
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
      data-alt-tier={full ? tier.id : undefined}
      data-type={card?.type || "slot"}
      data-frame={frame}
      lang={language === "zh" ? "zh-Hans" : language}
      {...handlers}
    >
      <div ref={rotatorRef} className="gi-card-rotator" data-opening-face={openingArt ? "" : undefined}>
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
                asset={openingArt}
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

              {/* Full-art stays art-first: name plate only — the effect text lives in the
                  inspector / detail sheet, never printed over the illustration. */}
              <footer className="gi-full-footer">
                <strong className="gi-full-name">{card.name}</strong>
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
                  <span className="gi-name-lines">{card.name}</span>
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
                  asset={openingArt}
                />
              </div>

              {/* Bottom Marbled Type Mat + Parchment Effect Panel */}
              <div className="gi-lower-mat">
                <div className="gi-effect-box">
                  <div className="gi-effect-meta">
                    <span className="gi-effect-type">
                      <Diamond size={9} /> {labels[card.type]}
                    </span>
                    {roleBadge && (
                      <span className={"gi-effect-role is-" + roleBadge.id}>
                        {tx(roleBadge.label)}
                      </span>
                    )}
                    {card.en && card.en !== card.name && (
                      <i className="gi-effect-en" lang="en">
                        {card.en}
                      </i>
                    )}
                  </div>
                  <p className="gi-effect-desc">
                    <CardKeywords
                      text={faceDescription}
                      flavorCardId={card.id}
                      showBuffDetails={showBuffDetails}
                      pipeline={pipeline}
                    />
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Multi-Layer Collector Foil Stack: WebGL GLSL + Etched Guilloche + Parallax Stardust + Glare + Angle-Reactive Rim */}
          {useWebGLFoil && (
            <canvas
              ref={foilCanvasRef}
              width={FOIL_SIZE.width}
              height={FOIL_SIZE.height}
              className="gi-foil-canvas"
              aria-hidden="true"
            />
          )}
          {usePhysicalLayers && <div className="gi-layer-etched" aria-hidden="true" />}
          {useSparkleLayer && <div className="gi-layer-sparkle" aria-hidden="true" />}
          {!lite && <div className="gi-layer-glare" aria-hidden="true" />}
          <div className="gi-auto-sheen" aria-hidden="true" />
          {usePhysicalLayers ? (
            <div className="gi-layer-rim" aria-hidden="true" />
          ) : (
            <div className="gi-static-rim" aria-hidden="true" />
          )}
        </article>

        {/* BACK FACE (for 3D flip inspection) */}
        {!openingArt && !printed && (
          <div className="gi-card-face gi-card-back-side" aria-hidden={!flipped}>
            <CardBack compact={compact} previewFrame={frame} />
          </div>
        )}
      </div>
    </div>
  );
});
