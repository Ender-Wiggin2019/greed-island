import React, { useEffect, useState } from "react";
import Dialog from "./Dialog";
import CloudProgressDiff from "./CloudProgressDiff";
import { playClick } from "../utils/sound";
import { useI18n } from "../i18n/react.jsx";

export default function CloudSyncConflictDialog({
  conflict, onUseRemote, onKeepLocal, onStartFreshForNewAccount, onCompareCloudProgress, onPauseSync,
}) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState("");
  const [confirm, setConfirm] = useState(null);
  const [readFailed, setReadFailed] = useState(false);

  useEffect(() => {
    setConfirm(null);
    setReadFailed(false);
  }, [conflict]);

  if (!conflict) return null;
  const switched = conflict.reason === "account_switched";
  const choices = {
    local: {
      label: switched ? t("将本机进度带入当前账号") : t("保留本机进度"),
      message: conflict.remote
        ? t("本机进度将替换当前账号的云存档。原云存档不会保留，请核对后再写入。")
        : t("本机进度将写入当前账号。请先确认登录的 B 站账号。"),
      action: t("确认写入云端"), run: onKeepLocal,
    },
    remote: {
      label: t("载入云端进度"),
      message: t("云端进度将替换本机存档。原本机进度会保存在记忆卡的撤销槽。"),
      action: t("确认载入云端"), run: onUseRemote,
    },
    fresh: {
      label: t("以全新记忆卡开始"),
      message: t("将为当前账号新建空白记忆卡。原本机进度会保存在记忆卡的撤销槽。"),
      action: t("确认开始新旅程"), run: onStartFreshForNewAccount,
    },
  };
  const options = conflict.remote ? ["local", "remote"] : switched ? ["local", "fresh"] : ["local"];
  const pending = choices[confirm];

  async function perform(kind) {
    if (busy) return;
    playClick();
    setBusy(kind);
    setError("");
    try {
      if (kind === "compare") await onCompareCloudProgress();
      else await choices[kind].run();
    } catch (err) {
      if (kind === "compare") setReadFailed(true);
      setError(err?.message || t("未能核对存档，请稍后重试。"));
    } finally {
      setBusy(null);
      setConfirm(null);
    }
  }

  return (
    <Dialog
      title={switched ? t("请核对 B 站账号和存档") : t("本机与云端进度对比")}
      wide
      className="gi-perks-dialog"
    >
      <div className="gi-sync-conflict">
        {error && <p role="alert" className="gi-perks-feedback">{error}</p>}
        {!readFailed && busy !== "compare" && <CloudProgressDiff comparison={conflict.comparison} />}
        {pending ? (
          <section className="gi-conflict-confirm" role="alertdialog" aria-label={pending.action}>
            <strong>{pending.label}</strong>
            <p>{pending.message}</p>
            <div className="gi-conflict-confirm-actions">
              <button type="button" className="secondary" disabled={Boolean(busy)} onClick={() => setConfirm(null)}>
                {t("返回选择")}
              </button>
              <button type="button" className="gold-btn" disabled={Boolean(busy)} onClick={() => perform(confirm)}>
                {busy ? t("正在核对并处理…") : pending.action}
              </button>
            </div>
          </section>
        ) : (
          <>
            <p className="gi-perks-lead">{t("自动同步已暂停。确认前会再次核对两端存档。")}</p>
            {!readFailed && busy !== "compare" && (
              <div className="gi-conflict-grid">
                {options.map(kind => (
                  <button key={kind} type="button" className="secondary scs-btn"
                    disabled={Boolean(busy)} onClick={() => { playClick(); setError(""); setConfirm(kind); }}>
                    {choices[kind].label}
                  </button>
                ))}
              </div>
            )}
            <div className="gi-conflict-compare-actions">
              <button type="button" className="secondary scs-btn" disabled={Boolean(busy)} onClick={() => perform("compare")}>
                {busy ? t("正在重新核对…") : t("重新核对")}
              </button>
              <button type="button" className="secondary scs-btn" disabled={Boolean(busy)} onClick={onPauseSync}>
                {t("暂不同步，继续玩本机存档")}
              </button>
            </div>
          </>
        )}
      </div>
    </Dialog>
  );
}
