import React, { useSyncExternalStore } from "react";
import {
  isMusicMuted, isSoundMuted, playArrivalChime, setSoundMuted, subscribeSound, toggleSoundMuted,
} from "../utils/sound";
import { SoundGlyph } from "./IslandGlyphs";
import { BookCoverArt } from "./book/BookArt";
import "../styles/sound-title.css";

export function SoundToggle() {
  const muted = useSyncExternalStore(subscribeSound, isSoundMuted);
  const label = muted ? "开启游戏音效" : "静音游戏音效";
  return (
    <button type="button" className="hud-icon-btn gi-sound-toggle" title={label} aria-label={label}
      onClick={toggleSoundMuted}>
      <SoundGlyph muted={muted} size={18} />
    </button>
  );
}

export function SoundTitle({ loading = false }) {
  function enterWithSound() {
    setSoundMuted(false);
    // Create/resume Web Audio in the activation gesture, including on iOS.
    playArrivalChime();
  }

  return (
    <main className="gi-sound-title" aria-labelledby="island-title">
      <div className="gi-sound-art" aria-hidden="true">
        <img src="/art/book/card-back.webp" alt="" draggable="false" />
        <img src="/art/book/card-back.webp" alt="" draggable="false" />
        <BookCoverArt title="BOOK!" />
        <i className="gi-sparkle" /><i className="gi-sparkle" /><i className="gi-sparkle" />
      </div>
      <h1 id="island-title">
        <img src="/art/brand/greed-island-768.webp" alt="GREED ISLAND" width="768" height="192" draggable="false" />
        <span>贪婪之岛</span>
      </h1>
      <section className="gi-sound-choice" aria-labelledby="sound-question">
        <h2 id="sound-question">{isMusicMuted() ? "要开启游戏音效吗？" : "要开启音乐和音效吗？"}</h2>
        <div className="gi-sound-actions">
          <button type="button" className="gi-btn gi-btn--lg gi-btn--paper" onClick={() => setSoundMuted(true)}>
            <SoundGlyph muted />静音进入
          </button>
          <button type="button" className="gi-btn gi-btn--lg" onClick={enterWithSound}>
            <SoundGlyph />开启音效
          </button>
        </div>
        <p role="status">{loading ? "正在读取记忆卡…" : "进入后可随时点击顶部的喇叭切换"}</p>
      </section>
    </main>
  );
}
