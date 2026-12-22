// The tilt spring can sleep while the illustration continues at 30 fps.
// Do not import the drawing code, decode extra parts or allocate canvases
// when motion is disabled. A failed optional effect keeps the original print.
/** @param {HTMLElement} [reference] Optional second surface in the comparison view.
 *  @param {{onFrames?: (gaps: number[]) => void, onContextLost?: () => void}} [health] */
export function playStereoMotion(root, id, interactive, load = () => import("./paint.js"), onReady, reference, health) {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  const events = new AbortController();
  const { signal } = events;
  let visible = !("IntersectionObserver" in window);
  let frame = 0,
    previous = 0,
    pending = false,
    lastFrame = 0,
    gaps = [],
    paint;
  const state = { t: 0, burst: 99, x: 0, y: 0, over: false, u: 125, v: 180 };
  let tx = 0,
    ty = 0,
    down,
    dragging = false,
    speed = 1;
  const playing = () => visible && !document.hidden && !reduced.matches && !signal.aborted;
  function stop() {
    cancelAnimationFrame(frame);
    previous = frame = lastFrame = 0;
    gaps = [];
    if (root.dataset.liveArt) onReady?.(false);
    delete root.dataset.liveArt;
    paint?.release?.();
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
    if (lastFrame) gaps.push(now - lastFrame);
    lastFrame = now;
    // About every 1.5 s: a device that cannot keep the art moving hears it.
    if (gaps.length >= 90 || (gaps.length >= 12 && gaps.reduce((sum, gap) => sum + gap, 0) >= 1500)) {
      const sample = gaps;
      gaps = [];
      health?.onFrames?.(sample);
      if (signal.aborted) return;
    }
    const compactIdle = root.clientWidth > 0 && root.clientWidth <= 290 && !state.over && state.burst >= 3.5;
    const minInterval = compactIdle ? 1000 / 24 - 1 : 1000 / 30 - 1;
    if (previous && now - previous < minInterval) return;
    const dt = previous ? Math.min(0.1, (now - previous) / 1000) : 0;
    previous = now;
    const blend = 1 - Math.exp(-11 * dt);
    // Slow only the idle clock while steering. Tap choreography runs in real time.
    speed += ((dragging ? 0.25 : 1) - speed) * blend;
    state.t += dt * speed;
    state.burst += dt;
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
        // A dropped 2D context comes back blank, with its scale reset, over
        // planes whose <img> is hidden. Return to the still print instead.
        for (const canvas of root.querySelectorAll(".gip-art-motion")) {
          canvas.addEventListener("contextlost", () => {
            dispose();
            health?.onContextLost?.();
          }, { signal });
        }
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
    const rect = e.currentTarget.getBoundingClientRect();
    if (down && e.pointerId === down.pointerId && Math.hypot(e.clientX - down.clientX, e.clientY - down.clientY) >= 9) {
      dragging = true;
    }
    if (!rect.width || !rect.height) return;
    tx = Math.max(-1, Math.min(1, (2 * (e.clientX - rect.left)) / rect.width - 1));
    ty = Math.max(-1, Math.min(1, (2 * (e.clientY - rect.top)) / rect.height - 1));
    state.over = true;
  }
  function release() {
    down = null;
    dragging = false;
    state.over = false;
    tx = ty = 0;
  }
  function trigger(x, y) {
    state.u = (x + 1) * 125;
    state.v = (y + 1) * 180;
    state.burst = 0;
  }
  function bindPointer(surface) {
    surface.addEventListener("pointermove", point, { signal });
    surface.addEventListener(
      "pointerdown",
      (e) => {
        if (e.button !== 0 || !e.isPrimary) return;
        down = e;
        dragging = false;
        point(e);
      },
      { signal },
    );
    surface.addEventListener(
      "pointerup",
      (e) => {
        if (!down || down.pointerId !== e.pointerId) return;
        point(e);
        if (!dragging) trigger(tx, ty);
        down = null;
        dragging = false;
        if (e.pointerType !== "mouse") release();
      },
      { signal },
    );
    surface.addEventListener("pointercancel", release, { signal });
    surface.addEventListener("pointerleave", release, { signal });
  }
  if (interactive) {
    bindPointer(root);
    if (reference) bindPointer(reference);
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
