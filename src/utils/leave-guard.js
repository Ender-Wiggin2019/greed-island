/* Page-leave guard (Book! unsaved draft).
 *
 * The shell routes by `location.hash`, so a page switch can come from any
 * link or `location.hash = …` call. BookStage registers a guard while it is
 * mounted; main.jsx asks `shouldBlockLeave(targetHash)` on every hashchange
 * that would leave Book!. A guard that returns true has taken over (it shows
 * its own "save?" dialog) and the router restores the Book! hash. Once the
 * player has decided, the guard navigates to the remembered target itself.
 */
let guard = null;

/** Register the active guard; returns an unregister function. */
export function setLeaveGuard(fn) {
  guard = typeof fn === "function" ? fn : null;
  const mine = guard;
  return () => {
    if (guard === mine) guard = null;
  };
}

/** True when the registered guard wants to stop this navigation. */
export function shouldBlockLeave(targetHash) {
  if (!guard) return false;
  try {
    return Boolean(guard(String(targetHash || "")));
  } catch {
    return false;
  }
}
