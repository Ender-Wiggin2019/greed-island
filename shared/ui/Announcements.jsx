import React from "react";
import { NoticeScrollGlyph } from "./info-glyphs.jsx";
import "./help.css";

/*
 * Announcement item:
 *   { id, date: "YYYY-MM-DD", title, tag?, lead?, points?: [{ title, text }], closing? }
 * Plain strings only, so every edition ships its own wording.
 */

function formatDate(date) {
  const [y, m, d] = String(date).split("-").map(Number);
  if (!y || !m || !d) return String(date);
  return `${y} 年 ${m} 月 ${d} 日`;
}

export function AnnouncementArticle({ item, headingLevel = 3 }) {
  const Heading = `h${headingLevel}`;
  return (
    <article className="gi-notice">
      <header className="gi-notice-head">
        <NoticeScrollGlyph size={18} />
        <div>
          <Heading>{item.title}</Heading>
          <small>
            {formatDate(item.date)}
            {item.tag ? ` · ${item.tag}` : ""}
          </small>
        </div>
      </header>
      {item.lead && <p className="gi-notice-lead">{item.lead}</p>}
      {item.points?.length > 0 && (
        <ul className="gi-notice-points">
          {item.points.map((point) => (
            <li key={point.title}>
              <strong>{point.title}</strong>
              <span>{point.text}</span>
            </li>
          ))}
        </ul>
      )}
      {item.closing && <p className="gi-notice-closing">{item.closing}</p>}
    </article>
  );
}

export function AnnouncementList({ items }) {
  if (!items?.length) return <p className="gi-help-note">暂时没有公告。</p>;
  return (
    <div className="gi-notice-list">
      {items.map((item) => (
        <AnnouncementArticle key={item.id} item={item} />
      ))}
    </div>
  );
}

/**
 * Pop-up for unread announcements. `Dialog` is the edition's own dialog
 * component (title / onClose / footer / children).
 */
export function AnnouncementDialog({ items, Dialog, onClose, onOpenHelp }) {
  return (
    <Dialog
      title="岛屿公告"
      onClose={onClose}
      footer={
        <div className="gi-notice-foot">
          {onOpenHelp && (
            <button type="button" className="secondary" onClick={onOpenHelp}>
              帮助与联系
            </button>
          )}
          <button type="button" className="gold-btn" onClick={onClose}>
            知道了
          </button>
        </div>
      }
    >
      <div className="gi-notice-list in-dialog">
        {items.map((item) => (
          <AnnouncementArticle key={item.id} item={item} />
        ))}
      </div>
    </Dialog>
  );
}
