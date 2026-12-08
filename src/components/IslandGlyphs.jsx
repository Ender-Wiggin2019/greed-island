import React from "react";

/* ============================================================================
 * GREED ISLAND · BESPOKE HAND-DRAWN VECTOR GLYPH LIBRARY
 * Follows docs/ui-design-guidelines.md:
 *   - Zero Unicode emojis in UI
 *   - 24x24 geometric antique-brass & faceted relic language
 *   - Crisp silhouettes from 12px badges up to 36px medallions
 * ============================================================================ */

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

/** Iconic Greed Island four-point ring emblem (logo & collector book motif) */
export function GreedRingGlyph({ size = 18, className = "" }) {
  return (
    <GlyphSvg size={size} className={className}>
      <circle cx="12" cy="12" r="7.2" strokeWidth="1.5" />
      <circle cx="12" cy="12" r="4.1" strokeWidth="1.15" opacity="0.72" />
      <polygon points="12,1.6 13.5,5.3 12,6.6 10.5,5.3" fill="currentColor" stroke="none" />
      <polygon points="12,22.4 13.5,18.7 12,17.4 10.5,18.7" fill="currentColor" stroke="none" />
      <polygon points="1.6,12 5.3,10.5 6.6,12 5.3,13.5" fill="currentColor" stroke="none" />
      <polygon points="22.4,12 18.7,10.5 17.4,12 18.7,13.5" fill="currentColor" stroke="none" />
      <polygon points="12,9.3 14.7,12 12,14.7 9.3,12" fill="currentColor" opacity="0.9" stroke="none" />
    </GlyphSvg>
  );
}

/** No. 025 Risky Dice — faceted regular icosahedron silhouette */
export function IcosahedronGlyph({ size = 18, className = "", accent = false }) {
  return (
    <GlyphSvg size={size} className={className}>
      {/* Outer icosahedron hexagonal hull */}
      <polygon
        points="12,2.1 20.4,7 20.4,17 12,21.9 3.6,17 3.6,7"
        fill={accent ? "rgba(218, 56, 44, 0.14)" : "rgba(24, 28, 34, 0.45)"}
        strokeWidth="1.6"
      />
      {/* Central upward equilateral face */}
      <polygon
        points="12,6.5 16.9,15 7.1,15"
        fill={accent ? "rgba(232, 62, 48, 0.3)" : "rgba(246, 224, 162, 0.14)"}
        strokeWidth="1.45"
      />
      {/* Connecting icosahedron ridge edges */}
      <line x1="12" y1="2.1" x2="12" y2="6.5" strokeWidth="1.25" />
      <line x1="3.6" y1="7" x2="12" y2="6.5" strokeWidth="1.15" opacity="0.82" />
      <line x1="20.4" y1="7" x2="12" y2="6.5" strokeWidth="1.15" opacity="0.82" />
      <line x1="3.6" y1="7" x2="7.1" y2="15" strokeWidth="1.15" opacity="0.72" />
      <line x1="20.4" y1="7" x2="16.9" y2="15" strokeWidth="1.15" opacity="0.72" />
      <line x1="3.6" y1="17" x2="7.1" y2="15" strokeWidth="1.25" />
      <line x1="20.4" y1="17" x2="16.9" y2="15" strokeWidth="1.25" />
      <line x1="12" y1="21.9" x2="7.1" y2="15" strokeWidth="1.15" opacity="0.82" />
      <line x1="12" y1="21.9" x2="16.9" y2="15" strokeWidth="1.15" opacity="0.82" />
      {/* Tiny center facet pip */}
      <circle cx="12" cy="12.2" r="1.05" fill="currentColor" stroke="none" />
    </GlyphSvg>
  );
}

/** Compact faceted 20-sided die charge pip for cooldown slots */
export function DicePipGlyph({ size = 14, filled = false, className = "" }) {
  return (
    <GlyphSvg size={size} className={className}>
      <polygon
        points="12,2.4 20.1,7.1 20.1,16.9 12,21.6 3.9,16.9 3.9,7.1"
        fill={filled ? "currentColor" : "none"}
        fillOpacity={filled ? "0.22" : "0"}
        strokeWidth="1.65"
      />
      <polygon
        points="12,6.8 16.4,14.5 7.6,14.5"
        fill={filled ? "currentColor" : "none"}
        strokeWidth="1.35"
      />
    </GlyphSvg>
  );
}

/** No. 013 Luck Passbook — antique brass-bound fortune ledger */
export function PassbookGlyph({ size = 18, className = "" }) {
  return (
    <GlyphSvg size={size} className={className}>
      <path d="M5 4.2h11.8a2 2 0 0 1 2 2v13.2a1.4 1.4 0 0 1-1.4 1.4H6.4A1.8 1.8 0 0 1 4.6 19V5.8A1.6 1.6 0 0 1 6.2 4.2Z" />
      <path d="M4.6 17.5h14.2" strokeWidth="1.2" opacity="0.7" />
      <line x1="8" y1="4.4" x2="8" y2="17.5" strokeWidth="1.2" opacity="0.7" />
      <polygon points="13.4,8.2 14.5,10.5 16.8,11.6 14.5,12.7 13.4,15 12.3,12.7 10,11.6 12.3,10.5" fill="currentColor" stroke="none" />
    </GlyphSvg>
  );
}

/** No. 084 Paladin's Necklace — heraldic curse-warding shield pendant */
export function PaladinCrestGlyph({ size = 18, className = "" }) {
  return (
    <GlyphSvg size={size} className={className}>
      <circle cx="12" cy="4" r="1.7" strokeWidth="1.4" />
      <path d="M12 5.7 18.8 8.3v4.4c0 4.3-2.9 7.6-6.8 9.2-3.9-1.6-6.8-4.9-6.8-9.2V8.3L12 5.7Z" />
      <polygon points="12,9.2 14.6,12.7 12,16.5 9.4,12.7" fill="currentColor" fillOpacity="0.24" strokeWidth="1.3" />
      <line x1="12" y1="10.4" x2="12" y2="15.1" strokeWidth="1.2" />
      <line x1="10.3" y1="12.7" x2="13.7" y2="12.7" strokeWidth="1.2" />
    </GlyphSvg>
  );
}

/** Geometric Nen flame crest (for consecutive Lucky streaks) */
export function StreakFlameGlyph({ size = 16, className = "" }) {
  return (
    <GlyphSvg size={size} className={className}>
      <path d="M12 2.4c1.6 3 4.8 5.2 5.4 9.1.4 2.8-.9 5.9-3.4 7.4-.9.5-1.3.7-2 .7s-1.1-.2-2-.7c-2.5-1.5-3.8-4.6-3.4-7.4.3-2 1.3-3.8 2.4-5.1.2 1.4.8 2.4 1.6 2.9-.2-2.5.4-4.8 1.4-6.9Z" />
      <polygon points="12,12 14.1,15.5 12,18.2 9.9,15.5" fill="currentColor" stroke="none" />
    </GlyphSvg>
  );
}

/** Ominous crimson seal crest (for Daikyo curse alert) */
export function CurseSealGlyph({ size = 18, className = "" }) {
  return (
    <GlyphSvg size={size} className={className}>
      <polygon points="12,2.2 21.3,12 12,21.8 2.7,12" strokeWidth="1.6" />
      <polygon points="12,6 17.6,12 12,18 6.4,12" strokeWidth="1.15" opacity="0.72" />
      <line x1="9.3" y1="9.3" x2="14.7" y2="14.7" strokeWidth="1.75" />
      <line x1="14.7" y1="9.3" x2="9.3" y2="14.7" strokeWidth="1.75" />
    </GlyphSvg>
  );
}

/** Antique Masadora brass hourglass (cooldown recovery timer) */
export function HourglassGlyph({ size = 16, className = "" }) {
  return (
    <GlyphSvg size={size} className={className}>
      <line x1="6.2" y1="3" x2="17.8" y2="3" strokeWidth="1.7" />
      <line x1="6.2" y1="21" x2="17.8" y2="21" strokeWidth="1.7" />
      <path d="M7.6 3v3.3c0 2.3 1.9 4.2 4.4 5.7-2.5 1.5-4.4 3.4-4.4 5.7V21" />
      <path d="M16.4 3v3.3c0 2.3-1.9 4.2-4.4 5.7 2.5 1.5 4.4 3.4 4.4 5.7V21" />
      <polygon points="9.6,18.7 14.4,18.7 12,15.7" fill="currentColor" stroke="none" opacity="0.85" />
    </GlyphSvg>
  );
}

/** 3D orbital inspection ring around a central diamond */
export function GestureOrbitGlyph({ size = 15, className = "" }) {
  return (
    <GlyphSvg size={size} className={className}>
      <ellipse cx="12" cy="12" rx="9.2" ry="4.1" strokeWidth="1.35" opacity="0.82" />
      <polygon points="12,6.4 16,12 12,17.6 8,12" fill="currentColor" fillOpacity="0.22" strokeWidth="1.4" />
      <polyline points="18.2,8.5 21.2,11.6 18.4,14.6" strokeWidth="1.35" />
    </GlyphSvg>
  );
}

/** No. 020 Mind Meter — vintage pocket watch with dynamic needle angle */
export function PocketWatchGlyph({ size = 18, angle = 0, className = "" }) {
  return (
    <GlyphSvg size={size} className={className}>
      <line x1="10" y1="2.8" x2="14" y2="2.8" strokeWidth="1.7" />
      <line x1="12" y1="2.8" x2="12" y2="5.1" strokeWidth="1.5" />
      <circle cx="12" cy="13.2" r="7.8" />
      <circle cx="12" cy="13.2" r="5.6" strokeWidth="1" opacity="0.42" />
      <line x1="12" y1="6.8" x2="12" y2="8.1" strokeWidth="1.35" />
      <line x1="18.4" y1="13.2" x2="17.1" y2="13.2" strokeWidth="1.35" />
      <line x1="12" y1="19.6" x2="12" y2="18.3" strokeWidth="1.35" />
      <line x1="5.6" y1="13.2" x2="6.9" y2="13.2" strokeWidth="1.35" />
      <g transform={`rotate(${angle} 12 13.2)`}>
        <line x1="12" y1="13.2" x2="12" y2="8.6" strokeWidth="1.8" />
        <polygon points="12,7.8 13,9.8 11,9.8" fill="currentColor" stroke="none" />
      </g>
      <circle cx="12" cy="13.2" r="1.2" fill="currentColor" stroke="none" />
    </GlyphSvg>
  );
}

/** No. 049 Miniature Mermaid — scallop pearl shell & water ripple */
export function MermaidShellGlyph({ size = 18, className = "" }) {
  return (
    <GlyphSvg size={size} className={className}>
      <path d="M4.2 14.5C4.2 9.4 7.7 5.2 12 5.2s7.8 4.2 7.8 9.3c-2.5 1.8-5.1 2.7-7.8 2.7s-5.3-.9-7.8-2.7Z" />
      <line x1="12" y1="5.4" x2="12" y2="16.8" strokeWidth="1.15" opacity="0.72" />
      <line x1="8.3" y1="6.7" x2="10.2" y2="16.5" strokeWidth="1.1" opacity="0.65" />
      <line x1="15.7" y1="6.7" x2="13.8" y2="16.5" strokeWidth="1.1" opacity="0.65" />
      <circle cx="12" cy="12.8" r="1.7" fill="currentColor" stroke="none" />
      <path d="M4.8 20.1c1.8-1.1 3.6-1.1 5.4 0 1.2.7 2.4.7 3.6 0 1.8-1.1 3.6-1.1 5.4 0" strokeWidth="1.35" />
    </GlyphSvg>
  );
}

/** No. 051 Miniature Dragon — heraldic dragon wing & crest */
export function DragonCrestGlyph({ size = 18, className = "" }) {
  return (
    <GlyphSvg size={size} className={className}>
      <path d="M4.2 18.6c1.5-5.6 4.7-11.2 10.6-13.8l4.4-1.2-2.2 3.8 2.7 1.3-3.6 2.1c1.2 1.8 1.5 4.4.4 6.6-1.2 2.4-3.7 3.5-6.6 3.2" />
      <path d="M9.6 10.2c2.1 0 3.7 1.2 4.1 3.2-1.8.4-3.3 1.4-4.2 3.1" strokeWidth="1.3" />
      <polygon points="15.3,7.3 16.6,8.2 15.1,8.8" fill="currentColor" stroke="none" />
      <path d="M4.2 18.6c2.6-.7 4.4.2 5.7 2" strokeWidth="1.4" />
    </GlyphSvg>
  );
}

/** No. 585 Bubble Horse — twin Nen aura bubbles */
export function BubbleOrbGlyph({ size = 18, className = "" }) {
  return (
    <GlyphSvg size={size} className={className}>
      <circle cx="9.6" cy="13.6" r="5.6" />
      <path d="M7.3 11.4a3 3 0 0 1 2.4-1.2" strokeWidth="1.35" />
      <circle cx="16.8" cy="7.8" r="3.4" />
      <circle cx="15.8" cy="6.8" r="0.8" fill="currentColor" stroke="none" />
      <circle cx="17.8" cy="17.8" r="1.8" strokeWidth="1.3" />
    </GlyphSvg>
  );
}

/** No. 098 Silver Dog — geometric faceted hound crest */
export function SilverHoundGlyph({ size = 18, className = "" }) {
  return (
    <GlyphSvg size={size} className={className}>
      <polygon points="6.2,4.4 9.5,8.4 14.5,8.4 17.8,4.4 19.2,11.6 15.6,17.8 12,20.4 8.4,17.8 4.8,11.6" />
      <polyline points="8.6,13.6 12,16.4 15.4,13.6" strokeWidth="1.25" opacity="0.78" />
      <circle cx="9.4" cy="11.6" r="0.95" fill="currentColor" stroke="none" />
      <circle cx="14.6" cy="11.6" r="0.95" fill="currentColor" stroke="none" />
      <polygon points="12,15.4 13.1,16.8 12,17.7 10.9,16.8" fill="currentColor" stroke="none" />
    </GlyphSvg>
  );
}

/** No. 017 Archangel's Breath — twin feathered wings & celestial star */
export function AngelWingGlyph({ size = 18, className = "" }) {
  return (
    <GlyphSvg size={size} className={className}>
      <path d="M10.4 15.6C6.4 14.8 3.6 11.8 2.8 7.4c3 .7 5.5 2.4 7.3 5.1" />
      <path d="M9.8 17.8c-3.3-.2-5.7-1.9-6.7-4.8" strokeWidth="1.3" />
      <path d="M13.6 15.6c4-.8 6.8-3.8 7.6-8.2-3 .7-5.5 2.4-7.3 5.1" />
      <path d="M14.2 17.8c3.3-.2 5.7-1.9 6.7-4.8" strokeWidth="1.3" />
      <polygon points="12,4.2 13.1,7.3 16.2,8.4 13.1,9.5 12,12.6 10.9,9.5 7.8,8.4 10.9,7.3" fill="currentColor" stroke="none" />
    </GlyphSvg>
  );
}

/** No. 003 Pitcher of Eternal Water — amphora & pouring spring arc */
export function PitcherGlyph({ size = 18, className = "" }) {
  return (
    <GlyphSvg size={size} className={className}>
      <path d="M9.2 4.2h5.6l-1 3.1c2.4 1.3 3.8 3.7 3.8 6.5 0 3.6-2.4 6.2-5.6 6.2s-5.6-2.6-5.6-6.2c0-2.8 1.4-5.2 3.8-6.5l-1-3.1Z" />
      <path d="M8.6 7.8c-2.2.3-3.4 1.7-3.4 3.5s1.1 2.9 2.6 3.1" strokeWidth="1.35" />
      <path d="M15.4 7.8c2.2.3 3.4 1.7 3.4 3.5s-1.1 2.9-2.6 3.1" strokeWidth="1.35" />
      <path d="M9.4 14.2c1.1-.8 2.1-.8 2.6 0 .5.8 1.5.8 2.6 0" strokeWidth="1.35" />
    </GlyphSvg>
  );
}

/** No. 081 Blue Planet — celestial faceted sphere with orbital ring */
export function BluePlanetGlyph({ size = 18, className = "" }) {
  return (
    <GlyphSvg size={size} className={className}>
      <circle cx="12" cy="12" r="5.6" fill="currentColor" fillOpacity="0.16" />
      <ellipse cx="12" cy="12" rx="9.8" ry="3.4" transform="rotate(-24 12 12)" strokeWidth="1.4" />
      <polygon points="10.2,9.5 12,8.1 13.8,9.5 12,11.6" fill="currentColor" stroke="none" opacity="0.85" />
      <circle cx="18.2" cy="6.2" r="1.05" fill="currentColor" stroke="none" />
    </GlyphSvg>
  );
}

/** No. 079 Rainbow Diamond — octagonal emerald-cut prism */
export function RainbowPrismGlyph({ size = 18, className = "" }) {
  return (
    <GlyphSvg size={size} className={className}>
      <polygon points="7.5,4.2 16.5,4.2 20.6,9.4 12,20.2 3.4,9.4" fill="currentColor" fillOpacity="0.14" />
      <line x1="3.4" y1="9.4" x2="20.6" y2="9.4" strokeWidth="1.25" />
      <polyline points="7.5,4.2 9.4,9.4 12,20.2 14.6,9.4 16.5,4.2" strokeWidth="1.2" opacity="0.82" />
    </GlyphSvg>
  );
}

/** No. 1039 Accompany — twin concentric spell circle with flight chevrons */
export function AccompanyGlyph({ size = 18, className = "" }) {
  return (
    <GlyphSvg size={size} className={className}>
      <circle cx="12" cy="12" r="8.4" strokeDasharray="3.2 2.2" strokeWidth="1.35" />
      <circle cx="12" cy="12" r="4.6" strokeWidth="1.35" />
      <polyline points="9.6,13.6 12,9.6 14.4,13.6" strokeWidth="1.65" />
      <line x1="12" y1="9.8" x2="12" y2="15.8" strokeWidth="1.5" />
      <circle cx="12" cy="3.6" r="1.15" fill="currentColor" stroke="none" />
    </GlyphSvg>
  );
}

/** Joystation Greed Island Memory Card — chamfered cartridge with gold pin ribs */
export function MemoryCardGlyph({ size = 18, className = "" }) {
  return (
    <GlyphSvg size={size} className={className}>
      <path d="M5.4 3.2h9.4l3.8 3.8v12.8a1.2 1.2 0 0 1-1.2 1.2H5.4a1.2 1.2 0 0 1-1.2-1.2V4.4a1.2 1.2 0 0 1 1.2-1.2Z" />
      <rect x="7.4" y="10.4" width="9.2" height="6.8" rx="0.9" strokeWidth="1.25" />
      <line x1="8.2" y1="3.4" x2="8.2" y2="7.2" strokeWidth="1.3" />
      <line x1="10.8" y1="3.4" x2="10.8" y2="7.2" strokeWidth="1.3" />
      <line x1="13.4" y1="3.4" x2="13.4" y2="7.2" strokeWidth="1.3" />
      <polygon points="12,12 13.7,13.8 12,15.6 10.3,13.8" fill="currentColor" stroke="none" opacity="0.88" />
    </GlyphSvg>
  );
}

/** Hunter Cipher Key — compact Memory Code emblem */
export function KeyCodeGlyph({ size = 16, className = "" }) {
  return (
    <GlyphSvg size={size} className={className}>
      <polygon points="7.5,7.2 11.4,11.1 7.5,15 3.6,11.1" />
      <circle cx="7.5" cy="11.1" r="1.15" fill="currentColor" stroke="none" />
      <line x1="11.4" y1="11.1" x2="20.4" y2="11.1" strokeWidth="1.65" />
      <line x1="16.4" y1="11.1" x2="16.4" y2="14.6" strokeWidth="1.55" />
      <line x1="19.6" y1="11.1" x2="19.6" y2="13.8" strokeWidth="1.55" />
    </GlyphSvg>
  );
}

/** Persistent Storage Vault Shield */
export function ShieldLockGlyph({ size = 16, className = "" }) {
  return (
    <GlyphSvg size={size} className={className}>
      <path d="M12 2.8 19.2 5.8v5.6c0 4.5-3 8.1-7.2 9.8-4.2-1.7-7.2-5.3-7.2-9.8V5.8L12 2.8Z" />
      <polygon points="12,8.4 14.3,11.4 12,14.4 9.7,11.4" fill="currentColor" fillOpacity="0.24" strokeWidth="1.3" />
      <circle cx="12" cy="11.4" r="1" fill="currentColor" stroke="none" />
    </GlyphSvg>
  );
}

/** Archive Download Emblem */
export function DownloadScrollGlyph({ size = 16, className = "" }) {
  return (
    <GlyphSvg size={size} className={className}>
      <line x1="12" y1="3.8" x2="12" y2="14.6" strokeWidth="1.7" />
      <polyline points="8.2,11.2 12,15 15.8,11.2" strokeWidth="1.7" />
      <path d="M4.6 15.6v3.2a1.2 1.2 0 0 0 1.2 1.2h12.4a1.2 1.2 0 0 0 1.2-1.2v-3.2" />
    </GlyphSvg>
  );
}

/** Archive Import / Load Emblem */
export function ImportSealGlyph({ size = 16, className = "" }) {
  return (
    <GlyphSvg size={size} className={className}>
      <line x1="12" y1="15" x2="12" y2="4.2" strokeWidth="1.7" />
      <polyline points="8.2,7.8 12,4 15.8,7.8" strokeWidth="1.7" />
      <path d="M4.6 15.6v3.2a1.2 1.2 0 0 0 1.2 1.2h12.4a1.2 1.2 0 0 0 1.2-1.2v-3.2" />
    </GlyphSvg>
  );
}

/** Rollback / Undo Arc Emblem */
export function UndoArcGlyph({ size = 15, className = "" }) {
  return (
    <GlyphSvg size={size} className={className}>
      <polyline points="8.6,5.4 4.4,9.4 8.6,13.4" strokeWidth="1.7" />
      <path d="M4.8 9.4h8.8a5.4 5.4 0 1 1 0 10.8H9.2" />
    </GlyphSvg>
  );
}

/** Sacred Greed Island Geometric Seal for Breakthrough Opening Splashes (A / S / SS / GM / Full-Art) */
export function RaritySealSvg({ variant = "arcane", className = "" }) {
  const isOctagram = variant === "octagram" || variant === "supreme";
  const isPrism = variant === "prism" || variant === "supreme";
  const isSunburst = variant === "sunburst" || isOctagram || isPrism;

  return (
    <svg
      viewBox="0 0 240 240"
      fill="none"
      stroke="currentColor"
      className={"gi-rarity-seal-svg seal-" + variant + (className ? " " + className : "")}
      aria-hidden="true"
      focusable="false"
    >
      {/* Outer dashed compass halo */}
      <circle cx="120" cy="120" r="108" strokeWidth="1.1" strokeDasharray="5 7" opacity="0.65" />
      <circle cx="120" cy="120" r="96" strokeWidth="1.6" opacity="0.82" />
      <circle cx="120" cy="120" r="76" strokeWidth="1" opacity="0.48" />

      {/* Cardinal 4-point Greed Island diamond spikes */}
      <polygon points="120,4 126,28 120,38 114,28" fill="currentColor" stroke="none" opacity="0.92" />
      <polygon points="120,236 126,212 120,202 114,212" fill="currentColor" stroke="none" opacity="0.92" />
      <polygon points="4,120 28,114 38,120 28,126" fill="currentColor" stroke="none" opacity="0.92" />
      <polygon points="236,120 212,114 202,120 212,126" fill="currentColor" stroke="none" opacity="0.92" />

      {/* Rotated square diamond frame */}
      <polygon points="120,26 214,120 120,214 26,120" strokeWidth="1.35" opacity="0.72" />

      {/* S Legendary+ diagonal secondary star rays */}
      {isSunburst && (
        <>
          <polygon points="54,54 186,54 186,186 54,186" strokeWidth="1.2" opacity="0.64" />
          <polygon points="40,40 62,52 68,68 52,62" fill="currentColor" stroke="none" opacity="0.78" />
          <polygon points="200,40 188,62 172,68 178,52" fill="currentColor" stroke="none" opacity="0.78" />
          <polygon points="40,200 52,178 68,172 62,188" fill="currentColor" stroke="none" opacity="0.78" />
          <polygon points="200,200 178,188 172,172 188,178" fill="currentColor" stroke="none" opacity="0.78" />
        </>
      )}

      {/* SS Sovereign / Supreme double interlocking octagram & inner runic ring */}
      {isOctagram && (
        <>
          <circle cx="120" cy="120" r="86" strokeWidth="0.95" strokeDasharray="2 6" opacity="0.7" />
          <polygon
            points="120,38 148,54 184,56 186,92 202,120 186,148 184,184 148,186 120,202 92,186 56,184 54,148 38,120 54,92 56,56 92,54"
            strokeWidth="1.25"
            opacity="0.78"
          />
          <circle cx="120" cy="120" r="56" strokeWidth="1.3" opacity="0.62" />
        </>
      )}

      {/* Full-Art Prismatic astrolabe faceted arcs */}
      {isPrism && (
        <>
          <ellipse cx="120" cy="120" rx="102" ry="44" transform="rotate(-30 120 120)" strokeWidth="1.1" opacity="0.58" />
          <ellipse cx="120" cy="120" rx="102" ry="44" transform="rotate(30 120 120)" strokeWidth="1.1" opacity="0.58" />
        </>
      )}
    </svg>
  );
}

/** Open Greed Island Book! active binder spread with four-point seal */
export function BookDeckGlyph({ size = 18, className = "" }) {
  return (
    <GlyphSvg size={size} className={className}>
      <path d="M3.2 5.4c2.8-.8 5.8-.5 8.8 1.1 3-1.6 6-1.9 8.8-1.1v13.2c-2.8-.8-5.8-.5-8.8 1.1-3-1.6-6-1.9-8.8-1.1V5.4Z" />
      <line x1="12" y1="6.5" x2="12" y2="19.7" strokeWidth="1.35" />
      <rect x="5.4" y="8.6" width="4.1" height="5.4" rx="0.6" strokeWidth="1.15" opacity="0.82" />
      <rect x="14.5" y="8.6" width="4.1" height="5.4" rx="0.6" strokeWidth="1.15" opacity="0.82" />
      <polygon points="12,2.2 13.1,4.1 12,5.2 10.9,4.1" fill="currentColor" stroke="none" />
    </GlyphSvg>
  );
}

/** Faceted Nen affix crystal (used on universal & exclusive affix tags) */
export function AffixPrismGlyph({ size = 16, className = "" }) {
  return (
    <GlyphSvg size={size} className={className}>
      <polygon points="12,2.3 19.6,7.4 19.6,16.6 12,21.7 4.4,16.6 4.4,7.4" strokeWidth="1.5" />
      <polygon points="12,6.4 16.2,12 12,17.6 7.8,12" fill="currentColor" fillOpacity="0.22" strokeWidth="1.25" />
      <line x1="12" y1="2.3" x2="12" y2="6.4" strokeWidth="1.1" opacity="0.72" />
      <line x1="12" y1="17.6" x2="12" y2="21.7" strokeWidth="1.1" opacity="0.72" />
    </GlyphSvg>
  );
}

/** Multiplicative combo spark crest (X-multiplier / retrigger cascade) */
export function MultSparkGlyph({ size = 16, className = "" }) {
  return (
    <GlyphSvg size={size} className={className}>
      <line x1="6.2" y1="6.2" x2="17.8" y2="17.8" strokeWidth="1.8" />
      <line x1="17.8" y1="6.2" x2="6.2" y2="17.8" strokeWidth="1.8" />
      <polygon points="12,1.8 13.3,5.2 12,6.5 10.7,5.2" fill="currentColor" stroke="none" />
      <polygon points="12,22.2 13.3,18.8 12,17.5 10.7,18.8" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="2.2" fill="currentColor" stroke="none" />
    </GlyphSvg>
  );
}

/** Wax-sealed pack lock crest (locked theme packs) */
export function PackSealGlyph({ size = 16, className = "" }) {
  return (
    <GlyphSvg size={size} className={className}>
      <rect x="5" y="10.4" width="14" height="10.4" rx="1.6" strokeWidth="1.55" />
      <path d="M8.2 10.4V7.5a3.8 3.8 0 0 1 7.6 0v2.9" strokeWidth="1.55" />
      <polygon points="12,13.2 13.7,15.6 12,18 10.3,15.6" fill="currentColor" stroke="none" />
    </GlyphSvg>
  );
}

/** Wax-sealed First-Beta gratitude scroll emblem */
export function LetterSealGlyph({ size = 20, className = "" }) {
  return (
    <GlyphSvg size={size} className={className}>
      <rect x="3" y="5.2" width="18" height="13.6" rx="1.6" strokeWidth="1.55" />
      <polyline points="3.6,6 12,12.6 20.4,6" strokeWidth="1.45" />
      <circle cx="12" cy="13.4" r="2.6" fill="currentColor" fillOpacity="0.24" strokeWidth="1.4" />
      <polygon points="12,11.8 12.9,13.4 12,15 11.1,13.4" fill="currentColor" stroke="none" />
    </GlyphSvg>
  );
}

/* ============================================================================
 * AFFIX GLYPHS — one silhouette per affix, readable from 12px chips up to the
 * 44px medallion in the affix codex popup. Filled accents use currentColor so
 * the rank colour drives every glyph.
 * ============================================================================ */

/* Chunky flat style (matches public/art/icons/*.webp and the card art):
 * solid currentColor bodies, one dark ink outline, a single white highlight. */
const INK = "var(--glyph-ink, #16132e)";
const HI = "rgba(255, 255, 255, 0.78)";
const BODY = { fill: "currentColor", stroke: INK, strokeWidth: 1.5 };

const AFFIX_GLYPH_PATHS = {
  gild: (
    <>
      <rect x="3" y="4.6" width="13.4" height="16" rx="2.2" {...BODY} />
      <path d="M5.8 17.2 13.4 8.6" stroke={HI} strokeWidth="2.2" />
      <path d="M18.8 1.6l1.3 3.2 3.2 1.3-3.2 1.3-1.3 3.2-1.3-3.2-3.2-1.3 3.2-1.3Z" {...BODY} strokeWidth="1.2" />
    </>
  ),
  laser: (
    <>
      <path d="M12 1.8 22.2 12 12 22.2 1.8 12Z" {...BODY} />
      <path d="M8 9.8 14.2 16" stroke={HI} strokeWidth="2.2" />
      <path d="M10.4 7.4 16.6 13.6" stroke={INK} strokeWidth="1.3" strokeOpacity="0.5" />
    </>
  ),
  prism: (
    <>
      <path d="M1.2 13.6 8 11.8" stroke="currentColor" strokeWidth="2.4" />
      <path d="M13 10.4 22.8 6.6M13.6 12 22.8 12M14.2 13.6 22.8 17.4" stroke="currentColor" strokeWidth="2" />
      <path d="M9.8 2.8 16.8 17.8H2.8Z" {...BODY} />
      <path d="M9.6 7.2 6.8 14" stroke={HI} strokeWidth="1.8" />
    </>
  ),
  glass: (
    <>
      <rect x="4.2" y="2.4" width="15.6" height="19.2" rx="1.8" {...BODY} />
      <path d="M12.6 2.4 11 8l3 2.6-2.2 4.2 1.6 6.8" stroke={INK} strokeWidth="1.4" />
      <path d="M6.8 7.4 9 5.2" stroke={HI} strokeWidth="1.8" />
    </>
  ),
  echo: (
    <>
      <path d="M17.2 3a12.6 12.6 0 0 1 0 18" stroke="currentColor" strokeWidth="2.2" strokeOpacity="0.45" />
      <path d="M13.6 5.6a8.8 8.8 0 0 1 0 12.8" stroke="currentColor" strokeWidth="2.2" strokeOpacity="0.75" />
      <path d="M10 8.4a5.2 5.2 0 0 1 0 7.2" stroke="currentColor" strokeWidth="2.4" />
      <circle cx="5.4" cy="12" r="3.2" {...BODY} />
    </>
  ),
  growth: (
    <>
      <path d="M12 21.4v-9.8" stroke={INK} strokeWidth="2" />
      <path d="M12 13.4C12 9 9 6.2 3.8 6.2c0 4.4 3 7.2 8.2 7.2Z" {...BODY} />
      <path d="M12 11c0-4 2.8-6.8 7.6-6.8 0 4-2.8 6.8-7.6 6.8Z" {...BODY} />
      <path d="M7 21.4h10" stroke={INK} strokeWidth="2" />
    </>
  ),
  interest: (
    <>
      <rect x="2.4" y="15.4" width="13" height="4.8" rx="2.4" {...BODY} />
      <rect x="2.4" y="11" width="13" height="4.8" rx="2.4" {...BODY} />
      <rect x="2.4" y="6.6" width="13" height="4.8" rx="2.4" {...BODY} />
      <path d="M5 9h4.4" stroke={HI} strokeWidth="1.6" />
      <path d="M19.4 14.2V4.2M16.4 7.2l3-3 3 3" stroke="currentColor" strokeWidth="2.3" />
    </>
  ),
  invite: (
    <>
      <rect x="2.2" y="5.2" width="19.6" height="14.4" rx="1.8" {...BODY} />
      <path d="M2.8 6.2 12 13l9.2-6.8" stroke={INK} strokeWidth="1.5" />
      <circle cx="12" cy="15.4" r="2.6" fill="#d63829" stroke={INK} strokeWidth="1.2" />
    </>
  ),
  omen: (
    <>
      <path d="M9.2 13.6 2.6 20.2M11.4 17 8 20.4M6.6 11 3 14.6" stroke="currentColor" strokeWidth="2.1" />
      <path d="M15.2 1.8l1.9 4.1 4.5.5-3.4 3.1.9 4.4-3.9-2.3-3.9 2.3.9-4.4-3.4-3.1 4.5-.5Z" {...BODY} />
      <path d="M14.4 6.4l.9-1.8" stroke={HI} strokeWidth="1.5" />
    </>
  ),
  iris: (
    <>
      <path d="M1.4 12s3.9-7 10.6-7 10.6 7 10.6 7-3.9 7-10.6 7S1.4 12 1.4 12Z" {...BODY} />
      <circle cx="12" cy="12" r="4" fill="#fff" stroke={INK} strokeWidth="1.4" />
      <circle cx="12" cy="12" r="2" fill={INK} />
    </>
  ),
  bargain: (
    <>
      <path d="M2.4 12.8V4.2a1.8 1.8 0 0 1 1.8-1.8h8.6l9 9-10.2 10.2Z" {...BODY} />
      <circle cx="7.2" cy="7.2" r="1.8" fill={INK} />
      <path d="M10.4 15.2h6" stroke={INK} strokeWidth="2.3" />
    </>
  ),
  negative: (
    <>
      <rect x="3.2" y="2" width="17.6" height="20" rx="1.8" fill={INK} stroke={INK} strokeWidth="1.2" />
      <path d="M5.8 4.8v1.4M5.8 9v1.4M5.8 13.2v1.4M5.8 17.4v1.4M18.2 4.8v1.4M18.2 9v1.4M18.2 13.2v1.4M18.2 17.4v1.4" stroke="currentColor" strokeWidth="1.9" />
      <rect x="8.4" y="5.2" width="7.2" height="13.6" rx="0.8" fill="currentColor" />
      <circle cx="12" cy="12" r="2.2" fill={INK} />
    </>
  ),
  exclusive: (
    <>
      <path d="M8 15.2 6.2 22l3.2-1.6L12 22l2.6-1.6 3.2 1.6-1.8-6.8Z" fill="#d63829" stroke={INK} strokeWidth="1.3" />
      <circle cx="12" cy="10" r="7.6" {...BODY} />
      <path d="M12 5.2l1.4 3 3.2.4-2.4 2.2.7 3.2L12 12.4l-2.9 1.6.7-3.2-2.4-2.2 3.2-.4Z" fill="#fff" stroke={INK} strokeWidth="1" />
    </>
  ),
  synergy: (
    <>
      <path d="M12 1.2l1.8 4.2L12 7l-1.8-1.6ZM12 22.8l1.8-4.2L12 17l-1.8 1.6ZM1.2 12l4.2-1.8L7 12l-1.6 1.8ZM22.8 12l-4.2-1.8L17 12l1.6 1.8Z" {...BODY} strokeWidth="1.1" />
      <circle cx="12" cy="12" r="6" {...BODY} />
      <path d="M12 8.8 15.2 12 12 15.2 8.8 12Z" fill="#fff" stroke={INK} strokeWidth="1.1" />
    </>
  ),
  resonance: (
    <>
      <circle cx="8.4" cy="12" r="6.2" {...BODY} />
      <circle cx="15.6" cy="12" r="6.2" {...BODY} fillOpacity="0.72" />
      <path d="M12 7.2c1.3 1.3 1.9 2.9 1.9 4.8s-.6 3.5-1.9 4.8c-1.3-1.3-1.9-2.9-1.9-4.8s.6-3.5 1.9-4.8Z" fill="#fff" stroke={INK} strokeWidth="1.1" />
    </>
  ),
};

/** Per-affix silhouette. `id` is a universal affix id, "exclusive" or "resonance". */
export function AffixGlyph({ id, size = 18, className = "" }) {
  const body = AFFIX_GLYPH_PATHS[id] || AFFIX_GLYPH_PATHS.exclusive;
  return (
    <GlyphSvg size={size} className={"gi-affix-glyph" + (className ? " " + className : "")}>
      {body}
    </GlyphSvg>
  );
}

/** Brass book clasp with the Greed Island ring keyhole (locked pages). */
export function BookClaspGlyph({ size = 18, className = "" }) {
  return (
    <GlyphSvg size={size} className={className}>
      <path d="M7.4 10.4V7.2a4.6 4.6 0 0 1 9.2 0v3.2" stroke={INK} strokeWidth="2.6" />
      <path d="M7.4 10.4V7.2a4.6 4.6 0 0 1 9.2 0v3.2" stroke="currentColor" strokeWidth="1.3" />
      <rect x="3.8" y="10" width="16.4" height="11.6" rx="2.6" {...BODY} />
      <circle cx="12" cy="14.6" r="2.1" fill={INK} />
      <path d="M12 16v2.6" stroke={INK} strokeWidth="1.8" />
      <path d="M6.4 12.6h3" stroke={HI} strokeWidth="1.6" />
    </GlyphSvg>
  );
}

/** 试演 — a card on a stage with a play wedge. */
export function RehearseGlyph({ size = 16, className = "" }) {
  return (
    <GlyphSvg size={size} className={className}>
      <rect x="2.6" y="3" width="11.4" height="15.6" rx="1.8" {...BODY} />
      <path d="M5 6.4h4" stroke={HI} strokeWidth="1.6" />
      <path d="M12.2 8.8 21.6 14l-9.4 5.2Z" {...BODY} />
    </GlyphSvg>
  );
}

/** 合上 — book shutting. */
export function CloseBookGlyph({ size = 16, className = "" }) {
  return (
    <GlyphSvg size={size} className={className}>
      <path d="M3.4 4.6c2.8-1.2 5.8-1.2 8.6.8v15c-2.8-2-5.8-2-8.6-.8Z" {...BODY} />
      <path d="M12 5.4c2.8-2 5.8-2 8.6-.8v15c-2.8-1.2-5.8-1.2-8.6.8Z" {...BODY} fillOpacity="0.6" />
      <path d="M5.6 8c1.4-.4 2.8-.4 4.2.2" stroke={HI} strokeWidth="1.5" />
    </GlyphSvg>
  );
}

/** Filter / keyword glyphs for the Book! binder. */
export function KeywordGlyph({ kind = "all", size = 14, className = "" }) {
  const shapes = {
    all: (
      <>
        <rect x="3" y="3" width="8" height="8" rx="1.6" {...BODY} />
        <rect x="13" y="3" width="8" height="8" rx="1.6" {...BODY} fillOpacity="0.6" />
        <rect x="3" y="13" width="8" height="8" rx="1.6" {...BODY} fillOpacity="0.6" />
        <rect x="13" y="13" width="8" height="8" rx="1.6" {...BODY} />
      </>
    ),
    base: (
      <>
        <rect x="3.4" y="15.6" width="17.2" height="5" rx="2.5" {...BODY} />
        <rect x="3.4" y="11" width="17.2" height="5" rx="2.5" {...BODY} />
        <rect x="3.4" y="6.4" width="17.2" height="5" rx="2.5" {...BODY} />
        <path d="M6.6 8.8h5" stroke={HI} strokeWidth="1.6" />
      </>
    ),
    mult: (
      <>
        <path d="M12 1.8c3.6 3.2 6.2 6.6 6.2 10.8a6.2 6.2 0 0 1-12.4 0c0-2.6 1.3-4.4 2.8-6 .2 1.9 1.1 3.1 2.3 3.8-.4-3.2-.2-6 1.1-8.6Z" {...BODY} />
        <path d="M9.8 13.4 14.2 17.8M14.2 13.4 9.8 17.8" stroke={INK} strokeWidth="2" />
      </>
    ),
    page: (
      <>
        <path d="M4.6 2.4h10.2l4.6 4.6v14.6H4.6Z" {...BODY} />
        <path d="M14.8 2.4V7h4.6" stroke={INK} strokeWidth="1.5" />
        <path d="M8 12.2h7.6M8 15.8h7.6" stroke={INK} strokeWidth="1.5" />
      </>
    ),
    chain: (
      <>
        <rect x="1.8" y="8" width="11.2" height="8" rx="4" stroke={INK} strokeWidth="4" />
        <rect x="11" y="8" width="11.2" height="8" rx="4" stroke={INK} strokeWidth="4" />
        <rect x="1.8" y="8" width="11.2" height="8" rx="4" stroke="currentColor" strokeWidth="2" />
        <rect x="11" y="8" width="11.2" height="8" rx="4" stroke="currentColor" strokeWidth="2" />
      </>
    ),
    luck: (
      <>
        <path d="M12 12.4 17.6 21.4" stroke={INK} strokeWidth="2" />
        <circle cx="8.4" cy="8.4" r="4" {...BODY} />
        <circle cx="15.6" cy="8.4" r="4" {...BODY} />
        <circle cx="8.4" cy="15.2" r="4" {...BODY} />
        <circle cx="15.6" cy="15.2" r="4" {...BODY} />
        <circle cx="12" cy="11.8" r="1.6" fill={INK} />
      </>
    ),
  };
  return (
    <GlyphSvg size={size} className={className}>
      {shapes[kind] || shapes.all}
    </GlyphSvg>
  );
}

/* Memory card glyphs live in shared/ui/memory-glyphs.jsx (used by both editions). */
export {
  EditionPairGlyph,
  EraseBlockGlyph,
  FragmentScanGlyph,
  MemoryBlockGlyph,
  MemoryCardArt,
} from "../../shared/ui/memory-glyphs.jsx";

/* Help, notice and install glyphs live in shared/ui/info-glyphs.jsx. */
export {
  ContactSealGlyph,
  HelpSealGlyph,
  HomeScreenGlyph,
  NoticeScrollGlyph,
  RenewSparkGlyph,
} from "../../shared/ui/info-glyphs.jsx";
