import React, { useSyncExternalStore } from "react";
import {
  isMusicMuted, isSoundMuted, playArrivalChime, setSoundMuted, subscribeSound, toggleSoundMuted,
} from "../utils/sound";
import { useI18n } from "../i18n/react.jsx";
import { fixedLanguage } from "../i18n/index.js";
import { SoundGlyph } from "./IslandGlyphs";
import LanguagePill from "./LanguagePill";
import { BookCoverArt } from "./book/BookArt";
import "../styles/sound-title.css";

export function SoundToggle() {
  const { t } = useI18n();
  const muted = useSyncExternalStore(subscribeSound, isSoundMuted);
  const label = muted ? t("开启游戏音效") : t("静音游戏音效");
  return (
    <button type="button" className="hud-icon-btn gi-sound-toggle" title={label} aria-label={label}
      onClick={toggleSoundMuted}>
      <SoundGlyph muted={muted} size={18} />
    </button>
  );
}

/** The title art, shared by every screen shown before the island itself. */
export function TitleStage({ children, labelledBy = "island-title" }) {
  const { t } = useI18n();
  return (
    <main className="gi-sound-title" aria-labelledby="island-title">
      {!fixedLanguage && (
        <div className="gi-sound-lang-wrap">
          <LanguagePill className="gi-sound-lang" />
        </div>
      )}
      <div className="gi-sound-art" aria-hidden="true">
        <img src="/art/book/card-back.webp" alt="" draggable="false" />
        <img src="/art/book/card-back.webp" alt="" draggable="false" />
        <BookCoverArt title="BOOK!" />
        <i className="gi-sparkle" /><i className="gi-sparkle" /><i className="gi-sparkle" />
      </div>
      <h1 id="island-title">
        <img src="/art/brand/greed-island-768.webp" alt="GREED ISLAND" width="768" height="192" draggable="false" />
        <span>{t("贪婪之岛")}</span>
      </h1>
      <section className="gi-sound-choice" aria-labelledby={labelledBy}>{children}</section>
    </main>
  );
}

export function SoundTitle({ loading = false }) {
  const { t } = useI18n();
  function enterWithSound() {
    setSoundMuted(false);
    // Create/resume Web Audio in the activation gesture, including on iOS.
    playArrivalChime();
  }

  return (
    <TitleStage labelledBy="sound-question">
      <h2 id="sound-question">{isMusicMuted() ? t("要开启游戏音效吗？") : t("要开启音乐和音效吗？")}</h2>
      <div className="gi-sound-actions">
        <button type="button" className="gi-btn gi-btn--lg gi-btn--paper" onClick={() => setSoundMuted(true)}>
          <SoundGlyph muted />{t("静音进入")}
        </button>
        <button type="button" className="gi-btn gi-btn--lg" onClick={enterWithSound}>
          <SoundGlyph />{t("开启音效")}
        </button>
      </div>
      <p role="status">{loading ? t("正在读取记忆卡…") : t("进入后可随时点击顶部的喇叭切换")}</p>
    </TitleStage>
  );
}
