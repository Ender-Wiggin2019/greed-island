import React, { useRef, useState } from "react";
import { CheckCircle2, Sparkles } from "lucide-react";
import Dialog from "./Dialog";
import { Coin } from "./Pack";
import { BookDeckGlyph, LetterSealGlyph, MultSparkGlyph } from "./IslandGlyphs";
import { playClick } from "../utils/sound";

/* ============================================================================
 * FIRST-BETA (v1 -> v2) ARCHIVE UPGRADE & GRATITUDE GRANT DIALOG
 * Explains that prior progress belonged to the First Beta version, preserves
 * every collected card with retroactively rolled affixes, and awards tiered
 * coins proportional to the veteran player's collection progress!
 * ============================================================================ */

export default function BetaMigrationDialog({ migration, onClaim, onClose }) {
  const [claiming, setClaiming] = useState(false);
  const [error, setError] = useState("");
  const grantRef = useRef(null);

  if (!migration || migration.acknowledged) return null;

  // Coins burst from the pressed button (or the grant pill when dismissed).
  async function handleAccept(event) {
    if (claiming) return;
    const source = event?.currentTarget instanceof Element ? event.currentTarget : grantRef.current;
    setClaiming(true);
    setError("");
    try {
      const res = await onClaim?.(source);
      if (!(res?.grantCoins > 0)) playClick();
      onClose?.();
    } catch (e) {
      setError(e?.message || "领取内测补给失败，请稍后重试。");
    } finally {
      setClaiming(false);
    }
  }

  return (
    <Dialog title="致第一版内测猎人 · 玩法全面升级" onClose={handleAccept}>
      <div className="beta-migration-modal">
        <div className="bm-crest-head">
          <span className="bm-seal-icon">
            <LetterSealGlyph size={28} />
          </span>
          <div>
            <small>GREED ISLAND · V2.0 BOOK! ENGINE</small>
            <h3>欢迎重返玛莎多拉！你的内测存档已安全继承</h3>
          </div>
        </div>

        <p className="bm-lead">
          你此前体验的是贪婪之岛 <b>第一版内测</b>。现在我们正式升级为更具策略与滚雪球乐趣的全新玩法：
        </p>

        <ul className="bm-feature-list">
          <li>
            <BookDeckGlyph size={16} />
            <span>
              <b>全新「Book!」</b>：喊一声召唤你的书，把卡放上<b>出战页</b>才会生效（初始 3 页）。每开一包，出战页上的卡会从左到右结算，基数 × 倍率决定回本多少。
            </span>
          </li>
          <li>
            <Sparkles size={16} />
            <span>
              <b>随机词条与同源稀有度（D / B / A / S / SS）</b>：每张卡拥有专属词条 + 可自由切换的随机通用词条（如<b>负片</b>不占页、<b>回响</b>再结算一次、<b>玻璃</b>高倍率但可能碎裂）。
            </span>
          </li>
          <li>
            <MultSparkGlyph size={16} />
            <span>
              <b>渐进解锁主题卡包</b>：初始 2 种基础包，随着抽到钥匙卡与图鉴成长，将逐步解锁「荒野生态」「多利亚斯奇运」「稀有典藏」等更多主题卡包！
            </span>
          </li>
        </ul>

        <div className="bm-legacy-box">
          <div className="bm-legacy-stats">
            <div>
              <small>已完整保留内测图鉴</small>
              <strong>{migration.uniqueCards} 种卡牌</strong>
              <span>共 {migration.totalCopies} 张 · 含 {migration.altCards} 张全幅异画</span>
            </div>
            <div className="bm-grant-pill" ref={grantRef}>
              <small>内测进度提前回馈补给</small>
              <strong>
                <Coin size="md" /> +{migration.grantCoins} 金币
              </strong>
              <span>并已为全部旧卡自动追溯生成随机词条与初始 Book! 阵容</span>
            </div>
          </div>
        </div>

        {error && <p className="bm-error" role="alert">{error}</p>}

        <div className="bm-actions">
          <button
            type="button"
            className="gold-btn bm-cta"
            disabled={claiming}
            onClick={handleAccept}
          >
            <CheckCircle2 size={16} />
            <span>
              {claiming
                ? "正在发放补给…"
                : migration.grantCoins > 0
                  ? `领取 +${migration.grantCoins} 金币 · 开启 Book! 新篇章`
                  : "开启 Book! 新篇章"}
            </span>
          </button>
        </div>
      </div>
    </Dialog>
  );
}
