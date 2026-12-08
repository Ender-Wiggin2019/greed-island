/* Unified Desktop + Mobile PNG Export, Native Share, and Text Share.
 * Fixes iOS Safari / WeChat / Android download blocks by:
 *  - Encoding PNG with toBlob + toDataURL fallback
 *  - Keeping a persistent dataUrl so mobile users can ALWAYS long-press save to Photos
 *  - Triggering navigator.share({ files }) synchronously inside a dedicated tap gesture
 *  - Appending <a download> to document.body and retaining Blob URLs for 60s before revoke
 */

import { series } from "../game";
import { formatRankLimit, getRevealSpec } from "./rarity";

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
