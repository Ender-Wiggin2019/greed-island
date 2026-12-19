import React from "react";
import { AnnouncementList } from "../../../shared/ui/Announcements.jsx";
import { HelpSealGlyph, NoticeScrollGlyph } from "../../../shared/ui/info-glyphs.jsx";
import { MemoryBlockGlyph } from "../../../shared/ui/memory-glyphs.jsx";

// The standalone page includes community contacts, website installation
// instructions and account recovery. These are not part of the Toy channel.
export function ContactList() {
  return null;
}

export default function ToyHelpPage({ announcements, lang, onOpenMemoryCard, sounds, translateText }) {
  const t = translateText ?? ((text) => text);
  return (
    <section className="gi-help" aria-labelledby="gi-help-title">
      <header className="gi-help-hero">
        <HelpSealGlyph size={30} />
        <div>
          <h1 id="gi-help-title">{t("帮助与公告")}</h1>
          <p>{t("游戏目标是免费畅玩，一起收集贪婪之岛的集卡册吧。")}</p>
        </div>
      </header>
      <div className="gi-help-grid">
        <section className="gi-help-card is-wide" aria-labelledby="gi-help-save">
          <h2 id="gi-help-save"><MemoryBlockGlyph size={18} />{t("记忆卡")}</h2>
          <p className="gi-help-note">{t("每次拆包后自动刷新，想留住的进度可以存入区块 1–3。")}</p>
          <button type="button" className="secondary" onClick={() => { sounds?.click?.(); onOpenMemoryCard(); }}>
            {t("打开记忆卡")}
          </button>
        </section>
        <section className="gi-help-card is-wide" aria-labelledby="gi-help-notices">
          <h2 id="gi-help-notices"><NoticeScrollGlyph size={18} />{t("公告")}</h2>
          <AnnouncementList items={announcements} translateText={translateText} lang={lang} />
        </section>
      </div>
    </section>
  );
}
