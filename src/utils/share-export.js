/* Unified Desktop + Mobile PNG Export, Native Share, Text Share & Pull Poster Renderer.
 * Fixes iOS Safari / WeChat / Android download blocks by:
 *  - Encoding PNG with toBlob + toDataURL fallback
 *  - Keeping a persistent dataUrl so mobile users can ALWAYS long-press save to Photos
 *  - Triggering navigator.share({ files }) synchronously inside a dedicated tap gesture
 *  - Appending <a download> to document.body and retaining Blob URLs for 60s before revoke
 */

import { displayURL, series } from "../game";
import { formatRankLimit, getRevealSpec } from "./rarity";

const CJK_SANS = '"PingFang SC", "Hiragino Sans GB", "Noto Sans SC", "Microsoft YaHei", sans-serif';
const CJK_SERIF = '"Songti SC", "Noto Serif SC", Georgia, serif';

export function isMobileDevice() {
  if (typeof navigator === "undefined" || typeof window === "undefined") return false;
  return (
    /Android|iPhone|iPad|iPod|Mobile|MicroMessenger|QQ\//i.test(navigator.userAgent || "") ||
    window.matchMedia?.("(pointer: coarse)").matches
  );
}

export function canvasToPngResult(canvas) {
  return new Promise((resolve, reject) => {
    let dataUrl = "";
    try {
      dataUrl = canvas.toDataURL("image/png");
    } catch (err) {
      reject(err);
      return;
    }

    if (typeof canvas.toBlob === "function") {
      canvas.toBlob((blob) => {
        if (blob) {
          resolve({ blob, dataUrl });
          return;
        }
        resolve({ blob: dataUrlToBlob(dataUrl), dataUrl });
      }, "image/png");
      return;
    }

    resolve({ blob: dataUrlToBlob(dataUrl), dataUrl });
  });
}

export function dataUrlToBlob(dataUrl) {
  const parts = String(dataUrl).split(",");
  const mime = parts[0]?.match(/:(.*?);/)?.[1] || "image/png";
  const bin = atob(parts[1] || "");
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

export function canNativeSharePng(fileName = "greed-island.png") {
  if (typeof navigator === "undefined" || typeof File === "undefined") return false;
  if (typeof navigator.share !== "function" || typeof navigator.canShare !== "function") return false;
  try {
    const probe = new File([new Uint8Array([137, 80, 78, 71])], fileName, { type: "image/png" });
    return navigator.canShare({ files: [probe] });
  } catch {
    return false;
  }
}

export async function nativeSharePng({ blob, fileName, title = "贪婪之岛", text = "" }) {
  const file = new File([blob], fileName, { type: "image/png" });
  await navigator.share({
    files: [file],
    title,
    text,
  });
}

export function triggerPngDownload({ blob, dataUrl, fileName }) {
  const safeName = fileName.endsWith(".png") ? fileName : `${fileName}.png`;
  const anchor = document.createElement("a");
  let objectUrl = null;
  if (blob && typeof URL?.createObjectURL === "function") {
    objectUrl = URL.createObjectURL(blob);
    anchor.href = objectUrl;
  } else {
    anchor.href = dataUrl;
  }
  anchor.download = safeName;
  anchor.rel = "noopener";
  anchor.style.display = "none";
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  if (objectUrl) {
    // Keep alive 60s so slow mobile download managers never hit a revoked blob!
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
  }
}

export function canCopyPngToClipboard() {
  return Boolean(
    typeof navigator !== "undefined" &&
    navigator.clipboard &&
    typeof navigator.clipboard.write === "function" &&
    typeof window !== "undefined" &&
    typeof window.ClipboardItem === "function",
  );
}

export async function copyPngToClipboard(blob) {
  const item = new window.ClipboardItem({ "image/png": blob });
  await navigator.clipboard.write([item]);
}

export async function copyTextToClipboard(text) {
  const value = String(text || "");
  if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
    try {
      await navigator.clipboard.writeText(value);
      return true;
    } catch {
      /* fall through to textarea fallback */
    }
  }
  const ta = document.createElement("textarea");
  ta.value = value;
  ta.setAttribute("readonly", "");
  ta.style.position = "fixed";
  ta.style.top = "-9999px";
  ta.style.opacity = "0";
  document.body.appendChild(ta);
  ta.focus();
  ta.select();
  ta.setSelectionRange(0, value.length);
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } finally {
    document.body.removeChild(ta);
  }
  if (!ok) throw new Error("剪贴板不可用");
  return true;
}

export function formatOpeningShareText({ opening, resolvedCards }) {
  const packTitle = series[opening?.pack?.id]?.title || opening?.pack?.name || "贪婪之岛卡包";
  const lines = [`【贪婪之岛 · 玛莎多拉魔法商店】刚拆开一包「${packTitle}」！`];
  let altCount = 0;
  let legendCount = 0;

  resolvedCards.forEach((item, idx) => {
    const spec = item.reveal || getRevealSpec(item.card, item.entry?.variant);
    if (spec.kind === "alt") altCount += 1;
    if (spec.kind === "mythic" || spec.kind === "cosmos") legendCount += 1;

    const tag =
      spec.kind === "alt"
        ? "🌈全幅异画"
        : spec.kind === "mythic"
          ? "👑SS神话"
          : spec.kind === "cosmos"
            ? "🔥S传说"
            : spec.kind === "holo"
              ? "✨史诗"
              : spec.kind === "satin"
                ? "💎精良"
                : "🎴普通";

    lines.push(
      `${idx + 1}. [${tag}] № ${item.card.number} ${item.card.name}（${formatRankLimit(item.card)}）`,
    );
  });

  if (altCount > 0) {
    lines.push(`欧气爆棚！抽中 ${altCount} 张极光彩虹全幅异画！`);
  } else if (legendCount > 0) {
    lines.push(`好运降临！收获 ${legendCount} 张 S/SS 传说秘宝！`);
  }

  const shareUrl =
    typeof window !== "undefined" && /^https?:/i.test(window.location.origin)
      ? window.location.origin
      : "https://hxh.ender-wiggin.com";
  lines.push(`来玛莎多拉试试手气：${shareUrl}`);
  return lines.join("\n");
}

function loadCanvasImage(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function roundRectPath(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawCoverImage(ctx, img, x, y, w, h) {
  if (!img || !img.naturalWidth || !img.naturalHeight) return;
  const ir = img.naturalWidth / img.naturalHeight;
  const br = w / h;
  let sx = 0;
  let sy = 0;
  let sw = img.naturalWidth;
  let sh = img.naturalHeight;
  if (ir > br) {
    sw = img.naturalHeight * br;
    sx = (img.naturalWidth - sw) / 2;
  } else {
    sh = img.naturalWidth / br;
    sy = (img.naturalHeight - sh) / 2;
  }
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

function fitText(ctx, text, maxWidth, startSize, minSize, weight, family) {
  let size = startSize;
  const value = String(text || "");
  while (size > minSize) {
    ctx.font = `${weight} ${size}px ${family}`;
    if (ctx.measureText(value).width <= maxWidth) break;
    size -= 1;
  }
  return size;
}

const POSTER_COLORS = {
  alt: { border: ["#ff4fd8", "#ffa42e", "#ffee42", "#3dff9e", "#2ce6ff"], glow: "rgba(255, 108, 224, 0.55)", badgeBg: "#ff5ce0", badgeFg: "#190a22", label: "✦ 彩虹全幅" },
  mythic: { border: ["#fff7bf", "#ffd83d", "#ff6e26"], glow: "rgba(255, 212, 46, 0.52)", badgeBg: "#ffd83d", badgeFg: "#321200", label: "★ SS 神话" },
  cosmos: { border: ["#ffe294", "#ff9124", "#e35212"], glow: "rgba(255, 138, 28, 0.50)", badgeBg: "#ff9124", badgeFg: "#2b0f00", label: "✦ S 传说" },
  holo: { border: ["#f0d2ff", "#c973ff", "#7ec8ff"], glow: "rgba(196, 108, 255, 0.44)", badgeBg: "#c973ff", badgeFg: "#1f0936", label: "✧ 史诗" },
  satin: { border: ["#dff6ff", "#58c2ff", "#2f80ed"], glow: "rgba(88, 194, 255, 0.36)", badgeBg: "#58c2ff", badgeFg: "#07243d", label: "◆ 精良" },
  matte: { border: ["#ece4cf", "#a89d83"], glow: "rgba(232, 222, 196, 0.22)", badgeBg: "#313d34", badgeFg: "#e2d8be", label: "普通" },
  gm: { border: ["#8cf2ff", "#ad74ff"], glow: "rgba(106, 234, 255, 0.48)", badgeBg: "#6aeaff", badgeFg: "#0d1624", label: "◈ GM 专用" },
};

/**
 * Renders a gorgeous high-res Greed Island Opening Showcase Poster PNG.
 */
export async function renderOpeningSharePng({ opening, resolvedCards, playerName = "贪婪之岛猎人" }) {
  const count = resolvedCards.length;
  const isSingle = count === 1;
  const W = isSingle ? 860 : 1280;
  const H = isSingle ? 1060 : 900;

  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 不可用");

  // Load card artwork + brand emblem in parallel
  const [emblem, ...cardImgs] = await Promise.all([
    loadCanvasImage("/art/brand/island-mark-180.png"),
    ...resolvedCards.map((item) => loadCanvasImage(displayURL(item.card.id, item.entry.variant))),
  ]);

  // 1. Deep Masadora velvet-emerald backdrop + subtle vignette
  const bg = ctx.createRadialGradient(W * 0.5, H * 0.44, 40, W * 0.5, H * 0.5, W * 0.72);
  bg.addColorStop(0, "#193429");
  bg.addColorStop(0.55, "#0d1b15");
  bg.addColorStop(1, "#060c09");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Ornate double brass border frame
  ctx.strokeStyle = "rgba(226, 194, 124, 0.45)";
  ctx.lineWidth = 2;
  roundRectPath(ctx, 24, 24, W - 48, H - 48, 22);
  ctx.stroke();

  ctx.strokeStyle = "rgba(226, 194, 124, 0.18)";
  ctx.lineWidth = 1;
  roundRectPath(ctx, 34, 34, W - 68, H - 68, 16);
  ctx.stroke();

  // 2. Top Header
  const packMeta = series[opening?.pack?.id] || { title: opening?.pack?.name || "魔法卡包", en: "GREED ISLAND" };
  if (emblem) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(88, 86, 26, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(emblem, 62, 60, 52, 52);
    ctx.restore();
  }

  ctx.fillStyle = "#d9bf82";
  ctx.font = `700 14px ${CJK_SERIF}`;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillText(`GREED ISLAND · ${packMeta.en}`, 128, 72);

  ctx.fillStyle = "#fff5dc";
  ctx.font = `800 32px ${CJK_SERIF}`;
  ctx.fillText(`${packMeta.title} · 开卡战报`, 128, 102);

  // Right date/player pill
  const stamp = new Date().toLocaleDateString("zh-CN");
  ctx.textAlign = "right";
  ctx.fillStyle = "#c8c2ad";
  ctx.font = `600 15px ${CJK_SANS}`;
  ctx.fillText(`猎人：${playerName}`, W - 56, 76);
  ctx.fillStyle = "#8ea095";
  ctx.font = `500 13px ${CJK_SANS}`;
  ctx.fillText(stamp, W - 56, 100);

  // Divider line
  const divGrad = ctx.createLinearGradient(56, 0, W - 56, 0);
  divGrad.addColorStop(0, "transparent");
  divGrad.addColorStop(0.2, "rgba(226, 194, 124, 0.45)");
  divGrad.addColorStop(0.8, "rgba(226, 194, 124, 0.45)");
  divGrad.addColorStop(1, "transparent");
  ctx.strokeStyle = divGrad;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(56, 136);
  ctx.lineTo(W - 56, 136);
  ctx.stroke();

  // 3. Card Showcase Row (1 or 3 cards cleanly centered)
  const cardW = isSingle ? 410 : 344;
  const cardH = Math.round(cardW * (2947 / 2048));
  const gap = isSingle ? 0 : 44;
  const totalW = count * cardW + Math.max(0, count - 1) * gap;
  const startX = (W - totalW) / 2;
  const cardY = isSingle ? 186 : 186;

  resolvedCards.forEach((item, i) => {
    const spec = item.reveal || getRevealSpec(item.card, item.entry.variant);
    const palette = POSTER_COLORS[spec.kind] || POSTER_COLORS.matte;
    const x = startX + i * (cardW + gap);
    const y = cardY;
    const isAlt = item.isAlt;
    const img = cardImgs[i];

    // Ambient rarity glow behind card
    const glow = ctx.createRadialGradient(
      x + cardW / 2,
      y + cardH / 2,
      cardW * 0.12,
      x + cardW / 2,
      y + cardH / 2,
      cardH * 0.62,
    );
    glow.addColorStop(0, palette.glow);
    glow.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(x - 60, y - 60, cardW + 120, cardH + 120);

    // Card drop shadow + rounded body
    ctx.save();
    ctx.shadowColor = "rgba(0, 0, 0, 0.65)";
    ctx.shadowBlur = 28;
    ctx.shadowOffsetY = 14;
    roundRectPath(ctx, x, y, cardW, cardH, 18);
    ctx.fillStyle = "#161d19";
    ctx.fill();
    ctx.restore();

    // Clip card content
    ctx.save();
    roundRectPath(ctx, x, y, cardW, cardH, 18);
    ctx.clip();

    if (isAlt) {
      // Full-art edge-to-edge card layout
      drawCoverImage(ctx, img, x, y, cardW, cardH);

      // Subtle footer scrim for name legibility
      const scrim = ctx.createLinearGradient(0, y + cardH * 0.64, 0, y + cardH);
      scrim.addColorStop(0, "rgba(10, 18, 28, 0)");
      scrim.addColorStop(0.5, "rgba(10, 18, 28, 0.78)");
      scrim.addColorStop(1, "rgba(8, 14, 22, 0.96)");
      ctx.fillStyle = scrim;
      ctx.fillRect(x, y + cardH * 0.64, cardW, cardH * 0.36);

      // Top header pills
      ctx.fillStyle = "rgba(14, 34, 38, 0.9)";
      roundRectPath(ctx, x + 18, y + 18, 92, 30, 8);
      ctx.fill();
      ctx.fillStyle = "#fff4ce";
      ctx.font = `700 15px Georgia, serif`;
      ctx.textAlign = "center";
      ctx.fillText(`№ ${item.card.number}`, x + 64, y + 34);

      ctx.fillStyle = "rgba(22, 34, 40, 0.92)";
      roundRectPath(ctx, x + cardW - 104, y + 18, 86, 30, 8);
      ctx.fill();
      ctx.fillStyle = "#fff4ce";
      ctx.fillText(formatRankLimit(item.card), x + cardW - 61, y + 34);

      // Bottom Full-Art Title
      ctx.textAlign = "left";
      ctx.fillStyle = "#ffe59e";
      ctx.font = `700 13px ${CJK_SANS}`;
      ctx.fillText("全幅异画 · FULL ART", x + 22, y + cardH - 66);

      const titleSize = fitText(ctx, item.card.name, cardW - 44, 28, 17, 800, CJK_SERIF);
      ctx.fillStyle = "#fff8e8";
      ctx.font = `800 ${titleSize}px ${CJK_SERIF}`;
      ctx.fillText(item.card.name, x + 22, y + cardH - 34);
    } else {
      // Classic Greed Island framed layout
      const bodyGrad = ctx.createLinearGradient(x, y, x + cardW, y + cardH);
      bodyGrad.addColorStop(0, "#252b27");
      bodyGrad.addColorStop(1, "#141816");
      ctx.fillStyle = bodyGrad;
      ctx.fillRect(x, y, cardW, cardH);

      // Top 3-cell header bar
      const pad = 16;
      const headH = 44;
      const headY = y + pad;
      ctx.fillStyle = "#f4ebd3";
      roundRectPath(ctx, x + pad, headY, cardW - pad * 2, headH, 6);
      ctx.fill();

      ctx.fillStyle = "#22201b";
      ctx.textAlign = "left";
      ctx.font = `800 16px Georgia, serif`;
      ctx.fillText(String(item.card.number), x + pad + 12, headY + headH / 2 + 1);

      ctx.textAlign = "right";
      ctx.fillText(formatRankLimit(item.card), x + cardW - pad - 12, headY + headH / 2 + 1);

      const nameSize = fitText(ctx, item.card.name, cardW - pad * 2 - 130, 19, 13, 800, CJK_SERIF);
      ctx.textAlign = "center";
      ctx.font = `800 ${nameSize}px ${CJK_SERIF}`;
      ctx.fillText(item.card.name, x + cardW / 2, headY + headH / 2 + 1);

      // Center 4:3 art window
      const artX = x + pad;
      const artY = headY + headH + 12;
      const artW = cardW - pad * 2;
      const artH = Math.round(artW * 0.75);
      ctx.fillStyle = "#101714";
      ctx.fillRect(artX, artY, artW, artH);
      drawCoverImage(ctx, img, artX, artY, artW, artH);
      ctx.strokeStyle = "#ece3c8";
      ctx.lineWidth = 2;
      ctx.strokeRect(artX, artY, artW, artH);

      // Bottom effect parchment panel
      const boxY = artY + artH + 12;
      const boxH = y + cardH - pad - boxY;
      ctx.fillStyle = "#f6efdd";
      roundRectPath(ctx, artX, boxY, artW, boxH, 6);
      ctx.fill();

      // Wrap description lines neatly
      ctx.fillStyle = "#26231d";
      ctx.textAlign = "left";
      ctx.font = `500 14px ${CJK_SANS}`;
      const desc = String(item.card.description || "");
      const maxLineW = artW - 24;
      let line = "";
      let lineY = boxY + 26;
      const maxLines = Math.max(2, Math.floor((boxH - 22) / 21));
      let lineCount = 0;
      for (const ch of desc) {
        const test = line + ch;
        if (ctx.measureText(test).width > maxLineW) {
          lineCount += 1;
          if (lineCount >= maxLines) {
            ctx.fillText(line.slice(0, -1) + "…", artX + 12, lineY);
            line = "";
            break;
          }
          ctx.fillText(line, artX + 12, lineY);
          line = ch;
          lineY += 21;
        } else {
          line = test;
        }
      }
      if (line && lineCount < maxLines) {
        ctx.fillText(line, artX + 12, lineY);
      }
    }
    ctx.restore();

    // Vivid gradient rarity border stroke
    const borderGrad = ctx.createLinearGradient(x, y, x + cardW, y + cardH);
    palette.border.forEach((c, idx) => {
      borderGrad.addColorStop(idx / Math.max(1, palette.border.length - 1), c);
    });
    ctx.strokeStyle = borderGrad;
    ctx.lineWidth = isAlt || spec.kind === "mythic" ? 5 : 3.5;
    roundRectPath(ctx, x, y, cardW, cardH, 18);
    ctx.stroke();

    // Rarity Badge Pill beneath each card
    const pillW = 136;
    const pillH = 30;
    const pillX = x + (cardW - pillW) / 2;
    const pillY = y + cardH + 18;
    ctx.fillStyle = palette.badgeBg;
    roundRectPath(ctx, pillX, pillY, pillW, pillH, 15);
    ctx.fill();
    ctx.fillStyle = palette.badgeFg;
    ctx.font = `700 14px ${CJK_SANS}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const badgeLabel =
      spec.kind === "holo" || spec.kind === "satin" || spec.kind === "matte"
        ? `${item.card.rank} · ${palette.label}`
        : palette.label;
    ctx.fillText(badgeLabel, pillX + pillW / 2, pillY + pillH / 2 + 0.5);
  });

  // 4. Footer Stamp
  ctx.textAlign = "center";
  ctx.fillStyle = "#cbb98b";
  ctx.font = `600 15px ${CJK_SANS}`;
  ctx.fillText("玛莎多拉魔法商店 · 贪婪之岛集卡游戏  |  hxh.ender-wiggin.com", W / 2, H - 56);

  return canvasToPngResult(canvas);
}
