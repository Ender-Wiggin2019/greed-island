import { around, draw, glint, glow, line as drawLine, rnd } from "./drawing.js";

const { sin, cos, PI, min, max } = Math;
const TAU = PI * 2;
const NO_BURST = 99;

const finite = (value, fallback = 0) => (Number.isFinite(value) ? value : fallback);
const clamp = (value, lo, hi) => max(lo, min(hi, value));
const ageOf = (s) => {
  const age = finite(s?.burst, NO_BURST);
  return age >= 0 && age < NO_BURST ? age : null;
};
const burst = (s, duration = 1.8) => {
  const age = ageOf(s);
  if (age == null || age >= duration) return 0;
  const p = clamp(age / duration, 0, 1);
  return (1 - p) * (0.3 + 0.7 * sin(PI * clamp(age / 0.32, 0, 1)));
};
const tapPoint = (s) => ({
  x: clamp(finite(s?.u, 125), 0, 250),
  y: clamp(finite(s?.v, 180), 0, 360),
});
const hoverX = (s, amount = 1) => (s?.over ? finite(s.x) * amount : 0);
const hoverY = (s, amount = 1) => (s?.over ? finite(s.y) * amount : 0);

function line(ctx, x1, y1, x2, y2, color, width = 1, alpha = 1) {
  drawLine(
    ctx,
    [
      [x1, y1],
      [x2, y2],
    ],
    color,
    width,
    alpha,
  );
}

function ellipse(ctx, x, y, rx, ry, color, width = 1, alpha = 1, start = 0, end = TAU) {
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, start, end);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
  ctx.restore();
}

function diamond(ctx, x, y, r, color, alpha = 1, rotation = 0) {
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(x, y);
  ctx.rotate(rotation);
  ctx.beginPath();
  ctx.moveTo(0, -r);
  ctx.lineTo(r * 0.54, 0);
  ctx.lineTo(0, r);
  ctx.lineTo(-r * 0.54, 0);
  ctx.closePath();
  ctx.strokeStyle = color;
  ctx.lineWidth = max(0.55, r * 0.16);
  ctx.stroke();
  ctx.restore();
}

function runeRing(ctx, x, y, rx, ry, rotation, color, alpha = 1, marks = 8) {
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(x, y);
  ctx.rotate(rotation);
  ellipse(ctx, 0, 0, rx, ry, color, 0.85, 1);
  for (let i = 0; i < marks; i += 1) {
    const a = (i * TAU) / marks;
    const x0 = cos(a) * (rx - 2);
    const y0 = sin(a) * (ry - 2);
    const x1 = cos(a) * (rx + (i % 2 ? 2.5 : 5));
    const y1 = sin(a) * (ry + (i % 2 ? 2.5 : 5));
    line(ctx, x0, y0, x1, y1, color, i % 3 === 0 ? 1.25 : 0.6, i % 3 === 0 ? 0.95 : 0.62);
  }
  ctx.restore();
}

function burstRing(ctx, s, color, rx, ry, duration = 1.8) {
  const age = ageOf(s);
  if (age == null || age >= duration) return;
  const p = clamp(age / duration, 0, 1);
  const q = 1 - (1 - p) ** 1.4;
  const { x, y } = tapPoint(s);
  runeRing(ctx, x, y, rx * (0.32 + q), ry * (0.32 + q), age * 2.8, color, sin(PI * p) * 0.85, 10);
  glow(ctx, x, y, 22 + 32 * q, color, sin(PI * p) * 0.16);
}

function tapShards(ctx, s, color, count = 8, spread = 70, duration = 1.5) {
  const age = ageOf(s);
  if (age == null || age >= duration) return;
  const p = clamp(age / duration, 0, 1);
  const { x, y } = tapPoint(s);
  for (let i = 0; i < count; i += 1) {
    const a = (i * TAU) / count + i * 0.73;
    const travel = spread * (0.15 + p * 0.85) * (0.72 + rnd(i + 61) * 0.42);
    const px = x + cos(a) * travel;
    const py = y + sin(a) * travel * 0.82;
    const r = 1.25 + 2.2 * sin(PI * p) * (0.7 + rnd(i + 19) * 0.4);
    diamond(ctx, px, py, r, color, sin(PI * p) * 0.8, a + p * 2.4);
  }
}

function sweep(ctx, x, y, rx, ry, angle, color, alpha = 1, width = 1.4) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.ellipse(0, 0, rx, ry, 0, -0.82, 0.82);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.globalAlpha *= alpha;
  ctx.stroke();
  ctx.restore();
}

function bead(ctx, x, y, r, color, alpha = 1) {
  ctx.save();
  ctx.globalAlpha *= alpha;
  const gradient = ctx.createRadialGradient(x - r * 0.35, y - r * 0.42, 0, x, y, r);
  gradient.addColorStop(0, "#fffde1");
  gradient.addColorStop(0.22, color);
  gradient.addColorStop(1, color.slice(0, 7) + "00");
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
  ctx.restore();
}

function ticket(ctx, x, y, scale, rotation, alpha = 1) {
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(x, y);
  ctx.rotate(rotation);
  ctx.scale(scale, scale);
  ctx.beginPath();
  ctx.moveTo(-25, -9);
  ctx.lineTo(24, -9);
  ctx.lineTo(24, 9);
  ctx.lineTo(-25, 9);
  ctx.closePath();
  ctx.fillStyle = "#ffc96d";
  ctx.strokeStyle = "#7b3150";
  ctx.lineWidth = 1;
  ctx.fill();
  ctx.stroke();
  line(ctx, -17, -6, -17, 6, "#fff2b3", 0.8, 0.82);
  line(ctx, 6, -6, 6, 6, "#e05f54", 0.7, 0.82);
  diamond(ctx, -7, 0, 4.3, "#ce3f52", 0.9, PI / 4);
  ctx.restore();
}

function ward(ctx, cx, cy, rx, ry, t, color, alpha = 1) {
  runeRing(ctx, cx, cy, rx, ry, t * 0.26, color, alpha, 12);
  sweep(ctx, cx, cy, rx * 0.92, ry * 0.56, -t * 0.56, color, alpha * 0.82, 1.1);
  sweep(ctx, cx, cy, rx * 0.7, ry * 0.42, t * 0.82, color, alpha * 0.55, 0.7);
}

function paintArmor(im, s, plane) {
  const { t } = s;
  plane("far", (g) => {
    draw(g, im.far);
    const cx = 140 + hoverX(s, 1.5);
    const cy = 145 + hoverY(s, 0.8);
    glow(g, cx, cy, 73, "#ffb044", 0.1 + 0.045 * (0.5 + 0.5 * sin(t * 1.38)));
    ward(g, cx, cy, 80, 53, t, "#ffe59b", 0.28);
    for (let i = 0; i < 5; i += 1) {
      const a = t * (0.22 + i * 0.025) + i * 1.24;
      diamond(g, cx + cos(a) * (68 + i * 5), cy + sin(a) * (41 + i * 3), 1.7 + (i % 2), "#fff3b5", 0.42, a);
    }
    burstRing(g, s, "#ffdc72", 68, 49, 1.72);
    tapShards(g, s, "#ffbd55", 7, 74, 1.38);
  });
  plane("mid", (g) => {
    const breathe = 1.4 * sin(t * 1.42) + burst(s, 1.08) * 5;
    g.save();
    around(g, 139, 340, 0.003 * sin(t * 2), 1.01, 1.012 - breathe / 270);
    draw(g, im.mid);
    g.restore();
    const crest = 139 + 0.7 * sin(t * 1.77);
    glow(g, crest, 111, 19, "#ffd267", 0.11 + 0.07 * (0.5 + 0.5 * sin(t * 2.1)));
    diamond(g, crest, 111, 5.6 + 1.2 * sin(t * 2.1), "#fff3a9", 0.68, t * 0.6);
    line(g, 119, 126, 139 + 3 * sin(t), 117, "#ffdb83", 1.05, 0.43);
    line(g, 154, 117, 167, 130, "#ffdb83", 0.9, 0.31);
    const e = burst(s, 1.58);
    if (e) {
      const { x, y } = tapPoint(s);
      glow(g, x, y, 27, "#ffe28c", e * 0.23);
      runeRing(g, x, y, 13 + 9 * e, 9 + 7 * e, -t * 1.7, "#fff1a2", e * 0.72, 6);
    }
  });
  plane("near", (g) => {
    g.save();
    around(g, 139, 113, 0.018 * sin(t * 1.2), 1.04 + 0.25 * burst(s, 1.5));
    draw(g, im.near);
    g.restore();
    const rocks = [
      [15, 319, 0.8],
      [45, 255, 0.58],
      [243, 303, 0.72],
      [213, 238, 0.52],
      [205, 63, 0.43],
    ];
    rocks.forEach(([x, y, r], i) => {
      const q = 0.5 + 0.5 * sin(t * (1.2 + i * 0.11) + i * 1.9);
      line(g, x - 5 * r, y - 5 * r, x + 4 * r, y - 9 * r, "#ffdb75", 0.75 + q * 0.35, 0.25 + q * 0.32);
      glint(g, x + 2 * sin(t * 1.4 + i), y - 6 * r, 1 + 1.4 * q, 0.25 + 0.33 * q, "#fff3b7", t + i);
    });
    burstRing(g, s, "#ffcf70", 42, 31, 1.58);
    tapShards(g, s, "#ffe49d", 9, 89, 1.45);
  });
}

function paintShield(im, s, plane) {
  const { t } = s;
  const cx = 125 + hoverX(s, 1.2);
  const cy = 163 + hoverY(s, 0.8);
  plane("far", (g) => {
    draw(g, im.far);
    glow(g, cx, cy, 86, "#64efff", 0.08 + 0.05 * (0.5 + 0.5 * sin(t * 1.5)));
    ward(g, cx, cy, 94, 94, -t * 0.9, "#ccffff", 0.34);
    for (let i = 0; i < 4; i += 1) {
      const a = t * 0.38 + i * PI * 0.5;
      diamond(g, cx + cos(a) * 82, cy + sin(a) * 82, 2.5, "#e7ffff", 0.55, a);
    }
    burstRing(g, s, "#a8ffff", 67, 67, 1.72);
    tapShards(g, s, "#c9ffff", 8, 78, 1.4);
  });
  plane("mid", (g) => {
    g.save();
    g.translate(1.1 * hoverX(s), 2.1 * sin(t * 1.7));
    around(g, 111, 165, 0.043 * sin(t * 1.6) + 0.16 * burst(s, 1.3), 1 + 0.071 * burst(s, 1.4));
    draw(g, im.mid);
    g.restore();
    const pulse = 0.5 + 0.5 * sin(t * 2.05);
    glow(g, 125, 171, 21, "#7fefff", 0.1 + pulse * 0.1);
    ellipse(g, 125, 171, 17 + pulse * 2, 13 + pulse, "#d7ffff", 0.8, 0.45);
    sweep(g, 125, 171, 25, 18, t * 0.9, "#f2ffff", 0.54, 1.1);
    diamond(g, 125, 171, 5.6 + pulse, "#f5ffff", 0.78, -t * 0.52);
    const e = burst(s, 1.56);
    if (e) {
      const { x, y } = tapPoint(s);
      runeRing(g, x, y, 11 + 16 * e, 8 + 12 * e, t * 2.7, "#b9ffff", e * 0.7, 8);
      line(g, x - 10 * e, y, x + 10 * e, y, "#efffff", 0.9, e * 0.64);
    }
  });
  plane("near", (g) => {
    g.save();
    around(g, 125, 171, 0.009 * sin(t * 1.6), 1.026 + 0.025 * sin(2 * t) + 0.67 * burst(s, 1.4));
    draw(g, im.near);
    g.restore();
    const droplets = [
      [11, 153, 2.5],
      [211, 65, 2],
      [173, 288, 3.3],
      [58, 237, 2.1],
    ];
    droplets.forEach(([x, y, r], i) => {
      const q = 0.55 + 0.45 * sin(t * (1.6 + i * 0.12) + i);
      bead(g, x + 2 * sin(t * 0.7 + i), y - 3 * cos(t * 0.9 + i), r * q, "#83efff", 0.38 + q * 0.28);
    });
    burstRing(g, s, "#ecffff", 44, 32, 1.5);
    tapShards(g, s, "#98f9ff", 10, 95, 1.35);
  });
}

function paintSwap(im, s, plane) {
  const { t } = s;
  plane("far", (g) => {
    draw(g, im.far);
    const sunX = 125 + hoverX(s, 1.1);
    const sunY = 145 + hoverY(s, 0.55);
    glow(g, sunX, sunY, 56, "#fff3a7", 0.12 + 0.05 * (0.5 + 0.5 * sin(t * 1.8)));
    runeRing(g, sunX, sunY, 39, 39, t * 0.18, "#fff8bf", 0.27, 8);
    for (let i = 0; i < 4; i += 1) {
      const a = t * 0.21 + i * PI * 0.5;
      line(
        g,
        sunX + cos(a) * 43,
        sunY + sin(a) * 43,
        sunX + cos(a) * 53,
        sunY + sin(a) * 53,
        "#fff1ad",
        1,
        0.36,
      );
    }
    burstRing(g, s, "#fff0b1", 58, 41, 1.7);
    tapShards(g, s, "#ffcf76", 8, 85, 1.35);
  });
  plane("mid", (g) => {
    const sway = 0.7 * sin(t * 1.18);
    g.save();
    g.translate(0.35 * hoverX(s), sway);
    draw(g, im.mid);
    g.restore();
    const handPulse = 0.5 + 0.5 * sin(t * 2.4);
    glow(g, 77, 187, 13, "#80ffd9", 0.08 + 0.07 * handPulse);
    glow(g, 173, 187, 13, "#80ffd9", 0.08 + 0.07 * (1 - handPulse));
    diamond(g, 77, 187, 3.2 + handPulse, "#fff0a4", 0.55, t);
    diamond(g, 173, 187, 3.2 + 1 - handPulse, "#fff0a4", 0.55, -t);
    const e = burst(s, 1.55);
    if (e) {
      const { x, y } = tapPoint(s);
      runeRing(g, x, y, 12 + 15 * e, 8 + 10 * e, -t * 2.3, "#baffdf", e * 0.72, 6);
    }
  });
  plane("near", (g) => {
    around(g, 125, 184, 0.025 * sin(t * 1.4), 1.04);
    draw(g, im.near);
    const age = ageOf(s);
    if (age === null || age >= 1.82) return;
    const u = age / 1.82,
      arc = sin(PI * u);
    const x = 34 + 182 * (0.5 - 0.5 * cos(PI * u));
    const y = 273 - 107 * arc;
    ticket(g, x, y - 15 * arc, 1 + 0.21 * arc, -0.52 + 1.2 * u, arc ** 0.42);
    ticket(g, 250 - x, y + 15 * arc, 0.94 + 0.19 * arc, 0.48 - 1.2 * u, arc ** 0.42);
    diamond(g, 125, 166, 12 * arc, "#fff1ae", arc ** 5, t * 1.6);
  });
}

const lampSurround = new Path2D("M0 0H250V360H0Z M1 0H73V157H1Z M180 0H250V157H180Z");
function paintBandit(im, s, plane) {
  const { t } = s;
  const lamps = [
    [41, 68, 1, 73],
    [209, 102, 180, 222],
    [236, 139, 222, 250],
  ];
  const touch = tapPoint(s);
  const distance = (lamp) => (lamp[0] - touch.x) ** 2 + (lamp[1] - touch.y) ** 2;
  const chosen = lamps.reduce((a, b) => (distance(a) < distance(b) ? a : b));
  plane("far", (g) => {
    draw(g, im.far);
    const moon = 184 + hoverX(s, 0.65);
    const moonY = 66 + hoverY(s, 0.4);
    glow(g, moon, moonY, 39, "#d9d8ff", 0.1 + 0.04 * (0.5 + 0.5 * sin(t * 1.35)));
    runeRing(g, moon, moonY, 34, 34, -t * 0.12, "#e5e2ff", 0.18, 6);
    sweep(g, 128, 242, 107, 32, sin(t * 0.31) * 0.13, "#a5c6ff", 0.2, 1.3);
    burstRing(g, s, "#d6c5ff", 54, 44, 1.7);
    tapShards(g, s, "#cbbcff", 7, 78, 1.42);
  });
  plane("mid", (g) => {
    g.save();
    g.translate(0.35 * hoverX(s), 0.45 * hoverY(s));
    draw(g, im.mid);
    g.restore();
    const eye = 123 + 1.4 * sin(t * 1.4);
    glow(g, eye, 128, 11, "#c79aff", 0.08 + 0.08 * (0.5 + 0.5 * sin(t * 2.1)));
    ellipse(g, eye, 128, 5.6, 2.1, "#e4d6ff", 0.7, 0.5, PI * 0.1, PI * 0.9);
    line(g, eye - 2, 127.5, eye + 2.6, 127.5, "#ffffff", 0.75, 0.55);
    const e = burst(s, 1.7);
    if (e) {
      const { x, y } = tapPoint(s);
      runeRing(g, x, y, 10 + 15 * e, 7 + 11 * e, t * 2.1, "#e4cbff", e * 0.7, 7);
    }
  });
  plane("near", (g) => {
    // Separate the three original pendants at the chain anchors.
    g.save();
    g.clip(lampSurround, "evenodd");
    draw(g, im.near);
    g.restore();
    lamps.forEach((lamp, i) => {
      const [x, y, left, right] = lamp;
      const age = ageOf(s);
      const shake = age !== null && age < 2.5 ? sin(age * 8) * Math.exp(-1.6 * age) : 0;
      const a = 0.039 * sin(t * 2.2 + i * 2.1) + (chosen === lamp ? 0.33 : 0.074) * shake;
      g.save();
      around(g, x, 0, a, 1);
      g.beginPath();
      g.rect(left, 0, right - left, 157);
      g.clip();
      draw(g, im.near);
      glow(g, x, y, 23, "#97ccff", 0.18 + 0.1 * sin(t * 2.7 + i) + 0.6 * Math.abs(shake));
      glint(g, x, y, 4 + 7 * Math.abs(shake), 0.81, "#e5faff", a);
      g.restore();
      if (lamp === chosen) {
        const e = burst(s, 1.72);
        if (e) line(g, touch.x, touch.y, x - y * sin(a), y * cos(a), "#bca8ff", 1.2, e * 0.72);
      }
    });
    tapShards(g, s, "#f0dcff", 8, 83, 1.4);
  });
}

function paintFortress(im, s, plane) {
  const { t } = s;
  const cx = 125 + hoverX(s, 0.8);
  const cy = 178 + hoverY(s, 0.55);
  const thornTips = [
    [14, 144],
    [52, 100],
    [145, 106],
    [212, 129],
    [208, 212],
    [166, 261],
    [93, 267],
    [44, 234],
    [19, 194],
  ];
  plane("far", (g) => {
    draw(g, im.far);
    glow(g, cx, cy, 94, "#c8ff65", 0.08 + 0.06 * (0.5 + 0.5 * sin(t * 1.16)));
    runeRing(g, cx, cy, 89, 89, -t * 0.22, "#f0ffac", 0.32, 14);
    sweep(g, cx, cy, 93, 25, t * 0.38, "#faffc8", 0.36, 1.2);
    sweep(g, cx, cy, 71, 18, -t * 0.62, "#d4ff88", 0.27, 0.8);
    for (let i = 0; i < 6; i += 1) {
      const a = t * 0.32 + (i * TAU) / 6;
      diamond(g, cx + cos(a) * 82, cy + sin(a) * 82, 2.1, "#fff8b5", 0.5, a);
    }
    burstRing(g, s, "#e4ff8b", 67, 61, 1.72);
    tapShards(g, s, "#f3ffb2", 9, 92, 1.45);
  });
  plane("mid", (g) => {
    g.save();
    g.translate(0.35 * hoverX(s), 3.1 * sin(t * 1.85) - 7 * burst(s, 1.72));
    draw(g, im.mid);
    g.restore();
    const pulse = 0.5 + 0.5 * sin(t * 1.9);
    glow(g, 125, 207, 24, "#e2ff8b", 0.1 + pulse * 0.08);
    runeRing(g, 125, 207, 29 + pulse * 3, 13 + pulse * 1.8, t * 0.25, "#f4ffbc", 0.35, 8);
    line(g, 111, 205, 139, 205, "#fff9c1", 0.8, 0.38 + pulse * 0.22);
    diamond(g, 125, 207, 4.3 + pulse * 1.2, "#fffed8", 0.62, -t * 0.45);
    const e = burst(s, 1.68);
    if (e) {
      const { x, y } = tapPoint(s);
      runeRing(g, x, y, 12 + 17 * e, 9 + 12 * e, -t * 2.5, "#dfff8e", e * 0.72, 8);
      glow(g, x, y, 26, "#b9ff54", e * 0.19);
    }
  });
  plane("near", (g) => {
    around(g, 125, 178, 0.028 * sin(t * 1.2), 1.035 + 0.21 * burst(s, 1.72));
    draw(g, im.near);
    thornTips.forEach(([x, y], i) => {
      const pulse = 0.5 + 0.5 * sin(t * 1.65 + i * 0.91);
      glint(
        g,
        x + 1.2 * sin(t * 0.6 + i),
        y + 1.1 * cos(t * 0.8 + i),
        1.3 + pulse * 1.7,
        0.18 + pulse * 0.42,
        "#fff2a0",
        t + i,
      );
      line(g, x, y, x + cos(i * 0.8) * 4, y + sin(i * 0.8) * 4, "#ffba47", 0.7, 0.2 + pulse * 0.25);
    });
    burstRing(g, s, "#f7ffb0", 44, 32, 1.62);
    tapShards(g, s, "#ffcc55", 11, 96, 1.42);
  });
}

function paintTruthSword(im, s, plane) {
  const { t } = s;
  const cx = 125 + hoverX(s, 0.7);
  const sealY = 276 + hoverY(s, 0.45);
  const shardGlints = [
    [22, 160],
    [18, 212],
    [40, 246],
    [66, 318],
    [194, 296],
    [206, 268],
    [236, 152],
  ];
  const runeNodes = [
    [138, 156],
    [126, 182],
    [114, 208],
    [102, 234],
    [88, 262],
  ];

  plane("far", (g) => {
    draw(g, im.far);
    const pulse = 0.5 + 0.5 * sin(t * 1.45);
    glow(g, cx, sealY, 82, "#56d8ff", 0.12 + pulse * 0.09);
    runeRing(g, cx, sealY, 86, 34, t * 0.24, "#9ef2ff", 0.36, 12);
    sweep(g, cx, sealY, 96, 38, -t * 0.42, "#ffe680", 0.28, 1.15);
    burstRing(g, s, "#78f0ff", 78, 34, 1.65);
  });

  plane("mid", (g) => {
    const e = burst(s, 1.45);
    const bob = 2.4 * sin(t * 1.75);
    const lungeX = -5.5 * e;
    const lungeY = 7.5 * e;
    g.save();
    g.translate(0.45 * hoverX(s) + lungeX, 0.45 * hoverY(s) + bob + lungeY);
    draw(g, im.mid);
    // Shimmering blue runes cascading down the silver blade
    runeNodes.forEach(([x, y], i) => {
      const wave = 0.5 + 0.5 * sin(t * 3.1 - i * 0.85);
      glow(g, x, y, 10 + wave * 6, "#5ec8ff", 0.14 + wave * 0.2 + e * 0.25);
      glint(g, x, y, 1.8 + wave * 2.1 + e * 2.5, 0.35 + wave * 0.45, "#e6faff", t + i);
    });
    // Pommel golden sheen
    glint(g, 184, 52, 2.2 + 1.4 * (0.5 + 0.5 * sin(t * 2.2)), 0.55, "#fff4ad", t * 0.7);
    // Tap: blazing cyan-white diagonal Truth Slash along the blade!
    if (e > 0.02) {
      const p = 1 - e;
      const sx0 = 166 - p * 40;
      const sy0 = 112 + p * 66;
      const sx1 = 64;
      const sy1 = 304;
      line(g, sx0, sy0, sx1, sy1, "#ffffff", 2.6 * e + 0.6, e * 0.92);
      line(g, sx0 - 3, sy0 + 2, sx1 - 3, sy1 + 2, "#5ce6ff", 5.2 * e, e * 0.45);
      glow(g, 76, 286, 36 + 24 * p, "#7ef4ff", e * 0.35);
    }
    g.restore();
  });

  plane("near", (g) => {
    const e = burst(s, 1.55);
    around(g, 125, 290, 0.02 * sin(t * 1.15), 1.02 + 0.1 * e);
    draw(g, im.near);
    shardGlints.forEach(([x, y], i) => {
      const pulse = 0.5 + 0.5 * sin(t * 2.0 + i * 1.13);
      glint(
        g,
        x + 1.1 * sin(t * 0.7 + i),
        y + 1.0 * cos(t * 0.8 + i),
        1.6 + pulse * 2.4 + e * 2.2,
        0.25 + pulse * 0.5,
        i % 2 === 0 ? "#fff3a6" : "#a8f7ff",
        t + i,
      );
    });
    tapShards(g, s, "#8ef4ff", 12, 102, 1.4);
  });
}

const relics = {
  "083": paintTruthSword,
  "085": paintArmor,
  "087": paintShield,
  "092": paintSwap,
  "094": paintBandit,
  1035: paintFortress,
};

export { relics };
