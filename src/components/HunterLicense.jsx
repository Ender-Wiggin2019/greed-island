import React, { useEffect, useMemo, useState } from "react";
import { Download } from "lucide-react";
import ImageShareModal from "./ImageShareModal";
import { canvasToPngResult } from "../utils/share-export";
import { getLanguage, t as translate, tx as translateRuntime } from "../i18n/index.js";
import { useI18n } from "../i18n/react.jsx";
import "../i18n/dict-ui-book.js";
import "../styles/license.css";

const LICENSE_ART = "/art/license/photo-pass.webp";
const DEFAULT_PORTRAIT = "/art/license/explorer.webp";
const CJK_SANS = '"PingFang SC", "Hiragino Sans GB", "Hiragino Kaku Gothic ProN", "Noto Sans JP", "Noto Sans SC", "Microsoft YaHei", Arial, sans-serif';
// Island Pop display/numeral faces (loaded by src/styles/tokens.css).
const CJK_SERIF = '"GI Display", "PingFang SC", "Hiragino Sans GB", "Hiragino Kaku Gothic ProN", "Noto Sans JP", "Microsoft YaHei", sans-serif';
const NUMERAL = '"GI Numeral", "GI Display", ui-rounded, sans-serif';

const STAT_LABELS = {
  packsOpened: "开包次数",
  cardsDrawn: "获得卡牌",
  normalCards: "通常版",
  altCards: "全幅异画",
  stereoCards: "立体全幅",
  designated: "指定口袋",
  spells: "咒语口袋",
  items: "自由口袋",
  gm: "GM 档案",
  coinsSpent: "消耗金币",
  totalCoins: "累计金币",
  lastVisit: "最近访问",
};

const localeFor = (lang) => (lang === "ja" ? "ja-JP" : lang === "en" ? "en-US" : "zh-CN");

const numberText = (value, lang = getLanguage()) =>
  typeof value === "number" ? value.toLocaleString(localeFor(lang)) : String(value ?? "—");

const progress = (value, fallbackTotal = 0) => {
  if (typeof value === "number") return { current: value, total: fallbackTotal };
  if (!value || typeof value !== "object") {
    return { current: 0, total: fallbackTotal };
  }
  return {
    current: Number(value.current ?? value.owned ?? value.count ?? 0),
    total: Number(value.total ?? fallbackTotal),
  };
};

const progressText = (value, lang = getLanguage()) => `${numberText(value.current, lang)} / ${numberText(value.total, lang)}`;

function normalizeStats(stats, collection, alt, lang = getLanguage()) {
  const input = stats && typeof stats === "object" ? stats : {};
  const entries = Array.isArray(input)
    ? input
        .filter(Boolean)
        .map((item) => ({
          label: item.label ?? item.name ?? translate("统计", undefined, lang),
          value: item.value ?? item.count ?? "—",
        }))
    : Object.entries(input).map(([key, value]) => ({
        label: STAT_LABELS[key] ? translate(STAT_LABELS[key], undefined, lang) : key,
        value,
      }));

  const normalized = entries.map(({ label, value }) => ({
    label: translateRuntime(label, lang),
    value:
      value && typeof value === "object" && ("current" in value || "owned" in value)
        ? progressText(progress(value), lang)
        : numberText(value, lang),
  }));

  const normalLabel = translate(STAT_LABELS.normalCards, undefined, lang);
  const altLabel = translate(STAT_LABELS.altCards, undefined, lang);
  if (!normalized.some((item) => item.label === normalLabel)) {
    normalized.unshift({ label: normalLabel, value: progressText(collection, lang) });
  }
  if (!normalized.some((item) => item.label === altLabel)) {
    normalized.splice(1, 0, { label: altLabel, value: progressText(alt, lang) });
  }
  return normalized.slice(0, 6);
}

function normalizeAchievements(achievements, lang = getLanguage()) {
  if (!Array.isArray(achievements) || achievements.length === 0) {
    return [{ label: translate("尚未记录成就", undefined, lang), detail: translate("在岛上继续冒险以解锁", undefined, lang) }];
  }
  return achievements.slice(0, 8).map((item) =>
    typeof item === "string"
      ? { label: translateRuntime(item, lang), detail: translate("已记录", undefined, lang) }
      : {
          label: translateRuntime(item.label ?? item.name ?? translate("未命名成就", undefined, lang), lang),
          detail: translateRuntime(item.detail ?? item.description ?? item.date ?? translate("已记录", undefined, lang), lang),
        },
  );
}

function normalizeBadges(badges, achievements) {
  const fallback = {
    current: Array.isArray(achievements) ? achievements.length : 0,
    total: 6,
  };
  if (badges == null) return fallback;
  const value = progress(badges, fallback.total);
  return {
    current: Math.max(0, Number.isFinite(value.current) ? value.current : fallback.current),
    total: Math.max(0, Number.isFinite(value.total) ? value.total : fallback.total),
  };
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = src;
  });
}

function drawExportText(ctx, text, x, y, options = {}) {
  const {
    size = 24,
    weight = 700,
    color = "#24223d",
    align = "left",
    family = "Arial, sans-serif",
  } = options;
  ctx.save();
  ctx.fillStyle = color;
  ctx.font = `${weight} ${size}px ${family}`;
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  ctx.fillText(String(text ?? ""), x, y);
  ctx.restore();
}

async function loadPrintFonts() {
  try {
    await Promise.all([
      document.fonts?.load?.('32px "GI Shout"', "HUNTER LICENSE"),
      document.fonts?.load?.('32px "GI Display"', "猎人协会贪婪之岛成就ハンター階級図鑑収録フルアートカードバッジ"),
      document.fonts?.load?.('32px "GI Numeral"', "0123456789/"),
    ]);
  } catch { /* Measure with the system fallback if a typeface is unavailable. */ }
}

function fittedSize(ctx, { text, size, width, family }) {
  if (!ctx) return size;
  ctx.font = `400 ${size}px ${family}`;
  const measured = ctx.measureText(String(text ?? "")).width;
  return measured > width - 4 ? size * (width - 4) / measured : size;
}

// Measurements in the source art's coordinate system. The web card and
// the PNG export use the same photo aperture and typeset fields.
const PRINT_WIDTH = 1586;
const PRINT_HEIGHT = 992;
const PHOTO = { x: 632, y: 228, size: 224 };
const SHOUT = '"GI Shout", "Arial Black", sans-serif';
const INK = "#24223d";
const MUTED = "#59556d";

function slotLabel(zh, lang) {
  const out = translate(zh, undefined, lang);
  return lang === "en" ? out.toUpperCase() : out;
}

function printFields({ playerName, licenseNumber, hunterRank, collection, alt, badgeProgress, stats, endingStats, lang = getLanguage() }) {
  const fields = [
    { text: "HUNTER ASSOCIATION", x: 912, y: 237, width: 248, size: 26, family: SHOUT, color: MUTED },
    { text: "GREED ISLAND", x: 1314, y: 237, width: 148, size: 24, family: SHOUT, align: "right", color: "#226e66" },
    { text: playerName, x: 909, y: 337, width: 569, size: 85, family: CJK_SERIF },
    { text: "PERSONAL · NON-TRANSFERABLE", x: 912, y: 448, width: 242, size: 18, family: SHOUT, color: MUTED },
    { text: licenseNumber, x: 1481, y: 443, width: 309, size: 33, family: NUMERAL, align: "right" },
  ];

  // Two gold tabs followed by the three smaller mint tabs.
  const narrowW = lang === "zh" ? 66 : 78;
  const labelFamily = lang === "en" ? SHOUT : CJK_SERIF;
  const slots = [
    [slotLabel("猎人等级", lang), translateRuntime(hunterRank, lang), 671, 584, 1009, 156, CJK_SERIF],
    [slotLabel("图鉴收录", lang), progressText(collection, lang), 1173, 584, 1508, 156, NUMERAL],
    [slotLabel("异画", lang), progressText(alt, lang), 614, 707, 812, narrowW, NUMERAL],
    [slotLabel("卡牌", lang), numberText(stats?.cardsDrawn ?? collection.current, lang), 966, 707, 1164, narrowW, NUMERAL],
    [slotLabel("徽章", lang), progressText(badgeProgress, lang), 1317, 707, 1515, narrowW, NUMERAL],
  ];
  // The departure print records the finishes earned on that day. The
  // regular license continues to show the live copy and badge counters.
  if (endingStats) {
    slots[3][0] = slotLabel("立体", lang);
    slots[3][1] = progressText(endingStats.stereo, lang);
    slots[4][0] = endingStats.gm ? "GM" : slotLabel("完成", lang);
    slots[4][1] = endingStats.gm ? progressText(endingStats.gm, lang) : "100%";
  }
  slots.forEach(([label, value, left, y, right, labelWidth, family], index) => {
    const primary = index < 2;
    fields.push(
      { text: label, x: left, y, width: labelWidth, size: primary ? (lang === "en" ? 26 : 34) : (lang === "en" ? 22 : 30), family: labelFamily, color: MUTED },
      { text: value, x: right, y, width: right - left - labelWidth - 5, size: primary ? 46 : 37,
        family, align: "right", color: index === 2 ? "#c82946" : INK },
    );
  });
  return fields;
}

const across = (n) => `${(n / PRINT_WIDTH) * 100}%`;
const down = (n) => `${(n / PRINT_HEIGHT) * 100}%`;

function LicenseFace({ portraitSrc, fields }) {
  const { t } = useI18n();
  const [broken, setBroken] = useState(null);
  const [measure, setMeasure] = useState(null);
  useEffect(() => {
    let active = true;
    loadPrintFonts().then(() => {
      if (active) setMeasure(document.createElement("canvas").getContext("2d"));
    });
    return () => { active = false; };
  }, []);
  const photo = portraitSrc && portraitSrc !== broken ? portraitSrc : DEFAULT_PORTRAIT;
  return (
    <div className="hunter-license-card" aria-label={t("猎人通行证")}>
      <img className="hunter-license-art" src={LICENSE_ART} alt="" draggable="false" />
      <img className="hunter-license-photo" src={photo} alt={t("猎人证件照")} draggable="false"
        onError={() => setBroken(photo)}
        style={{ left: across(PHOTO.x), top: down(PHOTO.y), width: across(PHOTO.size), height: down(PHOTO.size) }} />
      {fields.map((field) => {
        const { text, x, y, width, family, color, align } = field;
        const left = align === "right" ? x - width : align === "center" ? x - width / 2 : x;
        const fitted = fittedSize(measure, field);
        return (
          <span className="hunter-license-print" key={`${x}-${y}`} style={{
            left: across(left), top: down(y), width: across(width), color: color || INK,
            fontFamily: family, fontSize: `${fitted / PRINT_WIDTH * 100}cqi`, textAlign: align || "left",
          }}>{text}</span>
        );
      })}
    </div>
  );
}

function drawFace(ctx, image, portrait, fields) {
  ctx.drawImage(image, 0, 0, PRINT_WIDTH, PRINT_HEIGHT);
  const side = Math.min(portrait.naturalWidth, portrait.naturalHeight);
  ctx.drawImage(portrait, (portrait.naturalWidth - side) / 2, (portrait.naturalHeight - side) / 2,
    side, side, PHOTO.x, PHOTO.y, PHOTO.size, PHOTO.size);
  for (const field of fields) {
    const { text, x, y, family, color, align } = field;
    const options = { size: fittedSize(ctx, field), family, weight: 400, align };
    drawExportText(ctx, text, x, y, { ...options, color: color || INK });
  }
}

/**
 * Export helper for integrations that want the blob without triggering a
 * download. The default component uses the same helper and downloads a PNG.
 */
export async function renderHunterLicensePngResult({
  playerName = "MASADORA PLAYER",
  portraitSrc = DEFAULT_PORTRAIT,
  licenseNumber = "GI-0000-0000",
  hunterRank = "LICENSED HUNTER",
  collection = { current: 0, total: 0 },
  alt = { current: 0, total: 0 },
  achievements = [],
  badges,
  stats = {},
  lang = getLanguage(),
}) {
  const [image, portrait] = await Promise.all([
    loadImage(LICENSE_ART),
    portraitSrc && portraitSrc !== DEFAULT_PORTRAIT
      ? loadImage(portraitSrc).catch(() => loadImage(DEFAULT_PORTRAIT))
      : loadImage(DEFAULT_PORTRAIT),
    loadPrintFonts(),
  ]);
  const canvas = document.createElement("canvas");
  canvas.width = PRINT_WIDTH;
  const cardHeight = PRINT_HEIGHT;
  const achievementList = normalizeAchievements(achievements, lang);
  const badgeProgress = normalizeBadges(badges, achievements);
  const statList = normalizeStats(stats, progress(collection), progress(alt), lang);
  const ledgerHeight = Math.max(330, 86 + Math.max(achievementList.length, 3) * 42);
  canvas.height = cardHeight + ledgerHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas export is unavailable");

  const width = canvas.width;
  drawFace(ctx, image, portrait, printFields({
    playerName, licenseNumber, hunterRank, collection: progress(collection), alt: progress(alt), badgeProgress, stats, lang,
  }));

  // Detachable lower field record ledger
  const ledgerTop = cardHeight;
  ctx.fillStyle = "#22185c";
  ctx.fillRect(0, ledgerTop, width, ledgerHeight);
  ctx.fillStyle = "#16132e";
  ctx.fillRect(0, ledgerTop, width, 12);
  ctx.fillStyle = "#ffd23f";
  ctx.fillRect(0, ledgerTop, width, 8);
  drawExportText(ctx, "HUNTER ASSOCIATION · FIELD RECORD", width * 0.055, ledgerTop + 44, {
    size: width * 0.018,
    color: "#fff0bc",
    family: CJK_SERIF,
  });
  drawExportText(ctx, "ACHIEVEMENTS", width * 0.055, ledgerTop + 86, {
    size: width * 0.014,
    color: "#8ff5e8",
    family: CJK_SERIF,
  });
  achievementList.slice(0, 6).forEach((item, index) => {
    const y = ledgerTop + 124 + index * 38;
    drawExportText(ctx, "◆", width * 0.06, y, {
      size: width * 0.012,
      color: "#ffd23f",
    });
    const label = String(item.label ?? "").slice(0, 36);
    const detail = String(item.detail ?? "").slice(0, 44);
    drawExportText(ctx, label, width * 0.08, y - 4, {
      size: width * 0.012,
      color: "#f7f2dc",
      family: CJK_SANS,
    });
    drawExportText(ctx, detail, width * 0.08, y + 15, {
      size: width * 0.009,
      color: "#d8cffb",
      family: CJK_SANS,
    });
  });
  drawExportText(ctx, "ACTUAL STATS", width * 0.61, ledgerTop + 86, {
    size: width * 0.014,
    color: "#8ff5e8",
    family: CJK_SERIF,
  });
  statList.slice(0, 6).forEach((item, index) => {
    const column = index % 2;
    const row = Math.floor(index / 2);
    const x = width * (0.61 + column * 0.18);
    const y = ledgerTop + 124 + row * 48;
    drawExportText(ctx, item.label, x, y - 8, {
      size: width * 0.009,
      color: "#d8cffb",
      family: CJK_SANS,
    });
    drawExportText(ctx, item.value, x, y + 13, {
      size: width * 0.013,
      color: "#fff0bc",
      family: NUMERAL,
    });
  });

  return canvasToPngResult(canvas);
}

export async function renderHunterLicensePng(options) {
  const { blob } = await renderHunterLicensePngResult(options);
  return blob;
}

export function licenseNumberFor(userId) {
  return String(userId).replaceAll("-", "").slice(0, 12).toUpperCase().match(/.{1,4}/g)?.join("-") || "0000";
}

export default function HunterLicense({
  faceOnly = false,
  endingStats,
  playerName = "MASADORA PLAYER",
  portraitSrc = DEFAULT_PORTRAIT,
  licenseNumber = "GI-0000-0000",
  playerNumber,
  hunterRank = "LICENSED HUNTER",
  rank,
  collection = { current: 0, total: 0 },
  alt = { current: 0, total: 0 },
  achievements = [],
  badges,
  stats = {},
  fileName = "hunter-license.png",
  onExport,
  className = "",
}) {
  const { t, tx, lang } = useI18n();
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");
  const [exportedImage, setExportedImage] = useState(null);

  const collectionProgress = useMemo(() => progress(collection), [collection]);
  const altProgress = useMemo(() => progress(alt), [alt]);
  const displayNumber = playerNumber || licenseNumber;
  const displayRank = tx(rank || hunterRank);
  const achievementList = useMemo(
    () => normalizeAchievements(achievements, lang),
    [achievements, lang],
  );
  const badgeProgress = useMemo(
    () => normalizeBadges(badges, achievements),
    [achievements, badges],
  );

  const exportPng = async () => {
    if (exporting) return;
    setExporting(true);
    setExportError("");
    try {
      const { blob, dataUrl } = await renderHunterLicensePngResult({
        playerName,
        portraitSrc,
        licenseNumber: displayNumber,
        hunterRank: displayRank,
        collection: collectionProgress,
        alt: altProgress,
        achievements: achievementList,
        badges: badgeProgress,
        stats,
        lang,
      });
      const outputName = fileName.endsWith(".png") ? fileName : `${fileName}.png`;
      onExport?.(blob, outputName);
      setExportedImage({ blob, dataUrl, fileName: outputName });
    } catch (error) {
      setExportError(error instanceof Error ? tx(error.message) : t("无法生成 PNG"));
    } finally {
      setExporting(false);
    }
  };

  const fields = printFields({
    playerName, licenseNumber: displayNumber, hunterRank: displayRank,
    collection: collectionProgress, alt: altProgress, badgeProgress, stats, endingStats, lang,
  });

  if (faceOnly) return <LicenseFace fields={fields} portraitSrc={portraitSrc} />;

  return (
    <article className={`hunter-license-panel ${className}`.trim()}>
      {exportError && (
        <p className="hunter-license-error" role="alert">
          {t("导出失败：{error}", { error: exportError })}
        </p>
      )}

      <div className="hunter-license-card-wrap">
        <LicenseFace fields={fields} portraitSrc={portraitSrc} />
      </div>

      <div className="hunter-license-toolbar">
        <span className="hunter-license-kicker">{t("晒出你的集卡进度")}</span>
        <button
          type="button"
          className="hunter-license-export gi-btn gi-btn--sm gi-btn--paper"
          onClick={exportPng}
          disabled={exporting}
        >
          <Download size={15} aria-hidden="true" /> {exporting ? t("正在生成…") : t("存为图片")}
        </button>
      </div>
      {exportedImage && (
        <ImageShareModal
          title={t("保存与分享 · 猎人通行证")}
          fileName={exportedImage.fileName}
          shareTitle={t("贪婪之岛猎人通行证 · {name}", { name: playerName })}
          shareText={t("我的贪婪之岛集卡进度：{col}，全幅异画 {alt}", {
            col: progressText(collectionProgress, lang),
            alt: progressText(altProgress, lang),
          })}
          blob={exportedImage.blob}
          dataUrl={exportedImage.dataUrl}
          onClose={() => setExportedImage(null)}
        />
      )}
    </article>
  );
}
