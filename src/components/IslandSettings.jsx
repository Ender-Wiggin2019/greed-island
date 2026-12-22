import React, { useState } from "react";
import { Cloud, RefreshCw } from "lucide-react";
import { useCapabilities, usePlatform, useSaveSyncStatus } from "@gi/runtime-contract/react";
import Dialog from "./Dialog";
import EditionChoice from "../../shared/ui/EditionChoice.jsx";
import { ContactList } from "../../shared/ui/HelpPage.jsx";
import { getCommunityItems } from "../i18n/community-links.js";
import { useI18n } from "../i18n/react.jsx";
import { fixedLanguage } from "../i18n/index.js";
import { copyTextToClipboard } from "../utils/share-export";
import { playClick } from "../utils/sound";
import { Coin } from "./Coin";
import { shouldBlockLeave } from "../utils/leave-guard";
import CardLanguagePicker from "./CardLanguagePicker";
import LanguagePill from "./LanguagePill";
import MemoryCardPanel from "./MemoryCardPanel";
import CloudProgressDiff from "./CloudProgressDiff";
import { configureGame, getConfig, quickValidate } from "../storage/game-api";
import { OPENING_SPEEDS, setOpeningSpeed, useOpeningSpeed } from "../utils/opening-speed";
import {
  RENDER_QUALITIES,
  renderQuality,
  renderQualityLabel,
  setRenderPreference,
  useRenderPreference,
  useRenderQuality,
} from "../utils/render-quality";


export default function IslandSettings({
  session = null,
  collection = [],
  history = [],
  lang: propLang = null,
  contacts = null,
  onSaveChanged = null,
  onBackupUpdated = null,
  onManualCloudSync = null,
  onCompareCloudProgress = null,
  onClose,
}) {
  const { lang: activeLang, t, tx } = useI18n();
  const capabilities = useCapabilities();
  const platform = usePlatform();
  const syncStatus = useSaveSyncStatus();
  const [syncingNow, setSyncingNow] = useState(false);
  const [comparingNow, setComparingNow] = useState(false);
  const [cloudComparison, setCloudComparison] = useState(null);
  const [syncError, setSyncError] = useState("");
  const lang = propLang || activeLang;
  const communityContacts = contacts || getCommunityItems(lang, { groupOnly: true });
  const [initial] = useState(getConfig);
  const [mode, setMode] = useState(initial.mode);
  const [url, setUrl] = useState(initial.serverUrl);
  const [error, setError] = useState("");
  const [checking, setChecking] = useState(false);
  const openingSpeed = useOpeningSpeed();
  const quality = useRenderQuality();
  const qualityPreference = useRenderPreference();
  const qualityLowered = Boolean(renderQuality.status().lowered);
  const isLocalActive = initial.mode === "local";
  const showStorageModeSwitch =
    (typeof __GI_TOY_BUILD__ === "undefined" || !__GI_TOY_BUILD__) &&
    capabilities.allowServerModeSwitch &&
    (initial.defaultMode !== "local" || initial.mode !== "local");
  const playerName = String(
    session?.bookState?.islandPass?.name ||
      session?.book?.islandPass?.name ||
      "",
  ).trim();

  async function apply(event) {
    event.preventDefault();
    if (checking) return;
    setChecking(true);
    setError("");
    try {
      const result = await quickValidate({ mode, serverUrl: url });
      if (!result.ok) {
        setError(result.errors.map((issue) => issue.message).join(" "));
        return;
      }
      configureGame({ mode, serverUrl: mode === "server" ? result.serverUrl : undefined, confirm: true });
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setChecking(false);
    }
  }

  return (
    <Dialog
      title={t("游戏设置与记忆卡")}
      wide
      className="is-settings-reception"
      onClose={checking ? undefined : onClose}
      footer={
        <button
          type="submit"
          form="island-settings"
          className="gold-btn"
          disabled={checking}
        >
          {checking ? t("正在检查…") : t("保存设置")}
        </button>
      }
    >
      <div className="settings-stack">
        <section className="settings-reception-hero" aria-label={t("登岛接待大厅")}>
          <img
            className="settings-reception-room"
            src="/art/intro/room.webp"
            alt=""
            draggable="false"
          />
          <div className="settings-reception-scrim" aria-hidden="true" />
          <img
            className="settings-reception-host"
            src="/art/intro/attendant.webp"
            alt={t("登岛接待员在终端柜台前向你致意")}
            draggable="false"
          />
          <div className="settings-reception-plaque">
            <em>{t("接待员 · 登岛大厅")}</em>
            <h3>
              {playerName
                ? t("{name}，欢迎回到接待大厅！", { name: playerName })
                : t("欢迎回到登岛接待大厅！")}
            </h3>
            <p>{fixedLanguage ? t("需要调整开包播报速度，或存取你的记忆卡吗？随时在这里为你办理。") :
              t("需要调整卡面语言、开包播报速度，或存取你的记忆卡吗？随时在这里为你办理。")}</p>
          </div>
        </section>

        {capabilities.allowEditionSwitch && (
          <EditionChoice
            Coin={Coin}
            lang={lang}
            revision={session}
            beforeChange={() => {
              if (!shouldBlockLeave("#shop")) return true;
              onClose();
              return false;
            }}
          />
        )}
        {capabilities.allowExternalLinks && (
          <ContactList
            groupOnly
            lang={lang}
            contacts={communityContacts}
            copyText={copyTextToClipboard}
            playClick={playClick}
          />
        )}
        {capabilities.cloudSync && platform?.saveSync && (
          <section className="settings-cloud-sync-card" aria-label={t("云端记忆卡同步")}>
            <div className="scs-head">
              <span className="scs-title">
                <Cloud size={15} />
                <strong>{t("平台云存档同步")}</strong>
              </span>
              <span className={"scs-badge is-" + syncStatus.state}>
                {syncStatus.state === "synced"
                  ? t("已同步")
                  : syncStatus.state === "pushing" || syncStatus.state === "pulling"
                    ? t("同步中…")
                    : syncStatus.state === "rate_limited"
                      ? t("稍后自动重试")
                      : syncStatus.state === "unauthenticated"
                        ? t("未登录")
                        : t("本机已保存")}
              </span>
            </div>
            {syncError ? <p className="scs-note" role="alert">{syncError}</p>
              : syncStatus.message && <p className="scs-note">{syncStatus.message}</p>}
            {onCompareCloudProgress && (
              <p className="scs-readonly-note">
                {t("对比进度不会覆盖本机或云端存档。")}
              </p>
            )}
            {(onManualCloudSync || onCompareCloudProgress) && (
              <div className="scs-actions">
                {onManualCloudSync && (
                  <button
                    type="button"
                    className="secondary scs-btn"
                    disabled={syncingNow || comparingNow || syncStatus.state === "pulling" || syncStatus.state === "pushing"}
                    onClick={async () => {
                      playClick();
                      setSyncError("");
                      setCloudComparison(null);
                      setSyncingNow(true);
                      try {
                        await onManualCloudSync();
                      } catch (err) {
                        setSyncError(err?.message || t("云同步未完成，请重新进入游戏后核对进度。"));
                      } finally {
                        setSyncingNow(false);
                      }
                    }}
                  >
                    <RefreshCw size={14} />
                    <span>{syncingNow ? t("正在同步…") : t("立即同步云端")}</span>
                  </button>
                )}
                {onCompareCloudProgress && (
                  <button
                    type="button"
                    className="secondary scs-btn"
                    disabled={syncingNow || comparingNow || syncStatus.state === "pulling" || syncStatus.state === "pushing"}
                    onClick={async () => {
                      playClick();
                      setSyncError("");
                      // A failed recheck must never leave an older comparison looking current.
                      setCloudComparison(null);
                      setComparingNow(true);
                      try {
                        const next = await onCompareCloudProgress();
                        if (!next) throw new Error(t("未取得可用的进度对比，请稍后重试。"));
                        setCloudComparison(next);
                      } catch (err) {
                        setCloudComparison(null);
                        setSyncError(err?.message || t("进度对比未完成，请稍后重试。"));
                      } finally {
                        setComparingNow(false);
                      }
                    }}
                  >
                    <span>{comparingNow ? t("正在核对…") : cloudComparison ? t("重新核对") : t("对比进度")}</span>
                  </button>
                )}
              </div>
            )}
            {cloudComparison && <CloudProgressDiff comparison={cloudComparison} />}
          </section>
        )}
        {/* Section 1: Core Language & Storage Mode */}
        <form id="island-settings" onSubmit={apply} className="island-settings">
          {!fixedLanguage && (
            <div className="settings-grid-top">
              <div className="card-language-picker">
                <span>{t("游戏语言")}</span>
                <LanguagePill />
              </div>
              <CardLanguagePicker />
            </div>
          )}
          {showStorageModeSwitch && (
            <>
              <fieldset disabled={checking} className="settings-mode-box">
                <legend>{t("存档位置")}</legend>
                <label>
                  <input
                    type="radio"
                    name="mode"
                    value="local"
                    checked={mode === "local"}
                    onChange={() => setMode("local")}
                  />
                  <span>{t("本机浏览器")}</span>
                </label>
                <label>
                  <input
                    type="radio"
                    name="mode"
                    value="server"
                    checked={mode === "server"}
                    onChange={() => setMode("server")}
                  />
                  <span>{t("加入服务器")}</span>
                </label>
              </fieldset>

              {mode === "server" && (
                <label className="server-field">
                  {t("服务器地址")}
                  <input
                    type="url"
                    value={url}
                    disabled={checking}
                    placeholder={t("留空使用当前站点")}
                    onChange={(e) => setUrl(e.target.value)}
                  />
                </label>
              )}
              {mode !== initial.mode && (
                <p className="settings-mode-note">
                  {mode === "server"
                    ? t("切换后读取服务器上的存档；本机进度不会自动带过去，可先用下方记忆卡备份。")
                    : t("切换后读取这台设备上的存档；服务器进度不会自动带过来。")}
                </p>
              )}
            </>
          )}
          <fieldset className="settings-mode-box settings-speed-box">
            <legend>{t("开包播报速度")}</legend>
            {OPENING_SPEEDS.map((s) => (
              <label key={s.id}>
                <input
                  type="radio"
                  name="opening-speed"
                  value={s.id}
                  checked={openingSpeed === s.id}
                  onChange={() => setOpeningSpeed(s.id)}
                />
                <span>{t(s.label)}</span>
              </label>
            ))}
          </fieldset>
          <fieldset className="settings-mode-box settings-speed-box settings-quality-box">
            <legend>{t("画质")}</legend>
            {RENDER_QUALITIES.map((q) => (
              <label key={q.id}>
                <input
                  type="radio"
                  name="render-quality"
                  value={q.id}
                  checked={qualityPreference === q.id}
                  onChange={() => setRenderPreference(q.id)}
                  aria-describedby="render-quality-note"
                />
                <span>{t(q.label)}</span>
              </label>
            ))}
          </fieldset>
          {(qualityPreference === "auto" || quality !== "low") && (
            <p className="settings-mode-note" id="render-quality-note">
              {qualityPreference === "auto" && (qualityLowered
                ? t("画面卡顿，已自动降为「{quality}」。", { quality: t(renderQualityLabel(quality)) })
                : t("当前使用「{quality}」。", { quality: t(renderQualityLabel(quality)) }))}
              {quality !== "low" && t("开包卡顿或卡面显示不完整时，请选「流畅」。")}
            </p>
          )}

          {error && (
            <p role="alert" className="error">
              {tx(error)}
            </p>
          )}
        </form>

        <MemoryCardPanel
          session={session}
          collection={collection}
          history={history}
          isLocalActive={isLocalActive}
          onSaveChanged={onSaveChanged}
          onBackupUpdated={onBackupUpdated}
          onNavigate={(hash) => {
            onClose?.();
            window.location.hash = hash;
          }}
        />
      </div>
    </Dialog>
  );
}
