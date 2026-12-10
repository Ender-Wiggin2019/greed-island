import React, { useEffect, useRef } from "react";
import { X } from "lucide-react";
import { playClick } from "../utils/sound";

/**
 * @param {object} props
 * @param {React.ReactNode} props.title
 * @param {(() => void) | undefined} [props.onClose]
 * @param {React.ReactNode} props.children
 * @param {React.ReactNode} [props.footer]
 * @param {boolean} [props.wide]
 */
export default function Dialog({
  title,
  onClose,
  children,
  footer = undefined,
  wide = false,
}) {
  const ref = useRef(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const el = ref.current;
    if (!el.open) el.showModal();
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      if (el.open) el.close();
      document.body.style.overflow = previous;
    };
  }, []);

  return (
    <dialog
      ref={ref}
      className={"dialog" + (wide ? " wide" : "")}
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault();
        closeRef.current?.();
      }}
      onClick={(event) => {
        if (event.target === ref.current) {
          const r = ref.current.getBoundingClientRect();
          if (
            event.clientX < r.left ||
            event.clientX > r.right ||
            event.clientY < r.top ||
            event.clientY > r.bottom
          ) {
            playClick();
            onClose?.();
          }
        }
      }}
    >
      <header className="dialog-head">
        <h2>{title}</h2>
        <button
          type="button"
          className="icon-btn"
          aria-label="关闭"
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
