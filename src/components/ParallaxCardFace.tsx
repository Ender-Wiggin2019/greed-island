import React, { useCallback, useEffect, useRef } from "react";
import { PRINT_WIDTH } from "../utils/card-print.js";
import { useI18n } from "../i18n/react.jsx";
import { stereoAction, stereoBadge } from "../utils/stereo-motion.js";
import { playStereoMotion } from "../stereo-motion/player.js";
import { reportContextLost, renderQuality, useRenderQuality } from "../utils/render-quality.js";
import { stereoImageUrls } from "../utils/stereo-images.js";
import type { CardCatalogEntry } from "../domain/types.ts";
import { formatRankLimit } from "../utils/rarity.js";
import {
  getParallaxRaritySpec,
  type ParallaxCardAsset,
  type ParallaxLayerTuning,
  type ParallaxRarityId,
} from "../utils/parallax-cards.ts";
import {
  getParallaxFoilCanvasSize,
  renderParallaxFoilToCanvas,
} from "../utils/parallaxFoilShader.js";
import {
  evaluateParallaxReveal,
  type ParallaxRevealMode,
  type RevealPlanePose,
} from "../utils/parallax-reveal-timeline.ts";
import "../styles/parallax-card.css";

const FOIL_SIZE = getParallaxFoilCanvasSize();
// Matches the assembling perspective in parallax-card.css.
const REVEAL_CAMERA_PX = 1480;

const prefersReducedMotion = () =>
  typeof window !== "undefined" &&
  window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

function clampEdgeSafe(
  offsetPx: number,
  axis: "x" | "y",
  tuning: ParallaxLayerTuning,
  cardSpanPx: number,
): number {
  const edges = tuning.anchoredEdges;
  if (!edges || edges.length === 0) return offsetPx;
  const maxInward = Math.max(2, ((tuning.scale - 1) * 0.5) * cardSpanPx - 1.5);
  let clamped = offsetPx;
  if (axis === "x") {
    if (edges.includes("left")) clamped = Math.min(clamped, maxInward);
    if (edges.includes("right")) clamped = Math.max(clamped, -maxInward);
  } else {
    if (edges.includes("top")) clamped = Math.min(clamped, maxInward);
    if (edges.includes("bottom")) clamped = Math.max(clamped, -maxInward);
  }
  return clamped;
}

/** Custom Greed Island vector crest SVG (zero Unicode emojis per UI guidelines) */
function ParallaxRarityCrest({
  isSovereign,
  className = "gip-crest-icon",
}: {
  isSovereign: boolean;
  className?: string;
}) {
  if (isSovereign) {
    return (
      <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M12 2L14.8 8.2L21.5 9.2L16.4 13.7L17.8 20.4L12 17L6.2 20.4L7.6 13.7L2.5 9.2L9.2 8.2L12 2Z"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinejoin="miter"
          fill="rgba(255,244,180,0.28)"
        />
        <path
          d="M12 6.2L13.6 10.4L17.8 12L13.6 13.6L12 17.8L10.4 13.6L6.2 12L10.4 10.4L12 6.2Z"
          fill="currentColor"
        />
      </svg>
    );
  }
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M12 2.5L15 9L21.5 12L15 15L12 21.5L9 15L2.5 12L9 9L12 2.5Z"
        stroke="currentColor"
        strokeWidth="1.65"
        strokeLinejoin="miter"
        fill="rgba(255,214,120,0.28)"
      />
      <polygon points="12,8 14.5,12 12,16 9.5,12" fill="currentColor" />
    </svg>
  );
}

/** Custom SVG inner collector filigree frame (sandwiched behind z-near!) */
const INNER_FRAME_STROKE: Record<ParallaxRarityId, { primary: string; accent: string }> = {
  "sovereign-parallax": { primary: "#fff0b2", accent: "#64f0ff" },
  "legend-parallax": { primary: "#ffcf7c", accent: "#ff6c8c" },
  "epic-parallax": { primary: "#e5b5ff", accent: "#7ec8ff" },
  "rare-parallax": { primary: "#a8e4ff", accent: "#58c2ff" },
  "archive-parallax": { primary: "#f2ebd4", accent: "#7effc4" },
  "event-parallax": { primary: "#9bf2ff", accent: "#ffd84d" },
};

// Both drawings are static: skip them while the reveal re-renders every frame.
const CollectorInnerFrameSvg = React.memo(function CollectorInnerFrameSvg({ rarity }: { rarity: ParallaxRarityId }) {
  const { primary: strokePrimary, accent: strokeAccent } = INNER_FRAME_STROKE[rarity] || INNER_FRAME_STROKE["legend-parallax"];
  return (
    <svg
      className="gip-inner-frame-svg"
      viewBox="0 0 2048 2947"
      preserveAspectRatio="none"
      fill="none"
      aria-hidden="true"
    >
      {/* Crisp double chamfered inner hairline */}
      <path
        d="M112 64 H1936 L1984 112 V2835 L1936 2883 H112 L64 2835 V112 Z"
        stroke={strokePrimary}
        strokeOpacity="0.62"
        strokeWidth="7"
      />
      <path
        d="M138 92 H1910 L1956 138 V2809 L1910 2855 H138 L92 2809 V138 Z"
        stroke={strokeAccent}
        strokeOpacity="0.34"
        strokeWidth="3.5"
      />
      {/* Corner Greed Island geometric diamond clasps */}
      <polygon
        points="112,48 134,70 112,92 90,70"
        fill={strokePrimary}
        fillOpacity="0.86"
      />
      <polygon
        points="1936,48 1958,70 1936,92 1914,70"
        fill={strokePrimary}
        fillOpacity="0.86"
      />
      <polygon
        points="112,2855 134,2877 112,2899 90,2877"
        fill={strokePrimary}
        fillOpacity="0.86"
      />
      <polygon
        points="1936,2855 1958,2877 1936,2899 1914,2877"
        fill={strokePrimary}
        fillOpacity="0.86"
      />
      {/* Mid-edge cardinal ticks */}
      <polygon points="1024,46 1044,64 1024,82 1004,64" fill={strokeAccent} fillOpacity="0.9" />
      <polygon points="1024,2865 1044,2883 1024,2901 1004,2883" fill={strokeAccent} fillOpacity="0.9" />
      <polygon points="64,1452 82,1474 64,1496 46,1474" fill={strokePrimary} fillOpacity="0.85" />
      <polygon points="1984,1452 2002,1474 1984,1496 1966,1474" fill={strokePrimary} fillOpacity="0.85" />
    </svg>
  );
});

/** Custom SVG 3D Blueprint Coordinate Cage shown during early layer-by-layer reveal */
const BlueprintCageSvg = React.memo(function BlueprintCageSvg({ accent }: { accent: string }) {
  return (
    <svg viewBox="0 0 2048 2947" preserveAspectRatio="none" fill="none" aria-hidden="true">
      <rect
        x="36"
        y="36"
        width="1976"
        height="2875"
        rx="92"
        stroke={accent}
        strokeOpacity="0.88"
        strokeWidth="8"
        strokeDasharray="36 22"
      />
      <rect
        x="110"
        y="110"
        width="1828"
        height="2727"
        rx="56"
        stroke="#fff6e0"
        strokeOpacity="0.34"
        strokeWidth="4"
      />
      {/* Central Nen diamond reticle */}
      <polygon
        points="1024,1080 1320,1474 1024,1868 728,1474"
        stroke={accent}
        strokeOpacity="0.65"
        strokeWidth="6"
      />
      <line x1="1024" y1="220" x2="1024" y2="2727" stroke={accent} strokeOpacity="0.22" strokeWidth="3" strokeDasharray="16 24" />
      <line x1="180" y1="1474" x2="1868" y2="1474" stroke={accent} strokeOpacity="0.22" strokeWidth="3" strokeDasharray="16 24" />
      {/* Corner calibration crosshairs */}
      <path d="M120 260 V120 H260 M1928 260 V120 H1788 M120 2687 V2827 H260 M1928 2687 V2827 H1788" stroke="#fff9d6" strokeWidth="10" strokeLinecap="square" />
    </svg>
  );
});

// A side-by-side comparison has one spring and one animation clock. The
// reference print only projects the pose, and can steer the same camera.
interface ComparisonRig {
  reference?: HTMLDivElement;
  project?: (x: number, y: number, opacity: number, time: number, hovering: boolean) => void;
  aim?: (x: number, y: number, hovering: boolean) => void;
}

export interface ParallaxCardFaceProps {
  card: CardCatalogEntry;
  asset: ParallaxCardAsset;
  /** Multiplier for parallax depth travel (default 1, range 0..1.8) */
  depthIntensity?: number;
  /** Multiplier for WebGL holographic foil intensity (default 1, range 0..1.4) */
  foilIntensity?: number;
  /** Maximum 3D tilt angle in degrees (default 18) */
  maxTilt?: number;
  /** Smooth automatic Lissajous showcase sweep when idle */
  showcase?: boolean | "detail";
  comparison?: React.RefObject<ComparisonRig>;
  /** 3D X-Ray Explode inspection mode separating all 6 physical planes */
  exploded?: boolean;
  /** Flip to show the Parallax collector card back */
  flipped?: boolean;
  /** Subtle selective depth-of-field blur on far backdrop at extreme tilt */
  opticalDof?: boolean;
  /** Show Z-sandwiched monumental English watermark between z-far and z-mid */
  showSandwichedWatermark?: boolean;
  /** Optional locked tilt coordinates (-1..1) for deterministic Storybook/QA inspection */
  forceTilt?: { nx: number; ny: number } | null;
  /** Optional layer-by-layer reveal assembly progress (0..1); null/undefined = normal interactive mode */
  revealProgress?: number | null;
  /** Choreography mode when revealProgress is active */
  revealMode?: ParallaxRevealMode;
  /** Show depth layer tags while planes are separated during reveal */
  showRevealLayerTags?: boolean;
  /** Only animate the current foreground card during an opening. */
  motionEnabled?: boolean;
  /** Initial animation phase offset for staggered galleries */
  phase?: number;
  /** Rendering tier. Defaults to this device's 画质 setting. */
  quality?: "high" | "balanced" | "low";
  className?: string;
}

export const ParallaxCardFace: React.FC<ParallaxCardFaceProps> = React.memo(function ParallaxCardFace({
  card,
  asset,
  depthIntensity = 1,
  foilIntensity = 1,
  maxTilt = 18,
  showcase: wantsShowcase = false,
  comparison,
  exploded = false,
  flipped = false,
  opticalDof = true,
  showSandwichedWatermark = true,
  forceTilt = null,
  revealProgress = null,
  revealMode = "materialize",
  showRevealLayerTags = false,
  motionEnabled = true,
  phase = 0,
  quality: stageQuality,
  className = "",
}) {
  const { lang, t, tx } = useI18n();
  const deviceQuality = useRenderQuality();
  const quality = stageQuality ?? deviceQuality;
  // 均衡 keeps the depth and the living artwork on its three art planes. The
  // foil shader, blurs and shadows go, and the prints between the planes rest,
  // so the card needs about half the layers. 流畅 is one still print.
  const lean = quality !== "high";
  const still = quality === "low";
  const showcase = !still && wantsShowcase;
  const images = React.useMemo(() => stereoImageUrls(asset), [asset]);
  const raritySpec = getParallaxRaritySpec(asset.rarity);
  const isSovereign = asset.rarity === "sovereign-parallax";
  const rankLimit = formatRankLimit(card);
  const motion = stereoAction(asset.cardId);
  const motionLabel = motion ? tx(motion) : "";
  const badge = tx(stereoBadge(asset.cardId, raritySpec));
  const isAssembling = !still && revealProgress !== null && revealProgress !== undefined && revealProgress < 0.998;

  const revealFrame = isAssembling
    ? evaluateParallaxReveal(revealProgress, revealMode, {
        far: asset.tuning.far.scale,
        mid: asset.tuning.mid.scale,
        near: asset.tuning.near.scale,
      })
    : null;
  const isAssemblingOpen = Boolean(revealFrame?.isExplodedSpace);
  const showLayerTags = exploded || (showRevealLayerTags && isAssemblingOpen);

  const rootRef = useRef<HTMLDivElement | null>(null);
  const animate = Boolean(motion && motionEnabled && !still && !isAssembling && !flipped && !exploded && !forceTilt);
  const interactive = animate && revealProgress == null;
  const reference = Boolean(comparison && !motionEnabled);
  const [artReady, setArtReady] = React.useState(false);
  useEffect(() => {
    const root = rootRef.current;
    if (!root || !animate) return;
    return playStereoMotion(root, asset.cardId, interactive, undefined, setArtReady, comparison?.current.reference, {
      onFrames: (gaps: number[]) => renderQuality.reportFrames(gaps, "stereo"),
      onContextLost: () => reportContextLost("stereo"),
    });
  }, [animate, asset.cardId, interactive, comparison]);
  const haloRef = useRef<HTMLDivElement | null>(null);
  const rotatorRef = useRef<HTMLDivElement | null>(null);
  const cageRef = useRef<HTMLDivElement | null>(null);
  const impactFlashRef = useRef<HTMLDivElement | null>(null);
  const farRef = useRef<HTMLDivElement | null>(null);
  const auraRef = useRef<HTMLDivElement | null>(null);
  const midRef = useRef<HTMLDivElement | null>(null);
  const markRef = useRef<HTMLDivElement | null>(null);
  const innerFrameRef = useRef<HTMLDivElement | null>(null);
  const nearRef = useRef<HTMLDivElement | null>(null);
  const chromeRef = useRef<HTMLDivElement | null>(null);
  const foilPlaneRef = useRef<HTMLDivElement | null>(null);
  const foilCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const glareRef = useRef<HTMLDivElement | null>(null);
  const filterCacheRef = useRef({ far: "", mid: "", near: "" });

  // Layout size is stable during 3D transforms. Keep layout reads out of the
  // animation loop and use the same scale for the reveal and the pointer tilt.
  const sizeRef = useRef({ width: 320, height: 460 });
  React.useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const measure = () => {
      sizeRef.current = { width: root.clientWidth || 320, height: root.clientHeight || 460 };
      // Keep lettering independent of the depth and tilt transforms.
      root.style.setProperty("--gip-print-scale", String(sizeRef.current.width / PRINT_WIDTH));
    };
    measure();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", measure);
      return () => window.removeEventListener("resize", measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    return () => observer.disconnect();
  }, []);

  const stateRef = useRef({
    px: 50,
    py: 50,
    tx: 50,
    ty: 50,
    vx: 0,
    vy: 0,
    op: 0.72,
    top: 0.72,
    hovering: false,
    raf: 0,
    lastPaintMs: 0,
  });

  const applyFrame = useCallback(
    (px: number, py: number, op: number, nowMs: number, forceFoil = false) => {
      const root = rootRef.current;
      if (!root) return;

      const { width: cardW, height: cardH } = sizeRef.current;
      const sizeScale = cardW / 320;
      const dMul = depthIntensity * sizeScale;

      // translate3d(…, 0) keeps one GPU layer per plane even at rest.
      const at = (x: number, y: number, scale = 1) => (lean
        ? `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px) scale(${scale})`
        : `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0px)${scale === 1 ? "" : ` scale(${scale})`}`);

      const nx = (px - 50) / 50; // -1..1
      const ny = (py - 50) / 50; // -1..1
      // Travel of everything that is not one of the three art planes.
      const ox = lean ? 0 : nx;
      const oy = lean ? 0 : ny;
      const dist = Math.min(1, Math.hypot(nx, ny));
      const rx = -ny * maxTilt;
      const ry = nx * maxTilt;
      const effOp = Math.min(1.2, op * foilIntensity);

      // Pure GPU leaf transforms/opacity — zero CSS custom property mutations on rootRef!
      if (rotatorRef.current) {
        if (exploded) {
          rotatorRef.current.style.transform = `rotateX(${(14 + rx * 0.35).toFixed(2)}deg) rotateY(${(-34 + ry * 0.55).toFixed(2)}deg) scale(0.8)`;
        } else if (flipped) {
          rotatorRef.current.style.transform = `rotateX(${rx.toFixed(2)}deg) rotateY(${(180 + ry).toFixed(2)}deg)`;
        } else if (lean && !rx && !ry) {
          rotatorRef.current.style.transform = "none";
        } else {
          rotatorRef.current.style.transform = `rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)`;
        }
      }

      if (haloRef.current) {
        haloRef.current.style.transform = lean
          ? at(0, 0)
          : `translate3d(${(-nx * 10 * sizeScale).toFixed(1)}px, ${(-ny * 10 * sizeScale).toFixed(1)}px, -40px)`;
        haloRef.current.style.opacity = Math.min(0.95, 0.42 + effOp * 0.42).toFixed(2);
      }

      if (glareRef.current) {
        glareRef.current.style.transform = exploded || lean
          ? at(0, 0)
          : `translate3d(${(nx * 24).toFixed(1)}%, ${(ny * 24).toFixed(1)}%, 0px)`;
        glareRef.current.style.opacity = Math.min(0.75, 0.14 + effOp * 0.42).toFixed(2);
      }

      const { far, mid, near } = asset.tuning;
      const fc = filterCacheRef.current;
      const highDetailFx = !lean && (cardW >= 300 || stateRef.current.hovering || Boolean(forceTilt));

      if (exploded) {
        // Dramatic isometric fan-out: combines true Z separation + lateral staircase spread
        // so all 6 physical layers are unmistakably legible with zero overlapping callout chips!
        const stepX = 16 * sizeScale;
        const stepY = -6 * sizeScale;
        if (farRef.current) {
          farRef.current.style.transform = `translate3d(${(-2.2 * stepX + nx * -6 * dMul).toFixed(2)}px, ${(-2.2 * stepY + ny * -6 * dMul).toFixed(2)}px, ${far.explodeZPx}px) scale(1)`;
          if (fc.far !== "none") {
            farRef.current.style.filter = "none";
            fc.far = "none";
          }
        }
        if (auraRef.current) {
          auraRef.current.style.transform = `translate3d(${(-1.1 * stepX).toFixed(2)}px, ${(-1.1 * stepY).toFixed(2)}px, ${Math.round((far.explodeZPx + mid.explodeZPx) * 0.5)}px)`;
        }
        if (markRef.current) {
          markRef.current.style.transform = `translate3d(${(-0.5 * stepX).toFixed(2)}px, ${(-0.5 * stepY).toFixed(2)}px, ${Math.round(far.explodeZPx * 0.2)}px)`;
        }
        if (midRef.current) {
          midRef.current.style.transform = `translate3d(${(0 * stepX + nx * 4 * dMul).toFixed(2)}px, ${(0 * stepY + ny * 4 * dMul).toFixed(2)}px, ${mid.explodeZPx}px) scale(1)`;
          if (fc.mid !== "none") {
            midRef.current.style.filter = "none";
            fc.mid = "none";
          }
        }
        if (innerFrameRef.current) {
          innerFrameRef.current.style.transform = `translate3d(${(0.55 * stepX).toFixed(2)}px, ${(0.55 * stepY).toFixed(2)}px, ${Math.round(near.explodeZPx * 0.52)}px)`;
        }
        if (nearRef.current) {
          nearRef.current.style.transform = `translate3d(${(1.15 * stepX + nx * 8 * dMul).toFixed(2)}px, ${(1.15 * stepY + ny * 8 * dMul).toFixed(2)}px, ${near.explodeZPx}px) scale(1)`;
          if (fc.near !== "none") {
            nearRef.current.style.filter = "none";
            fc.near = "none";
          }
        }
        if (chromeRef.current) {
          chromeRef.current.style.transform = `translate3d(${(2.0 * stepX).toFixed(2)}px, ${(2.0 * stepY).toFixed(2)}px, ${near.explodeZPx + 54}px)`;
        }
        if (foilPlaneRef.current) {
          foilPlaneRef.current.style.transform = `translate3d(${(2.85 * stepX).toFixed(2)}px, ${(2.85 * stepY).toFixed(2)}px, ${near.explodeZPx + 104}px)`;
        }
      } else {
        // Sealed Shadowbox Mode: exact perspective-projected differential parallax + edge clamping
        const farTx = clampEdgeSafe(nx * far.shiftPx * dMul, "x", far, cardW);
        const farTy = clampEdgeSafe(ny * far.shiftPx * dMul, "y", far, cardH);

        const midTx = clampEdgeSafe(nx * mid.shiftPx * dMul, "x", mid, cardW);
        const midTy = clampEdgeSafe(ny * mid.shiftPx * dMul, "y", mid, cardH);

        const nearTx = clampEdgeSafe(nx * near.shiftPx * dMul, "x", near, cardW);
        const nearTy = clampEdgeSafe(ny * near.shiftPx * dMul, "y", near, cardH);

        if (farRef.current) {
          farRef.current.style.transform = at(farTx, farTy, far.scale);
          // Selective optical depth-of-field on large / hovered cards (quantized & cached)
          const rawBlur = highDetailFx && opticalDof && dist > 0.42 ? (dist - 0.42) * 1.9 * Math.min(1.2, depthIntensity) : 0;
          const qBlur = rawBlur > 0.12 ? (Math.round(rawBlur * 5) / 5).toFixed(1) : "";
          const nextFar = qBlur ? `blur(${qBlur}px)` : "none";
          if (fc.far !== nextFar) {
            farRef.current.style.filter = nextFar;
            fc.far = nextFar;
          }
        }

        if (auraRef.current) {
          const auraTx = ox * -7 * dMul;
          const auraTy = oy * -7 * dMul;
          auraRef.current.style.transform = at(auraTx, auraTy, 1.08);
          auraRef.current.style.opacity = Math.min(0.92, 0.34 + effOp * 0.46).toFixed(2);
        }

        if (midRef.current) {
          midRef.current.style.transform = at(midTx, midTy, mid.scale);
          let nextMid = "none";
          if (!lean && mid.dropShadow && depthIntensity > 0.05) {
            if (highDetailFx) {
              const sx = (Math.round(-nx * 10 * dMul * 2) / 2).toFixed(1);
              const sy = (Math.round((-ny * 10 * dMul + 5 * sizeScale) * 2) / 2).toFixed(1);
              const blur = Math.round(11 * sizeScale);
              nextMid = `drop-shadow(${sx}px ${sy}px ${blur}px ${mid.dropShadow})`;
            } else {
              // Static GPU-cached shadow on idle compact gallery cards (zero per-frame blur invalidation)
              nextMid = `drop-shadow(0px ${Math.round(4 * sizeScale)}px ${Math.round(7 * sizeScale)}px ${mid.dropShadow})`;
            }
          }
          if (fc.mid !== nextMid) {
            midRef.current.style.filter = nextMid;
            fc.mid = nextMid;
          }
        }

        if (markRef.current) {
          const markTx = ox * 11 * dMul;
          const markTy = oy * 11 * dMul;
          markRef.current.style.transform = at(markTx, markTy);
        }

        if (innerFrameRef.current) {
          const frameTx = ox * 3.5 * dMul;
          const frameTy = oy * 3.5 * dMul;
          innerFrameRef.current.style.transform = at(frameTx, frameTy);
        }

        if (nearRef.current) {
          nearRef.current.style.transform = at(nearTx, nearTy, near.scale);
          let nextNear = "none";
          if (highDetailFx && near.dropShadow && depthIntensity > 0.05) {
            const sx = (Math.round(-nx * 12 * dMul * 2) / 2).toFixed(1);
            const sy = (Math.round((-ny * 12 * dMul + 6 * sizeScale) * 2) / 2).toFixed(1);
            const blur = Math.round(9 * sizeScale);
            nextNear = `drop-shadow(${sx}px ${sy}px ${blur}px ${near.dropShadow})`;
          }
          if (fc.near !== nextNear) {
            nearRef.current.style.filter = nextNear;
            fc.near = nextNear;
          }
        }

        if (chromeRef.current) {
          chromeRef.current.style.transform = at(ox * 5.5 * dMul, oy * 5.5 * dMul);
        }

        if (foilPlaneRef.current) {
          foilPlaneRef.current.style.transform = at(0, 0);
        }
      }

      // Render WebGL collector foil shader (60fps hover, ~28fps detail, ~19fps compact gallery idle)
      const canvas = foilCanvasRef.current;
      if (canvas) {
        const s = stateRef.current;
        if (foilIntensity <= 0.01) {
          if (s.lastPaintMs !== -1) {
            canvas.getContext("2d")?.clearRect(0, 0, canvas.width, canvas.height);
            s.lastPaintMs = -1;
          }
        } else {
          const interval = s.hovering ? 16 : cardW < 300 ? 52 : 36;
          if (forceFoil || nowMs === 0 || s.lastPaintMs < 0 || nowMs - s.lastPaintMs >= interval) {
            s.lastPaintMs = nowMs;
            renderParallaxFoilToCanvas(canvas, {
              px: px / 100,
              py: py / 100,
              intensity: effOp,
              tierId: asset.rarity,
              time: nowMs * 0.001 + phase,
              accentHex: asset.themeAccent,
            });
          }
        }
      }
      if (comparison && !reference) {
        comparison.current.project?.(px, py, op, nowMs, stateRef.current.hovering);
      }
    },
    [asset, depthIntensity, exploded, flipped, foilIntensity, forceTilt, lean, still, maxTilt, opticalDof, phase, comparison, reference],
  );

  const startLoop = useCallback(() => {
    const s = stateRef.current;
    if (s.raf || reference || still || prefersReducedMotion()) return;

    const stiffness = 0.13;
    const damping = 0.76;

    const step = (now: number) => {
      const root = rootRef.current;
      if (!root) {
        s.raf = 0;
        return;
      }
      if (document.hidden) {
        s.raf = requestAnimationFrame(step);
        return;
      }

      if (forceTilt) {
        s.tx = 50 + forceTilt.nx * 50;
        s.ty = 50 + forceTilt.ny * 50;
        s.top = 0.96;
      } else if (showcase === "detail" && !s.hovering) {
        // Leave room for the artwork's own motion. The pointer still gets
        // the full original travel, including the per-edge safety clamps.
        s.tx = 50 + Math.sin(now * 0.00084) * 21;
        s.ty = 50 + Math.cos(now * 0.0007) * 15;
        s.top = 0.72;
      } else if (showcase && !s.hovering) {
        const t = now * 0.00115 + phase;
        s.tx = 50 + Math.cos(t) * 38;
        s.ty = 50 + Math.sin(t * 1.42) * 30;
        s.top = 0.86 + Math.sin(t * 1.8) * 0.12;
      }

      s.vx = (s.vx + (s.tx - s.px) * stiffness) * damping;
      s.vy = (s.vy + (s.ty - s.py) * stiffness) * damping;
      s.px += s.vx;
      s.py += s.vy;
      s.op += (s.top - s.op) * 0.14;

      applyFrame(s.px, s.py, s.op, now);

      const continuous = showcase && !forceTilt && !s.hovering;
      const settled =
        !continuous &&
        Math.abs(s.tx - s.px) < 0.06 &&
        Math.abs(s.ty - s.py) < 0.06 &&
        Math.abs(s.vx) < 0.04 &&
        Math.abs(s.vy) < 0.04 &&
        Math.abs(s.top - s.op) < 0.008;

      if (settled) {
        s.px = s.tx;
        s.py = s.ty;
        s.op = s.top;
        applyFrame(s.px, s.py, s.op, now, true);
        root.classList.remove("is-live");
        s.raf = 0;
        return;
      }

      s.raf = requestAnimationFrame(step);
    };

    rootRef.current?.classList.add("is-live");
    s.raf = requestAnimationFrame(step);
  }, [applyFrame, forceTilt, phase, showcase, reference, still]);

  // Drive layer-by-layer assembly choreography directly when revealProgress is active
  useEffect(() => {
    const root = rootRef.current;
    const rotator = rotatorRef.current;
    if (!root || !rotator) return;

    if (!revealFrame) {
      // Restore normal interactive styles cleanly when exiting reveal
      rotator.style.transform = "";
      filterCacheRef.current = { far: "", mid: "", near: "" };
      if (cageRef.current) cageRef.current.style.opacity = "0";
      if (impactFlashRef.current) impactFlashRef.current.style.opacity = "0";
      for (const el of [
        farRef.current,
        auraRef.current,
        markRef.current,
        midRef.current,
        innerFrameRef.current,
        nearRef.current,
        chromeRef.current,
        foilPlaneRef.current,
      ]) {
        if (!el) continue;
        // Reveal choreography writes inline opacity on every plane. Restore the
        // watermark's print setting when returning to the normal card view.
        el.style.opacity = el === markRef.current && asset.sandwichedMark
          ? String(exploded ? 0.82 : asset.sandwichedMark.opacity)
          : "";
        el.style.boxShadow = "";
      }
      return;
    }

    const sizeScale = sizeRef.current.width / 320;
    const cam = revealFrame.camera;

    root.style.setProperty("--px", `${(revealFrame.lightPx * 100).toFixed(2)}%`);
    root.style.setProperty("--py", `${(revealFrame.lightPy * 100).toFixed(2)}%`);
    root.style.setProperty("--rim-angle", `${(revealFrame.lightPx * 360 + revealFrame.progress * 180).toFixed(1)}deg`);
    root.style.setProperty("--card-opacity", Math.min(1.4, (0.76 + revealFrame.foilOverdrive) * foilIntensity).toFixed(3));
    root.style.setProperty("--shadow-x", `${(-cam.rotateY * 0.9).toFixed(1)}px`);
    root.style.setProperty("--shadow-y", `${(cam.rotateX * 0.7 + 18).toFixed(1)}px`);

    rotator.style.transform = `translate3d(${(cam.recoilX * sizeScale).toFixed(2)}px, ${(cam.recoilY * sizeScale).toFixed(2)}px, 0px) rotateX(${cam.rotateX.toFixed(2)}deg) rotateY(${cam.rotateY.toFixed(2)}deg) scale(${cam.scale.toFixed(4)})`;

    if (cageRef.current) {
      cageRef.current.style.opacity = revealFrame.cageOpacity.toFixed(3);
    }
    if (impactFlashRef.current) {
      impactFlashRef.current.style.opacity = revealFrame.impactFlash.toFixed(3);
    }

    const applyPose = (
      el: HTMLDivElement | null,
      pose: RevealPlanePose,
      opacityMul = 1,
      skipEdgeGlow = false,
    ) => {
      if (!el) return;
      const x = (pose.tx * sizeScale).toFixed(2);
      const y = (pose.ty * sizeScale).toFixed(2);
      const z = pose.tz * sizeScale;
      // Lean: the same approach drawn as a size change. Eight planes crossing
      // each other in one 3D scene cost a phone several screens of memory.
      el.style.transform = lean
        ? `translate(${x}px, ${y}px) scale(${((pose.scale * REVEAL_CAMERA_PX) / Math.max(200, REVEAL_CAMERA_PX - z)).toFixed(4)})`
        : `translate3d(${x}px, ${y}px, ${z.toFixed(2)}px) scale(${pose.scale.toFixed(4)})`;
      el.style.opacity = (pose.opacity * opacityMul).toFixed(3);
      el.style.filter = !lean && pose.blurPx > 0.12 ? `blur(${pose.blurPx.toFixed(2)}px)` : "none";
      if (!lean && revealFrame.isExplodedSpace && !skipEdgeGlow) {
        const glowAlpha = 0.34 + pose.edgeGlow * 0.62;
        const glowRadius = 10 + pose.edgeGlow * 22;
        el.style.boxShadow = `0 0 0 1.6px rgba(255, 246, 224, ${glowAlpha.toFixed(2)}), 0 0 ${glowRadius.toFixed(0)}px ${asset.ambientGlow}, -12px 18px 28px rgba(6, 4, 24, 0.44)`;
      } else {
        el.style.boxShadow = "";
      }
    };

    applyPose(farRef.current, revealFrame.planes.far);
    applyPose(auraRef.current, revealFrame.planes.aura);
    const markTargetOpacity = asset.sandwichedMark ? (revealFrame.isExplodedSpace ? 0.8 : asset.sandwichedMark.opacity) : 0;
    applyPose(markRef.current, revealFrame.planes.watermark, markTargetOpacity, true);
    applyPose(midRef.current, revealFrame.planes.mid);
    applyPose(innerFrameRef.current, revealFrame.planes.innerFrame, 1, true);
    applyPose(nearRef.current, revealFrame.planes.near);
    applyPose(chromeRef.current, revealFrame.planes.chrome);
    applyPose(foilPlaneRef.current, revealFrame.planes.foil);

    const canvas = foilCanvasRef.current;
    if (canvas) {
      renderParallaxFoilToCanvas(canvas, {
        px: revealFrame.lightPx,
        py: revealFrame.lightPy,
        intensity: Math.min(1.45, (0.72 + revealFrame.foilOverdrive) * foilIntensity),
        tierId: asset.rarity,
        time: revealFrame.progress * 3.8 + phase,
        accentHex: asset.themeAccent,
      });
    }
  }, [asset, exploded, foilIntensity, lean, phase, revealFrame]);

  useEffect(() => {
    const s = stateRef.current;
    if (isAssembling) {
      if (s.raf) {
        cancelAnimationFrame(s.raf);
        s.raf = 0;
      }
      return;
    }
    if (forceTilt) {
      s.px = 50 + forceTilt.nx * 50;
      s.py = 50 + forceTilt.ny * 50;
      s.tx = s.px;
      s.ty = s.py;
      s.op = 0.96;
      s.top = 0.96;
      applyFrame(s.px, s.py, s.op, 0, true);
      return;
    }

    if (reference) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    let visible = true;
    const stop = () => {
      if (s.raf) cancelAnimationFrame(s.raf);
      s.raf = 0;
      rootRef.current?.classList.remove("is-live");
    };
    const resume = () => {
      if (document.hidden || !visible || reduced.matches || flipped) {
        stop();
        s.hovering = false;
        s.px = s.py = s.tx = s.ty = 50;
        s.vx = s.vy = 0;
        s.op = s.top = 0.72;
        if (visible && !document.hidden) applyFrame(50, 50, 0.72, 0, true);
      } else if (showcase) {
        startLoop();
      } else {
        applyFrame(s.px, s.py, s.op, 0, true);
      }
    };
    if (flipped) {
      if (rotatorRef.current) rotatorRef.current.style.transform = "";
    }
    const root = rootRef.current;
    const observer = root && showcase && typeof IntersectionObserver !== "undefined"
      ? new IntersectionObserver(
          (entries) => {
            visible = entries[entries.length - 1].isIntersecting;
            resume();
          },
          { rootMargin: "120px" },
        )
      : null;
    if (observer && root) observer.observe(root);
    reduced.addEventListener("change", resume);
    document.addEventListener("visibilitychange", resume);
    resume();
    return () => {
      observer?.disconnect();
      reduced.removeEventListener("change", resume);
      document.removeEventListener("visibilitychange", resume);
      stop();
    };
  }, [applyFrame, exploded, forceTilt, isAssembling, showcase, startLoop, reference, flipped]);

  const aim = useCallback((x: number, y: number, hovering: boolean) => {
    const s = stateRef.current;
    s.hovering = hovering;
    s.tx = x;
    s.ty = y;
    s.top = hovering ? 1 : 0.72;
    startLoop();
  }, [startLoop]);

  React.useLayoutEffect(() => {
    const rig = comparison?.current;
    const root = rootRef.current;
    if (!rig || !root) return;
    if (reference) {
      rig.reference = root;
      rig.project = (x, y, opacity, time, hovering) => {
        stateRef.current.hovering = hovering;
        applyFrame(x, y, opacity, time);
      };
      return () => {
        delete rig.reference;
        delete rig.project;
      };
    }
    rig.aim = aim;
    return () => { delete rig.aim; };
  }, [comparison, reference, aim, applyFrame]);

  const updatePointer = useCallback(
    (clientX: number, clientY: number) => {
      if (flipped || still || isAssembling || forceTilt || prefersReducedMotion()) return;
      const rect = rootRef.current?.getBoundingClientRect();
      if (!rect?.width || !rect.height) return;
      const x = Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100));
      const y = Math.max(0, Math.min(100, ((clientY - rect.top) / rect.height) * 100));
      (comparison?.current.aim ?? aim)(x, y, true);
    },
    [forceTilt, flipped, still, isAssembling, comparison, aim],
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      updatePointer(e.clientX, e.clientY);
    },
    [updatePointer],
  );

  const handlePointerLeave = useCallback(() => {
    if (flipped || forceTilt || isAssembling) return;
    (comparison?.current.aim ?? aim)(50, 50, false);
  }, [forceTilt, flipped, isAssembling, comparison, aim]);

  const classes = [
    "gip-card-root",
    `gip-tier-${asset.rarity}`,
    exploded && !isAssembling ? "is-exploded" : "",
    isAssembling ? "is-assembling" : "",
    isAssemblingOpen ? "is-assembling-open" : "",
    flipped && !isAssembling ? "is-flipped" : "",
    reference && "is-live",
    lean ? "is-lean" : "",
    still ? "is-still" : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div
      ref={rootRef}
      className={classes}
      role={interactive && artReady ? "button" : undefined}
      tabIndex={interactive && artReady ? 0 : undefined}
      aria-label={interactive && artReady ? t("{name} · {badge}，轻点{motion}", { name: card.name, badge, motion: motionLabel }) : undefined}
      data-card-id={card.id}
      data-parallax-rarity={asset.rarity}
      data-reveal-beat={revealFrame?.beat.id}
      style={
        {
          "--accent": asset.themeAccent,
          "--ambient-glow": asset.ambientGlow,
          "--footer-wash": asset.footerWash,
        } as React.CSSProperties
      }
      onPointerMove={handlePointerMove}
      onPointerDown={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      onPointerCancel={handlePointerLeave}
      onPointerUp={(e) => { if (e.pointerType !== "mouse") handlePointerLeave(); }}
    >
      <div ref={haloRef} className="gip-ambient-halo" aria-hidden="true" />

      <div ref={rotatorRef} className="gip-card-rotator">
        {/* Metallic physical slab depth edge */}
        <div className="gip-slab-thickness" aria-hidden="true" />

        {/* FRONT FACE */}
        <article className="gip-card-face gip-card-front" aria-label={`${card.name} · ${badge}`}>
          <div className="gip-viewport">
            {/* Blueprint 3D Coordinate Cage (visible during early layer materialization) */}
            <div ref={cageRef} className="gip-blueprint-cage" style={{ opacity: 0 }} aria-hidden="true">
              <BlueprintCageSvg accent={asset.themeAccent} />
            </div>

            {/* Plane 1: z-far (opaque world backdrop with overscan) */}
            <div ref={farRef} className="gip-plane gip-plane-far">
              <img
                className="gip-plane-img"
                src={images.far}
                decoding="async"
                alt=""
                draggable={false}
              />
              {animate && <canvas className="gip-art-motion" width={0} height={0} aria-hidden="true" />}
              {showLayerTags && (
                <span className="gip-explode-tag" style={{ "--tag-y": "14%" } as React.CSSProperties}>
                  {t("1 · z-far 远景背幕")}
                </span>
              )}
            </div>

            {/* Plane 2: Volumetric holographic aura BETWEEN z-far and z-mid */}
            <div ref={auraRef} className="gip-plane gip-plane-depth-aura" aria-hidden="true">
              <div className="gip-depth-aura-inner" />
              {showLayerTags && (
                <span className="gip-explode-tag" style={{ "--tag-y": "28%" } as React.CSSProperties}>
                  {t("2 · 中层念光场")}
                </span>
              )}
            </div>

            {/* Plane 3: Z-Sandwiched Monumental Watermark (BEHIND z-mid hero!) */}
            {showSandwichedWatermark && asset.sandwichedMark && (
              <div
                ref={markRef}
                className="gip-plane gip-plane-watermark"
                aria-hidden="true"
                style={{
                  paddingTop: `${asset.sandwichedMark.topPct * (2947 / 2048)}cqi`,
                  opacity: exploded ? 0.82 : asset.sandwichedMark.opacity,
                }}
              >
                <span className="gip-watermark-text" style={{
                  fontSize: `min(32px, ${Math.min(7.6, 115 / asset.sandwichedMark.text.length)}cqi)`,
                }}>{asset.sandwichedMark.text}</span>
              </div>
            )}

            {/* Plane 4: z-mid (native RGBA hero plane) */}
            <div ref={midRef} className="gip-plane gip-plane-mid">
              <img
                className="gip-plane-img"
                src={images.mid}
                decoding="async"
                alt={card.name}
                draggable={false}
              />
              {animate && <canvas className="gip-art-motion" width={0} height={0} aria-hidden="true" />}
              {showLayerTags && (
                <span className="gip-explode-tag" style={{ "--tag-y": "42%" } as React.CSSProperties}>
                  {t("3 · z-mid 透明主体 RGBA")}
                </span>
              )}
            </div>

            {/* Plane 5: Bespoke Greed Island Inner Filigree Frame (behind z-near so foreground pops across!) */}
            <div ref={innerFrameRef} className="gip-plane gip-plane-inner-frame" aria-hidden="true">
              <CollectorInnerFrameSvg rarity={asset.rarity} />
            </div>

            {/* Plane 6: z-near (native RGBA foreground aperture / framing elements) */}
            <div ref={nearRef} className="gip-plane gip-plane-near">
              <img
                className="gip-plane-img"
                src={images.near}
                decoding="async"
                alt=""
                draggable={false}
              />
              {animate && <canvas className="gip-art-motion" width={0} height={0} aria-hidden="true" />}
              {showLayerTags && (
                <span className="gip-explode-tag" style={{ "--tag-y": "56%" } as React.CSSProperties}>
                  {t("4 · z-near 透明前景 RGBA")}
                </span>
              )}
            </div>

            {/* Plane 7: Crisp Collector Typography & Rarity Badges */}
            <div ref={chromeRef} className="gip-plane gip-plane-chrome">
              <div className="gip-chrome-wash" aria-hidden="true" />
              <header className="gip-header">
                <span className="gip-pill-num">
                  <small aria-hidden="true">№</small>
                  <span className="gip-pill-num-value">{card.number}</span>
                </span>
                <span className="gip-pill-rarity">
                  <ParallaxRarityCrest isSovereign={isSovereign} />
                  <span className="gip-pill-rarity-label">{badge}</span>
                </span>
              </header>
              <footer className="gip-footer">
                <div className="gip-title-stack">
                  <span className="gip-tier-eyebrow">{raritySpec.titleEn}</span>
                  <strong className="gip-card-name">{card.name}</strong>
                </div>
                <div className="gip-rank-seal">
                  <strong>{rankLimit}</strong>
                  <span>{t("立体全幅")}</span>
                </div>
              </footer>
              {showLayerTags && (
                <span className="gip-explode-tag" style={{ "--tag-y": "70%" } as React.CSSProperties}>
                  {t("5 · 铭牌与星徽层")}
                </span>
              )}
            </div>

            {/* Plane 8: WebGL GLSL Crystal Foil Coat + Specular Glare + Conic Prism Rim */}
            <div ref={foilPlaneRef} className="gip-plane gip-plane-foil" aria-hidden="true">
              {!lean && (
                <canvas
                  ref={foilCanvasRef}
                  width={FOIL_SIZE.width}
                  height={FOIL_SIZE.height}
                  className="gip-foil-canvas"
                />
              )}
              <div ref={glareRef} className="gip-specular-glare" />
              <div className="gip-outer-rim" />
              {showLayerTags && (
                <span className="gip-explode-tag" style={{ "--tag-y": "84%" } as React.CSSProperties}>
                  {t("6 · GLSL 欧泊全息镀膜")}
                </span>
              )}
            </div>

            {/* Incandescent Specular Lock-In Impact Flash */}
            <div ref={impactFlashRef} className="gip-impact-flash" aria-hidden="true" />
          </div>
        </article>

        {/* BACK FACE (for 3D Flip inspection) */}
        <div className="gip-card-face gip-card-back-side" aria-hidden={!flipped}>
          <div className="gip-parallax-back">
            <div className="gip-back-pattern" aria-hidden="true" />
            <div className="gip-back-medallion">
              <ParallaxRarityCrest isSovereign={isSovereign} className="gip-crest-icon" />
            </div>
            <strong className="gip-back-code">{raritySpec.code} {t("立体全幅")}</strong>
            <p className="gip-back-desc">
              {lang === "en" ? raritySpec.titleEn : tx(raritySpec.titleZh)}
              <br />
              {lang === "en" ? asset.mechanismEn : tx(asset.mechanismZh)}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
});

export default ParallaxCardFace;
