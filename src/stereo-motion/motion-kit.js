import { around, draw, fract, glint, glow, light, line as drawLine, ripple, rnd, sat, sparks } from "./drawing.js";

const { sin, cos, PI, min, max, abs } = Math;
const TAU = PI * 2;
const NO_BURST = 99;

export { around, draw, fract, glint, glow, light, ripple, rnd, sat, sparks, sin, cos, PI, TAU, min, max, abs };

export const finite = (v, fallback = 0) => (Number.isFinite(v) ? v : fallback);
export const clamp = (v, lo, hi) => max(lo, min(hi, v));
export const pulse = (age, span) => (age < 0 || age >= span ? 0 : sin((PI * age) / span));
export const hoverX = (s, amount = 1) => (s?.over ? finite(s.x) * amount : 0);
export const hoverY = (s, amount = 1) => (s?.over ? finite(s.y) * amount : 0);

export function ageOf(s) {
  const age = finite(s?.burst, NO_BURST);
  return age >= 0 && age < NO_BURST ? age : null;
}

export function burstEnv(s, duration = 1.6) {
  const age = ageOf(s);
  if (age == null || age >= duration) return 0;
  const p = clamp(age / duration, 0, 1);
  return (1 - p) * (0.28 + 0.72 * sin(PI * clamp(age / 0.3, 0, 1)));
}

export function tapPoint(s) {
  return {
    x: clamp(finite(s?.u, 125), 0, 250),
    y: clamp(finite(s?.v, 180), 0, 360),
  };
}

export function seg(g, x1, y1, x2, y2, color, width = 1, alpha = 1) {
  drawLine(g, [[x1, y1], [x2, y2]], color, width, alpha);
}

export function ring(g, x, y, rx, ry, color, width = 1, alpha = 1, rot = 0) {
  if (alpha <= 0 || rx <= 0 || ry <= 0) return;
  g.save();
  g.globalAlpha *= sat(alpha);
  g.translate(x, y);
  g.rotate(rot);
  g.beginPath();
  g.ellipse(0, 0, rx, ry, 0, 0, TAU);
  g.strokeStyle = color;
  g.lineWidth = width;
  g.stroke();
  g.restore();
}

export function arcSweep(g, x, y, rx, ry, angle, color, alpha = 1, width = 1.4, span = 0.85) {
  if (alpha <= 0) return;
  g.save();
  g.globalAlpha *= sat(alpha);
  g.translate(x, y);
  g.rotate(angle);
  g.beginPath();
  g.ellipse(0, 0, rx, ry, 0, -span, span);
  g.strokeStyle = color;
  g.lineWidth = width;
  g.lineCap = "round";
  g.stroke();
  g.restore();
}

export function diamond(g, x, y, r, color, alpha = 1, rot = 0, fill = false) {
  if (alpha <= 0 || r <= 0) return;
  g.save();
  g.globalAlpha *= sat(alpha);
  g.translate(x, y);
  g.rotate(rot);
  g.beginPath();
  g.moveTo(0, -r);
  g.lineTo(r * 0.56, 0);
  g.lineTo(0, r);
  g.lineTo(-r * 0.56, 0);
  g.closePath();
  if (fill) {
    g.fillStyle = color;
    g.fill();
  } else {
    g.strokeStyle = color;
    g.lineWidth = max(0.6, r * 0.16);
    g.stroke();
  }
  g.restore();
}

export function heart(g, x, y, r, color, alpha = 1, rot = 0) {
  if (alpha <= 0 || r <= 0) return;
  g.save();
  g.globalAlpha *= sat(alpha);
  g.translate(x, y);
  g.rotate(rot);
  g.scale(r, r);
  g.beginPath();
  g.moveTo(0, 0.72);
  g.bezierCurveTo(-1.05, 0.08, -1.05, -0.82, 0, -0.32);
  g.bezierCurveTo(1.05, -0.82, 1.05, 0.08, 0, 0.72);
  g.closePath();
  g.fillStyle = color;
  g.fill();
  g.restore();
}

export function coin(g, x, y, r, spin, alpha = 1, fill = "#ffd94a", rim = "#fff5b8") {
  if (alpha <= 0 || r <= 0) return;
  const sx = max(0.18, abs(cos(spin)));
  g.save();
  g.globalAlpha *= sat(alpha);
  g.translate(x, y);
  g.scale(sx, 1);
  g.beginPath();
  g.arc(0, 0, r, 0, TAU);
  g.fillStyle = fill;
  g.fill();
  g.lineWidth = max(0.6, r * 0.18);
  g.strokeStyle = rim;
  g.stroke();
  g.restore();
}

export function orb(g, x, y, r, color, alpha = 1) {
  if (alpha <= 0 || r <= 0) return;
  g.save();
  g.globalAlpha *= sat(alpha);
  const grad = g.createRadialGradient(x - r * 0.3, y - r * 0.32, 0, x, y, r);
  grad.addColorStop(0, "#ffffff");
  grad.addColorStop(0.35, color);
  grad.addColorStop(1, color.slice(0, 7) + "00");
  g.fillStyle = grad;
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  g.fill();
  g.restore();
}

export function droplet(g, x, y, r, color, alpha = 1, rot = 0) {
  if (alpha <= 0 || r <= 0) return;
  g.save();
  g.globalAlpha *= sat(alpha);
  g.translate(x, y);
  g.rotate(rot);
  g.beginPath();
  g.moveTo(0, -r * 1.35);
  g.quadraticCurveTo(r * 0.88, 0, 0, r * 0.95);
  g.quadraticCurveTo(-r * 0.88, 0, 0, -r * 1.35);
  g.closePath();
  g.fillStyle = color;
  g.fill();
  g.restore();
}

export function note(g, x, y, r, color, alpha = 1, rot = 0) {
  if (alpha <= 0 || r <= 0) return;
  g.save();
  g.globalAlpha *= sat(alpha);
  g.translate(x, y);
  g.rotate(rot);
  g.fillStyle = color;
  g.strokeStyle = color;
  g.lineWidth = max(0.9, r * 0.22);
  g.beginPath();
  g.ellipse(0, 0, r * 0.65, r * 0.45, -0.35, 0, TAU);
  g.fill();
  g.beginPath();
  g.moveTo(r * 0.52, -r * 0.1);
  g.lineTo(r * 0.52, -r * 2.1);
  g.lineTo(r * 1.38, -r * 1.72);
  g.stroke();
  g.restore();
}

export function leaf(g, x, y, r, color, alpha = 1, rot = 0) {
  if (alpha <= 0 || r <= 0) return;
  g.save();
  g.globalAlpha *= sat(alpha);
  g.translate(x, y);
  g.rotate(rot);
  g.beginPath();
  g.moveTo(0, -r);
  g.quadraticCurveTo(r * 0.65, 0, 0, r);
  g.quadraticCurveTo(-r * 0.65, 0, 0, -r);
  g.closePath();
  g.fillStyle = color;
  g.fill();
  g.restore();
}

export function slip(g, x, y, w, h, rot, fill, stroke, alpha = 1) {
  if (alpha <= 0) return;
  g.save();
  g.globalAlpha *= sat(alpha);
  g.translate(x, y);
  g.rotate(rot);
  g.fillStyle = fill;
  g.strokeStyle = stroke;
  g.lineWidth = 0.85;
  g.fillRect(-w * 0.5, -h * 0.5, w, h);
  g.strokeRect(-w * 0.5, -h * 0.5, w, h);
  g.restore();
}

export function bolt(g, x0, y0, x1, y1, color, alpha = 1, seed = 1, width = 1.6) {
  if (alpha <= 0) return;
  const pts = [[x0, y0]];
  const steps = 5;
  for (let i = 1; i < steps; i++) {
    const f = i / steps;
    const jitter = (rnd(seed + i * 17) - 0.5) * 18;
    pts.push([x0 + (x1 - x0) * f + jitter, y0 + (y1 - y0) * f + jitter * 0.35]);
  }
  pts.push([x1, y1]);
  drawLine(g, pts, color, width, alpha);
  drawLine(g, pts, "#ffffff", max(0.6, width * 0.45), alpha * 0.85);
}

export function rays(g, cx, cy, count, r0, r1, rot, color, alpha = 0.16, spread = 0.08) {
  if (alpha <= 0) return;
  g.save();
  g.globalAlpha *= sat(alpha);
  g.translate(cx, cy);
  g.rotate(rot);
  g.fillStyle = color;
  for (let i = 0; i < count; i++) {
    const a = (i * TAU) / count;
    g.beginPath();
    g.moveTo(cos(a - spread * 0.4) * r0, sin(a - spread * 0.4) * r0);
    g.lineTo(cos(a - spread) * r1, sin(a - spread) * r1);
    g.lineTo(cos(a + spread) * r1, sin(a + spread) * r1);
    g.lineTo(cos(a + spread * 0.4) * r0, sin(a + spread * 0.4) * r0);
    g.closePath();
    g.fill();
  }
  g.restore();
}

export function scanBar(g, y, h, color, alpha = 0.42) {
  if (alpha <= 0) return;
  g.save();
  g.globalAlpha *= sat(alpha);
  const grad = g.createLinearGradient(0, y - h, 0, y + h);
  grad.addColorStop(0, color.slice(0, 7) + "00");
  grad.addColorStop(0.5, color);
  grad.addColorStop(1, color.slice(0, 7) + "00");
  g.fillStyle = grad;
  g.fillRect(0, y - h, 250, h * 2);
  seg(g, 0, y, 250, y, "#ffffff", 1.1, 0.72);
  g.restore();
}

export function burstRings(g, s, color, rx = 68, ry = 54, dur = 1.5) {
  const age = ageOf(s);
  if (age == null || age >= dur) return;
  const p = clamp(age / dur, 0, 1);
  const q = 1 - (1 - p) ** 1.5;
  const { x, y } = tapPoint(s);
  const a = sin(PI * p);
  ring(g, x, y, rx * (0.18 + q), ry * (0.18 + q), color, 1.5, a * 0.85, age * 1.4);
  ring(g, x, y, rx * (0.08 + q * 0.72), ry * (0.08 + q * 0.72), "#ffffff", 0.9, a * 0.65, -age);
  glow(g, x, y, 24 + 34 * q, color, a * 0.22);
}

export function burstRadial(g, s, color, count = 10, spread = 82, dur = 1.4, drawItem) {
  const age = ageOf(s);
  if (age == null || age >= dur) return;
  const p = clamp(age / dur, 0, 1);
  const { x, y } = tapPoint(s);
  const env = sin(PI * p);
  for (let i = 0; i < count; i++) {
    const a = (i * TAU) / count + rnd(i + 7) * 0.45;
    const d = spread * (0.14 + 0.86 * p) * (0.72 + 0.45 * rnd(i + 31));
    const px = x + cos(a) * d;
    const py = y + sin(a) * d * 0.88;
    if (drawItem) {
      drawItem(g, px, py, p, env, i, a);
    } else {
      diamond(g, px, py, 1.8 + 2.6 * env, color, env * 0.88, a + p * 2.2, i % 2 === 0);
    }
  }
}

export function steamPuff(g, x, y, r, color, alpha = 0.25) {
  if (alpha <= 0 || r <= 0) return;
  glow(g, x, y, r, color, alpha);
}
