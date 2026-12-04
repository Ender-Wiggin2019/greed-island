import React, { useMemo, useRef, useState } from "react";
import { Download, ShieldCheck } from "lucide-react";
import "../styles/license.css";

const LICENSE_ART = "/art/license/license-blank.webp";

const STAT_LABELS = {
  packsOpened: "开包次数",
  cardsDrawn: "获得卡牌",
  normalCards: "通常版",
  altCards: "全幅异画",
  designated: "指定口袋",
  spells: "咒语口袋",
  items: "自由口袋",
  gm: "GM 档案",
  coinsSpent: "消耗金币",
  totalCoins: "累计金币",
  lastVisit: "最近访问",
};

const numberText = (value) =>
  typeof value === "number" ? value.toLocaleString("zh-CN") : String(value ?? "—");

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

const progressText = (value) => `${numberText(value.current)} / ${numberText(value.total)}`;

function normalizeStats(stats, collection, alt) {
  const input = stats && typeof stats === "object" ? stats : {};
  const entries = Array.isArray(input)
    ? input
        .filter(Boolean)
        .map((item) => ({
          label: item.label ?? item.name ?? "统计",
          value: item.value ?? item.count ?? "—",
        }))
    : Object.entries(input).map(([key, value]) => ({
        label: STAT_LABELS[key] ?? key,
        value,
      }));

  const normalized = entries.map(({ label, value }) => ({
    label,
    value:
      value && typeof value === "object" && ("current" in value || "owned" in value)
        ? progressText(progress(value))
        : numberText(value),
  }));

  if (!normalized.some((item) => item.label === STAT_LABELS.normalCards)) {
    normalized.unshift({ label: STAT_LABELS.normalCards, value: progressText(collection) });
  }
  if (!normalized.some((item) => item.label === STAT_LABELS.altCards)) {
    normalized.splice(1, 0, { label: STAT_LABELS.altCards, value: progressText(alt) });
  }
  return normalized.slice(0, 6);
}

function normalizeAchievements(achievements) {
  if (!Array.isArray(achievements) || achievements.length === 0) {
    return [{ label: "尚未记录成就", detail: "在岛上继续冒险以解锁" }];
  }
  return achievements.slice(0, 8).map((item) =>
    typeof item === "string"
      ? { label: item, detail: "已记录" }
      : {
          label: item.label ?? item.name ?? "未命名成就",
          detail: item.detail ?? item.description ?? item.date ?? "已记录",
        },
  );
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image();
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

function drawFittedExportText(ctx, text, x, y, maxWidth, options = {}) {
  const {
    size = 24,
    minSize = 14,
    weight = 700,
    color = "#24223d",
    align = "left",
    family = "Arial, sans-serif",
  } = options;
  const value = String(text ?? "");
  let fittedSize = size;
  ctx.save();
  while (fittedSize > minSize) {
    ctx.font = `${weight} ${fittedSize}px ${family}`;
    if (ctx.measureText(value).width <= maxWidth) break;
    fittedSize -= 1;
  }
  ctx.restore();
  drawExportText(ctx, value, x, y, {
    ...options,
    size: fittedSize,
  });
}

/**
 * Export helper for integrations that want the blob without triggering a
 * download. The default component uses the same helper and downloads a PNG.
 */
export async function renderHunterLicensePng({
  playerName = "MASADORA PLAYER",
  licenseNumber = "GI-0000-0000",
  hunterRank = "LICENSED HUNTER",
  collection = { current: 0, total: 0 },
  alt = { current: 0, total: 0 },
  achievements = [],
  stats = {},
}) {
  const image = await loadImage(LICENSE_ART);
  const canvas = document.createElement("canvas");
  canvas.width = image.naturalWidth || 1600;
  const cardHeight = image.naturalHeight || 1000;
  const achievementList = normalizeAchievements(achievements);
  const statList = normalizeStats(stats, progress(collection), progress(alt));
  const ledgerHeight = Math.max(330, 86 + Math.max(achievementList.length, 3) * 42);
  canvas.height = cardHeight + ledgerHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas export is unavailable");

  const width = canvas.width;
  const height = cardHeight;
  ctx.drawImage(image, 0, 0, width, cardHeight);

  const totalDrawn = Number(stats?.cardsDrawn ?? 0);
  const earnedBadges = Array.isArray(achievements) ? achievements.length : 0;

  drawExportText(ctx, "HUNTER ASSOCIATION", width * 0.395, height * 0.222, {
    size: width * 0.0125,
    color: "#524b66",
    family: "Georgia, serif",
  });
  drawExportText(ctx, "GREED ISLAND", width * 0.822, height * 0.222, {
    size: width * 0.012,
    color: "#577874",
    align: "right",
    family: "Georgia, serif",
  });
  drawFittedExportText(ctx, playerName, width * 0.395, height * 0.34, width * 0.52, {
    size: width * 0.036,
    minSize: width * 0.015,
    weight: 800,
    family: "Georgia, serif",
  });
  drawExportText(ctx, "PERSONAL · NON-TRANSFERABLE", width * 0.395, height * 0.452, {
    size: width * 0.0092,
    color: "#777289",
    family: "Georgia, serif",
  });
  drawExportText(ctx, licenseNumber, width * 0.945, height * 0.45, {
    size: width * 0.0145,
    color: "#3d3a54",
    align: "right",
    family: "monospace",
  });

  // Row 1 yellow-tabbed cream pills (y: 54.64%..63.00%)
  drawExportText(ctx, "HUNTER RANK", width * 0.422, height * 0.568, {
    size: width * 0.0088,
    color: "#646f80",
    family: "Georgia, serif",
  });
  drawFittedExportText(ctx, hunterRank, width * 0.422, height * 0.602, width * 0.21, {
    size: width * 0.017,
    minSize: width * 0.011,
    weight: 800,
  });

  drawExportText(ctx, "BOOK COMPLETION", width * 0.737, height * 0.568, {
    size: width * 0.0088,
    color: "#646f80",
    family: "Georgia, serif",
  });
  drawExportText(ctx, progressText(collection), width * 0.737, height * 0.602, {
    size: width * 0.017,
    weight: 800,
    family: "monospace",
  });

  // Row 2 green-tabbed cream pills (y: 67.84%..74.50%)
  drawExportText(ctx, "FULL ART", width * 0.392, height * 0.696, {
    size: width * 0.0078,
    color: "#646f80",
    family: "Georgia, serif",
  });
  drawExportText(ctx, progressText(alt), width * 0.392, height * 0.724, {
    size: width * 0.015,
    weight: 800,
    color: "#df3f5b",
    family: "monospace",
  });

  drawExportText(ctx, "CARDS", width * 0.613, height * 0.696, {
    size: width * 0.0078,
    color: "#646f80",
    family: "Georgia, serif",
  });
  drawExportText(ctx, numberText(totalDrawn), width * 0.613, height * 0.724, {
    size: width * 0.015,
    weight: 800,
    family: "monospace",
  });

  drawExportText(ctx, "BADGES", width * 0.834, height * 0.696, {
    size: width * 0.0078,
    color: "#646f80",
    family: "Georgia, serif",
  });
  drawExportText(ctx, `${earnedBadges} / 6`, width * 0.834, height * 0.724, {
    size: width * 0.015,
    weight: 800,
    family: "monospace",
  });

  // A detachable lower ledger keeps the exported PNG self-contained: the
  // card face carries identity/progress while this slip carries achievements
  // and the actual counters that are shown below the live card in the UI.
  const ledgerTop = cardHeight;
  ctx.fillStyle = "#24223d";
  ctx.fillRect(0, ledgerTop, width, ledgerHeight);
  ctx.fillStyle = "#94d7e8";
  ctx.fillRect(0, ledgerTop, width, 8);
  drawExportText(ctx, "HUNTER ASSOCIATION · FIELD RECORD", width * 0.055, ledgerTop + 44, {
    size: width * 0.018,
    color: "#fff0bc",
    family: "Georgia, serif",
  });
  drawExportText(ctx, "ACHIEVEMENTS", width * 0.055, ledgerTop + 86, {
    size: width * 0.014,
    color: "#94d7e8",
    family: "Georgia, serif",
  });
  achievementList.slice(0, 6).forEach((item, index) => {
    const y = ledgerTop + 124 + index * 38;
    drawExportText(ctx, "◆", width * 0.06, y, {
      size: width * 0.012,
      color: "#ffd33d",
    });
    const label = String(item.label ?? "").slice(0, 36);
    const detail = String(item.detail ?? "").slice(0, 44);
    drawExportText(ctx, label, width * 0.08, y - 4, {
      size: width * 0.012,
      color: "#f7f2dc",
      family: "Arial, sans-serif",
    });
    drawExportText(ctx, detail, width * 0.08, y + 15, {
      size: width * 0.009,
      color: "#9fb4b6",
      family: "Arial, sans-serif",
    });
  });
  drawExportText(ctx, "ACTUAL STATS", width * 0.61, ledgerTop + 86, {
    size: width * 0.014,
    color: "#94d7e8",
    family: "Georgia, serif",
  });
  statList.slice(0, 6).forEach((item, index) => {
    const column = index % 2;
    const row = Math.floor(index / 2);
    const x = width * (0.61 + column * 0.18);
    const y = ledgerTop + 124 + row * 48;
    drawExportText(ctx, item.label, x, y - 8, {
      size: width * 0.009,
      color: "#9fb4b6",
      family: "Arial, sans-serif",
    });
    drawExportText(ctx, item.value, x, y + 13, {
      size: width * 0.013,
      color: "#fff0bc",
      family: "monospace",
    });
  });

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("Canvas PNG encoding failed"));
    }, "image/png");
  });
}

export default function HunterLicense({
  playerName = "MASADORA PLAYER",
  licenseNumber = "GI-0000-0000",
  playerNumber,
  hunterRank = "LICENSED HUNTER",
  rank,
  collection = { current: 0, total: 0 },
  alt = { current: 0, total: 0 },
  achievements = [],
  stats = {},
  fileName = "hunter-license.png",
  onExport,
  className = "",
}) {
  const cardRef = useRef(null);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");

  const collectionProgress = useMemo(() => progress(collection), [collection]);
  const altProgress = useMemo(() => progress(alt), [alt]);
  const displayNumber = playerNumber || licenseNumber;
  const displayRank = rank || hunterRank;
  const achievementList = useMemo(
    () => normalizeAchievements(achievements),
    [achievements],
  );
  const statList = useMemo(
    () => normalizeStats(stats, collectionProgress, altProgress),
    [stats, collectionProgress, altProgress],
  );

  const exportPng = async () => {
    if (exporting) return;
    setExporting(true);
    setExportError("");
    try {
      const blob = await renderHunterLicensePng({
        playerName,
        licenseNumber: displayNumber,
        hunterRank: displayRank,
        collection: collectionProgress,
        alt: altProgress,
        achievements: achievementList,
        stats,
      });
      const outputName = fileName.endsWith(".png") ? fileName : `${fileName}.png`;
      onExport?.(blob, outputName);
      const href = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = href;
      anchor.download = outputName;
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(href), 1200);
    } catch (error) {
      setExportError(error instanceof Error ? error.message : "无法生成 PNG");
    } finally {
      setExporting(false);
    }
  };

  const playerNameLength = Array.from(String(playerName ?? "")).length;
  const playerNameClass =
    playerNameLength > 22 ? "is-very-long" : playerNameLength > 14 ? "is-long" : "";

  return (
    <article className={`hunter-license-panel ${className}`.trim()} ref={cardRef}>
      <div className="hunter-license-toolbar">
        <span className="hunter-license-kicker">
          <i aria-hidden="true" /> HUNTER ASSOCIATION · PLAYER PASS
        </span>
        <button
          type="button"
          className="hunter-license-export"
          onClick={exportPng}
          disabled={exporting}
        >
          <Download size={14} /> {exporting ? "正在导出…" : "导出通行证 PNG"}
        </button>
      </div>
      {exportError && (
        <p className="hunter-license-error" role="alert">
          导出失败：{exportError}
        </p>
      )}

      <div className="hunter-license-card-wrap">
        <div className="hunter-license-card" aria-label="猎人通行证">
          <img className="hunter-license-art" src={LICENSE_ART} alt="" draggable="false" />
          <div className="hunter-license-overlay">
            <div className="hunter-license-association">
              <span>HUNTER ASSOCIATION</span>
              <span>GREED ISLAND</span>
            </div>
            <strong className={`hunter-license-name ${playerNameClass}`.trim()}>{playerName}</strong>
            <span className="hunter-license-disclaimer">PERSONAL · NON-TRANSFERABLE</span>
            <span className="hunter-license-number">{displayNumber}</span>
            <div className="hunter-license-rank">
              <span className="hunter-license-field-label">Hunter Rank</span>
              <strong className="hunter-license-field-value">{displayRank}</strong>
            </div>
            <div className="hunter-license-progress">
              <span className="hunter-license-field-label">Book Completion</span>
              <strong className="hunter-license-field-value">
                {progressText(collectionProgress)}
              </strong>
            </div>
            <div className="hunter-license-alt">
              <span className="hunter-license-field-label">Full Art</span>
              <strong className="hunter-license-field-value">
                {progressText(altProgress)}
              </strong>
            </div>
            <div className="hunter-license-cards">
              <span className="hunter-license-field-label">Cards</span>
              <strong className="hunter-license-field-value">
                {numberText(stats?.cardsDrawn ?? collectionProgress.current)}
              </strong>
            </div>
            <div className="hunter-license-badges">
              <span className="hunter-license-field-label">Badges</span>
              <strong className="hunter-license-field-value">
                {`${Array.isArray(achievements) ? achievements.length : 0} / 6`}
              </strong>
            </div>
          </div>
          <div className="hunter-license-gloss" aria-hidden="true" />
        </div>
      </div>

      <div className="hunter-license-ledger">
        <section className="hunter-license-ledger-section">
          <h3>
            <ShieldCheck size={15} /> 成就记录
          </h3>
          <ul className="hunter-license-achievements">
            {achievementList.map((item, index) => (
              <li className="hunter-license-achievement" key={`${item.label}-${index}`}>
                <span>
                  {item.label}
                  <small>{item.detail}</small>
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section className="hunter-license-ledger-section">
          <h3>实际统计</h3>
          <dl className="hunter-license-stats">
            {statList.map((item, index) => (
              <div className="hunter-license-stat" key={`${item.label}-${index}`}>
                <dt>{item.label}</dt>
                <dd>{item.value}</dd>
              </div>
            ))}
          </dl>
        </section>
      </div>
    </article>
  );
}
