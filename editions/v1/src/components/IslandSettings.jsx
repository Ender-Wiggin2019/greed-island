import React, { useState } from "react";
import Dialog from "./Dialog";
import CardLanguagePicker from "./CardLanguagePicker";
import MemoryCardPanel from "./MemoryCardPanel";
import { configureGame, getConfig, quickValidate } from "../storage/game-api";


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
  const isLocalActive = initial.mode === "local";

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
      onClose={checking ? undefined : onClose}
      footer={
        <button
          type="submit"
          form="island-settings"
          className="gold-btn"
          disabled={checking}
        >
          {checking ? "正在检查…" : "应用连接与语言设置"}
        </button>
      }
    >
      <div className="settings-stack">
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
          <p className="settings-mode-note">
            本机模式将金币、奇运与藏卡双写保存于当前浏览器；服务器模式由服务端托管进度，两处档案彼此独立，可用记忆卡区块或文件互相读写。
          </p>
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

        {/* Controlled isolated preview invitation (never touches v1 storage or DB) */}
        <section className="settings-mode-box" aria-label="新版玩法抢先体验">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
            <div style={{ display: "grid", gap: "4px", maxWidth: "480px" }}>
              <strong>新版玩法抢先体验</strong>
              <span style={{ fontSize: "12.5px", opacity: 0.85, lineHeight: 1.5 }}>
                体验全新奇兽互动工作台、岛屿旅途进度条与咒语交锋。独立存档空间，绝不影响当前进度，随时可返回继续游玩。
              </span>
            </div>
            <a className="secondary" href="/v2/">
              前往新版预览
            </a>
          </div>
        </section>
      </div>
    </Dialog>
  );
}
