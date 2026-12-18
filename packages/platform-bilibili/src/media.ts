/* ============================================================================
 * BILIBILI TOY MEDIA, SHARE & QR CODE ADAPTER
 *
 * Enforces Bilibili Toy SDK limits:
 *   - saveImageToAlbum: App only; base64Data <= 5MB (recommended <= 2MB)
 *   - sharePicture:     App only; base64Data HARD LIMIT <= 2MB
 *   - Automatically downscales/re-encodes oversized PNG data URLs to fit safely
 *     under 1.85MB before calling SDK, preventing `invalid_param` failures.
 *   - Transparent browser download fallback on Bilibili Web where App APIs return false.
 * ============================================================================ */

import type { MediaShareAdapter } from "@gi/runtime-contract";
import type { ToySdk } from "./sdk-types.ts";

export const SHARE_PICTURE_SAFE_MAX_BYTES = 1_850_000; // Strictly under 2MB base64 limit
export const SAVE_ALBUM_SAFE_MAX_BYTES = 1_950_000;

/**
 * Ensures a base64 dataUrl fits within `maxChars` (measured on the full string
 * length including `data:image/...;base64,` prefix, matching SDK's exact accounting).
 */
export async function fitBase64ImageWithinLimit(dataUrl: string, maxChars: number): Promise<string> {
  if (typeof dataUrl !== "string" || dataUrl.length <= maxChars) return dataUrl;
  if (typeof document === "undefined" || typeof Image === "undefined") {
    return dataUrl;
  }

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error("Failed to decode image for compression"));
    el.src = dataUrl;
  });

  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) return dataUrl;

  const attempts: Array<{ scale: number; mime: string; quality?: number }> = [
    { scale: 1.0, mime: "image/jpeg", quality: 0.92 },
    { scale: 0.85, mime: "image/jpeg", quality: 0.88 },
    { scale: 0.72, mime: "image/jpeg", quality: 0.84 },
    { scale: 0.58, mime: "image/jpeg", quality: 0.8 },
  ];

  let best = dataUrl;
  for (const step of attempts) {
    canvas.width = Math.max(1, Math.round(img.naturalWidth * step.scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * step.scale));
    ctx.fillStyle = "#120d2e";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const encoded = canvas.toDataURL(step.mime, step.quality);
    best = encoded;
    if (encoded.length <= maxChars) return encoded;
  }
  return best;
}

function browserFallbackDownload(blob: Blob | undefined, dataUrl: string, fileName: string): void {
  if (typeof document === "undefined") return;
  const safeName = fileName.endsWith(".png") ? fileName : `${fileName}.png`;
  const a = document.createElement("a");
  let objUrl: string | null = null;
  if (blob && typeof URL?.createObjectURL === "function") {
    objUrl = URL.createObjectURL(blob);
    a.href = objUrl;
  } else {
    a.href = dataUrl;
  }
  a.download = safeName;
  a.rel = "noopener";
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  if (objUrl) {
    window.setTimeout(() => URL.revokeObjectURL(objUrl), 60_000);
  }
}

async function copyTextFallback(text: string): Promise<boolean> {
  const value = String(text || "");
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(value);
      return true;
    } catch {
      /* fallback */
    }
  }
  if (typeof document === "undefined") return false;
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
  return ok;
}

function sanitizeRelativeToyPath(rawPath?: string): string {
  const s = String(rawPath ?? "").trim();
  if (!s) return "";
  // Prevent invalid_param from absolute URLs or ../ escapes
  if (/^(?:https?:)?\/\//i.test(s) || s.includes("..")) return "";
  return s.replace(/^\/+/, "");
}

export function createBilibiliMediaAdapter(options: {
  sdk: ToySdk | null;
  isSupported: (ability: string) => boolean;
}): MediaShareAdapter {
  const { sdk, isSupported } = options;

  return {
    async saveImage({ blob, dataUrl, fileName, hintMsg }) {
      if (sdk && isSupported("saveImageToAlbum")) {
        const fitted = await fitBase64ImageWithinLimit(dataUrl, SAVE_ALBUM_SAFE_MAX_BYTES);
        const res = await sdk.saveImageToAlbum({
          base64Data: fitted,
          hintMsg: hintMsg || "需要相册权限以保存你的贪婪之岛纪念图",
        });
        return { method: "album", localPath: res.localPath };
      }
      browserFallbackDownload(blob, dataUrl, fileName);
      return { method: "download" };
    },
    async shareImage({ dataUrl }) {
      if (!sdk || !isSupported("sharePicture")) {
        throw new Error("当前环境（Web 端）不支持直接分享图片，请先下载保存");
      }
      const fitted = await fitBase64ImageWithinLimit(dataUrl, SHARE_PICTURE_SAFE_MAX_BYTES);
      await sdk.sharePicture({ base64Data: fitted });
    },
    async shareLink({ path = "" }) {
      if (sdk && isSupported("share")) {
        await sdk.share({ path: sanitizeRelativeToyPath(path) });
        return;
      }
      if (typeof window !== "undefined") {
        await copyTextFallback(window.location.href);
      }
    },
    async getQrCode(req) {
      if (!sdk || !isSupported("getQrCode")) {
        throw new Error("当前环境暂不支持生成 Toy 二维码");
      }
      const path = sanitizeRelativeToyPath(req?.path);
      const size = req?.size !== undefined ? Math.max(80, Math.min(1024, Math.round(req.size))) : 320;
      const res = await sdk.getQrCode(path ? { path, size } : { size });
      return { dataUrl: res.base64, url: res.url };
    },
    copyText: copyTextFallback,
    async copyImage(blob) {
      if (typeof navigator === "undefined" || !navigator.clipboard?.write || typeof ClipboardItem === "undefined") {
        return false;
      }
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      return true;
    },
  };
}
