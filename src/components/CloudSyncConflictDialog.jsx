import React, { useState } from "react";
import { Cloud, HardDrive, Sparkles } from "lucide-react";
import Dialog from "./Dialog";
import { playClick } from "../utils/sound";
import { useI18n } from "../i18n/react.jsx";

function formatTime(ms) {
  if (!ms) return "—";
  try {
    return new Date(ms).toLocaleString();
  } catch {
    return "—";
  }
}

export default function CloudSyncConflictDialog({
  conflict,
  onUseRemote,
  onKeepLocal,
  onStartFreshForNewAccount,
}) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(null);
  if (!conflict) return null;

  const isAccountSwitched = conflict.reason === "account_switched";
  const hasRemote = Boolean(conflict.remote);

  async function choose(kind) {
    if (busy) return;
    playClick();
    setBusy(kind);
    try {
      if (kind === "remote" && conflict.remote) await onUseRemote(conflict.remote);
      else if (kind === "fresh" && onStartFreshForNewAccount) await onStartFreshForNewAccount();
      else await onKeepLocal(conflict.local);
    } finally {
      setBusy(null);
    }
  }

  return (
    <Dialog
      title={isAccountSwitched ? t("检测到 B站账号已切换") : t("发现云端与本机记忆卡进度不同")}
      wide
      className="gi-perks-dialog"
    >
      <div className="gi-sync-conflict">
        <p className="gi-perks-lead">
          {isAccountSwitched
            ? t("当前登录的账号与本机上次同步的账号不一致。为防止两个账号的进度串档覆盖，请选择如何处理（旧本机进度会自动存入本地撤销槽，随时可一键找回）。")
            : t("两份记忆卡存在分叉，请选择要保留的一份。若采用云端进度，本机旧档会自动保存在本地撤销槽中，随时可一键还原。")}
        </p>

        <div className="gi-conflict-grid">
          <section className="gi-conflict-card">
            <header>
              <HardDrive size={16} />
              <strong>{t("当前设备（本机存档）")}</strong>
            </header>
            <ul>
              <li>{t("收录卡种：{n}", { n: conflict.local.summary.uniqueCards })}</li>
              <li>{t("全幅 / 立体：{a} / {s}", { a: conflict.local.summary.altCards, s: conflict.local.summary.stereoCards })}</li>
              <li>{t("金币：{n}", { n: conflict.local.summary.coins })}</li>
              <li>{t("更新时间：{t}", { t: formatTime(conflict.local.updatedAt) })}</li>
            </ul>
            <button
              type="button"
              className="secondary"
              disabled={Boolean(busy)}
              onClick={() => choose("local")}
            >
              {busy === "local"
                ? t("正在同步至云端…")
                : isAccountSwitched
                  ? t("将本机进度带入当前账号")
                  : t("保留本机并同步至云端")}
            </button>
          </section>

          {hasRemote ? (
            <section className="gi-conflict-card is-cloud">
              <header>
                <Cloud size={16} />
                <strong>{t("当前账号云端记忆卡")}</strong>
              </header>
              <ul>
                <li>{t("收录卡种：{n}", { n: conflict.remote.summary.uniqueCards })}</li>
                <li>{t("全幅 / 立体：{a} / {s}", { a: conflict.remote.summary.altCards, s: conflict.remote.summary.stereoCards })}</li>
                <li>{t("金币：{n}", { n: conflict.remote.summary.coins })}</li>
                <li>{t("更新时间：{t}", { t: formatTime(conflict.remote.updatedAt) })}</li>
              </ul>
              <button
                type="button"
                className="gold-btn"
                disabled={Boolean(busy)}
                onClick={() => choose("remote")}
              >
                {busy === "remote" ? t("正在载入云端…") : t("载入该账号云端存档")}
              </button>
            </section>
          ) : (
            <section className="gi-conflict-card is-cloud">
              <header>
                <Sparkles size={16} />
                <strong>{t("当前账号暂无云端存档")}</strong>
              </header>
              <ul>
                <li>{t("云端为空，这是一个尚未开启旅程的新账号。")}</li>
                <li>{t("开启全新登岛旅程后，旧设备的存档仍保留在本地撤销槽中。")}</li>
              </ul>
              <button
                type="button"
                className="gold-btn"
                disabled={Boolean(busy)}
                onClick={() => choose("fresh")}
              >
                {busy === "fresh" ? t("正在准备新记忆卡…") : t("以全新记忆卡开始")}
              </button>
            </section>
          )}
        </div>
      </div>
    </Dialog>
  );
}
