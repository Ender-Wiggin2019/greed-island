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
export function MemoryCardArt({ used = [], label = "GREED ISLAND", edition = "Book! 版", className = "" }) {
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
      <text x="60" y="96" textAnchor="middle" fontFamily="var(--serif), serif" fontSize="7" fill="#6b4e2a">{edition}</text>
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
