import { draw, fract, sat, glow } from "./drawing.js";

const { sin, cos, PI } = Math;
const TAU = 2 * PI;
const hash = (n) => fract(sin(n * 41.37 + 9.17) * 18317.19);

// Trace the gap between the painted flame, nose and teeth in the source
// plate. Clipping before drawing preserves the sky, even on a shared canvas.
const dragonAndHand = new Path2D("M88 0H250V360H0V105L89 105L90 95L97 94L97 88L88 87Z");
const eyelid = new Path2D("M115 76L135 82L136 89Q126 98 119 88Z");
const tapEnvelope = (b) => (b >= 0 && b < 2.2 ? sin(PI * (b / 2.2) ** 0.69) ** 0.82 : 0);

function blink(g, t, b) {
  const phase = (t + 1.5) % 4.9;
  const closure = Math.max(phase < 0.22 ? sin((PI * phase) / 0.22) : 0, b < 0.31 ? sin((PI * b) / 0.31) : 0);
  if (closure <= 0.01) return;
  g.save();
  g.clip(eyelid);
  const y = 77.6 + 12.4 * closure;
  g.fillStyle = "#ae1996";
  g.beginPath();
  g.moveTo(112, 72);
  g.lineTo(140, 72);
  g.lineTo(140, y + 4);
  g.quadraticCurveTo(126, y + 5.5, 112, y - 2);
  g.closePath();
  g.fill();
  g.fillStyle = "#ae1996";
  g.fillRect(114, 94 - 4 * closure, 25, 9);
  g.strokeStyle = "#391441";
  g.lineWidth = 1.65;
  g.beginPath();
  g.moveTo(115.6, y);
  g.quadraticCurveTo(126, y + 4.4, 135, y + 3.2 - 1.4 * closure);
  g.stroke();
  g.restore();
}

function spark(g, x, y, radius, angle, fill, alpha = 1) {
  if (radius <= 0 || alpha <= 0) return;
  g.save();
  g.globalAlpha *= alpha;
  g.translate(x, y);
  g.rotate(angle);
  g.beginPath();
  g.moveTo(0, -radius * 1.65);
  g.lineTo(radius * 0.44, -radius * 0.3);
  g.lineTo(radius * 1.25, 0);
  g.lineTo(radius * 0.38, radius * 0.32);
  g.lineTo(0, radius * 1.65);
  g.lineTo(-radius * 0.4, radius * 0.32);
  g.lineTo(-radius * 1.25, 0);
  g.lineTo(-radius * 0.44, -radius * 0.3);
  g.closePath();
  g.fillStyle = fill;
  g.fill();
  g.restore();
}

// Source points are measured back from the mouth. The tips move more than
// the root, with a wave traveling out along each tongue of the flame.
const flame = [
  [0, 0],
  [16, -6],
  [26, -23],
  [39, -30],
  [48, -29],
  [42, -17],
  [52, -19],
  [64, -29],
  [77, -31],
  [68, -13],
  [80, -17],
  [69, -5],
  [83, -3],
  [69, 5],
  [58, 8],
  [48, 6],
  [37, 1],
  [43, 9],
  [30, 10],
  [21, 4],
  [14, 3],
];
const mantle = [
  [0, 0],
  [17, -5],
  [28, -18],
  [36, -20],
  [33, -12],
  [48, -14],
  [59, -20],
  [55, -9],
  [71, -7],
  [59, -2],
  [45, 0],
  [32, -1],
  [37, 5],
  [27, 6],
  [20, 2],
];
const core = [
  [0, 0],
  [16, -3],
  [24, -10],
  [32, -12],
  [28, -6],
  [40, -7],
  [49, -4],
  [39, -1],
  [30, -2],
  [24, 2],
  [14, 1],
];

function drawBreath(g, t, s, b) {
  const tap = tapEnvelope(b);
  const power = 0.78 + 0.61 * tap + 0.045 * sin(8.1 * t) + 0.025 * sin(13.8 * t);
  const radius = 0.87 + 0.64 * tap;
  g.save();
  g.translate(103, 91.5);
  g.rotate(0.045 + 0.038 * s.x + 0.027 * s.y + 0.027 * sin(t * 2.7) + tap * 0.13);
  g.lineJoin = "round";
  for (const [i, points] of [flame, mantle, core].entries()) {
    g.beginPath();
    for (const [d, h] of points) {
      const f = d / 78;
      const phase = 10.7 * t - 0.128 * d + 0.53 * i;
      const x = -d * power + f * (4.4 * sin(phase) + 2.6 * cos(phase * 1.24 + h * 0.13));
      const y =
        h * radius + f * (5.5 * sin(phase + 0.6) + 3 * cos(phase * 1.37)) + tap * 1.3 * sin(h * 0.75) * f;
      g.lineTo(x, y);
    }
    g.closePath();
    if (i === 0) {
      g.lineWidth = 2.2;
      g.strokeStyle = "#3a1846";
      g.stroke();
    }
    g.fillStyle = ["#ff6421", "#ffb620", "#fff18e"][i];
    g.fill();
  }
  g.restore();
  if (tap > 0) glow(g, 88, 90, 24, "#ffbd4d", 0.29 * tap);
}

const SPARKS = [
  [0.08, 0.03, 1.8, -0.4],
  [0.21, 0.22, 1.1, 0.8],
  [0.32, 0.51, 1.7, -0.2],
  [0.43, 0.77, 1.0, 0.5],
  [0.56, 0.12, 1.2, -0.7],
  [0.67, 0.38, 1.6, 0.25],
  [0.76, 0.65, 0.9, -0.3],
  [0.9, 0.28, 1.25, 0.65],
  [0.95, 0.86, 0.75, -0.4],
];

function drawSparks(g, t, burst) {
  const tap = tapEnvelope(burst);
  const count = tap > 0 ? SPARKS.length : 7;
  const width = 65 + tap * 84;
  for (let i = 0; i < count; i += 1) {
    const [u, phase, size, angle] = SPARKS[i];
    const speed = 0.32 + hash(i + 4) * 0.31;
    const rise = fract(t * speed + phase);
    const x = 92 - u * width - rise * (5 + tap * 9) + Math.sin(t * (1.2 + u) + i) * (1.4 + tap * 2);
    const y = 80 - u * 8 - rise * (22 + tap * 33) + Math.sin(t * 2.2 + i * 1.7) * 2.2;
    const alpha = Math.sin(PI * rise) * (0.58 + tap * 0.36);
    const colors = ["#fff5ad", "#ffd03c", "#ff7b2b", "#fffbd2"];
    spark(
      g,
      x,
      y,
      size * (0.72 + 0.4 * Math.sin(t * 3 + i)),
      angle + t * 0.45,
      colors[i % colors.length],
      alpha,
    );
  }
  if (tap > 0.2) {
    for (let i = 0; i < 7; i += 1) {
      const p = fract(t * (0.26 + hash(i + 50) * 0.16) + hash(i + 80));
      const x = 88 - p * (105 + tap * 74) + Math.sin(i * 3 + t * 2) * 4;
      const y = 80 - p * (18 + tap * 63) + Math.sin(i + t * 3) * 3;
      spark(
        g,
        x,
        y,
        0.6 + hash(i + 16) * 1.9,
        p * 4,
        i % 2 ? "#ff9d2f" : "#fff2a1",
        Math.sin(PI * p) * tap * 0.72,
      );
    }
  }
}

function drawFarEmbers(g, t, burst) {
  const tap = tapEnvelope(burst);
  if (!tap) return;
  // A few faint embers sit on the far plane, making the breath feel spatial
  // without putting a translucent wash over the stable mountain scene.
  for (let i = 0; i < 4; i += 1) {
    const p = fract(t * (0.11 + i * 0.027) + i * 0.24);
    spark(g, 91 - p * 70, 94 - p * 48, 0.5 + p * 1.3, p * TAU, "#ffb238", tap * Math.sin(PI * p) * 0.35);
  }
}

export function dragon(im, s, plane) {
  const { t, burst: b } = s;
  plane("far", (g) => {
    draw(g, im.far);
    drawFarEmbers(g, t, b);
  });
  plane("mid", (g) => {
    g.save();
    g.clip(dragonAndHand);
    draw(g, im.mid);
    g.restore();
    blink(g, t, b);
    drawBreath(g, t, s, b);
    drawSparks(g, t, b);
  });
  plane("near", (g) => {
    draw(g, im.near);
    for (let j = 0; j < 6; j++) {
      const u = fract(t * (0.126 + 0.04 * hash(j)) + j * 0.343);
      spark(
        g,
        16 + hash(j + 20) * 70 + 8 * sin(6 * u + j),
        268 - 110 * u,
        1.2 + hash(j) * 1.4,
        u * 3 + j,
        "#ff973a",
        0.8 * sin(PI * u),
      );
    }
  });
}
