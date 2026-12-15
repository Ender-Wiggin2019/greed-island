import React, { useState } from "react";
import { Check, Copy, Download, ExternalLink, Link2, Share2 } from "lucide-react";
import Dialog from "./Dialog";
import {
  canCopyPngToClipboard,
  canNativeSharePng,
  copyPngToClipboard,
  copyTextToClipboard,
  isMobileDevice,
  nativeSharePng,
  triggerPngDownload,
} from "../utils/share-export";
import { playClick } from "../utils/sound";
import { useI18n } from "../i18n/react.jsx";
import "../i18n/dict-ui-book.js";

/* Universal Mobile & Desktop PNG Export / Share Modal.
 * - Mobile Safari / WeChat / Android: Displays a crisp long-press-saveable <img>
 *   PLUS a synchronous tap button for Web Share Level 2 ("系统分享 / 存相册")!
 * - Desktop: Supports 1-click download AND 1-click "复制图片" directly to clipboard!
 * - International share: Direct X (Twitter) composer intent + 1-click Copy Play URL
 *   with localized text and localeUrl (zero emojis).
 */

const X_HASHTAGS = {
  zh: "#贪婪之岛 #全职猎人",
  ja: "#グリードアイランド #ハンターハンター",
  en: "#GreedIsland #HunterxHunter",
};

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
  const [status, setStatus] = useState("");
  const mobile = isMobileDevice();
  const supportsShare = canNativeSharePng(fileName);
  const supportsCopy = canCopyPngToClipboard();
  const resolvedTitle = tx(title);
  const resolvedShareTitle = tx(shareTitle);
  const resolvedShareText = tx(shareText);

  const handleNativeShare = async () => {
    playClick();
    try {
      await nativeSharePng({ blob, fileName, title: resolvedShareTitle, text: resolvedShareText });
      setStatus(t("已调起系统分享 ✓"));
    } catch (err) {
      if (err?.name === "AbortError") return;
      setStatus(t("当前浏览器不支持系统分享，请长按图片或点击下载"));
    }
  };

  const handleDownload = () => {
    playClick();
    try {
      triggerPngDownload({ blob, dataUrl, fileName });
      setStatus(mobile ? t("若没有弹出保存，请长按上方图片") : t("已开始下载"));
    } catch {
      setStatus(t("下载受限，请长按或右键保存上方图片"));
    }
  };

  const handleCopy = async () => {
    playClick();
    try {
      await copyPngToClipboard(blob);
      setStatus(t("图片已复制到剪贴板，可直接粘贴发送 ✓"));
    } catch {
      setStatus(t("当前浏览器不支持直接复制图片，请点击下载 PNG"));
    }
  };

  const handleShareX = () => {
    playClick();
    const baseText = resolvedShareText || resolvedShareTitle;
    const tags = X_HASHTAGS[lang] || X_HASHTAGS.en;
    const intentUrl = `https://x.com/intent/tweet?text=${encodeURIComponent(`${baseText}\n${tags}`)}&url=${encodeURIComponent(localeUrl)}`;
    window.open(intentUrl, "_blank", "noopener,noreferrer");
    setStatus(t("已打开 X 分享页面（可顺手粘贴或附上刚才保存的图片）"));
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
            src={dataUrl}
            alt={resolvedTitle}
            className="export-preview-img"
          />
        </div>

        <p className="export-share-tip">
          {mobile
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
              <span>{t("系统分享 / 存相册")}</span>
            </button>
          )}
          <button
            type="button"
            className={(supportsShare ? "secondary" : "gold-btn") + " export-act-btn"}
            onClick={handleDownload}
          >
            <Download size={15} />
            <span>{t("下载 PNG")}</span>
          </button>
          {supportsCopy && !mobile && (
            <button type="button" className="secondary export-act-btn" onClick={handleCopy}>
              <Copy size={15} />
              <span>{t("复制图片")}</span>
            </button>
          )}
          <button type="button" className="secondary export-act-btn" onClick={handleShareX}>
            <ExternalLink size={15} />
            <span>{t("分享到 X")}</span>
          </button>
          <button type="button" className="secondary export-act-btn" onClick={handleCopyUrl}>
            <Link2 size={15} />
            <span>{t("复制游玩链接")}</span>
          </button>
        </div>
      </div>
    </Dialog>
  );
}
