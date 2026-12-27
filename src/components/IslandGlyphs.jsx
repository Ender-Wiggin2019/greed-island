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

export function SoundGlyph({ muted = false, size = 22 }) {
  return (
    <GlyphSvg size={size}>
      <path d="M2.5 9h4L12 4v16l-5.5-5h-4z" fill="currentColor" fillOpacity=".15" />
      <path d="M6.5 9v6" strokeWidth="1.15" />
      {muted ? <path d="m16 9 5.5 6M21.5 9 16 15" /> : (
        <path d="M15.5 8.5a5 5 0 0 1 0 7M18.4 5.6a9 9 0 0 1 0 12.8" />
      )}
    </GlyphSvg>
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
    armory: (
      <>
        <path d="M12 2.4 19.2 5.2v6.1c0 4.5-3 8.1-7.2 9.9-4.2-1.8-7.2-5.4-7.2-9.9V5.2Z" {...BODY} />
        <path d="M12 6.8v9.4M8.4 11.4h7.2" stroke={INK} strokeWidth="1.9" />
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

/* ---- v4 adventure glyphs ---- */
/* Spell groups, duel intents, battle status, relics, the genie lamp and the
 * flat geometric NPC busts used by SpellDock / BattleStage / EventStage.
 * Engraved line glyphs (stroke currentColor) unless noted; NPC busts use the
 * chunky sticker body (currentColor fill + ink keyline) so they read at 96px. */

const ADV_STAR = (cx, cy, r = 2) =>
  `${cx},${cy - r} ${cx + r * 0.36},${cy - r * 0.36} ${cx + r},${cy} ${cx + r * 0.36},${cy + r * 0.36} ${cx},${cy + r} ${cx - r * 0.36},${cy + r * 0.36} ${cx - r},${cy} ${cx - r * 0.36},${cy - r * 0.36}`;

const SPELL_GROUP_PATHS = {
  /* 窥探 — faceted eye inside a diamond */
  peek: (
    <>
      <polygon points="12,2.4 21.6,12 12,21.6 2.4,12" strokeWidth="1.15" opacity="0.55" />
      <path d="M4.6 12c2-3.3 4.5-5 7.4-5s5.4 1.7 7.4 5c-2 3.3-4.5 5-7.4 5s-5.4-1.7-7.4-5Z" />
      <polygon points="12,9.3 14.7,12 12,14.7 9.3,12" fill="currentColor" stroke="none" />
    </>
  ),
  /* 偷窃 — a card pulled away along a hooked arrow */
  steal: (
    <>
      <rect x="10.4" y="2.8" width="9.2" height="12.4" rx="1.4" transform="rotate(12 15 9)" />
      <polygon points={ADV_STAR(15, 9, 2.2)} fill="currentColor" stroke="none" />
      <path d="M11.2 13.6 4.4 20.4" strokeWidth="1.8" />
      <polyline points="4.2,15.4 4.2,20.6 9.4,20.6" strokeWidth="1.6" />
    </>
  ),
  /* 防御 — faceted heater shield with a wall course */
  guard: (
    <>
      <path d="M12 2.6 19.6 5.4v6.2c0 4.6-3.2 8.2-7.6 9.8-4.4-1.6-7.6-5.2-7.6-9.8V5.4Z" />
      <path d="M4.6 9.4h14.8" strokeWidth="1.15" opacity="0.7" />
      <polygon points="12,11.4 14.3,14 12,16.6 9.7,14" fill="currentColor" fillOpacity="0.3" strokeWidth="1.25" />
    </>
  ),
  /* 开战 — two cards crossed like blades, spark above */
  start: (
    <>
      <rect x="4.6" y="6.4" width="8" height="12.4" rx="1.2" transform="rotate(-16 8.6 12.6)" />
      <rect x="11.4" y="6.4" width="8" height="12.4" rx="1.2" transform="rotate(16 15.4 12.6)" />
      <polygon points={ADV_STAR(12, 3.4, 2.4)} fill="currentColor" stroke="none" />
    </>
  ),
  /* 奇遇 — dashed compass ring with a four-point needle */
  voyage: (
    <>
      <circle cx="12" cy="12" r="8.8" strokeDasharray="2.6 2.2" strokeWidth="1.3" />
      <polygon points="12,4.4 13.6,10.4 19.6,12 13.6,13.6 12,19.6 10.4,13.6 4.4,12 10.4,10.4" fill="currentColor" fillOpacity="0.2" strokeWidth="1.35" />
      <circle cx="12" cy="12" r="1.1" fill="currentColor" stroke="none" />
    </>
  ),
  /* 脱身 — warp portal arc with outward flash arrow */
  escape: (
    <>
      <path d="M5 17.5a7.5 7.5 0 0 1 7-12.5c2.2 0 4.2.9 5.6 2.4" strokeDasharray="2.2 1.8" strokeWidth="1.4" />
      <path d="M6.4 17.6 18.8 5.2" strokeWidth="1.9" />
      <polyline points="13.2,5.2 18.8,5.2 18.8,10.8" strokeWidth="1.7" />
      <polygon points={ADV_STAR(8.4, 15.6, 2.2)} fill="currentColor" stroke="none" />
    </>
  ),
  /* 工具 — a card under an appraiser's loupe */
  tool: (
    <>
      <rect x="3.4" y="3" width="10.6" height="14.2" rx="1.4" />
      <polygon points={ADV_STAR(8.7, 8.6, 2)} fill="currentColor" stroke="none" />
      <circle cx="15.4" cy="14.6" r="4.2" fill="currentColor" fillOpacity="0.12" />
      <path d="M18.4 17.6 21.4 20.6" strokeWidth="2" />
    </>
  ),
};
SPELL_GROUP_PATHS.event = SPELL_GROUP_PATHS.voyage;
SPELL_GROUP_PATHS.battle = SPELL_GROUP_PATHS.start;

/** Spell group crest: peek | steal | guard | start (开战) | voyage (奇遇) | tool. */
export function SpellGroupGlyph({ group = "tool", size = 18, className = "" }) {
  return (
    <GlyphSvg size={size} className={className}>
      {SPELL_GROUP_PATHS[group] || SPELL_GROUP_PATHS.tool}
    </GlyphSvg>
  );
}

const INTENT_PATHS = {
  steal: SPELL_GROUP_PATHS.steal,
  rob: (
    <>
      <rect x="10.4" y="2.8" width="9.2" height="12.4" rx="1.4" transform="rotate(12 15 9)" />
      <rect x="7.6" y="4.4" width="9.2" height="12.4" rx="1.4" transform="rotate(-4 12.2 10.6)" opacity="0.6" />
      <path d="M10 14.2 3.6 20.6" strokeWidth="1.9" />
      <polyline points="3.4,15.6 3.4,20.8 8.6,20.8" strokeWidth="1.6" />
    </>
  ),
  /* 凶弹 — eight-point impact burst */
  break: (
    <>
      <polygon points="12,2.4 13.9,8.1 19.8,6.2 15.9,10.9 21.6,13.2 15.6,14.2 16.6,20.2 12,16.4 7.4,20.2 8.4,14.2 2.4,13.2 8.1,10.9 4.2,6.2 10.1,8.1" strokeWidth="1.45" />
      <polygon points="12,9.6 14.2,12 12,14.4 9.8,12" fill="currentColor" stroke="none" />
    </>
  ),
  wall: SPELL_GROUP_PATHS.guard,
  peek: SPELL_GROUP_PATHS.peek,
  /* 蓄力 — nen orb with four converging barbs */
  charge: (
    <>
      <circle cx="12" cy="12" r="4.4" fill="currentColor" fillOpacity="0.28" />
      <circle cx="12" cy="12" r="8.6" strokeDasharray="1.8 2.4" strokeWidth="1.2" opacity="0.75" />
      <path d="M12 1.6v3.6M12 18.8v3.6M1.6 12h3.6M18.8 12h3.6" strokeWidth="1.6" />
      <polygon points="12,10.2 13.8,12 12,13.8 10.2,12" fill="currentColor" stroke="none" />
    </>
  ),
  /* 调息 — stacked rising chevrons */
  heal: (
    <>
      <polyline points="5.6,13.6 12,7.6 18.4,13.6" />
      <polyline points="5.6,19.4 12,13.4 18.4,19.4" opacity="0.6" />
      <polygon points="12,1.8 13.5,3.9 12,6 10.5,3.9" fill="currentColor" stroke="none" />
    </>
  ),
  /* 左迁 — arrow dropping into a portal ring */
  teleport: (
    <>
      <ellipse cx="12" cy="17.6" rx="8.4" ry="3.2" />
      <ellipse cx="12" cy="17.6" rx="4.6" ry="1.5" strokeWidth="1.1" opacity="0.6" />
      <path d="M12 2.6v11.2" strokeWidth="1.8" />
      <polyline points="8.4,10.4 12,14 15.6,10.4" strokeWidth="1.7" />
    </>
  ),
  /* 开溜 — double chevrons with speed lines */
  leave: (
    <>
      <polyline points="8.6,5.4 15,12 8.6,18.6" strokeWidth="1.8" />
      <polyline points="13.8,5.4 20.2,12 13.8,18.6" strokeWidth="1.8" />
      <path d="M2.4 9h3.6M1.6 12h4.4M2.4 15h3.6" strokeWidth="1.3" opacity="0.75" />
    </>
  ),
  /* 震住 — spiral daze with two sparks */
  stunned: (
    <>
      <path d="M11.4 12.6a1.4 1.4 0 0 1 1.4-1.4 2.8 2.8 0 0 1 2.8 2.8 4.2 4.2 0 0 1-4.2 4.2 5.6 5.6 0 0 1-5.6-5.6 7 7 0 0 1 7-7" />
      <polygon points={ADV_STAR(19, 5.2, 2.4)} fill="currentColor" stroke="none" />
      <polygon points={ADV_STAR(19.6, 17.4, 1.7)} fill="currentColor" stroke="none" />
    </>
  ),
  idle: (
    <>
      <polygon points="5,10 7,12 5,14 3,12" fill="currentColor" stroke="none" />
      <polygon points="12,10 14,12 12,14 10,12" fill="currentColor" stroke="none" />
      <polygon points="19,10 21,12 19,14 17,12" fill="currentColor" stroke="none" />
    </>
  ),
};
INTENT_PATHS.attack = INTENT_PATHS.break;
INTENT_PATHS.guard = INTENT_PATHS.wall;
INTENT_PATHS.flee = INTENT_PATHS.leave;

/** NPC duel intent: steal | rob | break | wall | peek | charge | heal | teleport | leave | stunned | idle. */
export function IntentGlyph({ kind = "idle", size = 18, className = "" }) {
  return (
    <GlyphSvg size={size} className={className}>
      {INTENT_PATHS[kind] || INTENT_PATHS.idle}
    </GlyphSvg>
  );
}

const STATUS_PATHS = {
  /* 念甲防盾 — nested aura hexagons */
  shield: (
    <>
      <polygon points="12,2.4 20.2,7.2 20.2,16.8 12,21.6 3.8,16.8 3.8,7.2" />
      <polygon points="12,6.6 16.6,9.3 16.6,14.7 12,17.4 7.4,14.7 7.4,9.3" strokeWidth="1.15" strokeDasharray="2 1.6" opacity="0.8" />
      <circle cx="12" cy="12" r="1.3" fill="currentColor" stroke="none" />
    </>
  ),
  wall: SPELL_GROUP_PATHS.guard,
  /* 反射 — strike bouncing off a mirror bar */
  reflect: (
    <>
      <path d="M3.6 18.6h16.8" strokeWidth="2.2" />
      <path d="M4 4.6 12 15.4 20 4.6" />
      <polyline points="15.6,4.4 20.2,4.4 20.2,9" />
      <polygon points="12,12.6 13.4,14.6 12,16.6 10.6,14.6" fill="currentColor" stroke="none" />
    </>
  ),
  /* 圣水 — blessed droplet */
  holyWater: (
    <>
      <path d="M12 2.6c3.2 4.2 5.6 7.2 5.6 10.6a5.6 5.6 0 0 1-11.2 0C6.4 9.8 8.8 6.8 12 2.6Z" />
      <path d="M12 10v6.4M9 13.2h6" strokeWidth="1.35" />
    </>
  ),
  /* 暗幕 — drawn curtains on a rod */
  veil: (
    <>
      <path d="M2.8 4h18.4" strokeWidth="1.9" />
      <path d="M4.4 4v15.4c1.8-1.2 3.6-1.2 5.2 0V4" />
      <path d="M19.6 4v15.4c-1.8-1.2-3.6-1.2-5.2 0V4" />
      <polygon points="12,9.8 13.2,11.6 12,13.4 10.8,11.6" fill="currentColor" stroke="none" />
    </>
  ),
  /* 坚牢 — crenellated keep */
  fortress: (
    <>
      <path d="M4.4 21V9.2h2V5.6h2.4v3.6h2V5.6h2.4v3.6h2V5.6h2.4v3.6h2V21Z" />
      <path d="M9.8 21v-4a2.2 2.2 0 0 1 4.4 0v4" strokeWidth="1.3" />
    </>
  ),
};
STATUS_PATHS.holywater = STATUS_PATHS.holyWater;

/** Player battle status pip: shield | wall | reflect | holyWater | veil | fortress. */
export function BattleStatusGlyph({ kind = "shield", size = 16, className = "" }) {
  return (
    <GlyphSvg size={size} className={className}>
      {STATUS_PATHS[kind] || STATUS_PATHS.shield}
    </GlyphSvg>
  );
}

const RELIC_PATHS = {
  /* 金粉袋子 — tied sack shedding glitter */
  gold_dust_bag: (
    <>
      <path d="M8.4 5.8h7.2l-1.5 2.6c3.2 1.4 5.2 4.4 5.2 7.4 0 3-2.4 5-7.3 5s-7.3-2-7.3-5c0-3 2-6 5.2-7.4Z" />
      <path d="M9.6 8.4h4.8" strokeWidth="1.3" />
      <polygon points={ADV_STAR(12, 15, 2.4)} fill="currentColor" stroke="none" />
      <circle cx="18.4" cy="4.2" r="0.9" fill="currentColor" stroke="none" />
      <circle cx="20.6" cy="7.4" r="0.6" fill="currentColor" stroke="none" />
    </>
  ),
  /* 绝兹绝拉悬赏令 — nailed poster with a target */
  bounty: (
    <>
      <path d="M4.6 3.6h14.8v17.6H4.6Z" />
      <circle cx="12" cy="3.6" r="1" fill="currentColor" stroke="none" />
      <circle cx="12" cy="10.8" r="3.4" strokeWidth="1.35" />
      <path d="M12 6v1.6M12 14v1.6M7.2 10.8h1.6M15.2 10.8h1.6" strokeWidth="1.25" />
      <path d="M7.6 18.4h8.8" strokeWidth="1.3" opacity="0.75" />
    </>
  ),
  /* 比司吉修行笔记 — ring-bound notebook with a rising chart */
  bisky_notes: (
    <>
      <rect x="5.4" y="2.8" width="13.8" height="18.4" rx="1.4" />
      <path d="M3.6 6.4h3.4M3.6 10.4h3.4M3.6 14.4h3.4M3.6 18.4h3.4" strokeWidth="1.3" />
      <path d="M10 17v-2.8M13 17v-5.2M16 17v-7.8" strokeWidth="1.8" />
      <polygon points="16,4.6 17.1,6.2 16,7.8 14.9,6.2" fill="currentColor" stroke="none" />
    </>
  ),
  /* 封坛生酒券 — cloth-sealed wine jar */
  sealed_wine: (
    <>
      <path d="M8.2 7h7.6v1.4c2.6 1.2 4 3.6 4 6.4 0 3.6-2.6 6.4-7.8 6.4s-7.8-2.8-7.8-6.4c0-2.8 1.4-5.2 4-6.4Z" />
      <path d="M6.8 7 8.6 3.2h6.8L17.2 7Z" fill="currentColor" fillOpacity="0.22" />
      <path d="M7.6 8.8h8.8" strokeWidth="1.3" />
      <polygon points="12,12.2 14.2,14.8 12,17.4 9.8,14.8" fill="currentColor" fillOpacity="0.3" strokeWidth="1.2" />
    </>
  ),
  /* 生命之音倒计时 — nen bomb with a lit fuse */
  countdown: (
    <>
      <circle cx="10.8" cy="14.2" r="6.6" />
      <path d="M15.4 9.6 17.6 7.4c.8-.8 2-.8 2.6 0" />
      <polygon points={ADV_STAR(20.6, 4.2, 2.6)} fill="currentColor" stroke="none" />
      <path d="M7.4 12.4a3.8 3.8 0 0 1 2.4-2.4" strokeWidth="1.3" opacity="0.75" />
      <path d="M10.8 14.2v-3M10.8 14.2l2 1.6" strokeWidth="1.35" />
    </>
  ),
};

/** Deferred-reward relic crest (ids from spell-engine RELICS). */
export function RelicGlyph({ id, size = 18, className = "" }) {
  return (
    <GlyphSvg size={size} className={className}>
      {RELIC_PATHS[id] || RELIC_PATHS.bounty}
    </GlyphSvg>
  );
}

/** No. 015 Fickle Genie — oil lamp with a curling wish of smoke. */
export function GenieLampGlyph({ size = 18, className = "" }) {
  return (
    <GlyphSvg size={size} className={className}>
      <path d="M8 20.2h8" strokeWidth="1.8" />
      <path d="M10 17.8h4l.6 2.4H9.4Z" strokeWidth="1.3" />
      <path d="M4.8 13.4h12.6c0 2.6-2.6 4.4-6.3 4.4s-6.3-1.8-6.3-4.4Z" fill="currentColor" fillOpacity="0.18" />
      <path d="M17.4 13.4 21.4 10.8" />
      <path d="M4.8 13.8c-1.8-.2-2.8-1.4-2.6-2.8.2-1.2 1.4-1.8 2.8-1.2" strokeWidth="1.35" />
      <path d="M8.4 13.4c0-1.7 1.2-3 2.7-3s2.7 1.3 2.7 3" strokeWidth="1.35" />
      <polygon points="11.1,7.2 12,8.6 11.1,10 10.2,8.6" fill="currentColor" stroke="none" />
      <path d="M21.4 10.8c.7-1.6-.3-2.6-1.3-3.2-1-.6-1.1-2 0-2.8" strokeWidth="1.25" opacity="0.8" />
      <polygon points={ADV_STAR(17.2, 3, 1.8)} fill="currentColor" stroke="none" />
    </GlyphSvg>
  );
}

/** No. 016 Fairy King — winged crown (marks the recommended event choice). */
export function FairyCrownGlyph({ size = 16, className = "" }) {
  return (
    <GlyphSvg size={size} className={className}>
      <path d="M7.4 17.4 6.4 9.4l3.2 2.8L12 7l2.4 5.2 3.2-2.8-1 8Z" fill="currentColor" fillOpacity="0.24" />
      <path d="M7.4 19.4h9.2" strokeWidth="1.7" />
      <path d="M6.4 11.2C4 10.6 2.4 8.8 2 6.2c2 .3 3.6 1.3 4.6 3" strokeWidth="1.25" />
      <path d="M17.6 11.2c2.4-.6 4-2.4 4.4-5-2 .3-3.6 1.3-4.6 3" strokeWidth="1.25" />
      <polygon points={ADV_STAR(12, 3.4, 1.8)} fill="currentColor" stroke="none" />
    </GlyphSvg>
  );
}

/** Pack voucher with a perforated stub. */
export function AdvTicketGlyph({ size = 16, className = "" }) {
  return (
    <GlyphSvg size={size} className={className}>
      <path d="M2.8 6.6h18.4v3.4a2 2 0 0 0 0 4v3.4H2.8V14a2 2 0 0 0 0-4Z" />
      <path d="M8.6 7.4v9.2" strokeWidth="1.2" strokeDasharray="1.4 1.6" />
      <polygon points={ADV_STAR(14.6, 12, 2.6)} fill="currentColor" stroke="none" />
    </GlyphSvg>
  );
}

/** Event clue — folded map fragment with a marked spot. */
export function AdvClueGlyph({ size = 16, className = "" }) {
  return (
    <GlyphSvg size={size} className={className}>
      <path d="M3 5.6 8.4 3.6l7.2 2.4 5.4-2v14.4l-5.4 2-7.2-2.4L3 20Z" />
      <path d="M8.4 3.6v14.4M15.6 6v14.4" strokeWidth="1.1" opacity="0.6" />
      <path d="M10.6 9.6l3 3M13.6 9.6l-3 3" strokeWidth="1.7" />
    </GlyphSvg>
  );
}

/** Face-down card (unknown / random card reward). */
export function AdvCardBackGlyph({ size = 16, className = "" }) {
  return (
    <GlyphSvg size={size} className={className}>
      <rect x="5" y="2.6" width="14" height="18.8" rx="1.8" />
      <rect x="7.4" y="5" width="9.2" height="14" rx="1" strokeWidth="1.1" opacity="0.6" />
      <polygon points={ADV_STAR(12, 12, 3.2)} fill="currentColor" stroke="none" />
    </GlyphSvg>
  );
}

/** Duel loot sack with the island four-point seal. */
export function AdvLootBagGlyph({ size = 18, className = "" }) {
  return (
    <GlyphSvg size={size} className={className}>
      <path d="M9 5.4 7.2 2.8h9.6L15 5.4c3.6 1.6 5.6 4.8 5.6 8.2 0 4.2-3.4 7.2-8.6 7.2s-8.6-3-8.6-7.2c0-3.4 2-6.6 5.6-8.2Z" />
      <path d="M8.6 5.6h6.8" strokeWidth="1.4" />
      <polygon points="12,9.4 13.4,12.8 16.8,14.2 13.4,15.6 12,19 10.6,15.6 7.2,14.2 10.6,12.8" fill="currentColor" fillOpacity="0.85" stroke="none" />
    </GlyphSvg>
  );
}

/* ---- v4 pack ladder glyphs ---- */

/* Faceted shackle (chamfered crown) and chamfered octagon body shared by the
 * two padlocks below, so the sealed and the broken lock read as one object. */
const PADLOCK_BODY = "M6 10.2h12l1.6 1.6v7.4L18 20.8H6l-1.6-1.6v-7.4Z";
const PADLOCK_SHACKLE = "M7.6 10.2V7.2l1.8-3.1h5.2l1.8 3.1v3";

/** Brass padlock sealing a locked pack slot: faceted shackle, chamfered body,
 *  engraved band and the Greed Island diamond keyhole. `solid` fills the body
 *  in currentColor with an ink keyline (rail tiles / popover seal). */
export function BrassPadlockGlyph({ size = 18, className = "", solid = false }) {
  if (solid) {
    return (
      <GlyphSvg size={size} className={"gi-padlock-glyph" + (className ? " " + className : "")}>
        <path d={PADLOCK_SHACKLE} stroke={INK} strokeWidth="3.1" />
        <path d={PADLOCK_SHACKLE} stroke="currentColor" strokeWidth="1.5" />
        <path d={PADLOCK_BODY} {...BODY} />
        <path d="M6.6 12.7h10.8" stroke={INK} strokeWidth="1.1" strokeOpacity="0.45" />
        <polygon points="12,13.7 13.5,15.3 12,16.9 10.5,15.3" fill={INK} stroke="none" />
        <path d="M12 16.6v2" stroke={INK} strokeWidth="1.6" />
        <path d="M6.4 14.4v3.4" stroke={HI} strokeWidth="1.3" />
      </GlyphSvg>
    );
  }
  return (
    <GlyphSvg size={size} className={"gi-padlock-glyph" + (className ? " " + className : "")}>
      <path d={PADLOCK_SHACKLE} strokeWidth="1.75" />
      <path d={PADLOCK_BODY} fill="currentColor" fillOpacity="0.16" strokeWidth="1.6" />
      <path d="M6.6 12.7h10.8" strokeWidth="1.1" opacity="0.62" />
      <polygon points="12,13.7 13.5,15.3 12,16.9 10.5,15.3" fill="currentColor" stroke="none" />
      <line x1="12" y1="16.6" x2="12" y2="18.6" strokeWidth="1.5" />
    </GlyphSvg>
  );
}

/** Sprung brass padlock: shackle unlatched, a crack through the body and two
 *  flying shards (unlock ceremony / "unlocked" stamps). */
export function BrokenPadlockGlyph({ size = 18, className = "" }) {
  return (
    <GlyphSvg size={size} className={"gi-padlock-glyph is-broken" + (className ? " " + className : "")}>
      <path d="M16.4 10.2V5.4l-1.8-3.1H9.4L7.6 5.4v2.4" strokeWidth="1.75" />
      <path d={PADLOCK_BODY} fill="currentColor" fillOpacity="0.16" strokeWidth="1.6" />
      <polyline points="12.6,10.2 11.1,13 13,14.7 11.6,17.4 12.4,20.8" strokeWidth="1.25" />
      <polygon points="3.1,6.6 5,5.9 4.5,7.9" fill="currentColor" stroke="none" />
      <polygon points="2.2,9.6 3.6,9.2 3.4,10.6" fill="currentColor" stroke="none" />
    </GlyphSvg>
  );
}

/* ---- v4 vault glyphs ---- */

/** 四次元腹袋 (charges vault) — faceted half-moon pocket, a coin facet peeking out. */
export function VaultPouchGlyph({ size = 18, className = "" }) {
  return (
    <GlyphSvg size={size} className={className}>
      <polygon points="12,2.6 14.6,5.4 12,8.2 9.4,5.4" fill="currentColor" fillOpacity="0.28" strokeWidth="1.25" />
      <path d="M3.6 9.6h16.8l-1.7 7.3a4.4 4.4 0 0 1-4.3 3.4H9.6a4.4 4.4 0 0 1-4.3-3.4Z" fill="currentColor" fillOpacity="0.16" strokeWidth="1.6" />
      <path d="M3.6 9.6c3-1.7 13.8-1.7 16.8 0" strokeWidth="1.6" />
      <path d="M7.6 13.2c2.6 1.4 6.2 1.4 8.8 0" strokeWidth="1.15" opacity="0.72" />
      <path d="M12 14.4v3.2" strokeWidth="1.15" opacity="0.72" />
    </GlyphSvg>
  );
}

/** 等差养鱼池 (pond vault) — cut-facet fish over a ripple line. */
export function VaultFishGlyph({ size = 18, className = "" }) {
  return (
    <GlyphSvg size={size} className={className}>
      <path d="M3.2 11.2 7.8 6.8h6.4l4.4 4.4-4.4 4.4H7.8Z" fill="currentColor" fillOpacity="0.18" strokeWidth="1.6" />
      <path d="M18.6 11.2 21.6 8v6.4Z" fill="currentColor" fillOpacity="0.28" strokeWidth="1.4" />
      <path d="M10.2 6.8 9 11.2l1.2 4.4" strokeWidth="1.15" opacity="0.72" />
      <polygon points="6.4,10 7.4,11 6.4,12 5.4,11" fill="currentColor" stroke="none" />
      <path d="M3.4 19.6c1.5-.9 3-.9 4.5 0s3 .9 4.5 0 3-.9 4.5 0 2.6.9 3.8.2" strokeWidth="1.25" />
    </GlyphSvg>
  );
}

/** 陈酿酒坛 (wine vault) — stoppered jar with day notches up its flank. */
export function VaultJarGlyph({ size = 18, className = "" }) {
  return (
    <GlyphSvg size={size} className={className}>
      <path d="M9 2.6h6l-.6 2.2H9.6Z" fill="currentColor" fillOpacity="0.32" strokeWidth="1.3" />
      <path d="M9.6 4.8v1.8L6.2 9.8v9.2a2.4 2.4 0 0 0 2.4 2.4h6.8a2.4 2.4 0 0 0 2.4-2.4V9.8l-3.4-3.2V4.8" fill="currentColor" fillOpacity="0.14" strokeWidth="1.6" />
      <path d="M8.6 14.4h6.8v4.2a1 1 0 0 1-1 1H9.6a1 1 0 0 1-1-1Z" fill="currentColor" fillOpacity="0.4" stroke="none" />
      <path d="M6.2 12.2h2M6.2 15.2h2M6.2 18.2h2" strokeWidth="1.15" />
      <path d="M14.2 9.4l1.2 1.2" strokeWidth="1.15" opacity="0.72" />
    </GlyphSvg>
  );
}

/** 四季果树 (tree vault) — faceted golden fruit with stem and leaf. */
export function VaultFruitGlyph({ size = 18, className = "" }) {
  return (
    <GlyphSvg size={size} className={className}>
      <path d="M12 8c-3.6-1.7-7.4.4-7.4 4.9 0 4 2.9 8.5 5.5 8.5.9 0 1.3-.5 1.9-.5s1 .5 1.9.5c2.6 0 5.5-4.5 5.5-8.5 0-4.5-3.8-6.6-7.4-4.9Z" fill="currentColor" fillOpacity="0.18" strokeWidth="1.6" />
      <path d="M12 8V3.4" strokeWidth="1.5" />
      <path d="M12 5.6c1.2-2 3.4-2.7 5.4-2-.7 2-2.9 2.8-5.4 2Z" fill="currentColor" fillOpacity="0.32" strokeWidth="1.2" />
      <path d="M7.8 11.6c.4-1.1 1.3-1.8 2.4-2" strokeWidth="1.15" opacity="0.72" />
      <polygon points="12,12.6 13.4,14.2 12,15.8 10.6,14.2" fill="currentColor" stroke="none" opacity="0.85" />
    </GlyphSvg>
  );
}

/** 吞金银盆 / 贪婪国库 (pile vaults) — footed silver basin heaped with a coin facet. */
export function VaultBasinGlyph({ size = 18, className = "" }) {
  return (
    <GlyphSvg size={size} className={className}>
      <polygon points="12,2.8 14.2,5.6 12,8.4 9.8,5.6" fill="currentColor" fillOpacity="0.3" strokeWidth="1.25" />
      <path d="M7 10.2c1.4-1.5 8.6-1.5 10 0" strokeWidth="1.25" opacity="0.72" />
      <path d="M2.8 10.4h18.4l-2 6.3a3.4 3.4 0 0 1-3.2 2.4H8a3.4 3.4 0 0 1-3.2-2.4Z" fill="currentColor" fillOpacity="0.16" strokeWidth="1.6" />
      <path d="M9.2 19.1 8.4 21.2h7.2l-.8-2.1" strokeWidth="1.5" />
      <path d="M6.4 13.2h11.2" strokeWidth="1.15" opacity="0.72" />
    </GlyphSvg>
  );
}

/** One glyph per vault kind (charges | pond | wine | tree | pile). */
export function VaultGlyph({ kind = "charges", size = 18, className = "" }) {
  if (kind === "pond") return <VaultFishGlyph size={size} className={className} />;
  if (kind === "wine") return <VaultJarGlyph size={size} className={className} />;
  if (kind === "tree") return <VaultFruitGlyph size={size} className={className} />;
  if (kind === "pile") return <VaultBasinGlyph size={size} className={className} />;
  return <VaultPouchGlyph size={size} className={className} />;
}

/** 晶脆碎裂 — a branching crack with two flying shards (harvest shatter burst). */
export function CrackBurstGlyph({ size = 18, className = "" }) {
  return (
    <GlyphSvg size={size} className={className}>
      <polyline points="12,2.4 10.8,7.6 13.8,10 11.2,14.4 13.8,17.6 12.6,21.6" strokeWidth="1.6" />
      <path d="M10.8 7.6 6.2 6.2M13.8 10l4.8-1.8M11.2 14.4l-5 1.6M13.8 17.6l4.2 1.6" strokeWidth="1.15" />
      <polygon points="3.2,9.6 5.2,9.8 4,11.4" fill="currentColor" stroke="none" />
      <polygon points="19.8,13.2 21.4,12.6 21,14.4" fill="currentColor" stroke="none" />
    </GlyphSvg>
  );
}

/* ---- v4 affix glyphs ---- */
/* The 12 universal affixes of rules v4 (expand … keen), the 014 shears, the
 * growth sprout and the egg (hatched or whole). Engraved line glyphs: stroke
 * currentColor, faceted bodies at low fill so the rank colour drives them.
 * Old affix ids keep their original glyphs via AffixGlyph. */

const AX_STAR = (cx, cy, r = 2) =>
  `${cx},${cy - r} ${cx + r * 0.34},${cy - r * 0.34} ${cx + r},${cy} ${cx + r * 0.34},${cy + r * 0.34} ${cx},${cy + r} ${cx - r * 0.34},${cy + r * 0.34} ${cx - r},${cy} ${cx - r * 0.34},${cy - r * 0.34}`;

const V4_AFFIX_PATHS = {
  /* 扩容 — a dog-eared page inside a dashed, larger page frame */
  expand: (
    <>
      <rect x="2.6" y="2.6" width="18.8" height="18.8" rx="2" strokeDasharray="2.4 2.2" strokeWidth="1.2" opacity="0.75" />
      <path d="M6.2 6.2h7.4l3.8 3.8v7.8H6.2Z" fill="currentColor" fillOpacity="0.22" />
      <path d="M13.6 6.2V10h3.8" strokeWidth="1.15" />
      <path d="M9 13.8h5M11.5 11.3v5" strokeWidth="1.6" />
    </>
  ),
  /* 铸金 — a cast ingot with a cut top face and a spark */
  gilt: (
    <>
      <path d="M2.8 19 6.4 10h11.2l3.6 9Z" fill="currentColor" fillOpacity="0.26" />
      <path d="M6.4 10 8.6 13.4h6.8l2.2-3.4" strokeWidth="1.15" />
      <path d="M8.6 13.4 7.4 19M15.4 13.4l1.2 5.6" strokeWidth="1.1" opacity="0.65" />
      <polygon points={AX_STAR(12, 4.6, 2.8)} fill="currentColor" stroke="none" />
    </>
  ),
  /* 棱光 — a prism splitting one beam into three */
  radiance: (
    <>
      <path d="M1.6 13.2 6.2 12" strokeWidth="1.7" />
      <path d="M10 3.4 17 18.6H3Z" fill="currentColor" fillOpacity="0.24" />
      <path d="M10 3.4v15.2" strokeWidth="1.05" opacity="0.55" />
      <path d="M14.4 10.2 21.6 7.2M15.4 12.8h6.4M16.2 15.4l5.4 3" strokeWidth="1.5" />
    </>
  ),
  /* 晶脆 — a long crystal with a running crack and two chips */
  crystal: (
    <>
      <polygon points="11,2.2 16.6,7 16.6,15.8 11,21.8 5.4,15.8 5.4,7" fill="currentColor" fillOpacity="0.2" />
      <path d="M5.4 7 11 9.4 16.6 7M11 9.4v12.4" strokeWidth="1.05" opacity="0.5" />
      <polyline points="13.4,5.2 10.2,10.4 13,12.8 10.4,17.2" strokeWidth="1.4" />
      <polygon points="19.4,4 21.6,5.2 19.8,6.8" fill="currentColor" stroke="none" />
      <polygon points="19.4,9.8 21.2,10.4 19.8,11.8" fill="currentColor" stroke="none" />
    </>
  ),
  /* 重鸣 — a temple bell ringing twice */
  resound: (
    <>
      <path d="M10 2.8v1.6" strokeWidth="1.5" />
      <path d="M3.6 17.2c1.2-1 1.6-2.6 1.6-4.8V10a4.8 4.8 0 0 1 9.6 0v2.4c0 2.2.4 3.8 1.6 4.8Z" fill="currentColor" fillOpacity="0.24" />
      <path d="M7.2 9.6c.3-1.4 1.3-2.4 2.8-2.6" strokeWidth="1.1" opacity="0.65" />
      <polygon points="10,18.4 11.4,19.8 10,21.2 8.6,19.8" fill="currentColor" stroke="none" />
      <path d="M18.6 8.6a5 5 0 0 1 0 6.8" strokeWidth="1.45" />
      <path d="M20.8 6.4a8.2 8.2 0 0 1 0 11.2" strokeWidth="1.2" opacity="0.6" />
    </>
  ),
  /* 叠张 — one more card fanned out of the stack */
  extra_draw: (
    <>
      <rect x="3.2" y="5.8" width="9.4" height="13.4" rx="1.4" transform="rotate(-12 7.9 12.5)" opacity="0.55" />
      <rect x="8.4" y="3.6" width="9.4" height="13.4" rx="1.4" fill="currentColor" fillOpacity="0.22" />
      <path d="M13.1 7.6v5.4M10.4 10.3h5.4" strokeWidth="1.6" />
      <polygon points="19.4,15.6 21.6,17.8 19.4,20 17.2,17.8" fill="currentColor" stroke="none" />
    </>
  ),
  /* 连封 — a pack voucher with a twin peeking behind it */
  encore: (
    <>
      <path d="M5.6 4.4h15v2.6" strokeWidth="1.2" opacity="0.6" />
      <path d="M3.4 7.4h17.2v3.1a1.9 1.9 0 0 0 0 3.8v3.1H3.4v-3.1a1.9 1.9 0 0 0 0-3.8Z" fill="currentColor" fillOpacity="0.22" />
      <path d="M15 8v8.8" strokeWidth="1.15" strokeDasharray="1.4 1.6" />
      <polygon points="9,10.2 10.9,12.4 9,14.6 7.1,12.4" fill="currentColor" stroke="none" />
    </>
  ),
  /* 彩印 — a card washed with foil stripes and a four-point gleam */
  foil: (
    <>
      <rect x="3.6" y="2.8" width="13" height="18.4" rx="1.8" fill="currentColor" fillOpacity="0.16" />
      <path d="M3.8 12.2 12.4 3M3.8 17.6 16.4 4.2M7.6 21 16.4 11.4" strokeWidth="1.15" opacity="0.75" />
      <polygon points={AX_STAR(18.8, 17.2, 3.4)} fill="currentColor" stroke="none" />
    </>
  ),
  /* 历练 — stacked rank chevrons under a star */
  quest: (
    <>
      <polyline points="4.6,21 12,15.4 19.4,21" strokeWidth="1.8" />
      <polyline points="4.6,15.8 12,10.2 19.4,15.8" strokeWidth="1.8" opacity="0.8" />
      <path d="M7.4 10.6 12 7.2l4.6 3.4" strokeWidth="1.4" opacity="0.6" />
      <polygon points={AX_STAR(12, 3.6, 2.6)} fill="currentColor" stroke="none" />
    </>
  ),
  /* 破甲 — a heater shield split by a strike */
  breaker: (
    <>
      <path d="M11 3.4 18 6v5.6c0 4.2-2.8 7.4-7 9-4.2-1.6-7-4.8-7-9V6Z" fill="currentColor" fillOpacity="0.18" />
      <polyline points="12.6,3.6 10,8.6 13,11.6 9.8,15.6 11,20.4" strokeWidth="1.5" />
      <path d="M21.6 2.4 17.6 6.4" strokeWidth="1.9" />
      <polygon points="20.2,9.4 22,10.2 20.4,11.6" fill="currentColor" stroke="none" />
    </>
  ),
  /* 念甲 — a faceted shield inside a dashed nen aura */
  ward: (
    <>
      <path d="M12 4.6 18 6.8v4.8c0 3.6-2.4 6.4-6 7.8-3.6-1.4-6-4.2-6-7.8V6.8Z" fill="currentColor" fillOpacity="0.24" />
      <path d="M12 4.6v14.8M6 9.4h12" strokeWidth="1.05" opacity="0.55" />
      <path d="M3.2 8.4c-.8 4.8 1.4 9.6 5.6 12.4M20.8 8.4c.8 4.8-1.4 9.6-5.6 12.4" strokeWidth="1.25" strokeDasharray="2 2" opacity="0.8" />
      <polygon points="12,0.8 13.2,2.2 12,3.6 10.8,2.2" fill="currentColor" stroke="none" />
    </>
  ),
  /* 敏锐 — a hunter's eye with a slit pupil and three glints */
  keen: (
    <>
      <path d="M2.4 13c2.4-4 5.6-6 9.6-6s7.2 2 9.6 6c-2.4 4-5.6 6-9.6 6s-7.2-2-9.6-6Z" fill="currentColor" fillOpacity="0.18" />
      <path d="M12 9c1.2 1.2 1.6 2.6 1.6 4s-.4 2.8-1.6 4c-1.2-1.2-1.6-2.6-1.6-4s.4-2.8 1.6-4Z" fill="currentColor" stroke="none" />
      <path d="M12 2v2.6M5.4 3.8l1.4 2M18.6 3.8l-1.4 2" strokeWidth="1.4" />
    </>
  ),
  // v6 Scarce A/S/SS Sub-Affix bespoke glyphs (expand already defined above)
  amplify: (
    <>
      <polygon points="12,3.2 18.6,10.6 14.8,10.6 14.8,15.6 9.2,15.6 9.2,10.6 5.4,10.6" fill="currentColor" fillOpacity="0.22" />
      <polyline points="7,18.2 12,14.2 17,18.2" strokeWidth="1.7" />
      <line x1="7.5" y1="20.6" x2="16.5" y2="20.6" strokeWidth="1.6" />
    </>
  ),
  haste: (
    <>
      <polygon points="13.6,2.8 5.2,13.4 11.4,13.4 9.8,21.2 18.8,10.2 12.6,10.2" fill="currentColor" fillOpacity="0.24" />
      <path d="M3.2 8.2h4M2.4 11.4h3" strokeWidth="1.4" />
    </>
  ),
  capacity: (
    <>
      <rect x="4.2" y="13.2" width="15.6" height="6.8" rx="1.6" fill="currentColor" fillOpacity="0.22" />
      <rect x="6.4" y="8" width="11.2" height="5.2" rx="1.4" fill="currentColor" fillOpacity="0.14" />
      <path d="M12 3.2v3.6M10.2 5h3.6" strokeWidth="1.7" />
    </>
  ),
  insight: (
    <>
      <path d="M3.4 18.4V6.8c2.8-1.4 5.8-1.4 8.6.4 2.8-1.8 5.8-1.8 8.6-.4v11.6c-2.8-1.3-5.8-1.3-8.6.4-2.8-1.7-5.8-1.7-8.6-.4Z" fill="currentColor" fillOpacity="0.18" />
      <line x1="12" y1="7.2" x2="12" y2="18.8" strokeWidth="1.4" />
      <polygon points={AX_STAR(12, 3.8, 2.4)} fill="currentColor" stroke="none" />
    </>
  ),
  wander: (
    <>
      <circle cx="12" cy="12" r="8.2" fill="currentColor" fillOpacity="0.16" />
      <polygon points="12,5.6 14.3,12 12,18.4 9.7,12" fill="currentColor" fillOpacity="0.34" />
      <polygon points="12,5.6 13.5,12 12,12 10.5,12" fill="currentColor" stroke="none" />
      <circle cx="19" cy="5.2" r="1.3" fill="currentColor" stroke="none" />
    </>
  ),
  fortune: (
    <>
      <polygon points={AX_STAR(10.6, 12.2, 7.6)} fill="currentColor" fillOpacity="0.24" />
      <polygon points={AX_STAR(17.8, 6.2, 3.1)} fill="currentColor" stroke="none" />
      <circle cx="17.8" cy="17.6" r="1.4" fill="currentColor" stroke="none" />
    </>
  ),
};

/** Glyph for any affix id: the 12 v4 universal affixes, else the legacy AffixGlyph ("exclusive", old ids). */
export function AffixGlyphV4({ id, size = 18, className = "" }) {
  const body = V4_AFFIX_PATHS[id];
  if (!body) return <AffixGlyph id={id} size={size} className={className} />;
  return (
    <GlyphSvg size={size} className={"gi-affix-glyph is-v4" + (className ? " " + className : "")}>
      {body}
    </GlyphSvg>
  );
}

/** 014 断缘之剪 — open shears with faceted blades and a diamond pivot. */
export function SeverShearsGlyph({ size = 18, className = "" }) {
  return (
    <GlyphSvg size={size} className={className}>
      <circle cx="6.4" cy="17.8" r="3" />
      <circle cx="17.6" cy="17.8" r="3" />
      <path d="M8.2 15.6 17.4 2.6 14.6 10Z" fill="currentColor" fillOpacity="0.24" strokeWidth="1.4" />
      <path d="M15.8 15.6 6.6 2.6 9.4 10Z" fill="currentColor" fillOpacity="0.24" strokeWidth="1.4" />
      <polygon points="12,10.4 13.3,11.8 12,13.2 10.7,11.8" fill="currentColor" stroke="none" />
    </GlyphSvg>
  );
}

/** 成长 — a sprout rising from a seed line (growth filter / level ladder). */
export function GrowthSproutGlyph({ size = 18, className = "" }) {
  return (
    <GlyphSvg size={size} className={className}>
      <path d="M12 20.6v-8.4" strokeWidth="1.7" />
      <path d="M12 13.4c0-3.8-2.6-6.2-7.2-6.2 0 3.8 2.6 6.2 7.2 6.2Z" fill="currentColor" fillOpacity="0.24" />
      <path d="M12 11c0-3.6 2.4-6.4 6.8-6.4 0 3.6-2.4 6.4-6.8 6.4Z" fill="currentColor" fillOpacity="0.24" />
      <path d="M6.8 20.6h10.4" strokeWidth="1.6" />
      <polygon points={AX_STAR(19.6, 15.4, 2)} fill="currentColor" stroke="none" />
    </GlyphSvg>
  );
}

/** 大师之蛋 (037–045): a whole speckled egg, or `hatched` — cracked open with the cap lifted. */
export function MasterEggGlyph({ size = 18, className = "", hatched = false }) {
  if (hatched) {
    return (
      <GlyphSvg size={size} className={className}>
        <path d="M5.2 13.6l2.2-1.7 2 1.9 2.6-2.1 2.6 2.1 2-1.9 2.2 1.7c0 4.2-3 7.8-6.8 7.8s-6.8-3.6-6.8-7.8Z" fill="currentColor" fillOpacity="0.24" />
        <path d="M6.6 8.4c1-3 3-5 5.4-5s4.4 2 5.4 5l-1.8 1.3-2-1.6-2.4 1.8-2.4-1.8-2 1.6Z" transform="rotate(-16 12 6) translate(-1.6 -2.2)" fill="currentColor" fillOpacity="0.16" />
        <polygon points={AX_STAR(12, 10.6, 2.4)} fill="currentColor" stroke="none" />
        <path d="M3 10.2 1.6 9.4M21 10.2l1.4-.8" strokeWidth="1.3" />
      </GlyphSvg>
    );
  }
  return (
    <GlyphSvg size={size} className={className}>
      <path d="M12 2.6c3.8 0 6.8 5.4 6.8 10.2 0 4.8-3 8.6-6.8 8.6s-6.8-3.8-6.8-8.6C5.2 8 8.2 2.6 12 2.6Z" fill="currentColor" fillOpacity="0.2" />
      <polygon points="12,10.2 13.7,12.4 12,14.6 10.3,12.4" fill="currentColor" stroke="none" />
      <path d="M8.2 8.2l.8.8M15.6 16.4l.8.8M8.8 16.8l.6-.6" strokeWidth="1.4" />
    </GlyphSvg>
  );
}

/** Island Journey Gauge compass crest */
export function JourneyCompassGlyph({ size = 18, className = "" }) {
  return (
    <GlyphSvg size={size} className={className}>
      <circle cx="12" cy="12" r="8.6" fill="currentColor" fillOpacity="0.14" strokeWidth="1.55" />
      <polygon points="12,5.2 14.4,12 12,18.8 9.6,12" fill="currentColor" fillOpacity="0.34" strokeWidth="1.2" />
      <polygon points="12,5.2 13.4,12 12,12 10.6,12" fill="currentColor" stroke="none" />
      <path d="M12 1.6v1.8M12 20.6v1.8M1.6 12h1.8M20.6 12h1.8" strokeWidth="1.3" />
    </GlyphSvg>
  );
}

/** Bespoke vector glyphs for all 38 v5 desktop widgets & Buff chips */
const WIDGET_GLYPH_PATHS = {
  mermaid: (
    <>
      <path d="M4 15.5c2.4-1.8 4.6-1.8 7 0 2.4 1.8 4.6 1.8 7 0" strokeWidth="1.6" />
      <path d="M5 19c2-1.4 4-1.4 6 0s4 1.4 6 0" strokeWidth="1.35" opacity="0.72" />
      <path d="M12 4.2c2.2 2.4 4.4 4.8 4.4 7.4a4.4 4.4 0 1 1-8.8 0c0-2.6 2.2-5 4.4-7.4Z" fill="currentColor" fillOpacity="0.24" />
    </>
  ),
  dragon: (
    <>
      <path d="M3.4 14.4C5.4 8.2 9.4 4.8 14.8 4.4l-1.6 4.2 5.4-1.4c-1 4.8-3.8 8.4-8.4 10.2l2.4 2.6-9.2-1.2 2-2.6Z" fill="currentColor" fillOpacity="0.22" />
      <polygon points={AX_STAR(17.8, 5.4, 2.2)} fill="currentColor" stroke="none" />
    </>
  ),
  dino: (
    <>
      <path d="M5 18.6v-5.2c0-4.4 3.4-8.2 8.2-8.2h4.2l2 3.2-2.6 1.6h-2.8v8.6H5Z" fill="currentColor" fillOpacity="0.22" />
      <path d="M7.6 6.2 9.2 3.8l1.6 2.2M11.6 5.2l1.6-2 1.4 2" strokeWidth="1.4" />
    </>
  ),
  chameleon: (
    <>
      <circle cx="12" cy="12" r="7.8" fill="currentColor" fillOpacity="0.16" />
      <circle cx="12" cy="12" r="3.6" fill="currentColor" fillOpacity="0.34" />
      <path d="M18.4 7.4a7.8 7.8 0 0 1 1.6 4.6M4 12a7.8 7.8 0 0 1 1.6-4.6" strokeWidth="1.4" strokeDasharray="2 2" />
    </>
  ),
  silver_bowl: (
    <>
      <path d="M3.8 11.4h16.4c-.6 5-3.8 8.4-8.2 8.4s-7.6-3.4-8.2-8.4Z" fill="currentColor" fillOpacity="0.22" />
      <polygon points="12,4.4 15.8,8.6 12,10.2 8.2,8.6" fill="currentColor" fillOpacity="0.4" />
      <path d="M7.6 20.4h8.8" strokeWidth="1.6" />
    </>
  ),
  snake: (
    <>
      <path d="M6.4 18.4c0-2.6 2.4-3.6 5.6-3.6s5.6-1 5.6-3.6-2.4-3.6-5.6-3.6-4.8-1-4.8-2.8c0-1.6 1.6-2.4 3.8-2.4" strokeWidth="1.75" />
      <circle cx="11.6" cy="2.6" r="1.4" fill="currentColor" stroke="none" />
      <polygon points={AX_STAR(17.6, 17.6, 2.2)} fill="currentColor" stroke="none" />
    </>
  ),
  bell: (
    <>
      <path d="M12 4a5.4 5.4 0 0 1 5.4 5.4v4.2l1.8 2.4H4.8l1.8-2.4V9.4A5.4 5.4 0 0 1 12 4Z" fill="currentColor" fillOpacity="0.22" />
      <path d="M9.6 18.2a2.4 2.4 0 0 0 4.8 0" strokeWidth="1.6" />
      <path d="M12 2.2v1.8" strokeWidth="1.6" />
    </>
  ),
  butterfly: (
    <>
      <path d="M12 12C9 6.6 4.4 5.2 3.2 8.2c-1 2.4 1.4 5.4 5.2 5.4-3.2 1-4.4 3.4-2.8 5.2 1.8 2 5.2.2 6.4-3.6 1.2 3.8 4.6 5.6 6.4 3.6 1.6-1.8.4-4.2-2.8-5.2 3.8 0 6.2-3 5.2-5.4C19.6 5.2 15 6.6 12 12Z" fill="currentColor" fillOpacity="0.24" />
      <path d="M12 7.2v10.6" strokeWidth="1.5" />
    </>
  ),
  bubble: (
    <>
      <circle cx="9.4" cy="13.4" r="5.6" fill="currentColor" fillOpacity="0.22" />
      <circle cx="16.8" cy="8.2" r="3.4" fill="currentColor" fillOpacity="0.16" />
      <path d="M7.2 11.4a2.8 2.8 0 0 1 2.4-1.8" strokeWidth="1.4" />
    </>
  ),
  ticket: (
    <>
      <path d="M3.2 7.4h17.6v3.2a2 2 0 0 0 0 2.8v3.2H3.2v-3.2a2 2 0 0 0 0-2.8V7.4Z" fill="currentColor" fillOpacity="0.22" />
      <path d="M10.2 7.6v8.8" strokeWidth="1.25" strokeDasharray="2 2" />
      <polygon points={AX_STAR(15.4, 12, 2.2)} fill="currentColor" stroke="none" />
    </>
  ),
  spring: (
    <>
      <ellipse cx="12" cy="16.4" rx="8.4" ry="3.8" fill="currentColor" fillOpacity="0.22" />
      <path d="M8.4 10.6c-.8-1.4-.8-3 0-4.4M12 9.4c-.8-1.4-.8-3 0-4.4M15.6 10.6c-.8-1.4-.8-3 0-4.4" strokeWidth="1.5" />
    </>
  ),
  shears: (
    <>
      <circle cx="6.8" cy="17.6" r="2.8" />
      <circle cx="17.2" cy="17.6" r="2.8" />
      <path d="M8.4 15.4 16.8 3.2M15.6 15.4 7.2 3.2" strokeWidth="1.7" />
    </>
  ),
  stamp: (
    <>
      <path d="M9.6 4.4h4.8l-.8 6.4h3.8v3.4H6.6v-3.4h3.8Z" fill="currentColor" fillOpacity="0.24" />
      <rect x="4.6" y="16.6" width="14.8" height="3.2" rx="1" fill="currentColor" fillOpacity="0.34" />
    </>
  ),
  forge: (
    <>
      <path d="M4 11.4h16l-2.4 5.2H6.4Z" fill="currentColor" fillOpacity="0.24" />
      <path d="M12 3.2v5.4M8.4 5.2l1.8 2.4M15.6 5.2l-1.8 2.4M7.4 19.8h9.2" strokeWidth="1.6" />
    </>
  ),
  repair: (
    <>
      <rect x="4.4" y="5.6" width="15.2" height="14.2" rx="2" fill="currentColor" fillOpacity="0.18" />
      <path d="M12 9.2v6.6M8.7 12.5h6.6" strokeWidth="1.8" />
      <path d="M8.2 5.6V4a3.8 3.8 0 0 1 7.6 0v1.6" strokeWidth="1.5" />
    </>
  ),
  camera: (
    <>
      <rect x="3.4" y="6.8" width="17.2" height="12.2" rx="2.2" fill="currentColor" fillOpacity="0.2" />
      <circle cx="12" cy="12.9" r="3.6" fill="currentColor" fillOpacity="0.3" />
      <path d="M8.6 6.8 9.8 4.6h4.4l1.2 2.2" strokeWidth="1.4" />
    </>
  ),
  jar: (
    <>
      <path d="M8.8 3.6h6.4l-.8 3c2.8 1.6 4.4 4.2 4.4 7.2 0 4-3 6.8-6.8 6.8s-6.8-2.8-6.8-6.8c0-3 1.6-5.6 4.4-7.2Z" fill="currentColor" fillOpacity="0.22" />
      <path d="M7.6 14.4c1.6-1 3.2-1 4.4 0 1.4 1 3 1 4.4 0" strokeWidth="1.4" />
    </>
  ),
  chef: (
    <>
      <path d="M4 16.4h16a8 8 0 0 0-16 0Z" fill="currentColor" fillOpacity="0.24" />
      <path d="M2.6 18.8h18.8M12 6.2V8.4" strokeWidth="1.7" />
      <circle cx="12" cy="5.2" r="1.4" fill="currentColor" stroke="none" />
    </>
  ),
  passbook: (
    <>
      <rect x="4" y="5.4" width="16" height="13.2" rx="2" fill="currentColor" fillOpacity="0.2" />
      <path d="M7 9.6h10M7 13.2h6.4" strokeWidth="1.5" />
      <polygon points={AX_STAR(16.6, 14.2, 2.2)} fill="currentColor" stroke="none" />
    </>
  ),
  dice: (
    <>
      <polygon points="12,2.4 20.4,7.4 20.4,16.6 12,21.6 3.6,16.6 3.6,7.4" fill="currentColor" fillOpacity="0.22" />
      <polygon points="12,6.4 16.8,14.6 7.2,14.6" fill="currentColor" fillOpacity="0.34" />
    </>
  ),
  lamp: (
    <>
      <path d="M5 14.8c1.4 2.8 4.4 4.2 7.8 4.2 3.2 0 5.8-1.4 7.4-4l-4.2-2.2H9.2L5 14.8Z" fill="currentColor" fillOpacity="0.24" />
      <path d="M13 10.6c-.8-1.6.4-3.2 1.8-4.4 1.2-1 1.4-2.4.4-3.4" strokeWidth="1.5" />
      <path d="M8.6 19.6h7.2" strokeWidth="1.6" />
    </>
  ),
  tv: (
    <>
      <rect x="3.4" y="6.8" width="17.2" height="12.6" rx="2.2" fill="currentColor" fillOpacity="0.2" />
      <path d="M8.4 3.4 12 6.8l3.6-3.4" strokeWidth="1.5" />
      <circle cx="17.2" cy="11.2" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="17.2" cy="14.8" r="1.1" fill="currentColor" stroke="none" />
    </>
  ),
  scale: (
    <>
      <path d="M12 4.2v15.4M7.2 19.6h9.6M4.8 7.6h14.4" strokeWidth="1.6" />
      <path d="M4.8 7.6 3.2 13h4.8L6.4 7.6M19.2 7.6 17.6 13h4.8l-1.6-5.4" fill="currentColor" fillOpacity="0.22" />
    </>
  ),
  watch: (
    <>
      <circle cx="12" cy="13.2" r="7.4" fill="currentColor" fillOpacity="0.2" />
      <path d="M12 9v4.2l3 1.8M9.6 3.2h4.8M12 3.2v2.6" strokeWidth="1.6" />
    </>
  ),
  dictionary: (
    <>
      <path d="M4.2 5.2h13.6a2 2 0 0 1 2 2v12.4H6.2a2 2 0 0 0-2 2V5.2Z" fill="currentColor" fillOpacity="0.22" />
      <path d="M8 9.2h7.2M8 12.6h5.4" strokeWidth="1.4" />
    </>
  ),
  parcel: (
    <>
      <polygon points="12,3.4 20,7.6 20,16.4 12,20.6 4,16.4 4,7.6" fill="currentColor" fillOpacity="0.2" />
      <path d="M4 7.6 12 11.8l8-4.2M12 11.8v8.8" strokeWidth="1.45" />
    </>
  ),
  survey: (
    <>
      <rect x="5" y="4.2" width="14" height="16.4" rx="2" fill="currentColor" fillOpacity="0.18" />
      <path d="M8.4 9.6h7.2M8.4 13.2h7.2M8.4 16.8h4.6" strokeWidth="1.45" />
    </>
  ),
  checkup: (
    <>
      <rect x="4" y="4.8" width="16" height="14.4" rx="2.4" fill="currentColor" fillOpacity="0.18" />
      <polyline points="6.4,12.4 9.4,12.4 11,8.8 13.2,15.6 14.8,12.4 17.6,12.4" strokeWidth="1.65" />
    </>
  ),
  egg: (
    <>
      <path d="M12 3.2c3.8 0 6.8 5.2 6.8 9.8 0 4.6-3 8-6.8 8s-6.8-3.4-6.8-8c0-4.6 3-9.8 6.8-9.8Z" fill="currentColor" fillOpacity="0.22" />
      <polyline points="8.4,12.4 10.6,11 12.4,13.2 14.8,11.6" strokeWidth="1.35" />
    </>
  ),
  pouch: (
    <>
      <path d="M4.2 10.2h15.6v2.2a7.8 7.8 0 0 1-15.6 0v-2.2Z" fill="currentColor" fillOpacity="0.24" />
      <path d="M7.6 10.2V7.8a4.4 4.4 0 0 1 8.8 0v2.4" strokeWidth="1.6" />
    </>
  ),
  gold_dust: (
    <>
      <polygon points={AX_STAR(12, 11.4, 5.2)} fill="currentColor" fillOpacity="0.34" />
      <polygon points={AX_STAR(6.2, 6.6, 2.2)} fill="currentColor" stroke="none" />
      <polygon points={AX_STAR(18.2, 16.4, 2.4)} fill="currentColor" stroke="none" />
    </>
  ),
  wine: (
    <>
      <path d="M9.2 3.2h5.6v3.2c2.6 1.6 4 4.2 4 7.4 0 3.8-2.8 6.8-6.8 6.8s-6.8-3-6.8-6.8c0-3.2 1.4-5.8 4-7.4V3.2Z" fill="currentColor" fillOpacity="0.24" />
      <path d="M7.6 14.6h8.8" strokeWidth="1.4" />
    </>
  ),
  pond: (
    <>
      <ellipse cx="12" cy="14.4" rx="8.6" ry="5" fill="currentColor" fillOpacity="0.22" />
      <path d="M8 14c1.6-1.4 3.4-1.4 5 0 1.2-1 2.2-1 3.2 0" strokeWidth="1.5" />
      <polygon points={AX_STAR(16.6, 7, 2.2)} fill="currentColor" stroke="none" />
    </>
  ),
  tree: (
    <>
      <circle cx="12" cy="9.4" r="5.6" fill="currentColor" fillOpacity="0.24" />
      <path d="M12 15v5.6M8.8 20.6h6.4" strokeWidth="1.7" />
      <circle cx="9.8" cy="8.6" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="14.4" cy="10.2" r="1.1" fill="currentColor" stroke="none" />
    </>
  ),
  tax: (
    <>
      <path d="M5.4 6.2h13.2v12.8l-3.3-2-3.3 2-3.3-2-3.3 2V6.2Z" fill="currentColor" fillOpacity="0.22" />
      <path d="M8.6 10.2h6.8M8.6 13.4h4.6" strokeWidth="1.5" />
    </>
  ),
};

export function WidgetGlyph({ name = "pouch", size = 18, className = "" }) {
  const body = WIDGET_GLYPH_PATHS[name] || WIDGET_GLYPH_PATHS.pouch;
  return (
    <GlyphSvg size={size} className={className}>
      {body}
    </GlyphSvg>
  );
}

/* ---------- Book! battle page (出战页) — slot, boost and filter marks ---------- */

/** Empty card pocket: a die-cut card outline with a plus stamped in the middle. */
export function PocketSlotGlyph({ size = 18, className = "" }) {
  return (
    <GlyphSvg size={size} className={className}>
      <path d="M7 3.2h10l2.6 2.6v13.2c0 1-.8 1.8-1.8 1.8H6.2c-1 0-1.8-.8-1.8-1.8V5.8L7 3.2Z" strokeDasharray="2.4 2.2" strokeWidth="1.4" />
      <path d="M12 8.6v6.8M8.6 12h6.8" strokeWidth="2" />
    </GlyphSvg>
  );
}

/** Upward chevron stack: this card is boosted by the cards to its left. */
export function BoostChevronGlyph({ size = 18, className = "" }) {
  return (
    <GlyphSvg size={size} className={className}>
      <path d="M5.5 12.5L12 6l6.5 6.5" strokeWidth="2.2" />
      <path d="M7.5 18.5L12 14l4.5 4.5" strokeWidth="1.8" opacity="0.7" />
    </GlyphSvg>
  );
}

/** Sieve fan for the collection filters. */
export function SieveFanGlyph({ size = 18, className = "" }) {
  return (
    <GlyphSvg size={size} className={className}>
      <path d="M4 5.2h16l-6.2 7.4v5.6l-3.6 2v-7.6L4 5.2Z" fill="currentColor" fillOpacity="0.16" />
      <path d="M8.2 8.4h7.6" strokeWidth="1.2" />
    </GlyphSvg>
  );
}

/* ---------- 猎人通行证 · milestone medals & journal marks ---------- */

const MILESTONE_GLYPH_PATHS = {
  /* 初次拆封: a booster with its crimped top torn open. */
  first: (
    <>
      <path d="M7 6.4l1.6-1.6 1.6 1.6 1.8-1.6 1.8 1.6 1.6-1.6L17 6.4v12.2c0 .8-.6 1.4-1.4 1.4H8.4c-.8 0-1.4-.6-1.4-1.4V6.4Z" fill="currentColor" fillOpacity="0.2" />
      <path d="M9.4 12.4l2.6 2.6 2.6-2.6M12 9.2v5.6" strokeWidth="1.5" />
    </>
  ),
  /* 异画收藏者: a faceted prism card. */
  alt: (
    <>
      <path d="M12 3.4l6.6 4.2v8.8L12 20.6l-6.6-4.2V7.6L12 3.4Z" fill="currentColor" fillOpacity="0.2" />
      <path d="M12 3.4v17.2M5.4 7.6l13.2 8.8M18.6 7.6L5.4 16.4" strokeWidth="1.1" opacity="0.8" />
    </>
  ),
  /* 岛上常客: a stack of three fanned cards. */
  regular: (
    <>
      <path d="M5.2 8.6l7-3.2 6.6 3.2" strokeWidth="1.3" opacity="0.7" />
      <rect x="6.2" y="8.6" width="11.6" height="11" rx="1.6" fill="currentColor" fillOpacity="0.2" />
      <path d="M9.4 12.6h5.2M9.4 15.6h3.4" strokeWidth="1.4" />
    </>
  ),
  /* 咒语精通: an open spell scroll with a rune star. */
  spell: (
    <>
      <path d="M6.4 5h10.2c1 0 1.8.8 1.8 1.8V19H8.2c-1 0-1.8-.8-1.8-1.8V5Z" fill="currentColor" fillOpacity="0.2" />
      <path d="M4.6 6.8c0-1 .8-1.8 1.8-1.8s1.8.8 1.8 1.8v1.6H4.6V6.8Z" />
      <path d="M13.2 9.2l.9 2 2 .9-2 .9-.9 2-.9-2-2-.9 2-.9.9-2Z" fill="currentColor" stroke="none" />
    </>
  ),
  /* 指定口袋完成: a 3x3 pocket grid, every slot filled. */
  pocket: (
    <>
      <rect x="4.6" y="4.6" width="14.8" height="14.8" rx="2" fill="currentColor" fillOpacity="0.16" />
      <path d="M9.6 4.6v14.8M14.4 4.6v14.8M4.6 9.6h14.8M4.6 14.4h14.8" strokeWidth="1.1" />
      <circle cx="12" cy="12" r="1.3" fill="currentColor" stroke="none" />
    </>
  ),
  /* 贪婪之岛典藏家: a crown over the ring. */
  master: (
    <>
      <path d="M5 9.6l3.4 2.4L12 6.4l3.6 5.6L19 9.6l-1.6 7.6H6.6L5 9.6Z" fill="currentColor" fillOpacity="0.24" />
      <path d="M6.6 19.6h10.8" strokeWidth="1.8" />
      <circle cx="12" cy="6.2" r="1.1" fill="currentColor" stroke="none" />
    </>
  ),
  /* 安多奇拔猜拳王: raised fist & laurel star. */
  janken: (
    <>
      <rect x="6.6" y="7.4" width="10.8" height="9.4" rx="2.8" fill="currentColor" fillOpacity="0.22" />
      <path d="M9.4 7.4v4.4M12 6.8v5M14.6 7.4v4.4" strokeWidth="1.4" />
      <path d="M8.6 16.8v2.6h6.8v-2.6" strokeWidth="1.5" />
      <path d="M12 3.2l.7 1.5 1.5.7-1.5.7-.7 1.5-.7-1.5-1.5-.7 1.5-.7.7-1.5Z" fill="currentColor" stroke="none" />
    </>
  ),
  /* 海岸接杀王: dodgeball sphere with coastal wave arc. */
  dodgeball: (
    <>
      <circle cx="12" cy="11.2" r="6.2" fill="currentColor" fillOpacity="0.2" />
      <path d="M7.2 8.2c2.8 1.2 6.8 1.2 9.6 0M7.2 14.2c2.8-1.2 6.8-1.2 9.6 0" strokeWidth="1.35" />
      <path d="M4.6 19.4c2.4-1.4 4.8-1.4 7.4 0 2.6 1.4 5 1.4 7.4 0" strokeWidth="1.5" />
    </>
  ),
  /* 十九面天选者: faceted icosahedron die. */
  dice: (
    <>
      <polygon points="12,3.4 19.6,7.8 19.6,16.2 12,20.6 4.4,16.2 4.4,7.8" fill="currentColor" fillOpacity="0.2" />
      <polygon points="12,7.4 16.2,14.8 7.8,14.8" fill="currentColor" fillOpacity="0.24" strokeWidth="1.3" />
    </>
  ),
  /* 黑市火眼金睛: faceted diamond & lantern eye. */
  appraisal: (
    <>
      <path d="M3.8 12c2.2-3.8 5.1-5.6 8.2-5.6s6 1.8 8.2 5.6c-2.2 3.8-5.1 5.6-8.2 5.6s-6-1.8-8.2-5.6Z" fill="currentColor" fillOpacity="0.18" />
      <polygon points="12,8.6 15.2,12 12,15.4 8.8,12" fill="currentColor" stroke="none" />
    </>
  ),
  /* 利梅罗博学者: castle crown & quill star. */
  quiz: (
    <>
      <path d="M5.4 18.4V8.8l3.3 2.6L12 6.2l3.3 5.2 3.3-2.6v9.6H5.4Z" fill="currentColor" fillOpacity="0.22" />
      <path d="M8.8 14.8h6.4" strokeWidth="1.4" />
    </>
  ),
};

/** Milestone medal face for the 猎人通行证 trophy shelf. */
export function MilestoneGlyph({ kind = "first", size = 18, className = "" }) {
  return (
    <GlyphSvg size={size} className={className}>
      {MILESTONE_GLYPH_PATHS[kind] || MILESTONE_GLYPH_PATHS.first}
    </GlyphSvg>
  );
}

/** Trophy cup with a four-point star: a story set is complete. */
export function TrophyCupGlyph({ size = 18, className = "" }) {
  return (
    <GlyphSvg size={size} className={className}>
      <path d="M7.2 4.4h9.6v4.4c0 2.7-2.1 4.8-4.8 4.8s-4.8-2.1-4.8-4.8V4.4Z" fill="currentColor" fillOpacity="0.24" />
      <path d="M7.2 6.2H4.6v1.4c0 1.6 1.2 2.8 2.8 2.8M16.8 6.2h2.6v1.4c0 1.6-1.2 2.8-2.8 2.8" strokeWidth="1.4" />
      <path d="M12 13.6v3.2M8.4 19.6h7.2l-1-2.8H9.4l-1 2.8Z" />
      <path d="M12 6.4l.6 1.4 1.4.6-1.4.6-.6 1.4-.6-1.4-1.4-.6 1.4-.6.6-1.4Z" fill="currentColor" stroke="none" />
    </GlyphSvg>
  );
}

/** "New find" burst used on the 开包手札 card plates. */
export function NewFindGlyph({ size = 18, className = "" }) {
  return (
    <GlyphSvg size={size} className={className}>
      <path d="M12 2.8l2 4.4 4.6-1.6-1.6 4.6 4.4 2-4.4 2 1.6 4.6-4.6-1.6-2 4.4-2-4.4-4.6 1.6 1.6-4.6-4.4-2 4.4-2-1.6-4.6 4.6 1.6 2-4.4Z" fill="currentColor" fillOpacity="0.24" />
      <circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none" />
    </GlyphSvg>
  );
}

/** Comic alert marks for the 5-beat Heist Duel portrait & alert track (1: !, 2: manga vein, 3: !! burst). */
export function AlertComicGlyph({ level = 1, size = 16, className = "" }) {
  if (level >= 3) {
    return (
      <GlyphSvg size={size} className={className}>
        <path d="M8.4 3.4l1.1 10.2H7.3L8.4 3.4Z" fill="currentColor" strokeWidth="1.4" />
        <circle cx="8.4" cy="18.2" r="1.6" fill="currentColor" stroke="none" />
        <path d="M15.6 3.4l1.1 10.2h-2.2l1.1-10.2Z" fill="currentColor" strokeWidth="1.4" />
        <circle cx="15.6" cy="18.2" r="1.6" fill="currentColor" stroke="none" />
      </GlyphSvg>
    );
  }
  if (level === 2) {
    return (
      <GlyphSvg size={size} className={className}>
        <path d="M4.2 9.4Q9.4 9.4 9.4 4.2" strokeWidth="2.4" />
        <path d="M19.8 9.4Q14.6 9.4 14.6 4.2" strokeWidth="2.4" />
        <path d="M4.2 14.6Q9.4 14.6 9.4 19.8" strokeWidth="2.4" />
        <path d="M19.8 14.6Q14.6 14.6 14.6 19.8" strokeWidth="2.4" />
      </GlyphSvg>
    );
  }
  return (
    <GlyphSvg size={size} className={className}>
      <path d="M12 3.6l1.6 10.6h-3.2L12 3.6Z" fill="currentColor" strokeWidth="1.4" />
      <circle cx="12" cy="18.6" r="1.9" fill="currentColor" stroke="none" />
    </GlyphSvg>
  );
}

/** Folded Greed Island world map with a city pin — used on the Map nav tab & banner. */
export function IslandMapGlyph({ size = 18, className = "" }) {
  return (
    <GlyphSvg size={size} className={className}>
      <path d="M3.4 6.2 8.8 4l6.4 2.4L20.6 4v13.8l-5.4 2.2-6.4-2.4-5.4 2.2V6.2Z" fill="currentColor" fillOpacity="0.16" />
      <path d="M8.8 4v13.6M15.2 6.4V20" strokeWidth="1.35" opacity="0.82" />
      <circle cx="12" cy="11.2" r="1.8" fill="currentColor" stroke="none" />
    </GlyphSvg>
  );
}

/** Bespoke geometric Rock / Scissors / Paper hand emblems for Antokiba Janken Tournament. */
export function RpsHandGlyph({ hand = "rock", size = 28, className = "" }) {
  if (hand === "scissors") {
    return (
      <GlyphSvg size={size} className={className}>
        <path d="M8.6 12.6 6.4 5.2a1.4 1.4 0 0 1 2.7-.8l2.5 7.4" fill="currentColor" fillOpacity="0.18" />
        <path d="M12.6 11.8 14.9 4.4a1.4 1.4 0 0 1 2.7.8l-2.3 7.6" fill="currentColor" fillOpacity="0.18" />
        <path d="M7.4 12.4h9.2a2.2 2.2 0 0 1 2.2 2.2v2.4a4 4 0 0 1-4 4H10.6a3.8 3.8 0 0 1-3.8-3.8v-2.6a2.2 2.2 0 0 1 .6-2.2Z" fill="currentColor" fillOpacity="0.24" />
        <path d="M10.4 15.6h4.2" strokeWidth="1.4" opacity="0.85" />
      </GlyphSvg>
    );
  }
  if (hand === "paper") {
    return (
      <GlyphSvg size={size} className={className}>
        <path
          d="M6.4 13.6V7.4a1.3 1.3 0 0 1 2.6 0v3.6V5.2a1.3 1.3 0 0 1 2.6 0v5.4V4.8a1.3 1.3 0 0 1 2.6 0v6V6.6a1.3 1.3 0 0 1 2.6 0v6.8l1.2-1.4a1.4 1.4 0 0 1 2.1 1.8l-2.7 4.4a4.2 4.2 0 0 1-3.6 2H10.4a4 4 0 0 1-4-4v-2.6Z"
          fill="currentColor"
          fillOpacity="0.22"
        />
      </GlyphSvg>
    );
  }
  return (
    <GlyphSvg size={size} className={className}>
      <rect x="5.4" y="7.4" width="13.2" height="10.4" rx="3.4" fill="currentColor" fillOpacity="0.24" />
      <path d="M8.8 7.6v4.8M12 7.4v5.2M15.2 7.6v4.8" strokeWidth="1.5" />
      <path d="M6.2 13.2h5.2a1.4 1.4 0 0 1 1.4 1.4v1.6" strokeWidth="1.5" />
      <path d="M8.4 17.8v2.2h7.2v-2.2" strokeWidth="1.6" />
    </GlyphSvg>
  );
}

export function TradeReturnGlyph({ size = 16 }) {
  return (
    <GlyphSvg size={size} strokeWidth="2">
      <path d="M20 17v-2a5 5 0 0 0-5-5H4M10 4l-6 6 6 6" />
      <path d="m18 20 2-2 2 2" strokeWidth="1.4" />
    </GlyphSvg>
  );
}

export function HeavenRushGlyph({ size = 18 }) {
  return (
    <GlyphSvg size={size}>
      <path d="M4 5.5 12.5 12 4 18.5l1-6.5z" fill="currentColor" />
      <path d="M12 5.5 20.5 12 12 18.5l1-6.5z" fill="currentColor" />
      <path d="m18 1 1 2.5L21.5 5 19 6l-1 2.5L17 6l-2.5-1L17 3.5Z" strokeWidth="1.1" />
    </GlyphSvg>
  );
}

/** Bespoke geometric emblem for the 15-card Designated Card Field Log & each of the 13 interactive trials. */
export function DesignatedTrialGlyph({ kind = "codex", size = 20, className = "" }) {
  switch (kind) {
    case "gold_dust":
      return (
        <GlyphSvg size={size} className={className}>
          <path d="M12 3.5 14 8.5 19 10.5 14 12.5 12 17.5 10 12.5 5 10.5 10 8.5Z" fill="currentColor" fillOpacity="0.22" />
          <path d="M5 17.5c2 1.4 4.4 2 7 2s5-.6 7-2" strokeWidth="1.5" />
          <circle cx="18.5" cy="5.5" r="1.3" fill="currentColor" stroke="none" />
          <circle cx="5.5" cy="5.8" r="1" fill="currentColor" stroke="none" />
        </GlyphSvg>
      );
    case "zetsu_stalk":
      return (
        <GlyphSvg size={size} className={className}>
          <ellipse cx="12" cy="14" rx="5.2" ry="6.2" fill="currentColor" fillOpacity="0.2" />
          <path d="M12 8.2V20" strokeWidth="1.3" />
          <path d="M9.5 8.2C7.4 6.4 6.6 4.4 7.8 3.2M14.5 8.2c2.1-1.8 2.9-3.8 1.7-5" strokeWidth="1.7" />
          <path d="M7 12.2 4.2 10.8M17 12.2l2.8-1.4M6.8 15.8 4 16.8M17.2 15.8l2.8 1" strokeWidth="1.4" />
        </GlyphSvg>
      );
    case "moth_catch":
      return (
        <GlyphSvg size={size} className={className}>
          <path d="M12 9.5C9.2 5.4 4.2 5.2 3.8 9.2c-.3 2.8 2.4 4.2 5.4 3.4-2.2 1.6-2.4 5.2.6 5.8 1.4.3 2.2-1.2 2.2-2.8" fill="currentColor" fillOpacity="0.2" />
          <path d="M12 9.5c2.8-4.1 7.8-4.3 8.2-.3.3 2.8-2.4 4.2-5.4 3.4 2.2 1.6 2.4 5.2-.6 5.8-1.4.3-2.2-1.2-2.2-2.8" fill="currentColor" fillOpacity="0.2" />
          <path d="M12 7v11M10.4 5 12 7l1.6-2" strokeWidth="1.5" />
        </GlyphSvg>
      );
    case "prism_align":
      return (
        <GlyphSvg size={size} className={className}>
          <polygon points="12,3.5 20,18.5 4,18.5" fill="currentColor" fillOpacity="0.2" />
          <path d="M2.5 11.5 9.2 12.2M15.6 11.4 21.5 9.2M16.2 13.2 21.5 13.8M15.4 14.9 21 17.6" strokeWidth="1.35" />
        </GlyphSvg>
      );
    case "pond_reel":
      return (
        <GlyphSvg size={size} className={className}>
          <path d="M4.5 12.5c2.6-3.4 7.8-3.8 11.5-.8l3.5-2.6v5.8l-3.5-2.4c-3.7 3-8.9 2.6-11.5-.8Z" fill="currentColor" fillOpacity="0.22" />
          <circle cx="8.6" cy="11.6" r="0.9" fill="currentColor" stroke="none" />
          <path d="M3.5 18.2c2.2-1.2 4.3-1.2 6.5 0s4.3 1.2 6.5 0 3.2-.8 4.2-.2" strokeWidth="1.3" />
        </GlyphSvg>
      );
    case "mimic_spot":
      return (
        <GlyphSvg size={size} className={className}>
          <path d="M6.5 10.5 5 5.2l4.4 2.4h5.2L19 5.2l-1.5 5.3a6 6 0 0 1-11 0Z" fill="currentColor" fillOpacity="0.2" />
          <path d="M6.5 11.2c0 4.4 2.4 7.8 5.5 7.8s5.5-3.4 5.5-7.8" />
          <circle cx="9.6" cy="12.2" r="1" fill="currentColor" stroke="none" />
          <circle cx="14.4" cy="12.2" r="1" fill="currentColor" stroke="none" />
          <path d="M10.5 15.2q1.5 1.2 3 0" strokeWidth="1.3" />
        </GlyphSvg>
      );
    case "nursery_rush":
      return (
        <GlyphSvg size={size} className={className}>
          <circle cx="7.4" cy="7.2" r="2.6" fill="currentColor" fillOpacity="0.28" />
          <circle cx="16.6" cy="7.2" r="2.6" fill="currentColor" fillOpacity="0.28" />
          <circle cx="12" cy="13.2" r="6.2" fill="currentColor" fillOpacity="0.16" />
          <ellipse cx="9.6" cy="12.6" rx="1.4" ry="1.8" fill="currentColor" stroke="none" />
          <ellipse cx="14.4" cy="12.6" rx="1.4" ry="1.8" fill="currentColor" stroke="none" />
          <path d="M10.8 15.6q1.2 1 2.4 0" strokeWidth="1.4" />
        </GlyphSvg>
      );
    case "postcard_memory":
      return (
        <GlyphSvg size={size} className={className}>
          <rect x="3.2" y="5.5" width="17.6" height="13" rx="2" fill="currentColor" fillOpacity="0.16" />
          <path d="M4.2 6.8 12 12.6l7.8-5.8" />
          <circle cx="16.4" cy="14.2" r="2.1" fill="currentColor" fillOpacity="0.3" />
        </GlyphSvg>
      );
    case "cave_path":
      return (
        <GlyphSvg size={size} className={className}>
          <path d="M4 19.5V12a8 8 0 0 1 16 0v7.5Z" fill="currentColor" fillOpacity="0.16" />
          <path d="M8.5 19.5V13a3.5 3.5 0 0 1 7 0v6.5" />
          <path d="M12 6.5v2.4M10.6 7.7h2.8" strokeWidth="1.4" />
        </GlyphSvg>
      );
    case "gem_loupe":
      return (
        <GlyphSvg size={size} className={className}>
          <polygon points="12,3.2 19,9.5 12,20.8 5,9.5" fill="currentColor" fillOpacity="0.22" />
          <path d="M5 9.5h14M12 3.2 9.2 9.5 12 20.8 14.8 9.5 12 3.2" strokeWidth="1.25" />
        </GlyphSvg>
      );
    case "manor_parry":
      return (
        <GlyphSvg size={size} className={className}>
          <path d="M12 3.4 19 6.6v5.2c0 4.6-3 7.6-7 9-4-1.4-7-4.4-7-9V6.6Z" fill="currentColor" fillOpacity="0.2" />
          <path d="M9.2 12.2 11.4 14.4 15.2 9.8" strokeWidth="1.8" />
        </GlyphSvg>
      );
    case "genie_audit":
      return (
        <GlyphSvg size={size} className={className}>
          <path d="M5.5 15.5c0-2.6 2.8-4.5 6.5-4.5s6.5 1.9 6.5 4.5-2.8 4-6.5 4-6.5-1.4-6.5-4Z" fill="currentColor" fillOpacity="0.22" />
          <path d="M18.2 14.2 21 12.2M6 14.5c-1.8-.3-2.5-1.8-1.5-3.1" />
          <path d="M12 11c0-2.4 2.2-3 2.2-5 0-1.3-1-2.2-2.2-2.2S9.8 4.7 9.8 6" strokeWidth="1.5" />
        </GlyphSvg>
      );
    case "angel_breath":
      return (
        <GlyphSvg size={size} className={className}>
          <path d="M12 18.5C9.5 14.8 4.4 13.8 3.6 8.4c3.4.4 6.2 2 8.4 4.8 2.2-2.8 5-4.4 8.4-4.8-.8 5.4-5.9 6.4-8.4 10.1Z" fill="currentColor" fillOpacity="0.22" />
          <circle cx="12" cy="6.2" r="2.4" strokeWidth="1.4" />
        </GlyphSvg>
      );
    default:
      return (
        <GlyphSvg size={size} className={className}>
          <path d="M5 4.5h11a2.5 2.5 0 0 1 2.5 2.5v12.5H7.5A2.5 2.5 0 0 0 5 22V4.5Z" fill="currentColor" fillOpacity="0.18" />
          <path d="M12 8.4 13.2 11 16 12.2 13.2 13.4 12 16 10.8 13.4 8 12.2 10.8 11Z" fill="currentColor" stroke="none" />
        </GlyphSvg>
      );
  }
}

/** Small in-game station/seal props for the interactive trial mini-games (zero emojis). */
export function TrialPropGlyph({ kind = "milk", size = 20, className = "" }) {
  switch (kind) {
    case "milk":
      return (
        <GlyphSvg size={size} className={className}>
          <path d="M9.5 4h5v2.4l1.8 2.4V18a2 2 0 0 1-2 2H9.7a2 2 0 0 1-2-2V8.8l1.8-2.4Z" fill="currentColor" fillOpacity="0.2" />
          <path d="M10.8 2.5h2.4M8.5 12h7" strokeWidth="1.4" />
        </GlyphSvg>
      );
    case "laundry":
      return (
        <GlyphSvg size={size} className={className}>
          <path d="M7 5.5 4 8.5l2.5 2 1.5-1V19h8V9.5l1.5 1 2.5-2-3-3h-2.4a2.6 2.6 0 0 1-5.2 0Z" fill="currentColor" fillOpacity="0.2" />
        </GlyphSvg>
      );
    case "porridge":
      return (
        <GlyphSvg size={size} className={className}>
          <path d="M4.5 12.5h15a6.5 6.5 0 0 1-6.5 6.5h-2a6.5 6.5 0 0 1-6.5-6.5Z" fill="currentColor" fillOpacity="0.22" />
          <path d="M9 9.5c0-1.4 1-2 1-3.2M12.5 9.5c0-1.4 1-2 1-3.2M16 9.5c0-1.4 1-2 1-3.2" strokeWidth="1.4" />
        </GlyphSvg>
      );
    case "moon":
      return (
        <GlyphSvg size={size} className={className}>
          <path d="M15.8 4.8a7.4 7.4 0 1 0 3.4 13.8A6.2 6.2 0 0 1 15.8 4.8Z" fill="currentColor" fillOpacity="0.24" />
        </GlyphSvg>
      );
    case "sail":
      return (
        <GlyphSvg size={size} className={className}>
          <path d="M12 4.2 18.2 14H12Z" fill="currentColor" fillOpacity="0.24" />
          <path d="M12 6.5 6.8 14H12" />
          <path d="M4.5 16.5h15l-2 3h-11Z" fill="currentColor" fillOpacity="0.18" />
        </GlyphSvg>
      );
    case "leaf":
      return (
        <GlyphSvg size={size} className={className}>
          <path d="M18.8 5.2C11.2 5.2 6.2 9.4 5.5 17.5c8.1-.7 13.3-5.7 13.3-12.3Z" fill="currentColor" fillOpacity="0.22" />
          <path d="M5.5 17.5 14 10" strokeWidth="1.4" />
        </GlyphSvg>
      );
    case "watch":
      return (
        <GlyphSvg size={size} className={className}>
          <circle cx="12" cy="13.2" r="6.8" fill="currentColor" fillOpacity="0.18" />
          <path d="M12 9.5v4l2.8 1.6M9.8 3.6h4.4M12 3.6v2.8" strokeWidth="1.5" />
        </GlyphSvg>
      );
    case "assassin":
      return (
        <GlyphSvg size={size} className={className}>
          <path d="M19 5 9.2 14.8l-2.6-2.6L16.4 2.4Z" fill="currentColor" fillOpacity="0.26" />
          <path d="M8.5 15.5 4.8 19.2M6.2 12.8l5 5" strokeWidth="1.7" />
        </GlyphSvg>
      );
    case "servant":
      return (
        <GlyphSvg size={size} className={className}>
          <path d="M7.5 8.5h9v7.5a3.5 3.5 0 0 1-3.5 3.5h-2a3.5 3.5 0 0 1-3.5-3.5Z" fill="currentColor" fillOpacity="0.2" />
          <path d="M9.5 5.2h5M12 5.2v3.3M5 12h2.5M16.5 12H19" strokeWidth="1.4" />
        </GlyphSvg>
      );
    default:
      return (
        <GlyphSvg size={size} className={className}>
          <circle cx="12" cy="12" r="7" fill="currentColor" fillOpacity="0.2" />
        </GlyphSvg>
      );
  }
}

/** Hand-drawn keys for the rhythm minigame. */
export function NenGlyph({ name, size = 24, className = "" }) {
  const art = {
    strike: (
      <>
        <path
          d="M3 13 1.8 9.5l2-1.8 2.3.9L5.3 6l2.4-1.6 2.2 1.2L10 3.4l3-.9 2 2 .7-1.3 3 .4 2.9 6.1-1.7 6.1-7.4 4.9-6.1-2.9L3 13Z"
          fill="currentColor"
          fillOpacity=".12"
        />
        <path d="m3 13 3.9-1.9-.8-2.5m.8 2.5 3.1-1-.1-4.5m.1 4.5 3.9-.9L15 4.5m-1.1 4.7 2.7.3 1.3 2.2-5.6 1.6-2 3m-3.9 1.5-2 1.6m8.1 1.3-1.1 1.1" />
      </>
    ),
    guard: (
      <>
        <path
          d="m12 1.8 8.7 3.5v5.3c0 5.1-3.4 9.1-8.7 11.7-5.3-2.6-8.7-6.6-8.7-11.7V5.3Z"
          fill="currentColor"
          fillOpacity=".12"
        />
        <path
          d="M12 5.4 13.7 10l3.8 1.4-3.8 1.5L12 18l-1.7-5.1-3.8-1.5 3.8-1.4Z"
          fill="currentColor"
          strokeWidth="1.1"
        />
      </>
    ),
    focus: (
      <>
        <path d="M1.2 12C7 3.4 17 3.4 22.8 12 17 20.6 7 20.6 1.2 12Z" fill="currentColor" fillOpacity=".1" />
        <circle cx="12" cy="12" r="4.3" />
        <path d="m12 9.2 2 2.8-2 2.8-2-2.8Z" fill="currentColor" stroke="none" />
        <path d="M12 1.6V4m-7.1-.5L6.1 5m11.8 0 1.2-1.5M12 20v2.4" />
      </>
    ),
    ten: (
      <>
        <circle cx="12" cy="12" r="4.8" fill="currentColor" fillOpacity=".14" />
        <path d="M3.5 13.3c-.8-5.8 3.7-10.7 9.9-10l-2.2 2.3m9.3 5.1c.8 5.8-3.7 10.7-9.9 10l2.2-2.3M4.4 9.4 2.2 12l-1.1-3m18.5 5.6 2.2-2.6 1.1 3" />
        <path d="m12 9 .8 2.2 2.2.8-2.2.8L12 15l-.8-2.2L9 12l2.2-.8Z" fill="currentColor" strokeWidth=".6" />
      </>
    ),
    music: (
      <>
        <path d="M8 17V5l13-2v12M8 8l13-2" strokeWidth="2.2" />
        <ellipse cx="5.2" cy="17.7" rx="3.1" ry="2.5" fill="currentColor" />
        <ellipse cx="18.2" cy="15.2" rx="3.1" ry="2.5" fill="currentColor" />
      </>
    ),
    deal: (
      <>
        <path d="m4 18-2-12 10-3 1 2" />
        <path d="m9 3 13 2.1-2.7 16.1-12.7-2.1Z" fill="currentColor" fillOpacity=".16"/>
        <path d="m14.7 7.1 2.2 5.5-3.8 4.2-2.2-5.5Z" fill="currentColor" strokeWidth="1.1"/>
      </>
    ),
    pause: <path d="M6 4.5h4v15H6zm8 0h4v15h-4z" strokeWidth="1.2" fill="currentColor" />,
    play: <path d="M6 3.8 20.3 12 6 20.2Z" fill="currentColor" />,
    help: (
      <>
        <circle cx="12" cy="12" r="9.2" />
        <path d="M8.8 9.2c.2-4.3 7-4.3 6.7-.1-.1 2.1-3.5 2.1-3.5 4.6m0 3v.5" strokeWidth="2.1" />
      </>
    ),
    close: <path d="m5 5 14 14M5 19 19 5" strokeWidth="2.3" />,
    check: <path d="m4 12 5 5 11-11" strokeWidth="3" />,
    next: <path d="m8 4 8 8-8 8" strokeWidth="3" />,
    pointer: (
      <>
        <path
          d="M7 20v-2l-3-6c-.7-1.6 1-3.3 2.4-2L9 12V3a2 2 0 0 1 4 0v6.3c1-1 2.6-.7 3.1.4 1.7-.4 2.2.2 2.6 1.1 1.7.1 2.1.9 1.9 2.7L19 20Z"
          fill="currentColor"
          fillOpacity=".13"
        />
        <path d="M7 22h12m-6-13v3m3-2.4v2.9m2.7-1.7v2.6" />
      </>
    ),
  };
  return (
    <GlyphSvg size={size} className={className}>
      {art[name]}
    </GlyphSvg>
  );
}

/** Large comic cut-ins on the opponent card. The three teaching gestures
 * deliberately differ in silhouette even without the colour-coded notes. */
export function BeatSticker({ kind, className = "" }) {
  const paper = "var(--paper)",
    gold = "var(--sun)",
    ink = "var(--ink-900)",
    coral = "var(--coral)",
    sea = "var(--sea-hi)";
  const marks = {
    snatch: (
      <>
        <path d="M13 1.4 23 5l-5 13.3-10-3.7Z" fill={gold} />
        <path d="m17 5.7 1 3.4-3 1-.7-3.3Z" fill={coral}/>
        <path d="M1 14.5 6 10l3-6c.9-1.6 3-1 2.6 1l-1.3 4.4 4.2 1.7 4.4-1c1.6-.4 2.4 1.8.9 2.6l-4.5 2.2 3-.4c1.9-.1 2 2 .5 2.5l-6 2.6-6.6.8Z" fill={paper}/>
        <path d="m6 11 3.7 2.1-1.6 3.1m7.5-1.5-4 .8" strokeWidth=".9"/>
        <path d="m1.2 15.3 4-3.2L11 20l-5 3.1Z" fill={sea}/>
      </>
    ),
    stone: (
      <>
        <path d="m2 14 5-8 6.4-.9 6.2 5.5-2.4 8.7-10 1.3Z" fill="var(--paper-3)"/>
        <path d="m2 14 5-8 6.4-.9 1 5.2-5.3 4.8Z" fill={paper}/>
        <path d="m9.1 15.1 5.3-4.8 5.2.3-2.4 8.7-10 1.3Z" fill="var(--violet)"/>
        <path d="m14 4 3-3M18 7l4.6-4.6M20 10l2.7-2.1" stroke={gold} strokeWidth="1.8" />
      </>
    ),
    double: (
      <>
        <path d="M10 4q7-4 13 0v7q-1 5-6.5 7Q10 16 10 11Z" fill="var(--violet)"/>
        <path d="m16 9 2.4.4 2-2.1M17 13l2-.4" stroke={paper} strokeWidth="1.35"/>
        <path d="M1 7q7-4 14 0v7q-1 5-7 8Q2 19 1 14Z" fill={paper}/>
        <path d="M3 10q1.5 2.6 4 2m6-2q-1 2.6-4 2m-4 3q3 3 6 0" strokeWidth="1.4"/>
        <path d="M8 7.7 9 9 8 10.3 7 9Z" fill={coral} strokeWidth=".6"/>
      </>
    ),
    pointer: (
      <>
        <path
          d="m9.5 20-.7-2-5.1-6.5C2 9.4 4.1 7.8 5.9 9.2L9 12V3c0-2.5 3.8-2.8 3.8-.1v5.6c1.4-1.1 3.2-.7 3.8.8 1.7-.4 3 .2 3.3 1.6 2.3.1 2.4 1.5 2 3.7l-1.2 5.3Z"
          fill={paper}
        />
        <path d="m10.8 15 2.2-3.3 1.1 1.8 6.3.7-1.2 4.2H11Z" stroke="none" fill="var(--paper-3)" />
        <path d="M12.8 8v3m3.8-1.7-.2 2.2m3.5-.6-.4 1.4m-10.8 0 1.7 1.6-1.1 1.8" strokeWidth=".85" />
        <path d="M8.2 19q5.4-1.4 13.4 0l-.6 3.5-6.3-.5-5.9.5Z" fill="var(--pink)" />
        <path d="m3 3 3 2M1 6.5l4.4.5m12-4.7-2 2.4" stroke={gold} strokeWidth="1.45" />
      </>
    ),
    glove: (
      <>
        <path d="m4.8 16.6-2.5-4.7-.6-4.8L5.4 3l7.9-1.1 4.4 1.2 2.7 3.8.4 5.7-3.6 5.7Z" fill={coral} />
        <path
          d="M2.6 9.8 6 13l7.9-1.1 2.5-8.7 2.2 2.3 1.9 6.2-3.1 5.9-11.3-1.1Z"
          stroke="none"
          fill="var(--coral-deep)"
        />
        <path d="m14 15 2.1-4.8 3.8-2.3c2.3-1.2 3.9 1.1 2.5 3.7L18 18" fill={coral} />
        <path d="m5.5 16.4 12.9.4-.3 5-12.4.1Z" fill={paper} />
        <path d="m5.1 8 .2-2.2L10 4.6" stroke={paper} strokeWidth="1.8" />
        <path d="m11.3 18.3 1.7.9-1.8 1.2-1.4-.9Z" fill={gold} strokeWidth=".7" />
      </>
    ),
    target: (
      <>
        <circle cx="12" cy="12" r="9" fill={paper} />
        <circle cx="12" cy="12" r="6.25" stroke="none" fill={coral} />
        <circle cx="12" cy="12" r="3.5" stroke="none" fill={paper} />
        <path d="M12 1v5m0 12v5M1 12h5m12 0h5" strokeWidth="1.7" />
        <path d="m12 8 1.2 2.8L16 12l-2.8 1.2L12 16l-1.2-2.8L8 12l2.8-1.2Z" fill={gold} strokeWidth=".9" />
      </>
    ),
    cards: (
      <>
        <path d="M1 7 12 3l6 15-11 4Z" fill="var(--violet)" />
        <path d="M11 2 23 5l-4 16-12-3Z" fill={paper} />
        <path d="m16.6 6.4 2.2 6.3-5 3.6-2.3-6.2Z" fill={coral} strokeWidth=".9" />
        <path d="m12.5 4.7-.4 1.2m5.4 11.2-.4 1.2" strokeWidth="1.3" />
      </>
    ),
    thread: (
      <>
        <path d="M.8 11.8Q11.3.2 23 11.8 11.5 24 .8 11.8Z" fill={paper} />
        <circle cx="12" cy="11.9" r="4.9" fill="var(--violet)" />
        <path d="m12 8.6 2 3.3-2 3.4-2-3.4Z" fill={ink} strokeWidth=".6" />
        <path d="M2 5c4-2 7 0 11-2M8 21c6-2 8 1 14-3" stroke="var(--pink-hi)" strokeWidth="1.6" />
      </>
    ),
    ten: (
      <>
        <circle cx="12" cy="12" r="9.5" fill={sea} />
        <circle cx="12" cy="12" r="6" fill="var(--sea)" />
        <path d="M1 13c0 8 22-1 22-4" stroke={paper} strokeWidth="1.7" />
        <path d="m12 5.5 1.8 5 4.7 1.5-4.7 1.8-1.8 4.7-1.8-4.7L5.5 12l4.7-1.5Z" fill={gold} strokeWidth=".85" />
      </>
    ),
    bomb: (
      <>
        <path d="M13 8Q12 2 18 4" strokeWidth="2.3" />
        <path
          d="m18.5.8 1.6 2.6 3.2-.3-1.9 2.8 1.4 3.2-3.1-1.3L17 10l.3-3.5-2.8-2 3.3-.7Z"
          fill={gold}
          strokeWidth=".95"
        />
        <path d="m8 6 5 1-.4 2A7.8 7.8 0 1 1 7 8Z" fill="var(--night-600)" />
        <path d="M4 14.8q0-3 3.1-3.8" stroke={paper} strokeWidth="1.7" />
        <path d="m10 11 4 4h-2.5l1 4-4-4H11Z" fill={gold} strokeWidth=".8" />
      </>
    ),
    timer: (
      <>
        <path d="M9 1h6v4H9zM17.2 5.5l2.3-2.2 1.6 1.8-2.1 2.3" fill={gold} />
        <circle cx="12" cy="13.6" r="9.5" fill="var(--violet)" />
        <circle cx="12" cy="13.6" r="7.2" fill={paper} />
        <path d="M12 8.3v5.4l4.1 2.1" stroke={coral} strokeWidth="1.75" />
        <circle cx="12" cy="13.6" r="1.2" fill={ink} strokeWidth=".6" />
        <path d="M5.8 13.5h1.6m9.2 0h1.6m-6.2 6v-1.6" strokeWidth="1.3" />
      </>
    ),
    wind: (
      <>
        <path
          d="M1.5 9h13a3.7 3.7 0 1 0-3.4-5.5M3 13h16a3.5 3.5 0 0 0 2.7-5.8M5 17h9a2.9 2.9 0 1 1-3 3"
          stroke={ink}
          strokeWidth="4.2"
        />
        <path
          d="M1.5 9h13a3.7 3.7 0 1 0-3.4-5.5M3 13h16a3.5 3.5 0 0 0 2.7-5.8M5 17h9a2.9 2.9 0 1 1-3 3"
          stroke={sea}
          strokeWidth="2"
        />
      </>
    ),
  };
  return (
    <GlyphSvg size={88} className={"beat-sticker " + className} stroke={ink} strokeWidth="1.1">
      {marks[kind]}
    </GlyphSvg>
  );
}

// The sleeve connects to the trainer's shoulder. The open palm is the
// question. Only a successful focus creates the countable fingers.
export function LessonHand({ value }) {
  const hand = "var(--hand-skin, var(--paper-3))";
  const shade = "var(--hand-shade, var(--coral-hi))";
  const ink = "var(--ink-900)";
  const sleeve = "var(--hand-sleeve, var(--pink))";
  const white = "var(--paper)";
  const fingers =
    value === 1
      ? ["M79 97 81 25C81 7 106 7 106 25L106 91"]
      : value === 2
        ? ["M81 94 61 36C55 19 78 10 85 27L106 78", "M106 78 121 22C126 5 151 10 146 29L130 90"]
        : [
            "M80 94 57 41C49 24 72 13 80 30L103 77",
            "M103 77 99 20C98 2 124 1 125 20L127 76",
            "M127 76 146 32C153 15 176 24 170 41L151 93",
          ];
  return (
    <svg
      className={"hand-signal " + (value ? "revealed" : "waiting")}
      viewBox="0 0 206 220"
      role="img"
      aria-label={value ? "比司吉伸出手指" : "比司吉举起手掌"}
      fill="none"
      stroke={ink}
      strokeWidth="4.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <g className="teacher-arm">
        <path d="M39 164Q70 185 91 130L151 136C149 184 123 213 88 212 56 211 31 192 27 183Z" fill={hand} />
        <path d="M54 195C95 214 126 186 133 145L148 142C139 207 89 227 54 195Z" fill={shade} stroke="none" />
        <path d="M13 177C13 146 41 136 63 151L74 163Q52 168 49 199C33 198 18 193 13 177Z" fill={sleeve} />
        <path d="M46 198Q27 197 23 177Q32 189 51 184Z" stroke="none" fill="var(--pink-deep)" />
        <path
          d="M46 201C34 196 37 184 46 182 38 174 44 164 54 165 52 154 67 149 74 159 88 157 89 176 76 177 81 185 74 193 65 191 66 204 50 210 46 201Z"
          fill={white}
          strokeWidth="3.7"
        />
      </g>
      <g className="teacher-palm">
        {!value ? (
          <>
            <path
              d="M95 143Q79 136 70 115L45 84C36 71 51 58 65 71L83 89 66 39C61 24 82 15 89 32L103 69 101 20C101 1 125 1 126 20L127 68 139 29C145 12 167 19 162 36L151 77 167 54C177 40 195 52 187 67L169 104Q165 134 145 145Z"
              fill={hand}
            />
            <path d="M87 120Q126 148 156 100L184 62 165 104Q163 131 142 144L100 143Z" fill={shade} stroke="none" />
            <path
              d="M82 89Q102 92 106 115M110 84Q131 76 146 91"
              strokeWidth="3.6"
              stroke="var(--hand-line, var(--coral-deep))"
            />
            <path d="M64 18 55 7M45 34 29 30M162 8l5-6M185 25l14-6" strokeWidth="6" />
          </>
        ) : (
          <>
            <path d="M80 92Q79 77 92 77L146 76C169 76 175 91 172 109Q169 136 146 146H96Q74 134 75 111Z" fill={hand} />
            {fingers.map((d, i) => (
              <path key={i} d={d} className="raised-finger" fill={hand} />
            ))}
            <path d="M91 86H147L159 113 125 135 90 134Z" fill={hand} stroke="none" />
            <path d="M89 123Q141 155 170 103Q168 135 144 145L103 145Z" fill={shade} stroke="none" />
            {value === 1 && <path d="M105 93V75C105 60 128 59 130 74L131 97Q123 117 105 93Z" fill={hand} />}
            {value < 3 && (
              <path d="M129 99 130 79C131 63 153 65 154 80L153 101C152 118 129 117 129 99Z" fill={hand} />
            )}
            <path d="M151 104 153 88C155 73 175 75 175 91L173 105C171 120 151 119 151 104Z" fill={hand} />
            <path
              d="M88 127C68 116 69 90 87 85Q102 82 127 89C144 95 135 112 121 111L104 110Q115 114 115 124"
              fill={hand}
            />
            <path d="M84 96Q89 91 100 94" stroke={white} strokeOpacity=".76" strokeWidth="4" />
            <path d="M115 124Q115 115 104 110" strokeWidth="3.4" stroke="var(--hand-line, var(--coral-deep))" />
          </>
        )}
        <path d="M89 134Q120 143 150 133L149 157Q120 167 87 156Z" fill={sleeve} />
        <path d="M94 143Q117 149 142 142" stroke="var(--pink-hi)" strokeWidth="4" />
        <path d="m118 136 12 13-13 12-12-12Z" fill="var(--sun)" strokeWidth="3.2" />
        <path d="m117 141 3 6-7 2Z" fill={white} stroke="none" />
      </g>
      {value && (
        <g className="sight-sparks" fill="var(--sun-hi)" stroke={white} strokeWidth="2.5">
          <path d="m47 54 4 13 12 4-12 4-4 14-4-14-12-4 12-4Z" />
          <path d="m182 27 4 12 12 4-12 4-4 13-4-13-12-4 12-4Z" />
          <path d="m184 122 2 8 8 2-8 3-2 7-3-7-7-3 7-2Z" />
        </g>
      )}
    </svg>
  );
}

// The flame touches the fingertip at (42, 110). Keep the number live so
// even a zero and a narrow one sit at the same point over the glove.
export function GyoFigure({ digit }) {
  return (
    <svg className="na-phantom" viewBox="0 0 84 110" aria-hidden="true">
      <path
        d="M42 110C42 89 13 87 12 67L16 72Q4 52 19 31L18 46C32 35 27 18 44 3Q41 24 53 32L58 19C59 38 78 46 69 70L76 62C71 92 48 84 42 110Z"
        fill="var(--sky-deep)" fillOpacity=".82" stroke="var(--sea-hi)" strokeWidth="3" strokeLinejoin="round"
      />
      <path d="M42 107C41 89 15 87 19 58Q22 69 28 70L54 68Q62 62 64 55C68 85 47 86 42 107Z" fill="var(--sea-hi)" />
      <path d="m12 25 2 7 7 2-7 2-2 7-2-7-7-2 7-2Zm58 55 1.5 5 5 1.5-5 1.5-1.5 5-1.5-5-5-1.5 5-1.5Z" fill="var(--paper)" />
      <text
        x="42" y="78" textAnchor="middle" fill="var(--paper)" stroke="var(--night-700)"
        strokeWidth="7" strokeLinejoin="round" paintOrder="stroke fill" fontFamily="var(--font-num)" fontWeight="400" fontSize="72"
      >{digit}</text>
    </svg>
  );
}

/** Compact Nen-arena controls and training symbols for the standalone arena prototype. */
export function ArenaGlyph({ name, size = 24, className = "" }) {
  const art = {
    ten: (
      <>
        <path
          d="m12 2.1 8 3.1v5.7c0 5.1-3.1 9.2-8 11-4.9-1.8-8-5.9-8-11V5.2Z"
          fill="currentColor"
          fillOpacity=".13"
        />
        <path d="M4.1 8.1c2.3 1.6 5.3 2.1 8.2 1.4 2.6-.6 5-.2 7.6 1.4M4.7 12.1c2.1 1.4 4.6 1.8 6.8 1.2 2.8-.7 5.2-.2 7.8 1.4" strokeWidth="1.2" />
        <path d="M6.1 16c2-.5 3.9-.3 5.9.7 2.1 1 4 .9 5.9.1" strokeWidth="1.15" opacity=".78" />
      </>
    ),
    zetsu: (
      <>
        <path d="M3.1 12.2C5.4 7.2 8.5 4.4 12 4.4s6.6 2.8 8.9 7.8c-2.3 5-5.4 7.4-8.9 7.4s-6.6-2.4-8.9-7.4Z" fill="currentColor" fillOpacity=".12" />
        <path d="M5.2 12.3c2.2 2.2 4.5 3.2 6.8 3.2s4.6-1 6.8-3.2" strokeWidth="1.7" />
        <path d="M7.5 8.1 5.8 6.4m10.7 1.7 1.7-1.7M12 3.2v2" strokeWidth="1.25" opacity=".74" />
        <path d="m8 12 8 0" strokeWidth="1.15" opacity=".56" />
      </>
    ),
    ren: (
      <>
        <path d="M12 21.3c-3.8-2.7-5.7-6-5.7-9.9 0-3.6 2.1-6.8 5.7-8.7 3.6 1.9 5.7 5.1 5.7 8.7 0 3.9-1.9 7.2-5.7 9.9Z" fill="currentColor" fillOpacity=".16" />
        <path d="M12 19.8V6.1m-4 9.1c-2.1-2.6-2.8-5.2-2.1-7.8m8.1 7.8c2.1-2.6 2.8-5.2 2.1-7.8M8.2 6.2c-.7-1.2-.7-2.3-.2-3.4M15.8 6.2c.7-1.2.7-2.3.2-3.4" />
        <path d="m12 2 1.8 3-1.8 2.8-1.8-2.8Z" fill="currentColor" stroke="none" />
        <path d="M8.6 21.3h6.8" strokeWidth="1.25" />
      </>
    ),
    hatsu: (
      <>
        <path d="m7.1 16.8-2.2-2.1-1.2-4.4 2.7-1.7 2.3 1.3-.1-3.3c0-1.7 2.4-2.1 2.8-.4l.4 2.2.5-4c.2-1.7 2.6-1.5 2.5.2l-.2 4.1 1.2-2.9c.6-1.5 2.8-.7 2.2.8l-1 3 1.8-1.2c1.5-.9 2.6 1.1 1.2 2l-2.4 1.7.8 2.5-3.8 4.1-5.8.5Z" fill="currentColor" fillOpacity=".18" />
        <path d="M2.2 7.7 4.3 5.5M4.9 4.4 5.7 2M18.2 4.3l1.4-2.1M20.2 7.2l2.1-.7M6.2 20.3 4.5 22m11.6-1.9 1.9 1.5" strokeWidth="1.45" />
        <path d="m9.2 12.3 2.8 1.7 3.8-2.5m-5.1 5.7 3.4-3.2" strokeWidth="1.2" />
      </>
    ),
    gyo: (
      <>
        <path d="M1.4 12C4.5 7.2 8.1 4.8 12 4.8S19.5 7.2 22.6 12C19.5 16.8 15.9 19.2 12 19.2S4.5 16.8 1.4 12Z" fill="currentColor" fillOpacity=".1" />
        <path d="M1.4 12C4.5 7.2 8.1 4.8 12 4.8S19.5 7.2 22.6 12C19.5 16.8 15.9 19.2 12 19.2S4.5 16.8 1.4 12Z" />
        <circle cx="12" cy="12" r="4.2" />
        <path d="m12 8.7 2.1 3.3-2.1 3.3-2.1-3.3Z" fill="currentColor" stroke="none" />
        <path d="M12 2v1.4m-7.1 1.5 1 1M19.1 4.9l-1 1M12 20.6V22" strokeWidth="1.2" opacity=".76" />
      </>
    ),
    ken: (
      <>
        <path d="m12 2.1 8.4 3.4v5.4c0 5.2-3.3 9.3-8.4 11-5.1-1.7-8.4-5.8-8.4-11V5.5Z" fill="currentColor" fillOpacity=".2" strokeWidth="2" />
        <path d="M7.1 9.8h9.8M7.4 13.2h9.2" strokeWidth="1.9" />
        <path d="m12 6.7 1.5 4.1 3.4 1.2-3.4 1.3-1.5 4.1-1.5-4.1-3.4-1.3 3.4-1.2Z" fill="currentColor" strokeWidth="1.05" />
      </>
    ),
    en: (
      <>
        <circle cx="12" cy="12" r="2.2" fill="currentColor" stroke="none" />
        <path d="M7.3 8.6a5.1 5.1 0 0 0 0 6.8M16.7 8.6a5.1 5.1 0 0 1 0 6.8" strokeWidth="1.45" />
        <path d="M4 6.1a9 9 0 0 0 0 11.8M20 6.1a9 9 0 0 1 0 11.8" strokeWidth="1.25" opacity=".8" />
        <path d="M2.1 3.8 4.3 6M21.9 3.8 19.7 6" strokeWidth="1.15" opacity=".72" />
      </>
    ),
    map: (
      <>
        <path d="m3.2 5.2 5.6-2 6.4 2 5.6-2v15.6l-5.6 2-6.4-2-5.6 2Z" fill="currentColor" fillOpacity=".14" />
        <path d="m3.2 5.2 5.6-2 6.4 2 5.6-2v15.6l-5.6 2-6.4-2-5.6 2Z" />
        <path d="M8.8 3.2v15.6m6.4-13.6v15.6" strokeWidth="1.2" opacity=".76" />
        <path d="M5.4 15.8c1.6-3.1 3.2-3.9 4.9-2.7 1.7 1.1 3.4.3 5-2.4" strokeWidth="1.35" />
        <circle cx="5.4" cy="15.8" r="1" fill="currentColor" stroke="none" />
        <path d="m15.2 9.2 1.8 1.5-1.8 1.6-1.8-1.6Z" fill="currentColor" stroke="none" />
      </>
    ),
    arena: (
      <>
        <path d="M3.1 10.4c0-4.3 4-7.7 8.9-7.7s8.9 3.4 8.9 7.7v4.2c0 4.3-4 7.7-8.9 7.7s-8.9-3.4-8.9-7.7Z" fill="currentColor" fillOpacity=".12" />
        <path d="M3.1 10.4c0-4.3 4-7.7 8.9-7.7s8.9 3.4 8.9 7.7v4.2c0 4.3-4 7.7-8.9 7.7s-8.9-3.4-8.9-7.7Z" />
        <ellipse cx="12" cy="12.5" rx="5.7" ry="3.5" />
        <path d="M6.5 9.5v-2m3.2 1.1V6.2m4.6 1.3v-1.3m3.2 3.3v-2" strokeWidth="1.2" opacity=".75" />
        <path d="M8.5 12.5h7M12 10.8v3.4" strokeWidth="1.2" opacity=".75" />
      </>
    ),
    route: (
      <>
        <path d="M4 18.5c2.1-4.8 4.2-7.4 6.3-7.7 2.2-.3 3 3.8 5.2 3.5 1.7-.2 3-2 4.5-5.3" strokeWidth="1.8" />
        <path d="m17.8 7.3 2.6 1.5-1.4 2.7" strokeWidth="1.35" />
        <circle cx="4" cy="18.5" r="2.1" fill="currentColor" />
        <circle cx="10.3" cy="10.8" r="2.1" fill="currentColor" />
        <circle cx="15.5" cy="14.3" r="2.1" fill="currentColor" />
        <path d="M4 18.5h.1m6.2-7.7h.1m5.2 3.5h.1" stroke="var(--paper)" strokeWidth="1.2" />
      </>
    ),
    retry: (
      <>
        <path d="M19.3 8.5A8.1 8.1 0 1 0 20 13" strokeWidth="1.8" />
        <path d="m19.2 3.7.2 5.4-5.2-.5" strokeWidth="1.8" />
        <path d="M11.4 8.2 15.2 12l-3.8 3.8" strokeWidth="1.15" opacity=".72" />
      </>
    ),
    trophy: (
      <>
        <path d="M7.1 4.2h9.8v4.9c0 3.5-2 6.2-4.9 6.2s-4.9-2.7-4.9-6.2Z" fill="currentColor" fillOpacity=".16" />
        <path d="M7.1 4.2h9.8v4.9c0 3.5-2 6.2-4.9 6.2s-4.9-2.7-4.9-6.2ZM7.1 6H4.3v2.1c0 2.8 1.7 4.6 4.1 4.6m8.5-6.7h2.8v2.1c0 2.8-1.7 4.6-4.1 4.6M12 15.3v3.2M8.5 20.4h7" strokeWidth="1.55" />
        <path d="m12 6.1 1.1 2.1 2.3.3-1.7 1.6.4 2.3-2.1-1.1-2.1 1.1.4-2.3-1.7-1.6 2.3-.3Z" fill="currentColor" stroke="none" />
      </>
    ),
    arrow: (
      <>
        <path d="M3.1 12h16.2" strokeWidth="1.9" />
        <path d="m13.8 5.8 6.2 6.2-6.2 6.2" strokeWidth="1.9" />
        <path d="M3.1 8.5v7" strokeWidth="1.15" opacity=".68" />
      </>
    ),
    book: (
      <>
        <path d="M3.1 5.4c2.8-.9 5.7-.5 8.9 1.2v14c-3.2-1.7-6.1-2.1-8.9-1.2Z" fill="currentColor" fillOpacity=".13" />
        <path d="M20.9 5.4c-2.8-.9-5.7-.5-8.9 1.2v14c3.2-1.7 6.1-2.1 8.9-1.2Z" fill="currentColor" fillOpacity=".13" />
        <path d="M12 6.6v14M3.1 5.4c2.8-.9 5.7-.5 8.9 1.2 3.2-1.7 6.1-2.1 8.9-1.2v14c-2.8-.9-5.7-.5-8.9 1.2-3.2-1.7-6.1-2.1-8.9-1.2Z" />
        <path d="M5.8 9.2c1.4-.2 2.7 0 4 .7m8.4-.7c-1.4-.2-2.7 0-4 .7" strokeWidth="1.1" opacity=".72" />
      </>
    ),
    trainer: (
      <>
        <path d="m2.4 8 9.6-4 9.6 4-9.6 4Z" fill="currentColor" fillOpacity=".19" />
        <path d="m2.4 8 9.6-4 9.6 4-9.6 4Z" />
        <path d="M6.1 10.1v4.3c2.9 2.2 8.9 2.2 11.8 0v-4.3M21.6 8v7.1" strokeWidth="1.5" />
        <circle cx="21.6" cy="16.5" r="1.2" fill="currentColor" stroke="none" />
        <path d="M8.1 18.4h7.8" strokeWidth="1.4" />
      </>
    ),
    lock: (
      <>
        <rect x="4.1" y="10" width="15.8" height="11" rx="1.9" fill="currentColor" fillOpacity=".16" />
        <path d="M7.2 10V7.5a4.8 4.8 0 0 1 9.6 0V10M4.1 10h15.8v11H4.1Z" />
        <circle cx="12" cy="15.1" r="1.3" fill="currentColor" stroke="none" />
        <path d="M12 16.4v2.2" strokeWidth="1.3" />
      </>
    ),
  };

  return (
    <GlyphSvg size={size} className={className}>
      {art[name] || art.ten}
    </GlyphSvg>
  );
}

/** Rich, cut-paper arena action illustrations sized like BeatSticker. */
export function ArenaSticker({ kind, className = "" }) {
  const paper = "var(--paper)";
  const paperShade = "var(--paper-3)";
  const gold = "var(--sun)";
  const goldHi = "var(--sun-hi)";
  const ink = "var(--ink-900)";
  const coral = "var(--coral)";
  const coralDeep = "var(--coral-deep)";
  const sea = "var(--sea)";
  const seaHi = "var(--sea-hi)";
  const pink = "var(--pink)";
  const pinkHi = "var(--pink-hi)";
  const violet = "var(--violet)";
  const marks = {
    knife: (
      <>
        <path d="M8 13 22 1.5 19 10 11 16Z" fill={paper} />
        <path d="m10 15 12-13.5L19 10l-8 6Z" fill={seaHi} stroke="none" />
        <path d="m7 14 3 3-6 6-3-3Z" fill={violet} />
        <path d="m5 12 1.5-1.5 7 7L12 19Z" fill={gold} />
        <path d="M5 4v5M2.5 6.5h5M19 15v6m-3-3h6" stroke={goldHi} strokeWidth="1.6" />
      </>
    ),
    book: (
      <>
        <path d="M1 5q5-2 11 1 6-3 11-1v15q-6-2-11 1-5-3-11-1Z" fill={coralDeep} />
        <path d="M3 3q5-1 9 2 4-3 9-2v14q-5-1-9 2-4-3-9-2Z" fill={paper} />
        <path d="M12 5v14M5.5 7l4 1m-4 2 4 1m-4 2 4 1" />
        <path d="M15 4v9l2-2 2 1V3Z" fill={gold} />
      </>
    ),
    fish: (
      <>
        <path d="M6 9Q8 4 15 4l-1 4M7 16l6 4-1-4" fill={violet} />
        <path d="M1 12Q7 2 17 10l5-4-1 6 1 6-5-4Q8 22 1 12Z" fill={paper} />
        <path d="M7 7q4 5 0 10m3-5h7m-4-3v6" stroke={violet} />
        <circle cx="5" cy="11.5" r="1.3" fill={coral} />
        <path d="M3 20h5m8-17h4m-1 17h3" stroke={seaHi} strokeWidth="1.6" />
      </>
    ),
    palm: (
      <>
        <path d="M7 21 1.7 14q-1-2.8 1.7-2.8l3 2.5-1.7-8q0-2.3 2.5-1.7l2.3 6-1-7q.4-2.6 2.9-1.3l1.4 8 .5-7q1.3-2 2.8-.1L16 11l2.1-5.3q2-1.8 2.8.6L19 17l-3 5Z" fill={paper} />
        <path d="m12 12 1 3 3 1-3 1-1 3-1-3-3-1 3-1Z" fill={gold} stroke={coralDeep} />
        <path d="m2 5 1 3m17 12 2-3" stroke={goldHi} strokeWidth="1.8" />
      </>
    ),
    track: (
      <>
        <path d="M2 12Q12-3 22 12Q12 27 2 12Z" fill={paper} />
        <circle cx="12" cy="12" r="5" fill={violet} />
        <circle cx="12" cy="12" r="2.5" fill={ink} />
        <circle cx="13.6" cy="10.6" r="1.25" fill={paper} stroke="none" />
        <path d="M6 2H2v4M18 2h4v4M6 22H2v-4M18 22h4v-4" stroke={gold} strokeWidth="1.8" />
        <path d="M12 1v3M12 20v3M0 12h3M21 12h3" stroke={coral} strokeWidth="1.7" />
      </>
    ),
    coinShot: (
      <>
        <path d="M2.2 8.4c4.5-2.2 8.2-2.4 11.2-1.1M1 13.2c3.4-1.4 6.4-1.5 9-.4M3.3 18c2.6-1 5.1-1.1 7.5-.5" stroke={seaHi} strokeWidth="2.1" />
        <ellipse cx="15.7" cy="12.4" rx="6.4" ry="8.6" transform="rotate(-30 15.7 12.4)" fill={gold} />
        <ellipse cx="15.7" cy="12.4" rx="4.1" ry="7.1" transform="rotate(-30 15.7 12.4)" fill={goldHi} stroke={ink} strokeWidth="1.1" />
        <path d="m15.7 7.5 1.2 3.2 2.7 1.1-2.7 1-1.2 3.5-1.2-3.5-2.7-1 2.7-1.1Z" fill={coral} strokeWidth=".75" />
        <path d="M19.6 4.1 22 2.7m-1.1 5 2.4.1M12 2.1l.3 2.3" stroke={gold} strokeWidth="1.6" />
      </>
    ),
    gum: (
      <>
        <path d="M4 19.7c-1.4-2.6-.8-5.9 1.8-7.2 2.1-1.1 4.2.3 4.7 2.3l1.4 4.5-3.1 1.8Z" fill={paper} />
        <path d="M4.4 15.9 5.2 8.5c.2-2 2.8-2 3 .1l.2 4.2.9-6.6c.3-2.2 3-1.8 2.8.4l-.5 6.5 1.3-5.2c.5-2 3-1.4 2.6.6l-1.1 6 1.7-3.3c.9-1.8 3.2-.7 2.4 1.1l-2.3 5.5c-1 2.3-3 3.8-5.4 4.2" fill={paper} />
        <path d="M9.5 14.6c3.5-2.1 6.4-3.7 8.6-3 2.6.8 3.1 3.1 5.1 3.6" fill="none" stroke={pink} strokeWidth="2.4" />
        <path d="M9.5 16.4c4-1.3 6.9-1.7 8.4-.2 1 1 1 2.8 2.6 3.5" fill="none" stroke={pinkHi} strokeWidth="1.15" />
        <path d="m21.3 18.9 1.1-2.6 1.4 2.5 2.2.5-2.1 1.1-.2 2.3-1.3-1.8-2.2.2Z" fill={gold} strokeWidth=".85" />
        <path d="M3 21.2 1.4 22m7.7-1.6 1.8 1.1" stroke={coral} strokeWidth="1.4" />
      </>
    ),
    vanish: (
      <>
        <path d="M6.4 19c1.7-2.1 3.9-3.1 6.1-3.1s4.4 1 6.1 3.1" fill="none" stroke={paper} strokeWidth="1.5" strokeDasharray="2.4 2.2" />
        <path d="M8.1 16.4c-1.6-2.1-1.9-5-.7-7.4 1-2 2.8-3.3 5.1-3.3s4.1 1.3 5.1 3.3c1.2 2.4.9 5.3-.7 7.4" fill="none" stroke={paper} strokeWidth="1.6" strokeDasharray="3 2.3" />
        <path d="M5 12.9c-2.3-.7-3-2.5-1.9-4.1M19.1 8.8c1.1-1.6 2.4-1.7 3.6-.6M7.4 5.5c-.5-1.6.3-2.8 1.7-3.2M15.9 3c.7-1.4 2-1.8 3.3-1" fill="none" stroke={seaHi} strokeWidth="1.5" opacity=".74" />
        <path d="M10.1 11.3 12 13l1.9-1.7M10.9 15.5h2.2" stroke={violet} strokeWidth="1.2" opacity=".75" />
        <circle cx="5.1" cy="17.9" r="1.2" fill={gold} opacity=".68" />
        <circle cx="20.2" cy="15.2" r=".9" fill={pink} opacity=".55" />
      </>
    ),
    charge: (
      <>
        <path d="M12 2.1c1.9 3 4.8 4.7 6.8 7.5 2.4 3.4 1.6 7.9-1.9 10.1-1.5 1-3.2 1.4-4.9 1.4s-3.4-.4-4.9-1.4c-3.5-2.2-4.3-6.7-1.9-10.1C7.2 6.8 10.1 5.1 12 2.1Z" fill={gold} />
        <path d="M12 5.1c.9 2.1 2.9 3.5 4 5.5 1.4 2.5.6 5.4-1.6 6.6-1.4.8-3.4.8-4.8 0-2.2-1.2-3-4.1-1.6-6.6 1.1-2 3.1-3.4 4-5.5Z" fill={goldHi} />
        <path d="M12 8.5 14 12l-2 1.2 1.2 2.6-4-3.9 2-1.2Z" fill={coral} strokeWidth=".75" />
        <path d="M3.2 6.5 1 4.8m3.2 11.6L1.5 18m19.3-1.6 2.5 1.6M20 6.4l2.3-1.7M12 1.2v-2" stroke={goldHi} strokeWidth="1.7" />
        <path d="m5.2 3.3 1.2 1.8m12.4-1.8-1.2 1.8" stroke={paper} strokeWidth="1.25" />
      </>
    ),
    weak: (
      <>
        <path d="M2.1 18.5c2.5-1.7 5.1-2 7.7-.9 2.6 1.1 5.2 1.2 7.8.2 2.3-.9 4.1-.7 5.5.6" fill="none" stroke={sea} strokeWidth="2.2" />
        <path d="M7 7.7 12 5.4l5 2.3v5.1c0 3.1-2 5.7-5 7-3-1.3-5-3.9-5-7Z" fill={paperShade} />
        <path d="M7 7.7 12 5.4l5 2.3v5.1c0 3.1-2 5.7-5 7-3-1.3-5-3.9-5-7Z" fill="none" stroke={ink} strokeWidth="1.25" strokeDasharray="2.4 1.8" />
        <path d="m8.2 9.8 3.8 1.5 3.8-1.5M12 11.3v6.4" stroke={coral} strokeWidth="1.15" opacity=".78" />
        <path d="M9 17.3 4.6 14l-2.8 3.5 4.3 3.3 4.2-1.1ZM15 17.8l4.4-3.3 2.8 3.5-4.3 3.3-4.2-1.1Z" fill={pink} />
        <path d="M5.2 18.2 8.4 19m10.4-.8-3.2.8" stroke={paper} strokeWidth="1.1" opacity=".8" />
      </>
    ),
    smash: (
      <>
        <path d="m1.5 13.2 4.2-1.5-2.3-3.9 4.6.9-.2-4.6 3.7 2.6L13.6 2l2.2 4.4 3.6-2.4-.2 4.8 4.7-1.1-2.4 4 4.1 1.7-4.2 1.6 2.2 3.7-4.6-.8.2 4.5-3.6-2.5-2.2 4.1-2.2-4.2-3.8 2.5.3-4.6-4.8 1 2.4-3.8Z" fill={gold} />
        <path d="m7.7 15.7-2.2-3.8 2.4-3.8 3.8-1.3 5.5 1.2 3.5 3.8-1.5 5.6-4.8 3-5.4-1.4Z" fill={coral} />
        <path d="M9.1 13.9 8.3 8.6l3.4-1.8 2.5 2.1 1.5-2.3 3 2.4-.8 5.4-3.2 3.4-3.7-.3Z" fill={coralDeep} />
        <path d="m12.1 9.1 2.1 2.2 2.9-1.1m-5.1 1.1-2.2 2.3m6.7 1.1-2.4.6" stroke={paper} strokeWidth="1.3" />
        <path d="M3.1 5.5 1.8 3m20.1 4.2 1.6-2M4.8 21l-2 1.2m17.7-1.4 1.8 1.1" stroke={seaHi} strokeWidth="1.55" />
      </>
    ),
  };

  return (
    <GlyphSvg size={88} className={"beat-sticker arena-sticker " + className} stroke={ink} strokeWidth="1.1">
      {marks[kind] || marks.coinShot}
    </GlyphSvg>
  );
}

/** Compact finale utility silhouettes for the standalone Nen flow. */
export function FinaleGlyph({ name, size = 24, className = "" }) {
  const art = {
    lighthouse: (
      <>
        <path d="M8.4 20.8h7.2M7.3 22h9.4" strokeWidth="1.35" />
        <path d="M10 8.2h4l1.7 12.6H8.3Z" fill="currentColor" fillOpacity=".1" />
        <path d="M10 8.2h4l1.4-2.1H8.6Z" />
        <path d="M10.2 6.1a1.8 1.8 0 0 1 3.6 0" />
        <path d="M12 4.2V2.4M8.3 3.8 6.5 2.7M15.7 3.8l1.8-1.1" strokeWidth="1.2" />
        <path d="M9.8 11.5h4.4M9.4 15.4h5.2" strokeWidth="1.15" opacity=".78" />
        <path d="M2.4 18.2c1.6-1.1 3.1-1.1 4.7 0 1.5 1.1 3.1 1.1 4.6 0 1.6-1.1 3.2-1.1 4.7 0 1.6 1.1 3.2 1.1 4.9 0" strokeWidth="1.3" />
      </>
    ),
    envelope: (
      <>
        <rect x="3.1" y="5.3" width="17.8" height="13.4" rx="1.5" fill="currentColor" fillOpacity=".08" />
        <path d="m3.7 6.2 8.3 6.5 8.3-6.5M3.7 18.1l6.1-5.4m10.5 5.4-6.1-5.4" />
        <circle cx="12" cy="13.4" r="2.6" fill="currentColor" fillOpacity=".2" />
        <path d="m12 11.6.8 1.1 1.4.1-1 1 .3 1.3-1.5-.7-1.2.7.3-1.3-1-1 1.4-.1Z" fill="currentColor" stroke="none" />
      </>
    ),
    medal: (
      <>
        <path d="M7.1 2.4h4.4l.8 8.1-3.7 1.4L6.3 3.8Z" fill="currentColor" fillOpacity=".14" />
        <path d="M16.9 2.4h-4.4l-.8 8.1 3.7 1.4 2.3-8.1Z" fill="currentColor" fillOpacity=".14" />
        <path d="M7.1 2.4h4.4l.8 8.1-3.7 1.4L6.3 3.8ZM16.9 2.4h-4.4l-.8 8.1 3.7 1.4 2.3-8.1Z" />
        <circle cx="12" cy="14.5" r="6.4" fill="currentColor" fillOpacity=".12" />
        <circle cx="12" cy="14.5" r="6.4" />
        <path d="m12 10.4 1.2 2.7 2.9.3-2.2 1.9.7 2.8-2.6-1.5-2.6 1.5.7-2.8-2.2-1.9 2.9-.3Z" fill="currentColor" stroke="none" />
      </>
    ),
    equipment: (
      <>
        <path d="m4.3 4.3 15.4 15.4" strokeWidth="1.8" />
        <path d="m4.3 4.3 3.1.8 12.3 12.3-1.6 1.6L5.8 6.7Z" fill="currentColor" fillOpacity=".1" strokeWidth="1.05" />
        <path d="m3.2 3.2 3.1 3.1M17.8 17.8l3 3" strokeWidth="1.4" />
        <path d="m19.7 4.3-15.4 15.4" strokeWidth="1.8" />
        <path d="m19.7 4.3-3.1.8L4.3 17.4l1.6 1.6L18.2 6.7Z" fill="currentColor" fillOpacity=".08" strokeWidth="1.05" />
        <path d="m20.8 3.2-3.1 3.1M6.2 17.8l-3 3" strokeWidth="1.4" />
        <path d="m12 6.4 7.1 2.8v4.4c0 4.2-2.9 7.5-7.1 9-4.2-1.5-7.1-4.8-7.1-9V9.2Z" fill="currentColor" fillOpacity=".14" />
        <path d="m12 6.4 7.1 2.8v4.4c0 4.2-2.9 7.5-7.1 9-4.2-1.5-7.1-4.8-7.1-9V9.2Z" />
        <path d="m12 10 1.1 2.4 2.6.3-1.9 1.8.5 2.5-2.3-1.3-2.3 1.3.5-2.5-1.9-1.8 2.6-.3Z" fill="currentColor" strokeWidth="1" />
      </>
    ),
    album: (
      <>
        <path d="M3.1 5.5c2.8-.8 5.8-.4 8.9 1.3v14c-3.1-1.7-6.1-2.1-8.9-1.2Z" fill="currentColor" fillOpacity=".1" />
        <path d="M20.9 5.5c-2.8-.8-5.8-.4-8.9 1.3v14c3.1-1.7 6.1-2.1 8.9-1.2Z" fill="currentColor" fillOpacity=".1" />
        <path d="M3.1 5.5c2.8-.8 5.8-.4 8.9 1.3v14c-3.1-1.7-6.1-2.1-8.9-1.2ZM20.9 5.5c-2.8-.8-5.8-.4-8.9 1.3v14c3.1-1.7 6.1-2.1 8.9-1.2ZM12 6.8v14" />
        <path d="M5.8 9.3h4.1v5.1H5.8ZM14.1 9.3h4.1v5.1h-4.1Z" strokeWidth="1.15" />
        <path d="M6.8 17h2.3m6 0h2.3" strokeWidth="1.1" opacity=".72" />
      </>
    ),
    external: (
      <>
        <path d="M13.1 4.1h6.8v6.8M19.5 4.5l-8.4 8.4" strokeWidth="1.8" />
        <path d="M18.1 13.1v5.3a1.7 1.7 0 0 1-1.7 1.7H5.6a1.7 1.7 0 0 1-1.7-1.7V7.6a1.7 1.7 0 0 1 1.7-1.7h5.3" />
        <path d="M14.6 4.1h5.3v5.3" strokeWidth="1.25" opacity=".72" />
      </>
    ),
    spark: (
      <>
        <path d="m12 2.1 1.4 4.2 4.2 1.4-4.2 1.4-1.4 4.2-1.4-4.2-4.2-1.4 4.2-1.4Z" fill="currentColor" fillOpacity=".16" />
        <path d="m12 2.1 1.4 4.2 4.2 1.4-4.2 1.4-1.4 4.2-1.4-4.2-4.2-1.4 4.2-1.4ZM5.1 14.7l.8 2.1 2.1.8-2.1.8-.8 2.1-.8-2.1-2.1-.8 2.1-.8ZM18.5 13.7l.6 1.6 1.6.6-1.6.6-.6 1.6-.6-1.6-1.6-.6 1.6-.6Z" />
      </>
    ),
    ball: (
      <>
        <circle cx="12" cy="12" r="7.4" fill="currentColor" fillOpacity=".1" />
        <circle cx="12" cy="12" r="7.4" />
        <path d="M5.7 8.2c2.1 1.1 3.9 1.3 5.4.6 1.6-.7 2.6-2.1 3.1-4.1M18.3 8.2c-2.1 1.1-3.9 1.3-5.4.6-1.6-.7-2.6-2.1-3.1-4.1M5.7 15.8c2.1-1.1 3.9-1.3 5.4-.6 1.6.7 2.6 2.1 3.1 4.1M18.3 15.8c-2.1-1.1-3.9-1.3-5.4-.6-1.6.7-2.6 2.1-3.1 4.1" strokeWidth="1.15" />
        <path d="M12 4.6v14.8M4.6 12h14.8" strokeWidth="1.05" opacity=".62" />
      </>
    ),
  };

  return (
    <GlyphSvg size={size} className={className}>
      {art[name] || art.spark}
    </GlyphSvg>
  );
}

/** Colorful 88px court cut-ins for the playable Nen finale. */
export function CourtSticker({ kind, className = "" }) {
  const paper = "var(--paper)";
  const ink = "var(--ink-900)";
  const sun = "var(--sun)";
  const sunHi = "var(--sun-hi)";
  const sunDeep = "var(--sun-deep)";
  const coral = "var(--coral)";
  const coralDeep = "var(--coral-deep)";
  const sea = "var(--sea)";
  const seaHi = "var(--sea-hi)";
  const leaf = "var(--leaf)";
  const pink = "var(--pink)";
  const pinkHi = "var(--pink-hi)";
  const violet = "var(--violet)";
  const violetHi = "var(--violet-hi)";
  const sky = "var(--sky)";
  const marks = {
    serve: (
      <>
        <path d="M1.1 16.1c2.8-3.6 5.6-4.8 8.2-4.5" fill="none" stroke={seaHi} strokeWidth="1.9" />
        <path d="M1.5 19.2c2.6-1.7 5.3-2.1 8-.9" fill="none" stroke={violetHi} strokeWidth="1.2" />
        <path d="m2.1 10.5 2.7-1.6M5.8 6.8 5 4.3" stroke={pink} strokeWidth="1.25" />
        <circle cx="15.5" cy="11.2" r="6.1" fill={sun} />
        <path d="M10.2 8.1c2.2 1.1 3.8 2.8 4.7 5.2M12.3 5.6c2.9 1.3 4.9 3.6 5.7 6.4M11.1 13.2c1.8 1.9 4.1 2.8 6.8 2.6" fill="none" stroke={violet} strokeWidth="1.8" />
        <path d="M18.7 7.1c1.1 1.2 1.8 2.6 2.1 4.3" fill="none" stroke={violetHi} strokeWidth="1.1" />
        <path d="m20.3 4.5 1.1-2.2 1 2.2 1.5.4-1.5.7-1 2.1-1.1-2.1-1.4-.7Z" fill={sunHi} strokeWidth=".75" />
        <path d="M13 7.4a2.2 2.2 0 0 1 2.3-1.1" fill="none" stroke={paper} strokeWidth="1.2" />
      </>
    ),
    spike: (
      <>
        <path d="M9.4 21c-2.7-.8-4.2-2.7-4.2-5 0-1.8.8-3.3 2-4.6-.1 2 .8 3.3 2.1 3.8-.2-3.4 1.2-6.1 3.4-8.4.1 3.1 2.1 4.2 2.8 6.5 1.9-1.5 3.7-1.8 5.3-.4-1.5 1.2-2.1 2.9-1.6 4.8-1.6 2.4-4.1 3.4-7.2 3.3Z" fill={coral} />
        <path d="M8.2 19.2c-1.2-1.6-1-3.2.4-4.7.7 1.5 1.5 2.2 2.4 2.4-.2-2.1.4-3.8 1.5-5.3.6 2 1.9 3 3.3 3.4.7 1.7.1 3.2-1.5 4.4-1.6 1.1-3.8 1-6.1-.2Z" fill={sunDeep} />
        <circle cx="15" cy="10.8" r="5.3" fill={sunDeep} />
        <path d="M10.8 8.8c2 1 3.3 2.3 4 4.2M13.3 6c2.1 1 3.7 2.7 4.3 4.8M11.1 12.6c1.5 1.5 3.4 2.2 5.7 2" fill="none" stroke={coralDeep} strokeWidth="1.45" />
        <path d="M13.2 8.4a1.8 1.8 0 0 1 1.9-.9" fill="none" stroke={sunHi} strokeWidth="1.2" />
        <path d="m21.1 6.8 1-2.5 1 2.5 1.1.5-1.1.5-1 2.5-1-2.5-1.1-.5ZM3.4 9.2 4 7.6l.7 1.6 1.5.5-1.5.5L4 11.8l-.6-1.6-1.5-.5Z" fill={sunHi} strokeWidth=".7" />
      </>
    ),
    relay: (
      <>
        <circle cx="5.6" cy="12.2" r="4.8" fill={violet} fillOpacity=".2" stroke={violetHi} strokeWidth="1.1" />
        <circle cx="18.4" cy="12.2" r="4.8" fill={sea} fillOpacity=".2" stroke={seaHi} strokeWidth="1.1" />
        <path d="m4.1 7.5-.7-2.6 2.2 1.4 2.3-1.4-.8 2.7M15.9 7.5l-.8-2.6 2.3 1.4 2.2-1.4-.7 2.7" fill={violet} />
        <path d="M3.6 10.1c.4-2 1.9-3 3.8-2.8 2.1.2 3.2 2.4 2.9 4.9-.3 2.7-1.9 4.5-4.2 4.5-2.2 0-3.1-2.1-2.5-6.6Z" fill={pink} />
        <path d="M20.4 10.1c-.4-2-1.9-3-3.8-2.8-2.1.2-3.2 2.4-2.9 4.9.3 2.7 1.9 4.5 4.2 4.5 2.2 0 3.1-2.1 2.5-6.6Z" fill={leaf} />
        <circle cx="4.9" cy="11.1" r=".75" fill={ink} stroke="none" />
        <circle cx="7.2" cy="11.1" r=".75" fill={ink} stroke="none" />
        <circle cx="16.8" cy="11.1" r=".75" fill={ink} stroke="none" />
        <circle cx="19.1" cy="11.1" r=".75" fill={ink} stroke="none" />
        <path d="M5.1 14.1h1.8m12 0h-1.8" stroke={ink} strokeWidth=".85" />
        <text x="5.9" y="15.2" textAnchor="middle" fontFamily="var(--font-num)" fontSize="4.5" fontWeight="700" fill={ink} stroke="none">1</text>
        <text x="18.1" y="15.2" textAnchor="middle" fontFamily="var(--font-num)" fontSize="4.5" fontWeight="700" fill={ink} stroke="none">2</text>
        <circle cx="12" cy="9.3" r="2.1" fill={sun} />
        <path d="M10.2 9.3h3.6M12 7.5c.6.7.9 1.3.9 1.8s-.3 1.1-.9 1.8" fill="none" stroke={coral} strokeWidth=".8" />
        <path d="M8.9 10.4c.9-.7 1.6-1 2.2-1.1m3.9 1.1c-.9-.7-1.6-1-2.2-1.1" fill="none" stroke={paper} strokeWidth="1" />
      </>
    ),
    fusion: (
      <>
        <circle cx="6.8" cy="12" r="3.9" fill={violet} fillOpacity=".3" />
        <circle cx="17.2" cy="12" r="3.9" fill={sea} fillOpacity=".3" />
        <path d="M3.8 8.4c-1.3 1.1-1.9 2.3-1.9 3.6s.6 2.5 1.9 3.6M20.2 8.4c1.3 1.1 1.9 2.3 1.9 3.6s-.6 2.5-1.9 3.6" fill="none" stroke={violetHi} strokeWidth="1.2" />
        <path d="m4.1 12 2.2-2.1v4.2ZM19.9 12l-2.2-2.1v4.2Z" fill={sunHi} strokeWidth=".65" />
        <circle cx="12" cy="12" r="5.2" fill={coral} />
        <path d="m12 7.1 1.2 3.2 3.2 1.2-3.2 1.2-1.2 3.2-1.2-3.2-3.2-1.2 3.2-1.2Z" fill={sunHi} strokeWidth=".8" />
        <path d="M10.3 7.8c.5-.7 1.1-1.1 1.7-1.3m1.7 1.3c-.5-.7-1.1-1.1-1.7-1.3" fill="none" stroke={paper} strokeWidth="1.05" />
        <path d="m12 2.2.6 1.7 1.7.6-1.7.6-.6 1.7-.6-1.7-1.7-.6 1.7-.6Z" fill={pinkHi} strokeWidth=".55" />
      </>
    ),
    return: (
      <>
        <path d="M3 17.8c3.1-5.4 7.2-8.8 11.9-9.8 3.3-.7 5.3.2 6.4 2.3" fill="none" stroke={sun} strokeWidth="2" />
        <path d="m4.2 13.4-1.4 4.5 4.7-.6" fill={sun} strokeWidth=".85" />
        <path d="M7.2 6.7c2.5-2.1 5.5-3.1 8.8-2.6" fill="none" stroke={pinkHi} strokeWidth="1.2" />
        <circle cx="16" cy="10.1" r="4.8" fill={sun} />
        <path d="M12.6 8.2c1.6.8 2.8 2 3.4 3.7M14.4 5.8c1.8.9 3.1 2.3 3.6 4.1M13 11.3c1.3 1.3 2.9 1.9 4.8 1.7" fill="none" stroke={coral} strokeWidth="1.25" />
        <path d="M14.1 7.3a1.6 1.6 0 0 1 1.6-.7" fill="none" stroke={sunHi} strokeWidth="1.1" />
        <path d="M20.1 16.4c-2.5 2-5.4 2.8-8.2 2.5" fill="none" stroke={sky} strokeWidth="1.35" />
        <path d="m8.8 19.1-2.4.3 1.4-2" fill={sky} strokeWidth=".7" />
      </>
    ),
  };

  return (
    <GlyphSvg size={88} className={"court-sticker " + className} stroke={ink} strokeWidth="1.1">
      {marks[kind] || marks.serve}
    </GlyphSvg>
  );
}

// A nautical star chart for the last card. Its two scales and compass
// points also print as vector strokes on the player's keepsake.
export function IslandStarDial({ className }) {
  return (
    <svg viewBox="-200 -200 400 400" className={className} aria-hidden="true" focusable="false"
      fill="none" stroke="currentColor" strokeWidth=".85">
      <circle r="177" opacity=".54" />
      <circle r="171" strokeWidth="1.35" />
      <circle r="166" strokeDasharray=".8 5.2" pathLength="600" strokeWidth="4" opacity=".85" />
      <circle r="150" opacity=".4" />
      {[0, 45, 90, 135, 180, 225, 270, 315].map(angle => (
        <g key={angle} transform={`rotate(${angle})`}>
          <path d="M-10 -171Q-3 -172 0 -190Q3 -172 10 -171Q3 -170 0 -151Q-3 -170 -10 -171Z"
            fill="currentColor" stroke="none" />
          <path d="m0 -198 14 27-14 27-14-27Z" opacity=".7" />
          <path d="M-15 -157Q-41 -157 -61 -137Q-65 -165 -95 -147" opacity=".65" />
          <circle cx="-65" cy="-158" r="3.5" fill="currentColor" />
        </g>
      ))}
    </svg>
  );
}

/** One brass notch per entry, lit clockwise from the top of the dial. */
export function IslandCollectionRing({ count, total }) {
  const arc = React.useId();
  return (
    <svg className="end-count-ring" viewBox="-200 -200 400 400" fill="none" aria-hidden="true" focusable="false">
      <defs>
        <mask id={arc} style={{ maskType: "alpha" }}>
          <circle r="139" stroke="currentColor" strokeWidth="16" pathLength={total} strokeDasharray={`${count} ${total}`} />
        </mask>
      </defs>
      <g transform="rotate(-90)" stroke="currentColor" strokeWidth="9">
        <circle r="139" pathLength={total} strokeDasharray=".62 .38" opacity=".2" />
        <circle r="139" pathLength={total} strokeDasharray=".62 .38" mask={`url(#${arc})`} />
      </g>
      <g transform={`rotate(${360 * count / total})`} fill="currentColor">
        <path d="M0 -155 Q1 -141 11 -139 Q1 -137 0 -123 Q-1 -137 -11 -139 Q-1 -141 0 -155Z" />
        <circle cy="-139" r="4" fill="var(--paper)" />
      </g>
    </svg>
  );
}
