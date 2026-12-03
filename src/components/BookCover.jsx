import React, { useState } from "react";
import { BookOpen, ChevronRight, Sparkles } from "lucide-react";
import "../styles/book-art.css";

/**
 * Tactile leather-bound Greed Island BOOK hardcover with 3D cover-swing open animation.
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
          <img className="book-cover-art" src="/art/book/book-cover.webp" alt="" draggable="false" />
          <strong className="book-cover-title" lang="en">BOOK</strong>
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
