/**
 * Ref-counted `document.body.style.overflow = "hidden"` lock.
 * Prevents nested overlays/dialogs from either prematurely unlocking scroll
 * or permanently stranding `overflow: hidden` when closed out of order.
 */

let lockCount = 0;
let savedOverflow = "";

export function acquireScrollLock() {
  if (typeof document === "undefined") return () => {};
  if (lockCount === 0) {
    savedOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
  }
  lockCount += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    lockCount = Math.max(0, lockCount - 1);
    if (lockCount === 0) {
      document.body.style.overflow = savedOverflow;
    }
  };
}
