import React, { useState } from "react";
import Dialog from "./Dialog";
import { Coin } from "./Pack";
import { BookDeckGlyph, EditionPairGlyph, MemoryCardArt } from "./IslandGlyphs";
import { LEGACY_GRANT_RULES, LEGACY_V1_PATH } from "../storage/legacy-bridge";
import { playClick } from "../utils/sound";

const fmt = (n) => Number(n || 0).toLocaleString("zh-CN");

/* ============================================================================
 * TWO EDITIONS, TWO MEMORY CARDS
 * Shown when this browser still holds a first-edition (v1) save and the
 * Book! edition (v2) has not been joined yet. Both editions stay playable and
 * keep separate saves: v1 lives on at /, joining v2 converts v1 collection
 * progress into a one-time coin supply and copies no cards.
 * ============================================================================ */
export default function VersionGateDialog({ legacy, onJoin, onLater }) {
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState("");
  if (!legacy) return null;
  const g = legacy.grant;

  // The join grant bursts out of the join button (coin-fx plays the sounds).
  async function handleJoin(event) {
    if (joining) return;
    const source = event?.currentTarget ?? null;
    playClick();
    setJoining(true);
    setError("");
    try {
      await onJoin?.(source);
    } catch (err) {
      setError(err?.message || "加入失败，请稍后重试。");
      setJoining(false);
    }
  }

  return (
    <Dialog title="两张记忆卡 · 选择你的旅程" wide onClose={joining ? undefined : onLater}>
      <div className="edition-gate">
        <p className="eg-lead">
          <EditionPairGlyph size={18} />
          <span>
            玛莎多拉迎来了第二版「Book!」。你在第一版的存档完好无损，两个版本<b>各自独立保存</b>，随时都能回去。
          </span>
        </p>

        <div className="eg-choices">
          <article className="eg-card is-v1">
            <MemoryCardArt used={[true, false, false, false]} edition="第一版" />
            <div className="eg-card-body">
              <h3>继续第一版</h3>
              <ul>
                <li><span>已收录</span><b>{legacy.uniqueCards} / {legacy.collectibleTotal}</b></li>
                <li><span>全幅异画</span><b>{legacy.altCards}</b></li>
                <li><span>余额</span><b className="gi-coins"><Coin size="xs" />{fmt(legacy.coins)}</b></li>
              </ul>
              <p>原来的商店与玩法，进度原样保留。</p>
              <a className="secondary" href={LEGACY_V1_PATH} onClick={() => playClick()}>
                读取第一版记忆卡
              </a>
            </div>
          </article>

          <article className="eg-card is-v2">
            <MemoryCardArt used={[false, false, false, false]} edition="Book! 版" />
            <div className="eg-card-body">
              <h3>
                <BookDeckGlyph size={16} /> 加入第二版
              </h3>
              <ul className="eg-grant">
                <li><span>登岛基础补给</span><b>{fmt(g.base)}</b></li>
                <li><span>图鉴 {legacy.uniqueCards} 种 × {LEGACY_GRANT_RULES.perUnique}</span><b>{fmt(g.uniquePart)}</b></li>
                <li><span>异画 {legacy.altCards} 张 × {LEGACY_GRANT_RULES.perAlt}</span><b>{fmt(g.altPart)}</b></li>
                <li className="eg-total">
                  <span>合计{g.capped ? `（上限 ${LEGACY_GRANT_RULES.cap}）` : ""}</span>
                  <b><Coin size="sm" /> {fmt(g.total)}</b>
                </li>
              </ul>
              <p>新的记忆卡从头收集，第一版的进度折算成金币带过来。卡牌不会被搬走。</p>
              <button type="button" className="gold-btn" disabled={joining} onClick={handleJoin}>
                {joining ? "正在写入新记忆卡…" : `加入第二版 · 领取 ${fmt(g.total)} 金币`}
              </button>
            </div>
          </article>
        </div>

        {error && <p className="eg-error" role="alert">{error}</p>}

        <div className="eg-foot">
          <span>每份第一版存档只能兑换一次补给。之后可在「游戏设置 · 记忆卡」随时回到第一版。</span>
          <button type="button" className="secondary" disabled={joining} onClick={() => { playClick(); onLater?.(); }}>
            稍后决定
          </button>
        </div>
      </div>
    </Dialog>
  );
}
