import { useEffect } from "react";

/* Pause decorative CSS loops inside `ref` while it is off-screen or the tab is
 * hidden: toggles `is-paused` on the element (CSS sets animation-play-state).
 * `onChange(active)` lets callers stop their own rAF work as well. */
export default function useOffscreenPause(ref, onChange) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    let inView = true;
    const apply = () => {
      const active = inView && !document.hidden;
      el.classList.toggle("is-paused", !active);
      onChange?.(active);
    };
    let io = null;
    if (typeof IntersectionObserver !== "undefined") {
      io = new IntersectionObserver(
        (entries) => {
          inView = entries[entries.length - 1].isIntersecting;
          apply();
        },
        { rootMargin: "40px 0px" },
      );
      io.observe(el);
    }
    document.addEventListener("visibilitychange", apply);
    apply();
    return () => {
      io?.disconnect();
      document.removeEventListener("visibilitychange", apply);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ref]);
}
