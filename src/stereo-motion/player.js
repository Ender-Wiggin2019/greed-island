// The tilt spring can sleep while the illustration continues at 30 fps.
// Do not import the drawing code, decode extra parts or allocate canvases
// when motion is disabled. A failed optional effect keeps the original print.
export function playStereoMotion(root, id, interactive, load = () => import("./paint.js"), onReady) {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  const events = new AbortController();
  const { signal } = events;
  let visible = !("IntersectionObserver" in window);
  let frame = 0,
    previous = 0,
    pending = false,
    paint;
  const state = { t: 0, burst: 99, x: 0, y: 0, over: false, u: 125, v: 180 };
  let tx = 0,
    ty = 0,
    down;
  const playing = () => visible && !document.hidden && !reduced.matches && !signal.aborted;
  function stop() {
    cancelAnimationFrame(frame);
    previous = frame = 0;
    if (root.dataset.liveArt) onReady?.(false);
    delete root.dataset.liveArt;
  }
  function dispose() {
    events.abort();
    observer?.disconnect();
    stop();
    for (const canvas of root.querySelectorAll(".gip-art-motion")) {
      canvas.width = canvas.height = 0;
    }
  }
  function step(now) {
    if (!playing()) return stop();
    frame = requestAnimationFrame(step);
    if (previous && now - previous < 1000 / 30 - 1) return;
    const dt = previous ? Math.min(0.1, (now - previous) / 1000) : 0;
    previous = now;
    state.t += dt;
    state.burst += dt;
    const blend = 1 - Math.exp(-11 * dt);
    state.x += (tx - state.x) * blend;
    state.y += (ty - state.y) * blend;
    try {
      paint(state);
      if (!root.dataset.liveArt) {
        root.dataset.liveArt = id;
        onReady?.(true);
      }
    } catch {
      dispose();
    }
  }
  async function sync() {
    if (!playing()) return stop();
    if (pending || frame) return;
    if (!paint) {
      pending = true;
      try {
        const module = await load();
        if (signal.aborted) return;
        paint = await module.createPainter(root, id, signal);
      } catch {
        if (!signal.aborted) dispose();
        return;
      } finally {
        pending = false;
      }
    }
    if (playing() && paint) frame = requestAnimationFrame(step);
  }
  function point(e) {
    const rect = root.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    tx = Math.max(-1, Math.min(1, (2 * (e.clientX - rect.left)) / rect.width - 1));
    ty = Math.max(-1, Math.min(1, (2 * (e.clientY - rect.top)) / rect.height - 1));
    state.over = true;
  }
  function release() {
    down = null;
    state.over = false;
    tx = ty = 0;
  }
  function trigger(x, y) {
    state.u = (x + 1) * 125;
    state.v = (y + 1) * 180;
    state.burst = 0;
  }
  if (interactive) {
    root.addEventListener("pointermove", point, { signal });
    root.addEventListener(
      "pointerdown",
      (e) => {
        if (e.button !== 0 || !e.isPrimary) return;
        down = e;
        point(e);
      },
      { signal },
    );
    root.addEventListener(
      "pointerup",
      (e) => {
        if (!down || down.pointerId !== e.pointerId) return;
        if (Math.hypot(e.clientX - down.clientX, e.clientY - down.clientY) < 9) trigger(tx, ty);
        down = null;
        if (e.pointerType !== "mouse") release();
      },
      { signal },
    );
    root.addEventListener("pointercancel", release, { signal });
    root.addEventListener("pointerleave", release, { signal });
    root.addEventListener(
      "keydown",
      (e) => {
        if (e.key !== "Enter" && e.key !== " ") return;
        e.preventDefault();
        if (!e.repeat) trigger(0, 0);
      },
      { signal },
    );
  }
  const observer = visible
    ? null
    : new IntersectionObserver((entries) => {
        visible = entries[entries.length - 1].isIntersecting;
        sync();
      });
  observer?.observe(root);
  reduced.addEventListener("change", sync, { signal });
  document.addEventListener("visibilitychange", sync, { signal });
  sync();
  return dispose;
}
