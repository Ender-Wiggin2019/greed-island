// Shared thresholds for Book!'s phone gesture boundary.
// Book! touch drag sources keep native `touch-action: pan-y`: the browser owns
// a vertical swipe until a deliberate long press lifts the card. Keep the
// decision pure so pointer, scroll and multi-touch paths use the same rule.
export const BOOK_TOUCH_LIFT_MS = 320;
export const BOOK_TOUCH_MOVE_TOLERANCE = 12;

export function isLongPressDragSource(source) {
  return source === "binder" || source === "pocket" || source === "sever";
}

export function touchPressShouldCancel({
  startX,
  startY,
  x,
  y,
  scrollDeltaX = 0,
  scrollDeltaY = 0,
  multiTouch = false,
  tolerance = BOOK_TOUCH_MOVE_TOLERANCE,
}) {
  if (multiTouch) return true;
  if (Math.abs(Number(scrollDeltaX) || 0) > 0.5 || Math.abs(Number(scrollDeltaY) || 0) > 0.5) return true;
  return Math.hypot((Number(x) || 0) - (Number(startX) || 0), (Number(y) || 0) - (Number(startY) || 0)) > tolerance;
}

export function isForeignPointer(pointerId, activePointerId) {
  return pointerId != null && activePointerId != null && pointerId !== activePointerId;
}
