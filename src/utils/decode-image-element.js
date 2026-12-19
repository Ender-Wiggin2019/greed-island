// Unlike the purchase preloader, these images are already mounted. Leave the
// element, its other listeners and the static fallback intact when cancelled.
export function waitForImageElement(image, { signal, timeoutMs = 1200 } = {}) {
  if (!image) return Promise.reject(new Error("Missing image element"));
  if (signal?.aborted) return Promise.reject(signal.reason || new Error("Image decode aborted"));
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      image.removeEventListener("load", check);
      image.removeEventListener("error", onError);
      signal?.removeEventListener("abort", onAbort);
      if (error) reject(error);
      else resolve(image);
    };
    const onAbort = () => finish(signal.reason || new Error("Image decode aborted"));
    const onError = () => finish(new Error("Image failed to load without usable pixels"));
    const check = () => {
      if (image.complete) {
        if (image.naturalWidth > 0) finish();
        else onError();
      }
    };
    const timer = setTimeout(() => {
      check();
      if (!settled) finish(new Error("Image decode timed out"));
    }, timeoutMs);
    image.addEventListener("load", check);
    image.addEventListener("error", onError);
    signal?.addEventListener("abort", onAbort, { once: true });

    // decode() may reject before a valid load, or hang after a valid load.
    // Rely on actual pixels in either case, keeping the event fallback live.
    if (typeof image.decode === "function") {
      Promise.resolve().then(() => image.decode()).then(check, check);
    } else {
      check();
    }
  });
}
