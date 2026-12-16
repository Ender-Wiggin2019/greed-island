import React, { useMemo } from "react";
import SharedMemoryCardPanel from "../../shared/ui/MemoryCardPanel.jsx";
import { useI18n } from "../i18n/react.jsx";
import { Coin, Coins } from "./Coin";
import { celebrateCoins } from "../utils/coin-fx";
import { DownloadScrollGlyph, EditionPairGlyph, ImportSealGlyph, KeyCodeGlyph, ShieldLockGlyph, UndoArcGlyph } from "./IslandGlyphs";
import {
  captureCurrentArchive,
  exportLocalMemoryCard,
  getPersistenceStatus,
  hasLocalRollback,
  joinFromLegacyV1,
  legacyJoinStatus,
  loadArchiveIntoCurrentSave,
  localStorageHealth,
  peekLegacyV1Save,
  requestPersistentStorage,
  scanMemoryCardFragments,
  undoLocalImport,
} from "../storage/game-api";
import {
  buildMemoryCodeFromServerSnapshot,
  canNativeShareArchive,
  downloadSaveArchive,
  markBackupCompleted,
  parseSavePayload,
  readBackupMeta,
  saveEditionOf,
  shareSaveArchive,
} from "../storage/save-archive";
import * as slots from "../storage/memory-slots";
import { LEGACY_V1_PATH, V2_LOCAL_SCOPE, describeLegacyPayload } from "../storage/legacy-bridge";
import { summarizeProgress } from "../storage/memory-code";
import { copyTextToClipboard, isMobileDevice } from "../utils/share-export";
import { playClick, playGainMaterialize } from "../utils/sound";

async function exportArchiveFile(archive, filename) {
  if (isMobileDevice() && canNativeShareArchive(filename)) {
    return shareSaveArchive(archive, filename);
  }
  downloadSaveArchive(archive, filename);
  return { shared: true, method: "download" };
}

const API = {
  captureCurrentArchive,
  exportLocalMemoryCard,
  getPersistenceStatus,
  hasLocalRollback,
  loadArchiveIntoCurrentSave,
  localStorageHealth,
  requestPersistentStorage,
  scanMemoryCardFragments,
  undoLocalImport,
  buildMemoryCodeFromServerSnapshot,
  downloadSaveArchive,
  exportArchiveFile,
  markBackupCompleted,
  parseSavePayload,
  readBackupMeta,
  summarizeProgress,
  copyTextToClipboard,
  // Book! saves load here; first-edition saves are offered for the join grant.
  classifyPayload: (parsed) => (saveEditionOf(parsed) === 2 ? "ok" : "legacy"),
  slots,
};

const fmt = (n, lang = "zh") =>
  Number(n || 0).toLocaleString(lang === "ja" ? "ja-JP" : lang === "en" ? "en-US" : "zh-CN");

/** A first-edition memory card was pasted / picked in the Book! panel. */
function LegacyImportNotice({ info, joined, busy, onCancel, onJoin }) {
  const { t, lang } = useI18n();
  return (
    <div className="mcx-cleanup" role="region" aria-label={t("第一版记忆卡")}>
      <p>
        <strong>{t("这是第一版（v1）的记忆卡。")}</strong>
        {t("两个版本的存档相互独立，不能直接读入 Book! 版。")}
        {info && (
          lang === "en" ? (
            <>
              {" "}It contains {info.uniqueCards} unique cards ({info.altCards} Full Art) and can be redeemed for a{" "}
              <b><Coins value={info.grant.total} /></b> Join Bonus.
            </>
          ) : lang === "ja" ? (
            <>
              {" "}{info.uniqueCards} 種のカード（フルアート {info.altCards} 枚）を収録しており、
              <b><Coins value={info.grant.total} /></b> の移行ボーナスと引き換えできます。
            </>
          ) : (
            <>
              {" "}它收录了 {info.uniqueCards} 种卡（{info.altCards} 张异画），
              可以兑换 <b><Coins value={info.grant.total} /></b> 的加入补给。
            </>
          )
        )}
      </p>
      <div className="mcx-actions">
        <button type="button" className="secondary" onClick={onCancel}>{t("取消")}</button>
        {info && !joined && (
          <button type="button" className="gold-btn" disabled={busy} onClick={onJoin}>
            {t("用它兑换加入补给")}
          </button>
        )}
      </div>
    </div>
  );
}

/** This browser also holds a first-edition save (read-only peek). */
function LegacySection({ legacy, joined, canJoin, onJoin, playClick, Coin: CoinIcon }) {
  const { t, lang } = useI18n();
  if (window.giEditions && (joined || legacy.claimedOnDevice)) return null;
  return (
    <div className="mcx-legacy">
      <EditionPairGlyph size={20} />
      <div>
        <strong>{t("第一版记忆卡")}</strong>
        <span>
          {lang === "en" ? (
            <>
              Collected {legacy.uniqueCards} / {legacy.collectibleTotal} · Full Art {legacy.altCards} · Balance{" "}
              <Coins value={legacy.coins} />. V1 and Book! Edition saves are stored separately.
            </>
          ) : lang === "ja" ? (
            <>
              収録 {legacy.uniqueCards} / {legacy.collectibleTotal} · フルアート {legacy.altCards} · 所持{" "}
              <Coins value={legacy.coins} />。V1 と Book! 版は別々に保存されます。
            </>
          ) : (
            <>
              收录 {legacy.uniqueCards} / {legacy.collectibleTotal} · 异画 {legacy.altCards} · 余额{" "}
              <Coins value={legacy.coins} />。第一版与 Book! 版各自独立保存。
            </>
          )}
        </span>
      </div>
      <div className="mcx-actions">
        {!window.giEditions && <a className="secondary" href={LEGACY_V1_PATH} onClick={() => playClick()}>{t("前往第一版")}</a>}
        {!joined && !legacy.claimedOnDevice && (
          <button type="button" className="gold-btn" disabled={!canJoin} onClick={onJoin}>
            {CoinIcon && <CoinIcon size="sm" />} {t("加入补给 +{amount}", { amount: fmt(legacy.grant.total, lang) })}
          </button>
        )}
      </div>
    </div>
  );
}

// The join grant bursts out of the pressed join button into the purse; the
// new balance is applied with the burst (the panel refreshes the save after).
async function joinWithCoinReward(options) {
  const source = typeof document !== "undefined" ? document.activeElement : null;
  const res = await joinFromLegacyV1(options);
  const gain = Number(res?.grantCoins) || 0;
  if (gain > 0) {
    const balance = Number(res?.session?.coins);
    celebrateCoins({
      amount: gain,
      from: source instanceof HTMLElement && source !== document.body ? source : null,
      ...(Number.isFinite(balance) ? { balance } : { addToBalance: true }),
    });
  }
  return res;
}

const formatCoins = (n) => <Coins value={n} />;

const GLYPHS = { DownloadScrollGlyph, ImportSealGlyph, KeyCodeGlyph, ShieldLockGlyph, UndoArcGlyph };
const SOUNDS = { click: playClick, gain: playGainMaterialize };

/* Book! edition memory card: the shared panel plus the first-edition join. */
export default function MemoryCardPanel(props) {
  const { t, tx, lang } = useI18n();
  const copy = useMemo(() => ({
    artLabel: t("Book! 版"),
    archiveIncludes: t("完整加密记忆卡文件（已压缩），含全部藏卡、词条与等级、Book! 布阵、主线与地图进度及完整开包手札。换设备或清理浏览器前务必写出一份。"),
    codeCardTitle: t("全量进度记忆码（v2）"),
    codeCardDesc: t("一段可复制的加密进度码，完整保留藏卡、等级与副词条、Book! 预设、卡包解锁、主线剧情、地图与 GM 档案（仅不含开包手札），适合在微信或备忘录里转存。"),
    codeNote: t("v2 全量记忆码已生成并复制。已完整包含藏卡、等级与词条、Book! 预设、卡包解锁、主线与地图进度（仅不含开包手札）。"),
    codeFullKindNote: t("v2 全量记忆码（含完整卡组、词条、主线与地图进度，不含手札）"),
    codeKindNote: t("旧版 GI1 记忆码（仅含藏卡、金币与奇运，不含 Book! 布阵与游戏进度）"),
    importPlaceholder: t("粘贴 GI2- / GI1- 记忆码或 .gi-save.json 内容，或点击下方选择文件"),
    statPacks: t("解锁卡包"),
    statStory: t("主线章节"),
  }), [t]);
  const legacy = useMemo(() => ({
    peek: peekLegacyV1Save,
    join: joinWithCoinReward,
    joinStatus: legacyJoinStatus,
    describePayload: describeLegacyPayload,
    joinedMessage: (res) => t("已加入 v2：根据第一版收集进度获得 {coins} 金币。第一版存档保持原样。", { coins: fmt(res.grantCoins, lang) }),
    ImportNotice: LegacyImportNotice,
    Section: LegacySection,
  }), [lang, t]);

  return (
    <SharedMemoryCardPanel
      {...props}
      copy={copy}
      persistScope={V2_LOCAL_SCOPE}
      api={API}
      legacy={legacy}
      glyphs={GLYPHS}
      sounds={SOUNDS}
      Coin={Coin}
      formatCoins={formatCoins}
      translateError={tx}
    />
  );
}
