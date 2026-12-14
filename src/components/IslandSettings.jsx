import React, { useState } from "react";
import Dialog from "./Dialog";
import EditionChoice from "../../shared/ui/EditionChoice.jsx";
import { ContactList } from "../../shared/ui/HelpPage.jsx";
import { copyTextToClipboard } from "../utils/share-export";
import { playClick } from "../utils/sound";
import { Coin } from "./Coin";
import { shouldBlockLeave } from "../utils/leave-guard";
import CardLanguagePicker from "./CardLanguagePicker";
import MemoryCardPanel from "./MemoryCardPanel";
import { configureGame, getConfig, quickValidate } from "../storage/game-api";
import { OPENING_SPEEDS, setOpeningSpeed, useOpeningSpeed } from "../utils/opening-speed";


export default function IslandSettings({
  session = null,
  collection = [],
  history = [],
  onSaveChanged = null,
  onBackupUpdated = null,
  onClose,
}) {
  const [initial] = useState(getConfig);
  const [mode, setMode] = useState(initial.mode);
  const [url, setUrl] = useState(initial.serverUrl);
  const [error, setError] = useState("");
  const [checking, setChecking] = useState(false);
  const openingSpeed = useOpeningSpeed();
  const isLocalActive = initial.mode === "local";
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
      title="游戏设置与记忆卡"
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
          {checking ? "正在检查…" : "保存设置"}
        </button>
      }
    >
      <div className="settings-stack">
        <section className="settings-reception-hero" aria-label="登岛接待大厅">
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
            alt="登岛接待员在终端柜台前向你致意"
            draggable="false"
          />
          <div className="settings-reception-plaque">
            <em>接待员 · 登岛大厅</em>
            <h3>{playerName ? `${playerName}，欢迎回到接待大厅！` : "欢迎回到登岛接待大厅！"}</h3>
            <p>需要调整卡面语言、开包播报速度，或存取你的记忆卡吗？随时在这里为你办理。</p>
          </div>
        </section>

        <EditionChoice Coin={Coin} revision={session} beforeChange={() => {
          if (!shouldBlockLeave("#shop")) return true;
          onClose();
          return false;
        }} />
        <ContactList groupOnly copyText={copyTextToClipboard} playClick={playClick} />
        {/* Section 1: Core Language & Storage Mode */}
        <form id="island-settings" onSubmit={apply} className="island-settings">
          <div className="settings-grid-top">
            <CardLanguagePicker />
            <fieldset disabled={checking} className="settings-mode-box">
              <legend>存档位置</legend>
              <label>
                <input
                  type="radio"
                  name="mode"
                  value="local"
                  checked={mode === "local"}
                  onChange={() => setMode("local")}
                />
                <span>本机浏览器</span>
              </label>
              <label>
                <input
                  type="radio"
                  name="mode"
                  value="server"
                  checked={mode === "server"}
                  onChange={() => setMode("server")}
                />
                <span>加入服务器</span>
              </label>
            </fieldset>
          </div>

          {mode === "server" && (
            <label className="server-field">
              服务器地址
              <input
                type="url"
                value={url}
                disabled={checking}
                placeholder="留空使用当前站点"
                onChange={(e) => setUrl(e.target.value)}
              />
            </label>
          )}
          {mode !== initial.mode && (
            <p className="settings-mode-note">
              {mode === "server"
                ? "切换后读取服务器上的存档；本机进度不会自动带过去，可先用下方记忆卡备份。"
                : "切换后读取这台设备上的存档；服务器进度不会自动带过来。"}
            </p>
          )}
          <fieldset className="settings-mode-box settings-speed-box">
            <legend>开包播报速度</legend>
            {OPENING_SPEEDS.map((s) => (
              <label key={s.id}>
                <input
                  type="radio"
                  name="opening-speed"
                  value={s.id}
                  checked={openingSpeed === s.id}
                  onChange={() => setOpeningSpeed(s.id)}
                />
                <span>{s.label}</span>
              </label>
            ))}
          </fieldset>

          {error && (
            <p role="alert" className="error">
              {error}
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
