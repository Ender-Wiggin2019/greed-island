import React, { useId } from "react";

/* ============================================================================
 * BOOK! ART — every piece of the book is drawn here as vector so it stays
 * razor sharp at any DPR. Island Pop style: flat colour blocks, one dominant
 * saturated ground, zigzag rays / bubbles / four-point sparkles as pattern,
 * hard flat shadows, ink keyline only on the main subject.
 * Colours come from tokens.css through var() in presentation attributes.
 * ============================================================================ */

const INK = "var(--ink-900)";

/** Four-point sparkle path centred on (x, y). */
export function sparkPath(x, y, r, waist = 0.26) {
  const w = r * waist;
  return `M${x} ${y - r}L${x + w} ${y - w}L${x + r} ${y}L${x + w} ${y + w}L${x} ${y + r}L${x - w} ${y + w}L${x - r} ${y}L${x - w} ${y - w}Z`;
}

/** Alternating ray wedges around (cx, cy) — the flat sunburst of the card art. */
function rayPaths(cx, cy, radius, count, offset = 0) {
  const paths = [];
  const step = (Math.PI * 2) / count;
  for (let i = 0; i < count; i += 2) {
    const a0 = offset + i * step;
    const a1 = a0 + step;
    const p = (a) => `${(cx + Math.cos(a) * radius).toFixed(1)} ${(cy + Math.sin(a) * radius).toFixed(1)}`;
    paths.push(`M${cx} ${cy}L${p(a0)}L${p(a1)}Z`);
  }
  return paths.join("");
}

const COVER_RAYS = rayPaths(168, 196, 420, 28, -Math.PI / 2);
const EMBLEM_RAYS = rayPaths(0, 0, 60, 24, 0);

/* ---------------------------------------------------------------------------
 * Greed Island compass-ring emblem (viewBox -50 -50 100 100)
 * ------------------------------------------------------------------------- */
export function EmblemShape({ spin = false }) {
  const clip = `gbe-${useId().replace(/:/g, "")}`;
  const ticks = [];
  for (let i = 0; i < 16; i += 1) {
    const a = (i / 16) * Math.PI * 2;
    const r0 = i % 4 === 0 ? 33 : 35.5;
    ticks.push(
      <line
        key={i}
        x1={(Math.cos(a) * r0).toFixed(2)}
        y1={(Math.sin(a) * r0).toFixed(2)}
        x2={(Math.cos(a) * 38.5).toFixed(2)}
        y2={(Math.sin(a) * 38.5).toFixed(2)}
        stroke={INK}
        strokeWidth={i % 4 === 0 ? 2.4 : 1.4}
        strokeLinecap="round"
      />,
    );
  }
  return (
    <g>
      <defs>
        <clipPath id={clip}>
          <circle r="30" />
        </clipPath>
      </defs>
      <circle r="47" fill={INK} transform="translate(0 4)" />
      <circle r="46" fill="var(--night-700)" stroke={INK} strokeWidth="3.5" />
      <g className={spin ? "gb-emblem-spin" : undefined}>
        <circle r="41" fill="none" stroke="var(--sun)" strokeWidth="6" />
        <circle r="41" fill="none" stroke={INK} strokeWidth="1.2" strokeDasharray="2 6.6" />
        {ticks}
      </g>
      <circle r="31" fill="var(--night-500)" stroke={INK} strokeWidth="2.5" />
      <path d={EMBLEM_RAYS} fill="var(--night-400)" clipPath={`url(#${clip})`} opacity="0.75" />
      {/* diagonal star, cream */}
      <path d={sparkPath(0, 0, 25, 0.2)} transform="rotate(45)" fill="var(--cream)" stroke={INK} strokeWidth="2" strokeLinejoin="round" />
      {/* compass star, two-tone flat shading */}
      <path d={sparkPath(0, 0, 36, 0.22)} fill="var(--sun)" stroke={INK} strokeWidth="2.6" strokeLinejoin="round" />
      <path d="M0 -36L7.9 -7.9L0 0ZM36 0L7.9 7.9L0 0ZM0 36L-7.9 7.9L0 0ZM-36 0L-7.9 -7.9L0 0Z" fill="var(--sun-deep)" />
      <path d={sparkPath(0, 0, 36, 0.22)} fill="none" stroke={INK} strokeWidth="2.6" strokeLinejoin="round" />
      <circle r="6" fill="var(--coral)" stroke={INK} strokeWidth="2.2" />
      <circle cx="-1.6" cy="-1.8" r="1.8" fill="var(--coral-hi)" />
    </g>
  );
}

export function GreedEmblem({ size = 96, spin = false, className = "" }) {
  return (
    <svg className={className} width={size} height={size} viewBox="-52 -52 104 108" aria-hidden="true" focusable="false">
      <EmblemShape spin={spin} />
    </svg>
  );
}

/* ---------------------------------------------------------------------------
 * Closed cover (viewBox 0 0 340 440). Crimson board, flat sunburst, compass
 * ring, sun corner guards, clasp strap and a sticker "BOOK" plate.
 * ------------------------------------------------------------------------- */
export function BookCoverArt({ className = "", title = "BOOK", subtitle = "GREED ISLAND" }) {
  const uid = useId().replace(/:/g, "");
  const clip = `gbc-${uid}`;
  return (
    <svg className={className} viewBox="0 0 340 440" aria-hidden="true" focusable="false">
      <defs>
        <clipPath id={clip}>
          <rect x="40" y="10" width="270" height="412" rx="12" />
        </clipPath>
      </defs>
      {/* hard drop shadow */}
      <rect x="18" y="22" width="316" height="414" rx="20" fill="rgba(10,6,34,0.55)" />
      {/* page block peeking out */}
      <rect x="296" y="16" width="28" height="406" rx="8" fill="var(--paper-2)" stroke={INK} strokeWidth="3" />
      <path d="M302 30V408M308 30V408M314 30V408" stroke="var(--paper-3)" strokeWidth="2" />
      {/* board */}
      <rect x="6" y="6" width="306" height="420" rx="18" fill="var(--coral-deep)" stroke={INK} strokeWidth="4" />
      <g clipPath={`url(#${clip})`}>
        <path d={COVER_RAYS} fill="var(--coral)" opacity="0.55" />
        <circle cx="270" cy="70" r="16" fill="var(--coral-hi)" opacity="0.45" />
        <circle cx="292" cy="112" r="7" fill="var(--coral-hi)" opacity="0.45" />
        <circle cx="72" cy="378" r="12" fill="var(--coral-hi)" opacity="0.4" />
        <circle cx="96" cy="402" r="5" fill="var(--coral-hi)" opacity="0.4" />
      </g>
      {/* spine band */}
      <path d="M24 6H48V426H24A18 18 0 0 1 6 408V24A18 18 0 0 1 24 6Z" fill="var(--pink-deep)" stroke={INK} strokeWidth="4" strokeLinejoin="round" />
      <path d="M14 70H40M14 78H40M14 354H40M14 362H40" stroke="var(--sun)" strokeWidth="3" />
      <path d="M48 10V422" stroke="var(--coral-hi)" strokeWidth="2" opacity="0.6" transform="translate(4 0)" />
      {/* inner frame */}
      <rect x="66" y="30" width="226" height="372" rx="10" fill="none" stroke="var(--sun)" strokeWidth="3" />
      <rect x="74" y="38" width="210" height="356" rx="6" fill="none" stroke="var(--sun)" strokeWidth="1.2" strokeDasharray="3 5" opacity="0.85" />
      {/* corner guards */}
      <path d="M258 6H294A18 18 0 0 1 312 24V60Z" fill="var(--sun)" stroke={INK} strokeWidth="4" strokeLinejoin="round" />
      <path d="M258 426H294A18 18 0 0 0 312 408V372Z" fill="var(--sun)" stroke={INK} strokeWidth="4" strokeLinejoin="round" />
      <circle cx="296" cy="24" r="3.5" fill={INK} />
      <circle cx="296" cy="408" r="3.5" fill={INK} />
      {/* subtitle */}
      <text x="179" y="78" textAnchor="middle" fill="var(--cream)" stroke={INK} strokeWidth="5" paintOrder="stroke" style={{ font: "400 22px var(--font-shout)", letterSpacing: "0.08em" }}>
        {subtitle}
      </text>
      {/* emblem */}
      <g transform="translate(179 204) scale(1.32)">
        <EmblemShape />
      </g>
      {/* sparkles */}
      <path d={sparkPath(96, 124, 13)} fill="var(--sun-hi)" stroke={INK} strokeWidth="2" strokeLinejoin="round" />
      <path d={sparkPath(266, 132, 9)} fill="var(--cream)" />
      <path d={sparkPath(258, 292, 14)} fill="var(--sun-hi)" stroke={INK} strokeWidth="2" strokeLinejoin="round" />
      <path d={sparkPath(98, 296, 7)} fill="var(--cream)" />
      {/* title plate */}
      <g transform="translate(179 346)">
        <path d="M-104 -20H104L94 0L104 20H-104L-94 0Z" fill={INK} transform="translate(0 5)" />
        <path d="M-104 -22H104L94 0L104 22H-104L-94 0Z" fill="var(--sun)" stroke={INK} strokeWidth="4" strokeLinejoin="round" />
        <path d="M-90 -14H90" stroke="var(--sun-hi)" strokeWidth="4" strokeLinecap="round" />
        <text y="13" textAnchor="middle" fill={INK} style={{ font: "400 36px var(--font-shout)", letterSpacing: "0.12em" }}>
          {title}
        </text>
      </g>
      {/* clasp strap */}
      <g>
        <rect x="286" y="186" width="48" height="44" rx="8" fill="var(--pink-deep)" stroke={INK} strokeWidth="4" />
        <circle cx="314" cy="208" r="10" fill="var(--sun)" stroke={INK} strokeWidth="3.5" />
        <circle cx="311" cy="205" r="3" fill="var(--sun-hi)" />
      </g>
    </svg>
  );
}

/* ---------------------------------------------------------------------------
 * Binder ring (one bridge). Horizontal by default; `vertical` for a top spine.
 * ------------------------------------------------------------------------- */
export function BinderRing({ className = "", vertical = false }) {
  return (
    <svg className={className} viewBox="0 0 48 24" aria-hidden="true" focusable="false" style={vertical ? { transform: "rotate(90deg)" } : undefined}>
      <rect x="2" y="5" width="44" height="17" rx="8.5" fill={INK} />
      <rect x="2" y="2" width="44" height="17" rx="8.5" fill="var(--sun)" stroke={INK} strokeWidth="2.5" />
      <rect x="10" y="7.5" width="28" height="6" rx="3" fill="var(--night-900)" />
      <path d="M8 6.5H22" stroke="var(--sun-hi)" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

/* ---------------------------------------------------------------------------
 * Page decor: dotted ground, corner sunbursts, sparkles and bubbles.
 * Rendered in pixel space (no viewBox) so patterns never stretch.
 * ------------------------------------------------------------------------- */
const CORNER_RAYS = rayPaths(0, 0, 210, 18, 0);

export function PageDecor({ side = "right", tone = "sun", className = "" }) {
  const uid = useId().replace(/:/g, "");
  const dots = `gbd-${uid}`;
  const accent = `var(--${tone})`;
  const outer = side === "left";
  return (
    <svg className={`gb-page-decor ${className}`} width="100%" height="100%" aria-hidden="true" focusable="false">
      <defs>
        <pattern id={dots} width="18" height="18" patternUnits="userSpaceOnUse">
          <circle cx="9" cy="9" r="1.15" fill="var(--paper-line)" />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${dots})`} />
      {/* outer-top corner burst */}
      <svg x={outer ? "0" : "100%"} y="0" overflow="visible">
        <g transform={outer ? "" : "scale(-1 1)"}>
          <path d={CORNER_RAYS} fill="var(--paper-2)" />
          <circle cx="0" cy="0" r="58" fill="var(--paper-2)" />
          <path d={sparkPath(40, 34, 11)} fill={accent} stroke={INK} strokeWidth="1.8" strokeLinejoin="round" />
          <path d={sparkPath(70, 18, 5)} fill="var(--paper-3)" />
        </g>
      </svg>
      {/* outer-bottom corner bubbles */}
      <svg x={outer ? "0" : "100%"} y="100%" overflow="visible">
        <g transform={outer ? "" : "scale(-1 1)"}>
          <circle cx="0" cy="0" r="74" fill="var(--paper-2)" />
          <circle cx="86" cy="-22" r="12" fill="var(--paper-2)" />
          <circle cx="106" cy="-50" r="6" fill="var(--paper-2)" />
          <path d={sparkPath(30, -42, 8)} fill="var(--paper-3)" />
        </g>
      </svg>
    </svg>
  );
}

/* ---------------------------------------------------------------------------
 * Sleeve frame: vinyl pocket drawn over / behind a card (viewBox matches the
 * 63 : 88 card ratio, so nothing stretches).
 * ------------------------------------------------------------------------- */
export function SleeveShine({ className = "" }) {
  return (
    <svg className={`gb-sleeve-shine ${className}`} viewBox="0 0 126 176" preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <path d="M-10 64L60 -6H84L-10 88Z" fill="#fff" opacity="0.2" />
      <path d="M-10 100L96 -6H104L-10 108Z" fill="#fff" opacity="0.22" />
      <path d="M70 186L136 120V150L100 186Z" fill="#fff" opacity="0.12" />
    </svg>
  );
}

/** Silhouette inside an empty (uncollected) sleeve. */
export function SleeveSilhouette({ className = "" }) {
  return (
    <svg className={`gb-silhouette ${className}`} viewBox="0 0 126 176" aria-hidden="true" focusable="false">
      <rect x="15" y="14" width="96" height="148" rx="8" fill="var(--paper-3)" opacity="0.55" />
      <rect x="23" y="34" width="80" height="62" rx="4" fill="var(--paper-3)" />
      <path d="M23 96L48 66L62 82L78 60L103 96Z" fill="var(--paper-2)" />
      <circle cx="86" cy="48" r="7" fill="var(--paper-2)" />
      <rect x="23" y="20" width="56" height="8" rx="4" fill="var(--paper-3)" />
      <rect x="23" y="106" width="80" height="6" rx="3" fill="var(--paper-3)" />
      <rect x="23" y="118" width="62" height="6" rx="3" fill="var(--paper-3)" />
    </svg>
  );
}

/** Hanging silk ribbon bookmark. */
export function RibbonMark({ className = "", tone = "coral" }) {
  return (
    <svg className={className} viewBox="0 0 24 90" aria-hidden="true" focusable="false">
      <path d="M3 0H21V86L12 76L3 86Z" fill={INK} transform="translate(2 3)" />
      <path d="M3 0H21V86L12 76L3 86Z" fill={`var(--${tone})`} stroke={INK} strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M8 0V70" stroke={`var(--${tone}-hi, var(--cream))`} strokeWidth="2.5" opacity="0.7" />
    </svg>
  );
}

/** Small padlock used on unowned sleeves and locked pockets. */
export function LockMark({ size = 18, className = "" }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M7.5 10V7.6a4.5 4.5 0 0 1 9 0V10" fill="none" stroke={INK} strokeWidth="2.4" />
      <rect x="4.5" y="10" width="15" height="11" rx="2.6" fill="var(--sun)" stroke={INK} strokeWidth="2.2" />
      <path d="M12 14v3" stroke={INK} strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
}

/** Book spine column with ring bridges (desktop spread). */
export function SpineRings({ count = 4, className = "" }) {
  return (
    <div className={className} aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <BinderRing key={i} className="gb-ring" />
      ))}
    </div>
  );
}
