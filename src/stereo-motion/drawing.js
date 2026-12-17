// Drawing helpers shared by the illustration scenes. Coordinates follow the original 250 × 360 plates.
const { sin, cos, PI, min, max } = Math;
const sat = (z) => min(1, max(0, z)),
  fract = (z) => z - Math.floor(z),
  rnd = (i) => fract(sin(i * 42.21 + 5.65) * 19802.646);
const star = new Path2D("M0 -1 Q.08 -.12 .74 0 Q.08 .08 0 1 Q-.08 .11 -.74 0 Q-.08 -.1 0 -1Z");
const draw = (g, im) => g.drawImage(im, 0, 0, 250, 360);
function around(g, x, y, a, fx, fy = fx) {
  g.translate(x, y);
  g.rotate(a);
  g.scale(fx, fy);
  g.translate(-x, -y);
}
function glow(g, x, y, r, c, alpha = 1) {
  if (alpha <= 0.004 || r <= 0.5) return;
  const grad = g.createRadialGradient(x, y, 0, x, y, r);
  grad.addColorStop(0, c);
  grad.addColorStop(1, c.slice(0, 7) + "00");
  g.save();
  g.globalAlpha *= alpha;
  g.fillStyle = grad;
  g.fillRect(x - r, y - r, 2 * r, 2 * r);
  g.restore();
}
function glint(g, x, y, r, a = 1, col = "#fffce1", rotation = 0) {
  if (a <= 0 || r <= 0) return;
  g.save();
  g.globalAlpha *= a;
  g.translate(x, y);
  g.rotate(rotation);
  g.scale(r, r);
  g.fillStyle = col;
  g.fill(star);
  g.restore();
}
function light(g, x, y, r, tint = "#ffe788", alpha = 1) {
  glow(g, x, y, r * 2.5, tint, alpha * 0.7);
  glint(g, x, y, r, alpha, "#fffef1");
}
function line(g, points, c, w = 0.65, a = 1) {
  g.save();
  g.globalAlpha *= a;
  g.strokeStyle = c;
  g.lineWidth = w;
  g.lineCap = "round";
  g.beginPath();
  for (const p of points) g.lineTo(...p);
  g.stroke();
  g.restore();
}
function sparks(g, t, n, palette, lo = 0, hi = 360) {
  for (let i = 0; i < n; i++) {
    const x = rnd(i + 2) * 250,
      y = lo + rnd(i + 94) * (hi - lo),
      s = rnd(i + 120);
    const pulse = 0.5 + 0.5 * sin(t * (1.25 + s * 2.3) + i * 7.4);
    const r = (0.35 + 3.2 * s ** 4) * (0.72 + pulse * 0.58);
    glint(g, x, y, r, 0.28 + 0.72 * pulse, palette[i % palette.length]);
  }
}
function bubble(g, im, x, y, r, a) {
  g.save();
  g.globalAlpha = sat(a);
  g.drawImage(im.bubble, x - r * 1.1, y - r * 1.1, r * 2.2, r * 2.2);
  g.restore();
}
function ripple(g, x, y, p, r, rot = 0) {
  if (p <= 0 || p >= 1) return;
  g.save();
  g.translate(x, y);
  g.rotate(rot);
  const R = r * (1 - (1 - p) ** 1.6);
  for (let i = 0; i < 3; i++) {
    g.beginPath();
    g.ellipse(0, 0, max(1, R - i * 5), max(1, R * 0.36 - i * 1.8), 0, i * 2.2 + p * 2, i * 2.2 + p * 2 + 4.5);
    g.lineWidth = i === 0 ? 1.12 : 0.55;
    g.strokeStyle = i === 0 ? "#e4ffff" : "#8efdfa";
    g.globalAlpha = sin(PI * p) ** 0.7 * (i === 0 ? 0.86 : 0.65);
    g.stroke();
  }
  g.restore();
}

export { sat, fract, rnd, draw, around, glow, glint, light, line, sparks, bubble, ripple };
