// A short pulse carries the pressed pad's colour up to the beat ring.
// Co-ordinates are sampled only at input, never as part of the frame loop.
export function startFlow(root, choice, at) {
  const pad = root.querySelector('[data-key="' + choice + '"]');
  const canvas = root.querySelector("canvas.flow");
  const ring = root.querySelector(".station");
  const ctx = canvas?.getContext("2d");
  if (!pad || !ring || !ctx) return null;

  const { left, top, width, height } = canvas.getBoundingClientRect();
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.round(width * dpr),
    h = Math.round(height * dpr);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const p = pad.getBoundingClientRect(),
    r = ring.getBoundingClientRect();
  const origin = { x: p.left - left + p.width * 0.5, y: p.top - top + 5 };
  const goal = { x: r.left - left + r.width * 0.5, y: r.top - top + r.height * 0.5 };
  const bend = Math.min((origin.y - goal.y) * 0.56, 90);
  const control = { x: origin.x + (goal.x - origin.x) * 0.27 + bend * 0.33, y: goal.y + bend * 0.12 };
  const style = getComputedStyle(pad);
  return {
    ctx,
    width,
    height,
    origin,
    control,
    goal,
    at,
    colour: style.getPropertyValue("--bright").trim(),
    light: style.getPropertyValue("--paper").trim(),
  };
}

export function paintFlow(flow, position) {
  const { ctx, width, height, origin: a, control: b, goal: c, at, colour, light } = flow;
  const u = Math.max(0, (position - at) / 0.52);
  ctx.clearRect(0, 0, width, height);
  if (u >= 1) return null;
  const head = 1 - (1 - u) ** 2;
  const fade = Math.min(1, (1 - u) * 2.8);
  ctx.lineCap = "round";
  for (let stroke = 0; stroke < 3; stroke++) {
    ctx.beginPath();
    for (let i = 0; i <= 15; i++) {
      const t = Math.max(0, head - (1 - i / 15) * 0.42 * (1 - u * 0.7));
      const s = 1 - t;
      const x = s * s * a.x + 2 * t * s * b.x + t * t * c.x;
      const y = s * s * a.y + 2 * t * s * b.y + t * t * c.y;
      ctx.lineTo(x + (stroke === 1 ? 10 * Math.sin(Math.PI * t) : 0), y);
    }
    ctx.globalAlpha = fade * [0.42, 0.75, 0.95][stroke];
    ctx.strokeStyle = stroke === 2 ? light : colour;
    ctx.lineWidth = [10, 2.5, 3][stroke];
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  return flow;
}

// Cast from the actual pressed slot towards the chosen card, opponent or
// incoming attack. Geometry is measured once, before React updates the hand.
export function castFlight(root, button, towardGuard, target) {
  const image = button?.querySelector(".spell-picture img");
  if (!image?.animate) return;
  const enemy = root.querySelector(".teacher-card");
  const selected = target == null ? null : root.querySelectorAll(".pocket-card")[target];
  const end = towardGuard ? root.querySelector(".incoming-spell") : selected || enemy;
  if (!end) return;
  const rect = root.getBoundingClientRect();
  const from = image.getBoundingClientRect(),
    to = end.getBoundingClientRect();
  const dx = to.left + to.width / 2 - (from.left + from.width / 2);
  const dy = to.top + to.height / 2 - (from.top + from.height / 2);
  const moving = image.cloneNode(false);
  moving.setAttribute("aria-hidden", "true");
  moving.className = "flying-spell";
  Object.assign(moving.style, {
    width: from.width + "px",
    height: from.height + "px",
    top: from.top - rect.top + "px",
    left: from.left - rect.left + "px",
  });
  root.querySelector(".cast-overlay").appendChild(moving);
  const flight = moving.animate(
    [
      { transform: "rotate(0)", opacity: 1 },
      {
        transform: `translate(${dx * 0.25}px,${dy * 0.42}px) rotate(-12deg) scale(1.16)`,
        opacity: 1,
        offset: 0.38,
      },
      { transform: `translate(${dx}px,${dy}px) rotate(8deg) scale(.81)`, opacity: 1, offset: 0.84 },
      { transform: `translate(${dx}px,${dy}px) rotate(0) scale(1.22)`, opacity: 0 },
    ],
    { duration: 330, easing: "cubic-bezier(.31,.14,.32,1)", fill: "forwards" },
  );
  return flight.finished.catch(() => {}).finally(() => moving.remove());
}

// Preserve the opponent's visual position while the hand, loot or speech
// changes size. Transform the containing card without deforming its artwork.
export function movePortrait(el, before) {
  if (!el?.animate || !before) return;
  const rect = el.getBoundingClientRect();
  const dx = before.left + before.width / 2 - rect.left - rect.width / 2;
  const dy = before.top + before.height / 2 - rect.top - rect.height / 2;
  if (Math.abs(dx) + Math.abs(dy) < 1 || !rect.width) return;
  el.animate(
    [{ transform: `translate(${dx}px,${dy}px) scale(${before.width / rect.width})` }, { transform: "none" }],
    { duration: 280, easing: "cubic-bezier(.22,.68,.22,1)" },
  );
}
