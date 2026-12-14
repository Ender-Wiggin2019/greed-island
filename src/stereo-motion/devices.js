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

function drawHand(ctx, angle, length, width, color, shadow = "#75402a", alpha = 1, tail = 0) {
  ctx.save();
  ctx.rotate(angle);
  ctx.lineCap = "round";
  if (tail) {
    ctx.beginPath();
    ctx.moveTo(-tail, 0);
    ctx.lineTo(length, 0);
    ctx.strokeStyle = shadow;
    ctx.lineWidth = width + 2;
    ctx.globalAlpha *= alpha * 0.9;
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(-tail * 0.45, 0);
  ctx.lineTo(length, 0);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.globalAlpha *= alpha;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(length * 0.83, 0);
  ctx.strokeStyle = "#ddffb8";
  ctx.lineWidth = Math.max(1, width * 0.24);
  ctx.globalAlpha *= alpha * 0.75;
  ctx.stroke();
  ctx.restore();
}

function drawClockHands(ctx, t, age) {
  const rewind = burstEnvelope(age, 1.8);
  // Each hand has a separate clock rate and a different rewind overshoot.
  const rewindTurn = age == null ? 0 : -TAU * 2 * smooth(age / 1.8);
  const minute = -Math.PI / 2 + t * 1.18 + rewindTurn;
  const hour = -Math.PI / 2 + t * 0.145 + rewindTurn * 0.5;
  const second = -Math.PI / 2 - t * 2.5 + rewindTurn * 1.5;

  ctx.save();
  ctx.translate(125, 231);
  // The physical dial is an ellipse (roughly 95 × 58) in the source art.
  ctx.scale(1, 0.61);
  if (rewind > 0) {
    drawHand(ctx, minute - 0.16, 64, 5.6, "#31bb92", "#81402e", 0.2 * rewind, 10);
    drawHand(ctx, minute - 0.34, 64, 5.6, "#31bb92", "#81402e", 0.16 * rewind, 10);
  }
  drawHand(ctx, hour, 46, 7.5, "#08747a", "#76402b", 1, 8);
  drawHand(ctx, minute, 70, 6.2, "#08747a", "#76402b", 1, 10);
  drawHand(ctx, second, 74, 1.8, "#ed7a31", "#8d3d29", 0.92, 12);
  ellipse(ctx, 0, 0, 9.8, 9.8, "#39d998", "#17644d", 1.4);
  ellipse(ctx, -2, -2, 4.2, 3.1, "#dbff8b", null, 1, 0.86);
  ctx.restore();
  if (rewind > 0) {
    ring(ctx, 125, 231, 77, 46, "#fff6a8", 1.15, 0.25 * rewind, -age * 7, -age * 7 + Math.PI * 1.6);
  }
}

function drawClockGears(ctx, t, age, images) {
  const rewind = burstEnvelope(age, 1.8);
  const phase = age == null ? 0 : smooth(age / 1.8) * TAU;
  const gears = [
    [15, 305, 1.4, 0.42],
    [227, 328, 1.62, -0.36],
    [254, 249, 0.83, 0.72],
    [-10, 91, 1.15, -0.5],
    [254, 74, 0.93, 0.6],
  ];
  gears.forEach(([x, y, r, speed], i) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(t * speed + 0.53 * i - Math.sign(speed) * phase * (i === 2 ? 2 : 1));
    ctx.drawImage(i === 2 ? images.pearl : images.gear, -37 * r, -37 * r, 74 * r, 74 * r);
    ctx.restore();
  });
  if (rewind > 0) {
    const p = clamp(age / 1.8);
    for (let i = 0; i < 12; i += 1) {
      const a = (i * TAU) / 12 - age * 5;
      const r = 33 + i * 8;
      star(
        ctx,
        125 + Math.cos(a) * r,
        231 + Math.sin(a) * r * 0.56,
        1.5 + 2 * rewind,
        i % 2 ? "#aaffd6" : "#fff3a0",
        rewind * (1 - p) * 0.78,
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
  const cy = 231;
  ctx.save();
  ctx.globalAlpha *= e * 0.65;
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
  ring(ctx, cx, cy, 99 + e * 8, 60 + e * 5, "#adffd1", 1, e * 0.38, -age * 7, -age * 7 + 4.1);
}

function clock(images, s, plane) {
  const t = finite(s.t);
  const age = burstAge(s);

  plane("far", (ctx) => {
    imagePlane(ctx, images.far);
    drawClockFarMotion(ctx, t, age);
  });
  plane("mid", (ctx) => {
    imagePlane(ctx, images.dial);
    drawClockHands(ctx, t, age);
  });
  plane("near", (ctx) => {
    imagePlane(ctx, images.rings);
    drawClockGears(ctx, t, age, images);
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

function irisGradient(ctx, x, y, radius) {
  if (typeof ctx.createRadialGradient !== "function") return "#ffc52d";
  const gradient = ctx.createRadialGradient(
    x - radius * 0.25,
    y - radius * 0.32,
    radius * 0.12,
    x,
    y,
    radius * 1.18,
  );
  gradient.addColorStop(0, "#fff29a");
  gradient.addColorStop(0.34, "#ffd338");
  gradient.addColorStop(0.72, "#ee8a1c");
  gradient.addColorStop(1, "#ad3c25");
  return gradient;
}

function eyeWhite(ctx, alpha = 1) {
  fillPath(
    ctx,
    (c) => {
      c.moveTo(53, 174);
      c.quadraticCurveTo(125, 117, 197, 174);
      c.quadraticCurveTo(125, 235, 53, 174);
      c.closePath();
    },
    "#fff8d5",
    "#762e3e",
    2.1,
    alpha,
  );
  // The warm lower edge keeps the procedural eye in the same illustrated
  // language as the source triangle.
  fillPath(
    ctx,
    (c) => {
      c.moveTo(58, 176);
      c.quadraticCurveTo(125, 217, 192, 176);
      c.quadraticCurveTo(125, 235, 58, 176);
      c.closePath();
    },
    "#f4d19b",
    null,
    1,
    alpha * 0.46,
  );
}

function movingEye(ctx, t, s) {
  const pointer = normPointer(s);
  const over = Boolean(s.over);
  const drift = over ? 0.22 : 1;
  const lookX = pointer.x * 17 + Math.sin(t * 1.12) * 5.9 * drift;
  const lookY = pointer.y * 6 + Math.cos(t * 0.52) * 1.7 * drift;
  const blinkPhase = ((t % 5.25) + 5.25) % 5.25;
  let blink = 0;
  if (blinkPhase > 4.07 && blinkPhase < 4.43) {
    blink = blinkPhase < 4.23 ? smooth((blinkPhase - 4.07) / 0.16) : 1 - smooth((blinkPhase - 4.23) / 0.2);
  }
  // A tap also causes a quick oracle blink, but does not make the normal
  // pointer-driven gaze jump.
  const age = burstAge(s);
  const tapBlink = age == null ? 0 : Math.sin(Math.PI * clamp(age / 0.43));
  blink = Math.max(blink, smooth(tapBlink));

  const top = 116 + 58 * blink,
    bottom = 235 - 61 * blink;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(53, 174);
  ctx.quadraticCurveTo(125, top, 197, 174);
  ctx.quadraticCurveTo(125, bottom, 53, 174);
  ctx.closePath();
  ctx.clip();
  eyeWhite(ctx, 1);
  const ix = 125 + lookX;
  const iy = 174 + lookY;
  const irisR = 28.5;
  ellipse(ctx, ix, iy, irisR, irisR * 1.04, irisGradient(ctx, ix, iy, irisR), "#7a341f", 2.4, 0.99);
  // Iris spokes are intentionally a little irregular; the eye should read as
  // a painted card detail rather than a flat CSS circle.
  ctx.save();
  ctx.globalAlpha *= 0.72;
  for (let i = 0; i < 16; i += 1) {
    const a = (i * TAU) / 16 + 0.14;
    line(
      ctx,
      ix + Math.cos(a) * 8,
      iy + Math.sin(a) * 8,
      ix + Math.cos(a) * 25,
      iy + Math.sin(a) * 26,
      i % 3 ? "#c65a1d" : "#fff08a",
      i % 3 ? 1.2 : 0.8,
      1,
    );
  }
  ctx.restore();
  // Vertical pupil and two small painted catchlights.
  ellipse(ctx, ix, iy + 1, 13.4, 14.2, "#20132c", "#64223a", 2.2, 0.99);
  ellipse(ctx, ix - 4.2, iy - 6.3, 3.2, 4.5, "#fff8d1", null, 1, 0.9);
  ellipse(ctx, ix + 2.9, iy + 7.5, 1.6, 2.2, "#ffd96c", null, 1, 0.85);

  ctx.restore();
  fillPath(
    ctx,
    (c) => {
      c.moveTo(53, 174);
      c.quadraticCurveTo(125, top, 197, 174);
      c.quadraticCurveTo(125, bottom, 53, 174);
      c.closePath();
    },
    null,
    "#762a39",
    2.2,
    0.9,
  );
  fillPath(
    ctx,
    (c) => {
      c.moveTo(54, 174);
      c.quadraticCurveTo(125, top - 9, 196, 174);
    },
    null,
    "#ffda71",
    2.9,
    0.94,
  );
  return { lookX, lookY, blink };
}

function drawEyeOracleMid(ctx, age, s, gaze) {
  const effect = burstEnvelope(age, 2.1);
  if (!effect) return;
  const u = clamp(finite(s.u, 125), 0, W);
  const v = clamp(finite(s.v, 174), 0, H);
  const p = clamp(age / 2.1);
  const pulse = Math.sin(age * 18) * effect;
  // Tap coordinate becomes a brief golden sight-line into the pupil.
  line(
    ctx,
    u,
    v,
    125 + gaze.lookX * 0.4,
    174 + gaze.lookY * 0.4,
    "#fff2a0",
    1.3 + 2.4 * effect,
    0.32 * effect,
  );
  ring(
    ctx,
    125 + gaze.lookX,
    174 + gaze.lookY,
    30 + effect * 12 + pulse * 2,
    31 + effect * 12 + pulse * 2,
    "#fff0a1",
    1.8,
    0.8 * effect,
    age * 3,
    age * 3 + Math.PI * 1.65,
  );
  ring(
    ctx,
    125,
    174,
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
      174 + Math.sin(a) * r * 0.86,
      1.6 + effect * 2,
      i % 2 ? "#fff5b3" : "#ff9e4d",
      effect * 0.8,
      a,
    );
  }
}

function drawEyeHands(ctx, t, age) {
  const effect = burstEnvelope(age, 2.1);
  // Violet fingers in the source already frame the triangle.  These moving
  // edge glints make the hands feel alive while leaving their silhouette
  // untouched.
  const shimmer = 0.32 + 0.16 * Math.sin(t * 2.2);
  line(ctx, 25, 61, 83, 18, "#ff9bea", 1.5, shimmer);
  line(ctx, 225, 61, 167, 18, "#ff9bea", 1.5, shimmer * 0.9);
  line(ctx, 34, 281, 78, 255, "#ffa6dc", 1.1, 0.26 + shimmer * 0.5);
  line(ctx, 216, 281, 174, 255, "#ffa6dc", 1.1, 0.25 + shimmer * 0.45);
  if (effect > 0) {
    const p = clamp(age / 2.1);
    radialRays(ctx, 125, 174, 120 - p * 33, 16, age * 1.1, "#ffb87b", 0.3 * effect, 1.2);
    ring(
      ctx,
      125,
      174,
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
      const y = 174 + Math.sin(a) * (100 + (i % 2) * 18);
      star(ctx, x, y, 1.1 + effect * 1.7, i % 2 ? "#ffcf66" : "#fff3b0", effect * 0.65, a);
    }
  }
}

function eye(images, s, plane) {
  const t = finite(s.t);
  const age = burstAge(s);
  let gaze = { lookX: 0, lookY: 0, blink: 0 };

  plane("far", (ctx) => {
    imagePlane(ctx, images.far);
    eyeFarMotion(ctx, t, age);
  });
  plane("mid", (ctx) => {
    imagePlane(ctx, images.triangle);
    gaze = movingEye(ctx, t, s);
    drawEyeOracleMid(ctx, age, s, gaze);
  });
  plane("near", (ctx) => {
    imagePlane(ctx, images.near);
    drawEyeHands(ctx, t, age);
  });
}

export { clock, eye };
