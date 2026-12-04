import React, { useEffect, useRef, useState } from "react";
import { BookOpen, ChevronRight, Sparkles } from "lucide-react";
import "../styles/book-art.css";
import { warmCardPreview } from "../utils/card-previews";

const BOOK_COVER_ART = "/art/book/book-cover.webp";
const BOOK_OPEN_DURATION_MS = 520;

function spreadURL() {
  return window.matchMedia("(max-width: 700px)").matches
    ? "/art/book/book-spread-mobile.webp" : "/art/book/book-spread.webp";
}

export function preloadBookArt() {
  void warmCardPreview(BOOK_COVER_ART, "high").catch(() => {});
  void warmCardPreview(spreadURL()).catch(() => {});
}

export default function BookCover({
  ready = true,
  collected = 0,
  total = 0,
  alt = 0,
  onOpen,
}) {
  const [requested, requestOpen] = useState(false);
  const opening = requested && ready;
  const openBook = useRef(onOpen);
  openBook.current = onOpen;
  useEffect(preloadBookArt, []);

  useEffect(() => {
    if (!opening) return;
    let active = true;
    let motionTimer, fallbackTimer;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const motion = new Promise(resolve => {
      motionTimer = setTimeout(resolve, reduced ? 0 : BOOK_OPEN_DURATION_MS);
    });
    const lining = warmCardPreview(spreadURL(), "high").catch(() => {});
    // A failed or very slow decorative lining must never lock the card pockets.
    const fallback = new Promise(resolve => { fallbackTimer = setTimeout(resolve, 900); });
    Promise.all([motion, Promise.race([lining, fallback])]).then(() => {
      if (active) openBook.current?.();
    });
    return () => {
      active = false;
      clearTimeout(motionTimer);
      clearTimeout(fallbackTimer);
    };
  }, [opening]);

  return (
    <section
      className={"gi-book-cover-stage" + (opening ? " is-opening" : "")}
      aria-label="贪婪之岛集卡书封面"
    >
      <div className="gi-book-cover-desk-glow" aria-hidden="true" />
      <div className="gi-book-cover-shadow" aria-hidden="true" />

      <div className={"gi-tome-assembly" + (opening ? " is-opening" : "")}>
        <div className="gi-tome-pages-block" aria-hidden="true" />

        <button
          type="button"
          className="gi-book-cover"
          onClick={() => requestOpen(true)}
          aria-label="打开贪婪之岛集卡书"
          aria-busy={requested}
        >
          <img
            className="book-cover-art"
            src={BOOK_COVER_ART}
            alt=""
            width="750"
            height="1060"
            loading="eager"
            decoding="async"
            fetchPriority="high"
            draggable="false"
          />
        </button>
      </div>

      <div className="gi-book-cover-caption">
        <div className="gi-book-cover-statline">
          <span>
            <BookOpen size={14} /> 已发掘 {ready ? collected : "—"} / {ready ? total : "—"} 种
          </span>
          <span>
            <Sparkles size={13} /> 全幅异画 {ready ? alt : "—"} 种
          </span>
        </div>
        <button
          type="button"
          className="gold-btn gi-book-open-cta"
          onClick={() => requestOpen(true)}
          disabled={requested}
        >
          <span>{requested && !ready ? "正在读取收藏…" : "翻开集卡书 · BOOK"}</span>
          <ChevronRight size={16} />
        </button>
      </div>
    </section>
  );
}
