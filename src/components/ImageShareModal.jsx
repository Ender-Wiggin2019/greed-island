import React, { useEffect, useState } from "react";
import { Check, Copy, Download, ExternalLink, Link2, QrCode, Share2 } from "lucide-react";
import { useCapabilities, usePlatform } from "@gi/runtime-contract/react";
import Dialog from "./Dialog";
import {
  canCopyPngToClipboard,
  canNativeSharePng,
  copyPngToClipboard,
  copyTextToClipboard,
  dataUrlToBlob,
  isMobileDevice,
  nativeSharePng,
  triggerPngDownload,
} from "../utils/share-export";
import { playClick } from "../utils/sound";
import { useI18n } from "../i18n/react.jsx";
import "../i18n/dict-ui-book.js";

/* Universal Multi-Platform PNG Export / Share Modal.
 * - Bilibili Toy App: Auto-composites official Toy QR badge onto poster footer +
 *   native saveImageToAlbum + sharePicture (<2MB safe) + share + getQrCode.
 * - Mobile Safari / WeChat / Android: Long-press-saveable <img> + Web Share Level 2.
 * - Desktop Web: 1-click download + clipboard copy + optional X share (gated by allowExternalLinks).
 */

const X_HASHTAGS = {
  zh: "#贪婪之岛 #全职猎人",
  ja: "#グリードアイランド #ハンターハンター",
  en: "#GreedIsland #HunterxHunter",
};

function loadImg(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

async function compositePosterWithQr(baseDataUrl, qrDataUrl) {
  if (typeof document === "undefined" || !baseDataUrl || !qrDataUrl) return null;
  const [poster, qr] = await Promise.all([loadImg(baseDataUrl), loadImg(qrDataUrl)]);
  const w = poster.naturalWidth || 900;
  const h = poster.naturalHeight || 600;
  const footerH = Math.max(116, Math.round(w * 0.145));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h + footerH;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  // Original poster artwork
  ctx.fillStyle = "#120c33";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(poster, 0, 0, w, h);

  // Masadora gold-trimmed QR footer bar
  const grad = ctx.createLinearGradient(0, h, w, h + footerH);
  grad.addColorStop(0, "#1a1247");
  grad.addColorStop(1, "#261a66");
  ctx.fillStyle = grad;
  ctx.fillRect(0, h, w, footerH);

  ctx.fillStyle = "#ffd23f";
  ctx.fillRect(0, h, w, Math.max(3, Math.round(footerH * 0.03)));

  const pad = Math.round(footerH * 0.14);
  const qrBox = footerH - pad * 2;
  const qrX = w - pad - qrBox;
  const qrY = h + pad;

  // Rounded white backing behind QR code for high scan contrast
  ctx.fillStyle = "#ffffff";
  const r = 10;
  ctx.beginPath();
  ctx.moveTo(qrX + r, qrY);
  ctx.lineTo(qrX + qrBox - r, qrY);
  ctx.quadraticCurveTo(qrX + qrBox, qrY, qrX + qrBox, qrY + r);
  ctx.lineTo(qrX + qrBox, qrY + qrBox - r);
  ctx.quadraticCurveTo(qrX + qrBox, qrY + qrBox, qrX + qrBox - r, qrY + qrBox);
  ctx.lineTo(qrX + r, qrY + qrBox);
  ctx.quadraticCurveTo(qrX, qrY + qrBox, qrX, qrY + qrBox - r);
  ctx.lineTo(qrX, qrY + r);
  ctx.quadraticCurveTo(qrX, qrY, qrX + r, qrY);
  ctx.closePath();
  ctx.fill();

  const innerPad = Math.max(4, Math.round(qrBox * 0.06));
  ctx.drawImage(qr, qrX + innerPad, qrY + innerPad, qrBox - innerPad * 2, qrBox - innerPad * 2);

  // Typography on the left
  const textX = Math.max(24, pad * 1.4);
  const titleSize = Math.max(18, Math.round(footerH * 0.23));
  const subSize = Math.max(13, Math.round(footerH * 0.15));
  ctx.fillStyle = "#ffd23f";
  ctx.font = `700 ${titleSize}px "GI Display", "PingFang SC", system-ui, sans-serif`;
  ctx.textBaseline = "middle";
  ctx.fillText("贪婪之岛 · 玛莎多拉魔法商店", textX, h + footerH * 0.37);

  ctx.fillStyle = "rgba(255, 246, 224, 0.86)";
  ctx.font = `500 ${subSize}px "PingFang SC", system-ui, sans-serif`;
  ctx.fillText("哔哩哔哩扫码即开即玩 · 收集 170 张原版与立体全幅卡牌", textX, h + footerH * 0.69);

  const composedUrl = canvas.toDataURL("image/png");
  return { dataUrl: composedUrl, blob: dataUrlToBlob(composedUrl) };
}

export default function ImageShareModal({
  title = "保存与分享图片",
  fileName = "greed-island.png",
  shareTitle = "贪婪之岛",
  shareText = "",
  blob,
  dataUrl,
  onClose,
}) {
  const { t, tx, lang, localeUrl } = useI18n();
  const platform = usePlatform();
  const capabilities = useCapabilities();
  const [status, setStatus] = useState("");
  const [embedQr, setEmbedQr] = useState(() => Boolean(capabilities.qrCode && platform?.media?.getQrCode));
  const [composedPoster, setComposedPoster] = useState(null);

  const mobile = isMobileDevice();
  const hasPlatformAlbum = Boolean(capabilities.saveImageToAlbum && platform?.media);
  const hasPlatformShareImage = Boolean(capabilities.shareImage && platform?.media?.shareImage);
  const hasPlatformShareLink = Boolean(capabilities.shareLink && platform?.media?.shareLink && capabilities.isAppContainer);
  const hasPlatformQr = Boolean(capabilities.qrCode && platform?.media?.getQrCode);
  const supportsShare = hasPlatformShareImage || (!capabilities.isAppContainer && canNativeSharePng(fileName));
  const supportsCopy = canCopyPngToClipboard();
  const resolvedTitle = tx(title);
  const resolvedShareTitle = tx(shareTitle);
  const resolvedShareText = tx(shareText);

  useEffect(() => {
    if (!hasPlatformQr || !embedQr || !dataUrl || !platform?.media?.getQrCode) {
      setComposedPoster(null);
      return undefined;
    }
    let alive = true;
    platform.media
      .getQrCode({ path: "", size: 240 })
      .then((qr) => (qr?.dataUrl ? compositePosterWithQr(dataUrl, qr.dataUrl) : null))
      .then((res) => {
        if (alive && res) setComposedPoster(res);
      })
      .catch(() => {
        if (alive) setComposedPoster(null);
      });
    return () => {
      alive = false;
    };
  }, [dataUrl, embedQr, hasPlatformQr, platform]);

  const activeDataUrl = embedQr && composedPoster?.dataUrl ? composedPoster.dataUrl : dataUrl;
  const activeBlob = embedQr && composedPoster?.blob ? composedPoster.blob : blob;

  const handleNativeShare = async () => {
    playClick();
    try {
      if (hasPlatformShareImage && platform?.media?.shareImage) {
        await platform.media.shareImage({
          blob: activeBlob,
          dataUrl: activeDataUrl,
          fileName,
          title: resolvedShareTitle,
          text: resolvedShareText,
        });
        setStatus(t("已拉起平台图片分享 ✓"));
        return;
      }
      await nativeSharePng({ blob: activeBlob, fileName, title: resolvedShareTitle, text: resolvedShareText });
      setStatus(t("已调起系统分享 ✓"));
    } catch (err) {
      if (err?.name === "AbortError") return;
      setStatus(t("当前环境不支持直接分享图片，请保存相册或下载后发送"));
    }
  };

  const handleDownload = async () => {
    playClick();
    try {
      if (hasPlatformAlbum && platform?.media) {
        await platform.media.saveImage({
          blob: activeBlob,
          dataUrl: activeDataUrl,
          fileName,
          hintMsg: t("需要相册权限以保存你的贪婪之岛纪念图"),
        });
        setStatus(t("已保存到系统相册 ✓"));
        return;
      }
      triggerPngDownload({ blob: activeBlob, dataUrl: activeDataUrl, fileName });
      setStatus(mobile ? t("若没有弹出保存，请长按上方图片") : t("已开始下载"));
    } catch {
      setStatus(t("保存受限，请长按或右键保存上方图片"));
    }
  };

  const handleCopy = async () => {
    playClick();
    try {
      await copyPngToClipboard(activeBlob);
      setStatus(t("图片已复制到剪贴板，可直接粘贴发送 ✓"));
    } catch {
      setStatus(t("当前浏览器不支持直接复制图片，请点击下载 PNG"));
    }
  };

  const handleShareX = () => {
    if (typeof __GI_DISABLE_EXTERNAL_LINKS__ !== "undefined" && __GI_DISABLE_EXTERNAL_LINKS__) return;
    playClick();
    const baseText = resolvedShareText || resolvedShareTitle;
    const tags = X_HASHTAGS[lang] || X_HASHTAGS.en;
    const intentUrl = `https://x.com/intent/tweet?text=${encodeURIComponent(`${baseText}\n${tags}`)}&url=${encodeURIComponent(localeUrl)}`;
    window.open(intentUrl, "_blank", "noopener,noreferrer");
    setStatus(t("已打开 X 分享页面（可顺手粘贴或附上刚才保存的图片）"));
  };

  const handlePlatformShareLink = async () => {
    playClick();
    try {
      await platform?.media?.shareLink?.({ path: "", title: resolvedShareTitle, text: resolvedShareText });
      setStatus(t("已拉起分享面板 ✓"));
    } catch {
      setStatus(t("当前环境暂不支持拉起分享面板"));
    }
  };

  const handleCopyUrl = async () => {
    playClick();
    try {
      await copyTextToClipboard(localeUrl);
      setStatus(t("游玩链接已复制 ✓"));
    } catch {
      setStatus(t("无法复制链接，请手动复制"));
    }
  };

  return (
    <Dialog title={resolvedTitle} wide onClose={onClose}>
      <div className="export-share-sheet">
        <div className="export-preview-stage">
          <img
            src={activeDataUrl}
            alt={resolvedTitle}
            className="export-preview-img"
          />
        </div>

        {hasPlatformQr && (
          <label className="export-qr-toggle">
            <input
              type="checkbox"
              checked={embedQr}
              onChange={(e) => {
                playClick();
                setEmbedQr(e.target.checked);
              }}
            />
            <QrCode size={14} />
            <span>{t("海报底部内嵌官方游玩二维码（扫码直达本 Toy）")}</span>
          </label>
        )}

        <p className="export-share-tip">
          {hasPlatformAlbum
            ? t("点击下方按钮一键保存到相册或分享给好友。")
            : mobile
              ? t("长按图片即可存到相册。")
              : t("下载高清图片，或复制后直接粘贴分享。")}
        </p>

        {status && (
          <p className="export-share-status" role="status">
            <Check size={14} /> {status}
          </p>
        )}

        <div className="export-share-actions">
          {supportsShare && (
            <button type="button" className="gold-btn export-act-btn" onClick={handleNativeShare}>
              <Share2 size={15} />
              <span>{hasPlatformShareImage ? t("分享图片给好友") : t("系统分享 / 存相册")}</span>
            </button>
          )}
          <button
            type="button"
            className={(supportsShare ? "secondary" : "gold-btn") + " export-act-btn"}
            onClick={handleDownload}
          >
            <Download size={15} />
            <span>{hasPlatformAlbum ? t("保存到相册") : t("下载 PNG")}</span>
          </button>
          {hasPlatformShareLink && (
            <button type="button" className="secondary export-act-btn" onClick={handlePlatformShareLink}>
              <Link2 size={15} />
              <span>{t("分享游戏链接")}</span>
            </button>
          )}
          {supportsCopy && !mobile && !capabilities.isAppContainer && (
            <button type="button" className="secondary export-act-btn" onClick={handleCopy}>
              <Copy size={15} />
              <span>{t("复制图片")}</span>
            </button>
          )}
          {capabilities.allowExternalLinks && (
            <>
              <button type="button" className="secondary export-act-btn" onClick={handleShareX}>
                <ExternalLink size={15} />
                <span>{t("分享到 X")}</span>
              </button>
              <button type="button" className="secondary export-act-btn" onClick={handleCopyUrl}>
                <Link2 size={15} />
                <span>{t("复制游玩链接")}</span>
              </button>
            </>
          )}
        </div>
      </div>
    </Dialog>
  );
}
