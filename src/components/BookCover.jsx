import React, { useState } from "react";
import { BookOpen, ChevronRight, Sparkles } from "lucide-react";
import "../styles/book-art.css";

/**
 * Tactile dark-emerald leather Greed Island BOOK hardcover with embossed brass
 * spine ribs, stitched border, compass medallion, and 3D cover-swing open animation.
 */
export default function BookCover({
  collected = 0,
  total = 0,
  alt = 0,
  onOpen,
}) {
  const [opening, setOpening] = useState(false);

  function handleOpen() {
    if (opening) return;
    setOpening(true);
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    setTimeout(() => {
      onOpen?.();
    }, reduced ? 0 : 380);
  }

  return (
    <section className="gi-book-cover-stage" aria-label="贪婪之岛集卡书封面">
      <div className="gi-book-cover-desk-glow" aria-hidden="true" />
      <div className="gi-book-cover-shadow" aria-hidden="true" />

      <div className={"gi-tome-assembly" + (opening ? " is-opening" : "")}>
        {/* Visible thick page-edge stack underneath the front cover */}
        <div className="gi-tome-pages-block" aria-hidden="true" />

        {/* Swingable Front Leather Cover */}
        <button
          type="button"
          className="gi-book-cover"
          onClick={handleOpen}
          aria-label="打开贪婪之岛集卡书"
        >
          {/* Left Bound Leather Spine with Gold Foil Bands */}
          <div className="gi-book-cover-spine" aria-hidden="true">
            <span className="spine-rib" />
            <span className="spine-rib" />
            <b>GREED ISLAND</b>
            <span className="spine-rib" />
            <span className="spine-rib" />
          </div>

          {/* Stitched Leather Inset & Brass Corner Brackets */}
          <div className="gi-book-cover-stitch" aria-hidden="true" />
          <span className="gi-book-corner tl" aria-hidden="true" />
          <span className="gi-book-corner tr" aria-hidden="true" />
          <span className="gi-book-corner bl" aria-hidden="true" />
          <span className="gi-book-corner br" aria-hidden="true" />

          {/* Gold-Foil Embossed Cover Emblem & Typography */}
          <div className="gi-book-cover-copy">
            <span className="gi-book-cover-kicker" lang="en">HUNTER × HUNTER</span>
            <div className="gi-book-medallion" aria-hidden="true">
              <img src="/art/brand/island-mark-180.png" alt="" draggable="false" />
            </div>
            <div className="gi-book-title-group">
              <strong lang="en">BOOK</strong>
              <em lang="en">GREED ISLAND · ARCHIVE</em>
              <span className="gi-book-cover-rule" aria-hidden="true" />
              <small>指定口袋 · 咒语 · 自由口袋</small>
            </div>
          </div>

          {/* Brass Side Clasp */}
          <span className="gi-book-clasp" aria-hidden="true">
            <BookOpen size={15} />
          </span>
        </button>
      </div>

      <div className="gi-book-cover-caption">
        <div className="gi-book-cover-statline">
          <span>
            <BookOpen size={14} /> 已发掘 {collected} / {total} 种
          </span>
          <span>
            <Sparkles size={13} /> 全幅异画 {alt} 种
          </span>
        </div>
        <button type="button" className="gold-btn gi-book-open-cta" onClick={handleOpen}>
          <span>翻开集卡书 · BOOK</span>
          <ChevronRight size={16} />
        </button>
      </div>
    </section>
  );
}
