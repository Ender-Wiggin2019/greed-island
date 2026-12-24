import React, { useEffect, useId, useRef } from "react";
import { X } from "lucide-react";
import { useI18n } from "../i18n/react.jsx";
import { acquireScrollLock } from "../utils/scroll-lock";
import { playClick } from "../utils/sound";

/**
 * @param {object} props
 * @param {React.ReactNode} props.title
 * @param {(() => void) | undefined} [props.onClose]
 * @param {React.ReactNode} props.children
 * @param {React.ReactNode} [props.footer]
 * @param {boolean} [props.wide]
 * @param {string} [props.className]
 */
export default function Dialog({
  title,
  onClose,
  children,
  footer = undefined,
  wide = false,
  className = "",
}) {
  const { t } = useI18n();
  const ref = useRef(null);
  const closeRef = useRef(onClose);
  const pointerDownOnBackdrop = useRef(false);
  const titleId = useId();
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

  const isOutsideRect = (event) => {
    if (event.target !== ref.current || !ref.current) return false;
    const r = ref.current.getBoundingClientRect();
    return (
      event.clientX < r.left ||
      event.clientX > r.right ||
      event.clientY < r.top ||
      event.clientY > r.bottom
    );
  };

  return (
    <dialog
      ref={ref}
      className={"dialog" + (wide ? " wide" : "") + (className ? " " + className : "")}
      aria-labelledby={titleId}
      onCancel={(event) => {
        // A portaled child dialog still bubbles through its React parents.
        event.stopPropagation();
        event.preventDefault();
        closeRef.current?.();
      }}
      onPointerDown={(event) => {
        pointerDownOnBackdrop.current = isOutsideRect(event);
      }}
      onClick={(event) => {
        if (pointerDownOnBackdrop.current && isOutsideRect(event)) {
          pointerDownOnBackdrop.current = false;
          playClick();
          onClose?.();
        }
        pointerDownOnBackdrop.current = false;
      }}
    >
      <header className="dialog-head">
        <h2 id={titleId}>{title}</h2>
        <button
          type="button"
          className="icon-btn"
          aria-label={t("关闭")}
          onClick={() => {
            playClick();
            onClose?.();
          }}
          disabled={!onClose}
        >
          <X size={20} />
        </button>
      </header>
      <div className="dialog-body">{children}</div>
      {footer && <footer className="dialog-foot">{footer}</footer>}
    </dialog>
  );
}
