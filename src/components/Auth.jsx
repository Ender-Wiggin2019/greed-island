import React, { useState } from "react";
import { KeyRound } from "lucide-react";
import { useI18n } from "../i18n/react.jsx";
import Dialog from "./Dialog";
import { api } from "../game";
export default function Auth({ user, onClose, changed, local = false }) {
  const { t, tx } = useI18n();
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
      title={local ? t("本机账号") : t("服务器账号")}
      onClose={busy ? undefined : onClose}
      footer={
        <button
          type="submit"
          form="passport"
          className="gold-btn"
          disabled={busy}
        >
          {busy
            ? t("处理中…")
            : guest
              ? mode === "register"
                ? t("注册并保存进度")
                : t("登录账号")
              : t("退出并切换到游客")}
        </button>
      }
    >
      <form id="passport" className="passport" onSubmit={submit}>
        {guest ? (
          <>
            <div className="switcher">
              {[
                ["register", t("注册")],
                ["login", t("登录")],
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
              {local
                ? t("此浏览器已自动保存游客进度。本机账号可在此浏览器中切换身份。")
                : mode === "register"
                ? t("将本次游客获得的金币与卡牌存入账号，下次登录即可继续。")
                : t("登录后将打开该账号的 Book!。想保留本次游客进度，请选择注册。")}
            </p>
            <label>
              {t("猎人名")}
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
              {t("密码")}
              <input
                required
                type="password"
                autoComplete={
                  mode === "register" ? "new-password" : "current-password"
                }
                minLength={8}
                maxLength={256}
                placeholder={mode === "register" ? t("至少 8 个字符") : ""}
                value={pass}
                onChange={(e) => setPass(e.target.value)}
              />
            </label>
          </>
        ) : (
          <>
            <KeyRound className="gold" />
            <h3>{user.username}</h3>
            <p>{local ? t("金币、卡牌与开包记录已保存在此浏览器的本机账号中。") : t("金币、卡牌与开包记录已保存在服务器账号中。")}</p>
          </>
        )}
        {err && (
          <p role="alert" className="error">
            {tx(err)}
          </p>
        )}
      </form>
    </Dialog>
  );
}
