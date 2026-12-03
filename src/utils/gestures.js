/* Global browser gesture hardening for game-client feel:
 * - Blocks accidental Safari pinch-zoom gestures
 * - Blocks Ctrl/Cmd + wheel browser zooming
 * - Blocks ghost-dragging card/pack images
 * - Prevents accidental double-tap zoom on interactive game surfaces
 */

export function installGestureGuards() {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return () => {};
  }

  const preventGesture = (e) => {
    e.preventDefault();
  };

  const preventCtrlWheelZoom = (e) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
    }
  };

  const preventImageDrag = (e) => {
    if (e.target?.tagName === "IMG") {
      e.preventDefault();
    }
  };

  let lastTouchEnd = 0;
  const preventDoubleTapZoom = (e) => {
    const tag = e.target?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
    const now = Date.now();
    if (now - lastTouchEnd < 280) {
      e.preventDefault();
    }
    lastTouchEnd = now;
  };

  document.addEventListener("gesturestart", preventGesture, { passive: false });
  document.addEventListener("gesturechange", preventGesture, { passive: false });
  document.addEventListener("gestureend", preventGesture, { passive: false });
  window.addEventListener("wheel", preventCtrlWheelZoom, { passive: false });
  document.addEventListener("dragstart", preventImageDrag);
  document.addEventListener("touchend", preventDoubleTapZoom, { passive: false });

  return () => {
    document.removeEventListener("gesturestart", preventGesture);
    document.removeEventListener("gesturechange", preventGesture);
    document.removeEventListener("gestureend", preventGesture);
    window.removeEventListener("wheel", preventCtrlWheelZoom);
    document.removeEventListener("dragstart", preventImageDrag);
    document.removeEventListener("touchend", preventDoubleTapZoom);
  };
}
