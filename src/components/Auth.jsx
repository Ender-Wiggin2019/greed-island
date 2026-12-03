import React, { useState } from "react";
import { KeyRound } from "lucide-react";
import Dialog from "./Dialog";
import { api } from "../game";
export default function Auth({ user, onClose, changed }) {
  const [mode, setMode] = useState("register"),
    [name, setName] = useState(""),
    [pass, setPass] = useState(""),
    [err, setErr] = useState(""),
    [busy, setBusy] = useState(false);
  async function submit(event) {
    event?.preventDefault();
    if (busy) return;
    setBusy(true);
    setErr("");
    try {
      if (user.kind === "guest")
        await api("auth/" + mode, {
          method: "POST",
          body: { username: name.trim(), password: pass },
        });
      else {
        await api("auth/logout", { method: "POST" });
        await api("auth/guest", { method: "POST" });
      }
      await changed();
      onClose();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }
  const guest = user.kind === "guest";
  return (
    <Dialog
      title={guest ? "猎人通行证" : "我的通行证"}
      onClose={busy ? undefined : onClose}
      footer={
        <button
          type="submit"
          form="passport"
          className="gold-btn"
          disabled={busy}
        >
          {busy
            ? "处理中…"
            : guest
              ? mode === "register"
                ? "注册并保存进度"
                : "登录账号"
              : "退出并切换到游客"}
        </button>
      }
    >
      <form id="passport" className="passport" onSubmit={submit}>
        {guest ? (
          <>
            <div className="switcher">
              {[
                ["register", "注册"],
                ["login", "登录"],
              ].map(([k, v]) => (
                <button
                  key={k}
                  type="button"
                  disabled={busy}
                  aria-pressed={mode === k}
                  onClick={() => {
                    setMode(k);
                    setErr("");
                  }}
                >
                  {v}
                </button>
              ))}
            </div>
            <p>
              {mode === "register"
                ? "将本次游客获得的金币与卡牌存入账号，下次登录即可继续。"
                : "登录后将打开该账号的集卡书。想保留本次游客进度，请选择注册。"}
            </p>
            <label>
              猎人名
              <input
                required
                autoComplete="username"
                minLength={3}
                maxLength={64}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <label>
              密码
              <input
                required
                type="password"
                autoComplete={
                  mode === "register" ? "new-password" : "current-password"
                }
                minLength={8}
                maxLength={256}
                placeholder={mode === "register" ? "至少 8 个字符" : ""}
                value={pass}
                onChange={(e) => setPass(e.target.value)}
              />
            </label>
          </>
        ) : (
          <>
            <KeyRound className="gold" />
            <h3>{user.username}</h3>
            <p>你的金币、卡牌与开包记录已保存在账号中。</p>
          </>
        )}
        {err && (
          <p role="alert" className="error">
            {err}
          </p>
        )}
      </form>
    </Dialog>
  );
}
