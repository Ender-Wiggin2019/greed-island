import React from "react";
import { NoticeScrollGlyph } from "./info-glyphs.jsx";
import { pickLang, useSharedLang } from "../i18n/ui.js";
import "./help.css";

/*
 * Announcement item:
 *   { id, date: "YYYY-MM-DD", title, tag?, lead?, points?: [{ title, text }], closing? }
 * Plain strings only, so every edition ships its own wording.
 */

const EN_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const COPY = {
  zh: {
    empty: "暂时没有公告。",
    title: "岛屿公告",
    help: "帮助与联系",
    ok: "知道了",
  },
  ja: {
    empty: "現在お知らせはありません。",
    title: "島のお知らせ",
    help: "ヘルプ・お問い合わせ",
    ok: "了解",
  },
  en: {
    empty: "No announcements yet.",
    title: "Island Announcements",
    help: "Help & Info",
    ok: "Got it",
  },
};

function formatDate(date, lang) {
  const [y, m, d] = String(date).split("-").map(Number);
  if (!y || !m || !d) return String(date);
  if (lang === "ja") return `${y}年${m}月${d}日`;
  if (lang === "en") return `${EN_MONTHS[m - 1] || m} ${d}, ${y}`;
  return `${y} 年 ${m} 月 ${d} 日`;
}

export function AnnouncementArticle({ item, headingLevel = 3, translateText = null, lang: explicitLang }) {
  const lang = useSharedLang(explicitLang);
  const tr = (text) => (typeof translateText === "function" ? translateText(text) : text);
  const Heading = `h${headingLevel}`;
  return (
    <article className="gi-notice">
      <header className="gi-notice-head">
        <NoticeScrollGlyph size={18} />
        <div>
          <Heading>{tr(item.title)}</Heading>
          <small>
            {formatDate(item.date, lang)}
            {item.tag ? ` · ${tr(item.tag)}` : ""}
          </small>
        </div>
      </header>
      {item.lead && <p className="gi-notice-lead">{tr(item.lead)}</p>}
      {item.points?.length > 0 && (
        <ul className="gi-notice-points">
          {item.points.map((point) => (
            <li key={point.title}>
              <strong>{tr(point.title)}</strong>
              <span>{tr(point.text)}</span>
            </li>
          ))}
        </ul>
      )}
      {item.closing && <p className="gi-notice-closing">{tr(item.closing)}</p>}
    </article>
  );
}

export function AnnouncementList({ items, translateText = null, lang: explicitLang }) {
  const lang = useSharedLang(explicitLang);
  const c = pickLang(lang, COPY);
  if (!items?.length) return <p className="gi-help-note">{c.empty}</p>;
  return (
    <div className="gi-notice-list">
      {items.map((item) => (
        <AnnouncementArticle key={item.id} item={item} translateText={translateText} lang={lang} />
      ))}
    </div>
  );
}

/**
 * Pop-up for unread announcements. `Dialog` is the edition's own dialog
 * component (title / onClose / footer / children).
 */
export function AnnouncementDialog({ items, Dialog, onClose, onOpenHelp, translateText = null, lang: explicitLang }) {
  const lang = useSharedLang(explicitLang);
  const c = pickLang(lang, COPY);
  return (
    <Dialog
      title={c.title}
      onClose={onClose}
      footer={
        <div className="gi-notice-foot">
          {onOpenHelp && (
            <button type="button" className="secondary" onClick={onOpenHelp}>
              {c.help}
            </button>
          )}
          <button type="button" className="gold-btn" onClick={onClose}>
            {c.ok}
          </button>
        </div>
      }
    >
      <div className="gi-notice-list in-dialog">
        {items.map((item) => (
          <AnnouncementArticle key={item.id} item={item} translateText={translateText} lang={lang} />
        ))}
      </div>
    </Dialog>
  );
}
