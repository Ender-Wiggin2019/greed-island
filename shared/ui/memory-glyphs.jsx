import React from "react";

/* Memory card glyphs and illustration, shared by both editions. Bespoke
 * Greed Island SVGs (no emoji, no stock icons); each edition's
 * IslandGlyphs.jsx re-exports them. */

function GlyphSvg({ size = 18, className = "", children, ...rest }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={"gi-glyph" + (className ? " " + className : "")}
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      {children}
    </svg>
  );
}

/** Memory card block — one save slot with a faceted label window */
export function MemoryBlockGlyph({ size = 16, className = "" }) {
  return (
    <GlyphSvg size={size} className={className}>
      <path d="M4.6 5.2h10.8l4 4v9.6a1 1 0 0 1-1 1H4.6a1 1 0 0 1-1-1V6.2a1 1 0 0 1 1-1Z" />
      <line x1="6.8" y1="5.4" x2="6.8" y2="8.4" strokeWidth="1.2" />
      <line x1="9.4" y1="5.4" x2="9.4" y2="8.4" strokeWidth="1.2" />
      <rect x="6.6" y="11.4" width="9.4" height="5.4" rx="0.8" strokeWidth="1.2" />
    </GlyphSvg>
  );
}

/** Two cartridges side by side — choosing between the first and Book! editions */
export function EditionPairGlyph({ size = 18, className = "" }) {
  return (
    <GlyphSvg size={size} className={className}>
      <path d="M3.2 6.4h6.4l2 2v9.4a.8.8 0 0 1-.8.8H3.2a.8.8 0 0 1-.8-.8V7.2a.8.8 0 0 1 .8-.8Z" />
      <path d="M13.2 4.2h6.4l2 2v9.4a.8.8 0 0 1-.8.8h-7.6a.8.8 0 0 1-.8-.8V5a.8.8 0 0 1 .8-.8Z" />
      <text x="6.9" y="15.6" fontSize="5.2" textAnchor="middle" fill="currentColor" stroke="none" fontFamily="Georgia, serif">1</text>
      <text x="16.9" y="13.4" fontSize="5.2" textAnchor="middle" fill="currentColor" stroke="none" fontFamily="Georgia, serif">2</text>
    </GlyphSvg>
  );
}

/** Fragment sweep — a lens over scattered save shards */
export function FragmentScanGlyph({ size = 16, className = "" }) {
  return (
    <GlyphSvg size={size} className={className}>
      <circle cx="10.4" cy="10.4" r="5.6" />
      <line x1="14.6" y1="14.6" x2="20" y2="20" strokeWidth="1.8" />
      <polygon points="8.6,8.4 10.2,9.6 8.8,11.2" fill="currentColor" stroke="none" />
      <polygon points="11.4,10 12.8,11.4 11,12.4" fill="currentColor" stroke="none" opacity="0.7" />
    </GlyphSvg>
  );
}

/** Erase block — chamfered card with a struck label */
export function EraseBlockGlyph({ size = 15, className = "" }) {
  return (
    <GlyphSvg size={size} className={className}>
      <path d="M5.2 4.6h9.6l4 4v10.2a1 1 0 0 1-1 1H5.2a1 1 0 0 1-1-1V5.6a1 1 0 0 1 1-1Z" />
      <line x1="8.4" y1="11.2" x2="15.2" y2="17" strokeWidth="1.5" />
      <line x1="15.2" y1="11.2" x2="8.4" y2="17" strokeWidth="1.5" />
    </GlyphSvg>
  );
}

/** Illustrated Greed Island memory card (header art). `used` lights block LEDs. */
/**
 * @param {object} [props]
 * @param {boolean[]} [props.used]
 * @param {string} [props.label]
 * @param {string | null} [props.edition]
 * @param {string} [props.className]
 */
export function MemoryCardArt({ used = [], label = "GREED ISLAND", edition = null, className = "" }) {
  const leds = [0, 1, 2, 3];
  return (
    <svg
      className={"gi-memcard-art" + (className ? " " + className : "")}
      viewBox="0 0 120 150"
      width="96"
      height="120"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id="gimc-body" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#2a3a31" />
          <stop offset="1" stopColor="#0d1712" />
        </linearGradient>
        <linearGradient id="gimc-brass" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fae0a2" />
          <stop offset="1" stopColor="#b48d46" />
        </linearGradient>
      </defs>
      <path d="M12 4h74l26 26v108a8 8 0 0 1-8 8H12a8 8 0 0 1-8-8V12a8 8 0 0 1 8-8Z" fill="url(#gimc-body)" stroke="url(#gimc-brass)" strokeWidth="2" />
      {[22, 34, 46, 58, 70].map((x) => (
        <rect key={x} x={x} y="6" width="6" height="18" rx="1.2" fill="url(#gimc-brass)" opacity="0.9" />
      ))}
      <rect x="16" y="44" width="88" height="58" rx="5" fill="#f3e6c4" stroke="#b48d46" strokeWidth="1.2" />
      <polygon points="60,52 70,62 60,72 50,62" fill="none" stroke="#3b2716" strokeWidth="1.6" />
      <circle cx="60" cy="62" r="3" fill="#3b2716" />
      <text x="60" y="86" textAnchor="middle" fontFamily="Georgia, serif" fontSize="8.4" letterSpacing="1.2" fill="#3b2716">{label}</text>
      {edition && (
        <text x="60" y="96" textAnchor="middle" fontFamily="var(--serif), serif" fontSize="7" fill="#6b4e2a">{edition}</text>
      )}
      <text x="16" y="118" fontFamily="Georgia, serif" fontSize="7" letterSpacing="1" fill="#dfc284">MEMORY CARD</text>
      {leds.map((i) => (
        <rect
          key={i}
          x={16 + i * 22}
          y="126"
          width="18"
          height="8"
          rx="2"
          fill={used[i] ? "#6ed9a6" : "#12151b"}
          stroke={used[i] ? "#a9f5cf" : "rgba(214,182,114,0.45)"}
          strokeWidth="1"
        />
      ))}
    </svg>
  );
}
