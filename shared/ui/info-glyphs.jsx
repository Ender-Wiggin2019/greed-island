import React from "react";

/* Help, notice and install glyphs shared by both editions. Bespoke Greed
 * Island line SVGs (no emoji, no stock icons); each edition's
 * IslandGlyphs.jsx re-exports them. */

function GlyphSvg({ size = 18, className = "", children }) {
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
    >
      {children}
    </svg>
  );
}

/** Brass guild seal with a question hook — help & contact */
export function HelpSealGlyph({ size = 18, className = "" }) {
  return (
    <GlyphSvg size={size} className={className}>
      <path d="M12 2.8l2.2 1.6 2.7-.2 1 2.5 2.4 1.3-.5 2.7 1.3 2.4-2 1.8-.2 2.7-2.6.7-1.6 2.2-2.7-.7-2.5 1.1-1.7-2.1-2.7-.5-.4-2.7-2-1.8 1.2-2.4-.6-2.7 2.4-1.4 1-2.5 2.7.3Z" strokeWidth="1.3" />
      <path d="M9.6 9.6a2.5 2.5 0 1 1 3.6 2.2c-.8.4-1.2.9-1.2 1.7v.5" />
      <circle cx="12" cy="16.6" r="0.4" fill="currentColor" />
    </GlyphSvg>
  );
}

/** Unrolled notice scroll with a wax tab — announcements */
export function NoticeScrollGlyph({ size = 18, className = "" }) {
  return (
    <GlyphSvg size={size} className={className}>
      <path d="M6.5 4.5h11a2 2 0 0 1 2 2v0a2 2 0 0 1-2 2H17v10a1.8 1.8 0 0 1-1.8 1.8H6.8A2.3 2.3 0 0 1 4.5 18v-.3h3v.3a1.5 1.5 0 0 0 3 0V6.5a2 2 0 0 0-4-2Z" />
      <line x1="10.5" y1="10.4" x2="14.6" y2="10.4" strokeWidth="1.2" />
      <line x1="10.5" y1="13" x2="14.6" y2="13" strokeWidth="1.2" />
      <line x1="10.5" y1="15.6" x2="13.2" y2="15.6" strokeWidth="1.2" />
    </GlyphSvg>
  );
}

/** Pocket slate with a brass plus — add to home screen */
export function HomeScreenGlyph({ size = 18, className = "" }) {
  return (
    <GlyphSvg size={size} className={className}>
      <rect x="6.2" y="2.8" width="11.6" height="18.4" rx="2.4" />
      <line x1="10.4" y1="18.2" x2="13.6" y2="18.2" strokeWidth="1.2" />
      <line x1="12" y1="8.2" x2="12" y2="13.8" />
      <line x1="9.2" y1="11" x2="14.8" y2="11" />
    </GlyphSvg>
  );
}

/** Turning arrow around a spark — a new version is ready */
export function RenewSparkGlyph({ size = 18, className = "" }) {
  return (
    <GlyphSvg size={size} className={className}>
      <path d="M19.2 12a7.2 7.2 0 1 1-2.1-5.1" />
      <polyline points="17.6 3.4 17.6 7.2 13.8 7.2" />
      <path d="M12 9.2l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8Z" strokeWidth="1.2" />
    </GlyphSvg>
  );
}

/** Two speech seals — contact the shopkeeper */
export function ContactSealGlyph({ size = 18, className = "" }) {
  return (
    <GlyphSvg size={size} className={className}>
      <path d="M4 6.2A2.2 2.2 0 0 1 6.2 4h8.6A2.2 2.2 0 0 1 17 6.2v5a2.2 2.2 0 0 1-2.2 2.2H9.4L6 16.2v-2.8h.2A2.2 2.2 0 0 1 4 11.2Z" />
      <path d="M19.6 9.4A1.8 1.8 0 0 1 20 10.6v4.6a2 2 0 0 1-2 2h-.2v2.6l-3.1-2.6h-3.4" strokeWidth="1.3" />
      <circle cx="8.2" cy="8.7" r="0.4" fill="currentColor" />
      <circle cx="10.5" cy="8.7" r="0.4" fill="currentColor" />
      <circle cx="12.8" cy="8.7" r="0.4" fill="currentColor" />
    </GlyphSvg>
  );
}
