import React, { useEffect, useRef } from "react";
import { X } from "lucide-react";
import { acquireScrollLock } from "../utils/scroll-lock.js";
import { playClick } from "../utils/sound.js";
import { useI18n } from "../i18n/react.jsx";
import "../i18n/dict-ui-book.js";

export interface WidgetSheetProps {
  /** Card number shown on the plate (e.g. "013"). */
  number?: string;
  title: React.ReactNode;
  /** Accessible name when `title` is JSX. */
  ariaLabel?: string;
  /** Short line under the title. */
  subtitle?: React.ReactNode;
  accent?: string;
  onClose?: () => void;
  children: React.ReactNode;
  /** Sticky footer (primary action). */
  footer?: React.ReactNode;
  className?: string;
}

/**
 * Bottom sheet on phones, centred card on desktop. One scroll container
 * (the body), a sticky plate header and an optional sticky footer, so long
 * pick-lists never nest scroll areas and the main button stays reachable.
 */
export default function WidgetSheet({ number, title, ariaLabel, subtitle, accent = "sun", onClose, children, footer, className = "" }: WidgetSheetProps) {
  const { t } = useI18n();
  const ref = useRef<HTMLDialogElement | null>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const el = ref.current;
    if (el && !el.open) el.showModal();
    const release = acquireScrollLock();
    return () => {
      if (el?.open) el.close();
      release();
    };
  }, []);

  function close() {
    playClick();
    closeRef.current?.();
  }

  return (
    <dialog
      ref={ref}
      className={`gi-wsheet accent-${accent}` + (className ? " " + className : "")}
      aria-label={ariaLabel || (typeof title === "string" ? title : undefined)}
      onCancel={(event) => {
        event.preventDefault();
        closeRef.current?.();
      }}
      onClick={(event) => {
        if (event.target === ref.current) close();
      }}
    >
      <div className="gi-wsheet-card">
        <span className="gi-wsheet-grip" aria-hidden="true" />
        <header className="gi-wsheet-head">
          <div className="gi-wsheet-plate">
            {number && <span className="gi-dev-no">{number}</span>}
            <h2 className="gi-wsheet-title">{title}</h2>
          </div>
          <button type="button" className="gi-wsheet-close" aria-label={t("关闭")} onClick={close} disabled={!onClose}>
            <X size={20} />
          </button>
        </header>
        {subtitle && <p className="gi-wsheet-sub">{subtitle}</p>}
        <div className="gi-wsheet-body">{children}</div>
        {footer && <footer className="gi-wsheet-foot">{footer}</footer>}
      </div>
    </dialog>
  );
}
