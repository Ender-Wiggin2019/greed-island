import React, { useState } from "react";
import { Check, Copy, Download, Share2 } from "lucide-react";
import Dialog from "./Dialog";
import {
  canCopyPngToClipboard,
  canNativeSharePng,
  copyPngToClipboard,
  isMobileDevice,
  nativeSharePng,
  triggerPngDownload,
} from "../utils/share-export";
import { playClick } from "../utils/sound";

/* Universal Mobile & Desktop PNG Export / Share Modal.
 * - Mobile Safari / WeChat / Android: Displays a crisp long-press-saveable <img>
 *   PLUS a synchronous tap button for Web Share Level 2 ("系统分享 / 存相册")!
 * - Desktop: Supports 1-click download AND 1-click "复制图片" directly to clipboard!
 */

export default function ImageShareModal({
  title = "保存与分享图片",
  fileName = "greed-island.png",
  shareTitle = "贪婪之岛",
  shareText = "",
  blob,
  dataUrl,
  onClose,
}) {
  const [status, setStatus] = useState("");
  const mobile = isMobileDevice();
  const supportsShare = canNativeSharePng(fileName);
  const supportsCopy = canCopyPngToClipboard();

  const handleNativeShare = async () => {
    playClick();
    try {
      await nativeSharePng({ blob, fileName, title: shareTitle, text: shareText });
      setStatus("已调起系统分享 ✓");
    } catch (err) {
      if (err?.name === "AbortError") return;
      setStatus("当前浏览器不支持系统分享，请长按图片或点击下载");
    }
  };

  const handleDownload = () => {
    playClick();
    try {
      triggerPngDownload({ blob, dataUrl, fileName });
      setStatus(mobile ? "已尝试保存，若未弹出请长按上方图片保存 ✓" : "已开始下载 PNG ✓");
    } catch {
      setStatus("下载受限，请长按或右键保存上方图片");
    }
  };

  const handleCopy = async () => {
    playClick();
    try {
      await copyPngToClipboard(blob);
      setStatus("图片已复制到剪贴板，可直接粘贴发送 ✓");
    } catch {
      setStatus("当前浏览器不支持直接复制图片，请点击下载 PNG");
    }
  };

  return (
    <Dialog title={title} wide onClose={onClose}>
      <div className="export-share-sheet">
        <div className="export-preview-stage">
          <img
            src={dataUrl}
            alt={title}
            className="export-preview-img"
          />
        </div>

        <p className="export-share-tip">
          {mobile
            ? "手机端可直接长按上方图片「保存到相册」，或点击下方按钮分享 / 下载。"
            : "可点击下方按钮下载高清 PNG 或直接复制图片粘贴分享。"}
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
              <span>系统分享 / 存相册</span>
            </button>
          )}
          <button
            type="button"
            className={(supportsShare ? "secondary" : "gold-btn") + " export-act-btn"}
            onClick={handleDownload}
          >
            <Download size={15} />
            <span>下载 PNG</span>
          </button>
          {supportsCopy && !mobile && (
            <button type="button" className="secondary export-act-btn" onClick={handleCopy}>
              <Copy size={15} />
              <span>复制图片</span>
            </button>
          )}
        </div>
      </div>
    </Dialog>
  );
}
