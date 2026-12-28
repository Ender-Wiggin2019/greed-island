import React from "react";
import { getRegisteredDicts } from "../i18n/index.js";
import { useLanguage } from "../i18n/react.jsx";
import "../styles/guide.css";

function lookupExact(text, lang) {
  if (!text || typeof text !== "string" || lang === "zh") return text;
  const hit = getRegisteredDicts()[lang]?.get(text);
  return hit !== undefined ? hit : text;
}

/* ============================================================================
 * First-run guide primitives (v4 · 3-step spotlight).
 *
 *   step "open"     → the free starter pack opens itself (no UI needed)
 *   step "place"    → opening stage CTA「放入 Book!」, then Book! spotlights
 *                     022 in the tray and the first empty page
 *   step "harvest"  → the vault dock's 领取 button breathes
 *   step "done"     → nothing renders, ever again
 *
 * Usage:
 *   <button className={guideClass(active, "gi-btn")}>…</button>
 *   <GuideHint text="拖入或点击放入第 1 格" arrow="down" />
 *   <GuideToast text="已开始积蓄！回到商店领金币" actionLabel="回商店" onAction={…} />
 * ========================================================================== */

/** Adds the breathing sun frame to `base` classes while `active`. */
export function guideClass(active, base = "") {
  return active ? `${base} gi-guide-glow`.trim() : base;
}

export function GuideArrow() {
  return (
    <svg className="gi-guide-arrow" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M12 3v15" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M6.5 13.5L12 19.5l5.5-6" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** One-line sticker hint with a dashed arrow pointing at the target. */
export function GuideHint({ text, arrow = "down", className = "", style = undefined }) {
  const lang = useLanguage();
  if (!text) return null;
  return (
    <span className={`gi-guide-hint ${className}`.trim()} data-arrow={arrow} role="note" style={style}>
      <i className="gi-sparkle" aria-hidden="true" />
      <b>{lookupExact(text, lang)}</b>
      {arrow && arrow !== "none" && <GuideArrow />}
    </span>
  );
}

/** "Done — go back" toast: one line plus one action. */
export function GuideToast({ text, actionLabel, onAction, className = "" }) {
  const lang = useLanguage();
  if (!text) return null;
  return (
    <div className={`gi-guide-toast gi-paper ${className}`.trim()} role="status">
      <span>{lookupExact(text, lang)}</span>
      {actionLabel && onAction && (
        <button type="button" className="gi-btn gi-btn--sm" onClick={onAction}>
          {lookupExact(actionLabel, lang)}
        </button>
      )}
    </div>
  );
}
