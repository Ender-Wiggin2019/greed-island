import React, { useState } from "react";
import Dialog from "./Dialog";
import CardLanguagePicker from "./CardLanguagePicker";
import { configureGame, getConfig, quickValidate } from "../storage/game-api";

export default function IslandSettings({ onClose }) {
  const [initial] = useState(getConfig);
  const [mode, setMode] = useState(initial.mode);
  const [url, setUrl] = useState(initial.serverUrl);
  const [error, setError] = useState("");
  const [checking, setChecking] = useState(false);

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
    <Dialog title="游戏设置" onClose={checking ? undefined : onClose}
      footer={<button type="submit" form="island-settings" className="gold-btn" disabled={checking}>
        {checking ? "正在检查…" : "应用设置"}
      </button>}>
      <form id="island-settings" onSubmit={apply} className="island-settings">
        <CardLanguagePicker />
        <fieldset disabled={checking}>
          <legend>存档位置</legend>
          <label><input type="radio" name="mode" value="local" checked={mode === "local"} onChange={() => setMode("local")} /> 本机浏览器</label>
          <label><input type="radio" name="mode" value="server" checked={mode === "server"} onChange={() => setMode("server")} /> 加入服务器</label>
        </fieldset>
        {mode === "server" && <label className="server-field">服务器地址
          <input type="url" value={url} disabled={checking} placeholder="留空使用当前站点" onChange={(e) => setUrl(e.target.value)} />
        </label>}
        <p>本机模式将金币与藏卡保存在此浏览器。服务器模式支持游客游玩和账号存档，两处进度分别保存。</p>
        {error && <p role="alert" className="error">{error}</p>}
      </form>
    </Dialog>
  );
}
