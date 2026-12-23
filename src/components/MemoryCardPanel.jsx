import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Cloud, CloudDownload, CloudUpload, Share2 } from "lucide-react";
import { useCapabilities, usePlatform } from "@gi/runtime-contract/react";
import SharedMemoryCardPanel from "../../shared/ui/MemoryCardPanel.jsx";
import { useI18n } from "../i18n/react.jsx";
import { Coin, Coins } from "./Coin";
import { celebrateCoins } from "../utils/coin-fx";
import { DownloadScrollGlyph, EditionPairGlyph, ImportSealGlyph, KeyCodeGlyph, ShieldLockGlyph, UndoArcGlyph } from "./IslandGlyphs";
import {
  captureCurrentArchive,
  captureLocalSnapshot,
  exportLocalMemoryCard,
  getPersistenceStatus,
  hasLocalRollback,
  importLocalMemoryCard,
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

/* Platform Cloud Manual Slots (ms1..ms3) + Cross-Toy Shared Storage */
function PlatformCloudSlotsSection({ onSaveChanged, session }) {
  const { t } = useI18n();
  const platform = usePlatform();
  const capabilities = useCapabilities();
  const [cloudSlots, setCloudSlots] = useState(null);
  const [slotReadFailed, setSlotReadFailed] = useState(false);
  const [sharedData, setSharedData] = useState(null);
  const [busySlot, setBusySlot] = useState(null);
  const [note, setNote] = useState("");

  const hasManualCloud = Boolean(
    capabilities.cloudSync &&
    platform?.saveSync?.listCloudSlots &&
    platform?.saveSync?.pushCloudSlot &&
    platform?.saveSync?.pullCloudSlot,
  );
  const hasShared = Boolean(capabilities.sharedCloudSync && platform?.sharedStorage);

  const reloadCloud = useCallback(async () => {
    if (hasManualCloud) {
      setSlotReadFailed(false);
      setCloudSlots(null);
      try {
        const list = await platform.saveSync.listCloudSlots();
        setCloudSlots(list);
      } catch {
        setSlotReadFailed(true);
      }
    }
    if (hasShared) {
      try {
        const all = await platform.sharedStorage.readAll();
        setSharedData(all);
      } catch {
        /* ignore */
      }
    }
  }, [hasManualCloud, hasShared, platform]);

  useEffect(() => {
    void reloadCloud();
  }, [reloadCloud]);

  if (!hasManualCloud && !hasShared) return null;

  const slotByIndex = new Map((cloudSlots ?? []).map((s) => [s.slot, s]));

  async function saveToCloudSlot(slot) {
    if (busySlot || !cloudSlots || !platform?.saveSync?.pushCloudSlot) return;
    playClick();
    setBusySlot(`save:${slot}`);
    setNote("");
    try {
      const snap = await captureLocalSnapshot();
      if (!snap) throw new Error(t("当前没有可保存的进度"));
      const res = await platform.saveSync.pushCloudSlot(slot, snap);
      if (res.status === "ok") {
        setNote(t("已将当前进度写入云端记忆卡 {n} 号槽 ✓", { n: slot }));
        await reloadCloud();
      } else {
        setNote(res.error || t("写入云端槽位失败，请稍后重试"));
      }
    } catch (err) {
      setNote(err?.message || t("写入云端槽位失败"));
    } finally {
      setBusySlot(null);
    }
  }

  async function loadFromCloudSlot(slot) {
    if (busySlot || !platform?.saveSync?.pullCloudSlot) return;
    playClick();
    setBusySlot(`load:${slot}`);
    setNote("");
    try {
      const res = await platform.saveSync.pullCloudSlot(slot);
      if (res.status !== "ok" && res.status !== "empty") {
        setCloudSlots(null);
        setSlotReadFailed(true);
        return;
      }
      await reloadCloud();
      if (res.status === "ok" && res.envelope?.memoryCode) {
        await importLocalMemoryCard(res.envelope.memoryCode, { identity: res.envelope.identity });
        await onSaveChanged?.();
        setNote(t("已载入云端记忆卡 {n} 号槽（原进度已保存在本地撤销槽）✓", { n: slot }));
      } else {
        setNote(t("该云端槽位暂无有效存档"));
      }
    } catch (err) {
      setNote(err?.message || t("载入云端槽位失败"));
    } finally {
      setBusySlot(null);
    }
  }

  async function syncSharedBadge() {
    if (busySlot || !platform?.sharedStorage) return;
    playClick();
    setBusySlot("shared");
    setNote("");
    try {
      const unique = Array.isArray(session?.bookState?.catalogUnlocked) ? session.bookState.catalogUnlocked.length : 0;
      const stereo = Array.isArray(session?.bookState?.catalogStereoUnlocked) ? session.bookState.catalogStereoUnlocked.length : 0;
      await platform.sharedStorage.write({
        gi_unique_cards: String(unique),
        gi_stereo_cards: String(stereo),
        gi_synced_at: String(Date.now()),
      });
      setNote(t("已将贪婪之岛图鉴印记同步至跨作品共享存档 ✓"));
      await reloadCloud();
    } catch (err) {
      setNote(err?.message || t("同步共享存档失败"));
    } finally {
      setBusySlot(null);
    }
  }

  return (
    <section className="gi-cloud-slots-panel" aria-label={t("平台云端手动记忆卡槽位")}>
      {hasManualCloud && (
        <>
          <header className="gi-cloud-slots-head">
            <Cloud size={16} />
            <strong>{t("平台云端记忆卡（3 个跨设备手动槽）")}</strong>
          </header>
          {slotReadFailed ? (
            <div>
              <p className="scs-note" role="alert">{t("未能核对云端槽位，已暂停写入。")}</p>
              <button type="button" className="secondary scs-btn" onClick={() => void reloadCloud()}>
                {t("重新读取云端槽位")}
              </button>
            </div>
          ) : !cloudSlots ? (
            <p className="scs-note" role="status">{t("正在读取云端槽位…")}</p>
          ) : (
            <div className="gi-cloud-slots-grid">
              {[1, 2, 3].map((slot) => {
                const info = slotByIndex.get(slot);
                return (
                  <div key={slot} className="gi-cloud-slot-card">
                    <div className="gi-cloud-slot-meta">
                      <strong>{t("云端槽位 #{n}", { n: slot })}</strong>
                      {info ? (
                        <span>
                          {t("收录 {u} · 异画 {a} · 立体 {s}", {
                            u: info.summary.uniqueCards,
                            a: info.summary.altCards,
                            s: info.summary.stereoCards,
                          })}
                        </span>
                      ) : (
                        <span>{t("空闲槽位")}</span>
                      )}
                    </div>
                    <div className="gi-cloud-slot-btns">
                      <button
                        type="button"
                        className="secondary"
                        disabled={Boolean(busySlot)}
                        onClick={() => void saveToCloudSlot(slot)}
                      >
                        <CloudUpload size={13} />
                        <span>{busySlot === `save:${slot}` ? t("写入中…") : t("存入")}</span>
                      </button>
                      {info && (
                        <button
                          type="button"
                          className="gold-btn"
                          disabled={Boolean(busySlot)}
                          onClick={() => void loadFromCloudSlot(slot)}
                        >
                          <CloudDownload size={13} />
                          <span>{busySlot === `load:${slot}` ? t("读取中…") : t("读取")}</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {hasShared && (
        <div className="gi-shared-storage-box">
          <div className="gi-cloud-slots-head">
            <Share2 size={15} />
            <strong>{t("跨作品共享成就印记")}</strong>
          </div>
          <p className="scs-note">
            {sharedData && Object.keys(sharedData).length > 0
              ? t("已同步印记：收录 {u} 张 · 立体 {s} 张", {
                  u: sharedData.gi_unique_cards || "0",
                  s: sharedData.gi_stereo_cards || "0",
                })
              : t("将你的贪婪之岛图鉴印记写入作者共享存档，供后续联动 Toy 识别。")}
          </p>
          <button
            type="button"
            className="secondary scs-btn"
            disabled={Boolean(busySlot)}
            onClick={() => void syncSharedBadge()}
          >
            {busySlot === "shared" ? t("同步中…") : t("同步图鉴印记")}
          </button>
        </div>
      )}

      {note && <p className="gi-perks-feedback" role="status">{note}</p>}
    </section>
  );
}

/* Book! edition memory card: the shared panel plus the first-edition join. */
export default function MemoryCardPanel(props) {
  const { t, tx, lang } = useI18n();
  const capabilities = useCapabilities();
  const copy = useMemo(() => ({
    artLabel: t("Book! 版"),
    archiveIncludes: t("完整加密记忆卡文件（已压缩），含全部藏卡、词条与等级、Book! 布阵、主线与地图进度及完整开包手札。换设备或清理浏览器前务必写出一份。"),
    codeCardTitle: t("全量进度记忆码（v2）"),
    codeCardDesc: t("一段可复制的加密进度码，完整保留藏卡、等级与副词条、Book! 预设、卡包解锁、主线剧情、地图与 GM 档案（仅不含开包手札）。"),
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
    <>
      <PlatformCloudSlotsSection onSaveChanged={props.onSaveChanged} session={props.session} />
      <SharedMemoryCardPanel
        {...props}
        structuredImportOnly={!capabilities.allowFreeText}
        copy={copy}
        persistScope={V2_LOCAL_SCOPE}
        api={API}
        legacy={capabilities.allowEditionSwitch ? legacy : undefined}
        glyphs={GLYPHS}
        sounds={SOUNDS}
        Coin={Coin}
        formatCoins={formatCoins}
        translateError={tx}
      />
    </>
  );
}
