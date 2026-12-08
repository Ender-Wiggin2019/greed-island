import React from "react";
import { RenewSparkGlyph } from "./info-glyphs.jsx";
import "./help.css";

/**
 * A newer deploy took over in the background. Never reloads by itself: the
 * player decides when (and the game hides this during pack openings).
 */
export default function UpdateToast({ onReload, onDismiss }) {
  return (
    <div className="gi-update-toast" role="status">
      <RenewSparkGlyph size={17} />
      <span>新版本已就绪</span>
      <button type="button" className="gold-btn" onClick={onReload}>
        刷新
      </button>
      <button type="button" className="secondary" onClick={onDismiss}>
        稍后
      </button>
    </div>
  );
}
