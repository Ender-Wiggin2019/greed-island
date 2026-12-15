import React, { useEffect, useRef, useState } from "react";
import { ChevronRight } from "lucide-react";
import { BookCoverArt } from "./book/BookArt";
import { useI18n } from "../i18n/react.jsx";
import "../i18n/dict-ui-book.js";
import { preloadBookVoice } from "../utils/sound";
import "../styles/book-art.css";

/* ============================================================================
 * BOOK COVER — the closed Greed Island binder, drawn as vector (BookArt.jsx).
 * Nothing raster to wait for: "preloading" only warms the summon voice.
 * Tapping swings the board open on its spine, then calls onOpen.
 * ============================================================================ */

const BOOK_OPEN_DURATION_MS = 560;

export function preloadBookArt() {
  preloadBookVoice();
}

export default function BookCover({
  ready = true,
  collected = 0,
  total = 0,
  alt = 0,
  label = "翻开 Book!",
  onOpen,
}) {
  const { t, tx } = useI18n();
  const [requested, requestOpen] = useState(false);
  const opening = requested && ready;
  const openBook = useRef(onOpen);
  openBook.current = onOpen;

  useEffect(() => {
    if (!opening) return undefined;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const timer = setTimeout(() => openBook.current?.(), reduced ? 0 : BOOK_OPEN_DURATION_MS);
    return () => clearTimeout(timer);
  }, [opening]);

  return (
    <section className={"gb-closed" + (opening ? " is-opening" : "")} aria-label={t("贪婪之岛 Book! 封面")}>
      <div className="gb-closed-tome">
        <span className="gb-closed-pages" aria-hidden="true" />
        <button
          type="button"
          className="gb-closed-board"
          onClick={() => requestOpen(true)}
          aria-label={t("打开贪婪之岛 Book!")}
          aria-busy={requested}
        >
          <BookCoverArt />
        </button>
      </div>
      <div className="gb-closed-caption">
        <span>
          {t("收录")} <b>{ready ? collected : "—"}</b>/{ready ? total : "—"} · {t("全幅异画")} <b>{ready ? alt : "—"}</b>
        </span>
        <button type="button" className="gi-btn gi-btn--lg" onClick={() => requestOpen(true)} disabled={requested}>
          {requested && !ready ? t("正在读取收藏…") : tx(label)}
          <ChevronRight size={18} />
        </button>
      </div>
    </section>
  );
}
