// Small, self-contained Canvas2D performances for the two mechanical cards.
//
// The card artwork is deliberately kept in the three supplied images.  The
// marks below are only the parts which need time (hands, gears, eye and
// sparks), so they remain crisp at any card size.  `plane` is supplied by the
// page renderer and is allowed to apply its own parallax transform before
// invoking a layer callback.

const W = 250;
const H = 360;
const TAU = Math.PI * 2;
const NO_BURST = 90;

const finite = (value, fallback = 0) => (Number.isFinite(value) ? value : fallback);
const clamp = (value, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, value));
const smooth = (value) => {
  const n = clamp(value);
  return n * n * (3 - 2 * n);
};
const burstAge = (s) => {
  const n = finite(s?.burst, NO_BURST);
  return n >= 0 && n < NO_BURST ? n : null;
};
const normPointer = (s) => ({
  x: clamp(finite(s?.x), -1, 1),
  y: clamp(finite(s?.y), -1, 1),
});
const imagePlane = (ctx, image) => {
  if (image) ctx.drawImage(image, 0, 0, W, H);
};

function fillPath(ctx, make, fill, stroke = null, width = 1, alpha = 1) {
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.beginPath();
  make(ctx);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width;
    ctx.stroke();
  }
  ctx.restore();
}

function ellipse(ctx, x, y, rx, ry, fill, stroke = null, width = 1, alpha = 1) {
  fillPath(ctx, (c) => c.ellipse(x, y, rx, ry, 0, 0, TAU), fill, stroke, width, alpha);
}

function line(ctx, x1, y1, x2, y2, color, width = 1, alpha = 1) {
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = "round";
  ctx.stroke();
  ctx.restore();
}

function star(ctx, x, y, radius, color = "#fff8b6", alpha = 1, spin = 0) {
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(x, y);
  ctx.rotate(spin);
  ctx.beginPath();
  ctx.moveTo(0, -radius);
  ctx.quadraticCurveTo(radius * 0.24, -radius * 0.22, radius, 0);
  ctx.quadraticCurveTo(radius * 0.24, radius * 0.22, 0, radius);
  ctx.quadraticCurveTo(-radius * 0.24, radius * 0.22, -radius, 0);
  ctx.quadraticCurveTo(-radius * 0.24, -radius * 0.22, 0, -radius);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

function burstEnvelope(age, duration = 2) {
  if (age == null || age >= duration) return 0;
  const p = clamp(age / duration);
  return (1 - smooth(p)) * Math.min(1, age * 18 + 0.12);
}

function radialRays(ctx, cx, cy, radius, count, angle, color, alpha = 1, width = 1) {
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  ctx.lineCap = "round";
  for (let i = 0; i < count; i += 1) {
    const a = (i * TAU) / count;
    const inner = radius * (0.82 + 0.1 * Math.sin(i * 2.7));
    const outer = radius * (1.03 + (0.18 * ((i * 7) % 5)) / 5);
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * inner, Math.sin(a) * inner);
    ctx.lineTo(Math.cos(a) * outer, Math.sin(a) * outer);
    ctx.strokeStyle = color;
    ctx.lineWidth = width * (i % 3 === 0 ? 1.55 : 1);
    ctx.stroke();
  }
  ctx.restore();
}

function ring(ctx, cx, cy, rx, ry, color, width = 1, alpha = 1, start = 0, end = TAU) {
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, start, end);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
  ctx.restore();
}

function drawClockFarMotion(ctx, t, age) {
  const rewind = burstEnvelope(age, 1.8);
  const pulse = age == null ? 0 : Math.sin(age * 22) * rewind;
  const centerX = 125;
  const centerY = 222;
  // The chamber gets a slow sweep even at rest; the tap turns it into a
  // bright, backwards-moving reticle.
  ring(
    ctx,
    centerX,
    centerY,
    83 + pulse * 7,
    49 + pulse * 4,
    "#9effd2",
    1.4,
    0.16 + rewind * 0.28,
    t * 0.3,
    t * 0.3 + 4.9,
  );
  ring(
    ctx,
    centerX,
    centerY,
    91 - pulse * 5,
    54 - pulse * 3,
    "#fff5a3",
    0.8,
    0.17 + rewind * 0.2,
    -t * 0.42,
    -t * 0.42 + 3.6,
  );
  if (rewind > 0) {
    radialRays(ctx, centerX, centerY, 78 + (1 - rewind) * 18, 18, -age * 5.2, "#d4ffe4", 0.35 * rewind, 1.1);
    ring(
      ctx,
      centerX,
      centerY,
      104 - rewind * 25,
      61 - rewind * 15,
      "#fffed0",
      2.2,
      0.55 * rewind,
      0,
      Math.PI * 1.75,
    );
  }
}

function drawClockDialAura(ctx, t, age) {
  const rewind = burstEnvelope(age, 1.8);
  const cx = 125;
  const cy = 205;
  ring(
    ctx,
    cx,
    cy,
    72 + rewind * 8,
    44 + rewind * 5,
    "#ffe98a",
    1.25,
    0.26 + 0.1 * Math.sin(t * 2.1) + 0.4 * rewind,
    -t * 0.72,
    -t * 0.72 + Math.PI * 1.35,
  );
  ring(
    ctx,
    cx,
    cy,
    54 - rewind * 5,
    33 - rewind * 3,
    "#9effd6",
    1.0,
    0.22 + 0.35 * rewind,
    t * 0.95,
    t * 0.95 + Math.PI * 1.15,
  );
  for (let i = 0; i < 6; i += 1) {
    const a = -t * 0.65 + (i * TAU) / 6;
    star(
      ctx,
      cx + Math.cos(a) * 66,
      cy + Math.sin(a) * 39,
      1.6 + 1.1 * Math.sin(t * 2.6 + i) + 1.4 * rewind,
      i % 2 ? "#aaffd6" : "#fff5a8",
      0.48 + 0.34 * rewind,
      a,
    );
  }
}

function drawClockNearSparks(ctx, t, age) {
  const rewind = burstEnvelope(age, 1.8);
  const corners = [
    [22, 42],
    [228, 42],
    [22, 316],
    [228, 316],
  ];
  corners.forEach(([x, y], i) => {
    const p = 0.5 + 0.5 * Math.sin(t * 2.2 + i * 1.5);
    star(ctx, x, y, 2.2 + p * 2.2 + rewind * 2.6, i % 2 ? "#9effd4" : "#fff2a0", 0.36 + p * 0.38, t * 0.8 + i);
  });
  if (rewind > 0) {
    const p = clamp(age / 1.8);
    for (let i = 0; i < 12; i += 1) {
      const a = (i * TAU) / 12 - age * 5;
      const r = 34 + i * 8;
      star(
        ctx,
        125 + Math.cos(a) * r,
        205 + Math.sin(a) * r * 0.58,
        1.6 + 2.2 * rewind,
        i % 2 ? "#aaffd6" : "#fff3a0",
        rewind * (1 - p) * 0.82,
        a,
      );
    }
  }
}

function drawClockRewindNear(ctx, t, age) {
  if (age == null) return;
  const e = burstEnvelope(age, 1.8);
  if (!e) return;
  const cx = 125;
  const cy = 205;
  ctx.save();
  ctx.globalAlpha *= e * 0.7;
  ctx.translate(cx, cy);
  ctx.scale(1, 0.61);
  ctx.rotate(-age * 4.6);
  ctx.beginPath();
  ctx.arc(0, 0, 88, -0.65, Math.PI * 1.15);
  ctx.strokeStyle = "#e9ffb0";
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(89 * Math.cos(-0.65), 89 * Math.sin(-0.65));
  ctx.lineTo(76 * Math.cos(-0.65 + 0.18), 76 * Math.sin(-0.65 + 0.18));
  ctx.lineTo(81 * Math.cos(-0.65 - 0.12), 81 * Math.sin(-0.65 - 0.12));
  ctx.closePath();
  ctx.fillStyle = "#fff4a4";
  ctx.fill();
  ctx.restore();
  ring(ctx, cx, cy, 99 + e * 8, 60 + e * 5, "#adffd1", 1, e * 0.42, -age * 7, -age * 7 + 4.1);
}

function clock(images, s, plane) {
  const t = finite(s.t);
  const age = burstAge(s);
  const rewind = burstEnvelope(age, 1.8);

  plane("far", (ctx) => {
    imagePlane(ctx, images.far);
    drawClockFarMotion(ctx, t, age);
  });
  plane("mid", (ctx) => {
    ctx.save();
    ctx.translate(0, 2.5 * Math.sin(t * 1.65) - 4.5 * rewind);
    ctx.translate(125, 205);
    ctx.rotate(0.015 * Math.sin(t * 1.15) - 0.055 * rewind);
    ctx.scale(1 + 0.025 * rewind, 1 + 0.025 * rewind);
    ctx.translate(-125, -205);
    imagePlane(ctx, images.mid);
    ctx.restore();
    drawClockDialAura(ctx, t, age);
  });
  plane("near", (ctx) => {
    ctx.save();
    ctx.translate(125, 180);
    ctx.scale(1 + 0.012 * Math.sin(t * 1.4) + 0.03 * rewind, 1 + 0.012 * Math.sin(t * 1.4) + 0.03 * rewind);
    ctx.translate(-125, -180);
    imagePlane(ctx, images.near);
    ctx.restore();
    drawClockNearSparks(ctx, t, age);
    drawClockRewindNear(ctx, t, age);
  });
}

function eyeFarMotion(ctx, t, age) {
  const cx = 125;
  const cy = 168;
  const effect = burstEnvelope(age, 2.1);
  ring(ctx, cx, cy, 109, 109, "#ffc84e", 1.1, 0.13, t * 0.12, t * 0.12 + Math.PI * 1.55);
  ring(ctx, cx, cy, 99, 99, "#ffe893", 0.7, 0.16, -t * 0.16, -t * 0.16 + 4.1);
  for (let i = 0; i < 8; i += 1) {
    const a = (i * TAU) / 8 + t * 0.04;
    const r = 84 + (i % 2) * 10;
    line(
      ctx,
      cx + Math.cos(a) * r,
      cy + Math.sin(a) * r,
      cx + Math.cos(a) * (r + 10),
      cy + Math.sin(a) * (r + 10),
      i % 2 ? "#ffbd52" : "#ffe18a",
      i % 3 ? 1 : 1.8,
      0.18,
    );
  }
  if (effect > 0) {
    radialRays(ctx, cx, cy, 65 + (1 - effect) * 76, 24, -age * 2.8, "#fff0a6", 0.46 * effect, 1.2);
    ring(
      ctx,
      cx,
      cy,
      40 + (1 - effect) * 107,
      40 + (1 - effect) * 107,
      "#fff6b0",
      2.4,
      0.64 * effect,
      0,
      TAU,
    );
    for (let i = 0; i < 12; i += 1) {
      const a = (i * TAU) / 12 + age * 1.2;
      const r = 75 + (i % 3) * 14;
      star(
        ctx,
        cx + Math.cos(a) * r,
        cy + Math.sin(a) * r,
        1.2 + effect * 2.2,
        i % 3 ? "#ffdd73" : "#fffad0",
        effect * 0.7,
        a,
      );
    }
  }
}

function eyeGazeAura(ctx, t, s) {
  const pointer = normPointer(s);
  const over = Boolean(s.over);
  const drift = over ? 0.25 : 1;
  const lookX = pointer.x * 7 + Math.sin(t * 1.12) * 2.8 * drift;
  const lookY = pointer.y * 3 + Math.cos(t * 0.52) * 1.2 * drift;
  const cx = 125 + lookX;
  const cy = 192 + lookY;
  const pulse = 0.5 + 0.5 * Math.sin(t * 2.15);
  // Subtle luminous catchlight & rotating golden iris halo that respects
  // the sculpted Nano Banana Eye of God mid artwork.
  ring(ctx, cx, cy, 24 + pulse * 3, 24 + pulse * 3, "#ffe88a", 1.15, 0.28 + pulse * 0.22, t * 0.7, t * 0.7 + 4.2);
  star(ctx, cx - 4, cy - 5, 3.2 + pulse * 2.2, "#fff8cf", 0.62 + pulse * 0.28, t * 0.45);
  return { lookX, lookY, blink: 0 };
}

function drawEyeOracleMid(ctx, age, s, gaze) {
  const effect = burstEnvelope(age, 2.1);
  if (!effect) return;
  const u = clamp(finite(s.u, 125), 0, W);
  const v = clamp(finite(s.v, 192), 0, H);
  const p = clamp(age / 2.1);
  const pulse = Math.sin(age * 18) * effect;
  line(
    ctx,
    u,
    v,
    125 + gaze.lookX * 0.4,
    192 + gaze.lookY * 0.4,
    "#fff2a0",
    1.3 + 2.4 * effect,
    0.34 * effect,
  );
  ring(
    ctx,
    125 + gaze.lookX,
    192 + gaze.lookY,
    28 + effect * 14 + pulse * 2,
    28 + effect * 14 + pulse * 2,
    "#fff0a1",
    1.8,
    0.8 * effect,
    age * 3,
    age * 3 + Math.PI * 1.65,
  );
  ring(
    ctx,
    125,
    192,
    43 + (1 - p) * 25,
    45 + (1 - p) * 25,
    "#ffce4d",
    1.1,
    0.56 * effect,
    -age * 2.2,
    -age * 2.2 + 5.4,
  );
  for (let i = 0; i < 7; i += 1) {
    const a = (i * TAU) / 7 - age * 1.8;
    const r = 37 + (i % 2) * 6 + effect * 7;
    star(
      ctx,
      125 + Math.cos(a) * r,
      192 + Math.sin(a) * r * 0.86,
      1.6 + effect * 2,
      i % 2 ? "#fff5b3" : "#ff9e4d",
      effect * 0.8,
      a,
    );
  }
}

function drawEyeHands(ctx, t, age) {
  const effect = burstEnvelope(age, 2.1);
  const shimmer = 0.3 + 0.16 * Math.sin(t * 2.2);
  line(ctx, 28, 120, 90, 56, "#ff9bea", 1.4, shimmer);
  line(ctx, 222, 120, 160, 56, "#ff9bea", 1.4, shimmer * 0.9);
  line(ctx, 36, 266, 86, 240, "#ffa6dc", 1.1, 0.24 + shimmer * 0.45);
  line(ctx, 214, 266, 164, 240, "#ffa6dc", 1.1, 0.24 + shimmer * 0.45);
  if (effect > 0) {
    const p = clamp(age / 2.1);
    radialRays(ctx, 125, 192, 120 - p * 33, 16, age * 1.1, "#ffb87b", 0.3 * effect, 1.2);
    ring(
      ctx,
      125,
      192,
      92 + effect * 9,
      106 + effect * 8,
      "#ffd66a",
      1.4,
      0.38 * effect,
      -age * 2,
      -age * 2 + 4.8,
    );
    for (let i = 0; i < 10; i += 1) {
      const a = (i * TAU) / 10 + age * 0.7;
      const x = 125 + Math.cos(a) * (100 + (i % 3) * 17);
      const y = 192 + Math.sin(a) * (100 + (i % 2) * 18);
      star(ctx, x, y, 1.1 + effect * 1.7, i % 2 ? "#ffcf66" : "#fff3b0", effect * 0.65, a);
    }
  }
}

function eye(images, s, plane) {
  const t = finite(s.t);
  const age = burstAge(s);
  const effect = burstEnvelope(age, 2.1);
  let gaze = { lookX: 0, lookY: 0, blink: 0 };

  plane("far", (ctx) => {
    imagePlane(ctx, images.far);
    eyeFarMotion(ctx, t, age);
  });
  plane("mid", (ctx) => {
    ctx.save();
    ctx.translate(0, 2.2 * Math.sin(t * 1.45));
    ctx.translate(125, 185);
    ctx.scale(1 + 0.025 * effect, 1 + 0.025 * effect);
    ctx.translate(-125, -185);
    imagePlane(ctx, images.mid);
    ctx.restore();
    gaze = eyeGazeAura(ctx, t, s);
    drawEyeOracleMid(ctx, age, s, gaze);
  });
  plane("near", (ctx) => {
    imagePlane(ctx, images.near);
    drawEyeHands(ctx, t, age);
  });
}

export { clock, eye };
