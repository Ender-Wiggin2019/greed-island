import React from "react";
import { useI18n } from "../i18n/react.jsx";
import { Coin } from "./Coin";

const METRICS = [
  { key: "uniqueCards", label: "收录卡种", kind: "number" },
  { key: "altCards", label: "全幅异画", kind: "number" },
  { key: "stereoCards", label: "立体卡", kind: "number" },
  { key: "coins", label: "金币", kind: "coins" },
  { key: "totalOpenings", label: "开包记录", kind: "number" },
];

const VERDICT_COPY = {
  same: {
    label: "进度相同",
    reason: "两边都没有新的游戏操作。",
    tone: "same",
  },
  local_newer: {
    label: "本机较新",
    reason: "上次同步后，只有本机有新进度。",
    tone: "local-newer",
  },
  cloud_newer: {
    label: "云端较新",
    reason: "上次同步后，本机没变，云端有新进度。",
    tone: "cloud-newer",
  },
  diverged: {
    label: "两边都有新进度",
    reason: "上次同步后，两边都玩过。请对照下表选择要保留的进度。",
    tone: "diverged",
  },
  unknown: {
    label: "暂时无法判断",
    reason: "没有足够的同步记录来判断哪份更新。请核对下方差异。",
    tone: "unknown",
  },
  account_switched: {
    label: "账号可能已切换",
    reason: "当前云档与上次同步的账号标记不一致。请确认是否切换了账号。",
    tone: "account-switched",
  },
  cloud_empty: {
    label: "云端为空",
    reason: "当前账号没有可比较的云端记忆卡，本机进度不会自动覆盖任何云档。",
    tone: "empty",
  },
  local_empty: {
    label: "本机为空",
    reason: "本机还没开始游戏。",
    tone: "empty",
  },
};

function toFiniteNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function sourceRevision(source) {
  return toFiniteNumber(source?.revision ?? source?.summary?.revision);
}

function sourceTime(source) {
  const value = toFiniteNumber(source?.updatedAt);
  return value != null && value > 0 ? value : null;
}

function formatTime(value, lang) {
  const number = toFiniteNumber(value);
  if (number == null || number <= 0) return "—";
  const epoch = number < 1e12 ? number * 1000 : number;
  try {
    const locale = lang === "ja" ? "ja-JP" : lang === "en" ? "en-US" : "zh-CN";
    return new Intl.DateTimeFormat(locale, {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(epoch));
  } catch {
    return "—";
  }
}

function formatNumber(value, lang) {
  if (value == null) return "—";
  const locale = lang === "ja" ? "ja-JP" : lang === "en" ? "en-US" : "zh-CN";
  return Number(value).toLocaleString(locale);
}

function metricValue(source, key) {
  const raw = source?.summary?.[key];
  return raw == null ? null : toFiniteNumber(raw);
}

function Value({ value, kind, lang }) {
  if (value == null) return <span className="gi-progress-diff-empty">—</span>;
  if (kind === "coins") {
    return (
      <span className="gi-coins gi-progress-diff-number">
        <Coin size="xs" />
        {formatNumber(value, lang)}
      </span>
    );
  }
  return <span className="gi-progress-diff-number">{formatNumber(value, lang)}</span>;
}

function Delta({ local, remote, kind, lang, t }) {
  if (local == null || remote == null) {
    return <span className="gi-progress-diff-empty">{t("无法比较")}</span>;
  }
  const delta = remote - local;
  if (delta === 0) return <span className="gi-progress-diff-delta is-same">{t("相同")}</span>;
  const direction = delta > 0 ? "云端多" : "本机多";
  return (
    <span className={"gi-progress-diff-delta " + (delta > 0 ? "is-cloud" : "is-local")}>
      {t(direction)}
      {kind === "coins" && <Coin size="xs" />}
      {formatNumber(Math.abs(delta), lang)}
    </span>
  );
}

function SourceMeta({ source, label, tone, lang, t }) {
  const revision = sourceRevision(source);
  const updatedAt = sourceTime(source);
  return (
    <article className={"gi-progress-diff-source is-" + tone}>
      <header>
        <strong>{t(label)}</strong>
        <span className="gi-progress-diff-source-tag">{t(tone === "local" ? "设备当前" : "当前账号")}</span>
      </header>
      <p>
        {t("存档版本")} {revision == null ? "—" : formatNumber(revision, lang)}
        <span aria-hidden="true"> · </span>
        {t("更新时间")} {formatTime(updatedAt, lang)}
      </p>
    </article>
  );
}

export default function CloudProgressDiff({ comparison, className = "" }) {
  const { lang, t } = useI18n();
  if (!comparison) return null;

  const verdict = VERDICT_COPY[comparison.verdict] ? comparison.verdict : "unknown";
  const copy = VERDICT_COPY[verdict];
  const local = comparison.local || null;
  const remote = comparison.remote || null;
  const lastCommonAt = toFiniteNumber(comparison.lastCommonAt);
  const checkedAt = toFiniteNumber(comparison.checkedAt);

  return (
    <section
      className={"gi-progress-diff" + (className ? " " + className : "")}
      aria-label={t("本机与云端进度对比")}
    >
      <div className={"gi-progress-diff-judgment is-" + copy.tone}>
        <div className="gi-progress-diff-judgment-label">
          <span className="gi-eyebrow">{t("进度对比")}</span>
          <strong>{t(copy.label)}</strong>
        </div>
        <p>{t(copy.reason)}</p>
      </div>

      <div className="gi-progress-diff-evidence">
        <span>{t("不同设备的版本号各自计数。")}</span>
        <span>
          {t("核对时间")} {formatTime(checkedAt, lang)}
        </span>
        <span>
          {t("上次同步")} {lastCommonAt != null && lastCommonAt > 0
            ? formatTime(lastCommonAt, lang)
            : t("暂无记录")}
        </span>
      </div>

      <div className="gi-progress-diff-sources">
        <SourceMeta source={local} label="本机存档" tone="local" lang={lang} t={t} />
        {remote ? (
          <SourceMeta source={remote} label="云端存档" tone="cloud" lang={lang} t={t} />
        ) : (
          <article className="gi-progress-diff-source is-cloud is-empty">
            <header>
              <strong>{t("云端存档")}</strong>
              <span className="gi-progress-diff-source-tag">{t("暂无")}</span>
            </header>
            <p>{t("当前账号没有云端记忆卡")}</p>
          </article>
        )}
      </div>

      <div className="gi-progress-diff-metrics" role="table" aria-label={t("进度数字对比")}>
        <div className="gi-progress-diff-metric-head" role="row">
          <span role="columnheader">{t("指标")}</span>
          <span role="columnheader">{t("本机")}</span>
          <span role="columnheader">{t("云端")}</span>
          <span role="columnheader">{t("差异")}</span>
        </div>
        {METRICS.map((metric) => {
          const localValue = metricValue(local, metric.key);
          const remoteValue = metricValue(remote, metric.key);
          return (
            <div className="gi-progress-diff-metric-row" role="row" key={metric.key}>
              <span className="gi-progress-diff-metric-label" role="rowheader">{t(metric.label)}</span>
              <span className="gi-progress-diff-metric-cell" data-label={t("本机")} role="cell">
                <Value value={localValue} kind={metric.kind} lang={lang} />
              </span>
              <span className="gi-progress-diff-metric-cell" data-label={t("云端")} role="cell">
                <Value value={remoteValue} kind={metric.kind} lang={lang} />
              </span>
              <span className="gi-progress-diff-metric-cell is-delta" data-label={t("差值")} role="cell">
                <Delta local={localValue} remote={remoteValue} kind={metric.kind} lang={lang} t={t} />
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
}
