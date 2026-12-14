import React, { useCallback, useEffect, useState } from "react";

// X and Escape share the same semantics. Unsealed rewards (including free
// starter packs) keep their recovery record until the player explicitly skips.
export function useOpeningExit({ preview, done, settling, onClose, Dialog, classic = false }) {
  const [confirming, setConfirming] = useState(false);
  const requestClose = useCallback(() => {
    if (settling) return;
    if (preview || done) onClose();
    else setConfirming(true);
  }, [settling, preview, done, onClose]);

  useEffect(() => {
    const onKey = (event) => {
      if (event.key === "Escape" && !event.repeat && !document.querySelector("dialog[open]")) {
        event.preventDefault();
        requestClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [requestClose]);

  const resume = () => setConfirming(false);
  const exitDialog = confirming && (
    <Dialog title="跳过剩余的开包动画？" onClose={resume} footer={<>
      <button type="button" className={classic ? "secondary" : "gi-btn gi-btn--paper"} onClick={onClose}>
        跳过并收下
      </button>
      <button type="button" className={classic ? "gold-btn" : "gi-btn"} onClick={resume}>
        继续开包
      </button>
    </>}>
      这包卡牌已保存。继续开包可以接着看，不会再次扣费。
    </Dialog>
  );
  return { requestClose, exitDialog };
}
