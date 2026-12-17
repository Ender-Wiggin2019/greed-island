// Six small, hand-tuned scenes for the older S-card illustrations.  The
// source plates stay authoritative; every animation below is a local line,
// petal, wing, smoke curl, bell, or coin painted over its own depth plane.
import { around, draw, fract, glow, glint, light, line, rnd, sat } from "./drawing.js";

const { sin, cos, PI } = Math;
const TAU = PI * 2;

const finite = (n, fallback = 0) => (Number.isFinite(n) ? n : fallback);
const ease = (n) => {
  const x = sat(n);
  return x * x * (3 - 2 * x);
};
const tap = (s, duration = 2.2) => {
  const b = finite(s?.burst, 99);
  if (b < 0 || b >= duration) return 0;
  return sin(PI * sat(b / duration)) ** 0.64;
};

function arc(g, x, y, rx, ry, color, width = 1, alpha = 1, start = 0, end = TAU) {
  if (alpha <= 0) return;
  g.save();
  g.globalAlpha *= alpha;
  g.beginPath();
  g.ellipse(x, y, rx, ry, 0, start, end);
  g.strokeStyle = color;
  g.lineWidth = width;
  g.lineCap = "round";
  g.stroke();
  g.restore();
}

function polygon(g, points, fill, strokeColor = null, width = 1, alpha = 1) {
  if (alpha <= 0) return;
  g.save();
  g.globalAlpha *= alpha;
  g.beginPath();
  points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.closePath();
  g.fillStyle = fill;
  g.fill();
  if (strokeColor) {
    g.strokeStyle = strokeColor;
    g.lineWidth = width;
    g.lineJoin = "round";
    g.stroke();
  }
  g.restore();
}

function petal(g, x, y, r, angle, fill, edge = "#4a2354", alpha = 1) {
  g.save();
  g.globalAlpha *= alpha;
  g.translate(x, y);
  g.rotate(angle);
  g.beginPath();
  g.moveTo(0, -r);
  g.quadraticCurveTo(r * 0.8, -r * 0.52, r * 0.58, 0);
  g.quadraticCurveTo(r * 0.76, r * 0.62, 0, r);
  g.quadraticCurveTo(-r * 0.76, r * 0.62, -r * 0.58, 0);
  g.quadraticCurveTo(-r * 0.8, -r * 0.52, 0, -r);
  g.fillStyle = fill;
  g.fill();
  g.strokeStyle = edge;
  g.lineWidth = Math.max(0.45, r * 0.1);
  g.stroke();
  g.restore();
}

function flowerPulse(g, x, y, r, angle, phase, tapPower = 0) {
  const breathe = 1 + 0.08 * sin(phase);
  g.save();
  g.translate(x, y);
  g.rotate(angle + 0.04 * sin(phase * 0.7));
  g.scale(breathe + tapPower * 0.08, breathe + tapPower * 0.08);
  for (let i = 0; i < 6; i++)
    petal(g, 0, 0, r, (i * TAU) / 6, i % 2 ? "#ff8584" : "#f6a568", "#7d3155", 0.54 + tapPower * 0.18);
  g.beginPath();
  g.arc(0, 0, r * 0.25, 0, TAU);
  g.fillStyle = "#70244e";
  g.fill();
  g.restore();
}

function movingLeaf(g, x, y, length, angle, phase, color = "#5fdc93", alpha = 0.55) {
  const sway = 0.08 * sin(phase);
  g.save();
  g.translate(x, y);
  g.rotate(angle + sway);
  g.beginPath();
  g.moveTo(0, 0);
  g.quadraticCurveTo(length * 0.38, -length * 0.42, length, -length * 0.72);
  g.quadraticCurveTo(length * 0.63, 0.12 * length, 0, 0);
  g.fillStyle = color;
  g.globalAlpha *= alpha;
  g.fill();
  g.strokeStyle = "#173b47";
  g.lineWidth = 0.8;
  g.stroke();
  line(
    g,
    [
      [0, 0],
      [length * 0.72, -length * 0.48],
    ],
    "#d0ff9e",
    0.65,
    alpha * 0.72,
  );
  g.restore();
}

function paper(g, x, y, w, h, angle, alpha = 0.55) {
  g.save();
  g.translate(x, y);
  g.rotate(angle);
  polygon(
    g,
    [
      [-w, -h],
      [w, -h * 0.72],
      [w * 0.85, h],
      [-w * 0.92, h * 0.72],
    ],
    "#fff2d0",
    "#6f3453",
    0.75,
    alpha,
  );
  line(
    g,
    [
      [-w * 0.58, -h * 0.22],
      [w * 0.56, -0.4 * h],
    ],
    "#e48b63",
    0.52,
    alpha,
  );
  line(
    g,
    [
      [-w * 0.52, h * 0.2],
      [w * 0.45, h * 0.04],
    ],
    "#e48b63",
    0.48,
    alpha * 0.8,
  );
  polygon(
    g,
    [
      [w * 0.22, -h * 0.9],
      [w, -h * 0.72],
      [w * 0.76, -0.3 * h],
    ],
    "#ffd17c",
    null,
    0,
    alpha * 0.85,
  );
  g.restore();
}

function coin(g, x, y, r, angle, alpha = 1) {
  g.save();
  g.globalAlpha *= alpha;
  g.translate(x, y);
  g.rotate(angle);
  g.beginPath();
  g.ellipse(0, 0, r, r * 0.68, 0, 0, TAU);
  g.fillStyle = "#ffc43c";
  g.fill();
  g.strokeStyle = "#7e3d2e";
  g.lineWidth = Math.max(0.65, r * 0.16);
  g.stroke();
  g.beginPath();
  g.ellipse(-r * 0.1, -r * 0.04, r * 0.48, r * 0.25, -0.18, 0, TAU);
  g.strokeStyle = "#fff3a1";
  g.lineWidth = Math.max(0.4, r * 0.08);
  g.stroke();
  g.restore();
}

function scene017(im, s, plane) {
  const t = finite(s?.t);
  const b = tap(s, 2.4);
  plane("far", (g) => {
    draw(g, im.far);
    const a = t * 0.055;
    arc(g, 126, 84, 59, 59, "#b9ffe8", 0.8, 0.3, a, a + 4.8);
    arc(g, 126, 84, 70, 70, "#e5f2ad", 0.62, 0.22, -a * 1.3, -a * 1.3 + 3.9);
    arc(g, 126, 84, 45 + 2 * sin(t * 1.2), 45 + 2 * sin(t * 1.2), "#96eacb", 0.55, 0.2, a + 1, a + 4.2);
    if (b) {
      arc(g, 126, 84, 84 + b * 9, 84 + b * 9, "#fff6b3", 1.25, b * 0.5, -t, -t + 4.6);
      glint(g, 126 + cos(t) * 76, 84 + sin(t) * 76, 2 + b * 2, b * 0.75, "#fff6bf");
    }
  });
  plane("mid", (g) => {
    g.translate(0, 4 + 3.3 * sin(t * 1.6) - 8 * b);
    around(g, 134, 137, 0.012 * sin(t * 1.3), 1 + 0.009 * sin(t * 1.65));
    draw(g, im.mid);
    const breath = 0.5 + 0.5 * sin(t * 2.1);
    glow(g, 144, 125, 18 + 5 * breath + 14 * b, "#fffce4", 0.18 + 0.27 * breath + 0.44 * b);
    light(g, 144, 124, 2 + 3 * breath + 6 * b, "#e1fff2", 0.58 + 0.41 * b);
    if (b) {
      const wave = fract(s.burst / 1.21);
      arc(g, 144, 125, 6 + 51 * wave, 5 + 47 * wave, "#fff5a8", 1.8, b * sin(wave * PI), 0, TAU);
      for (let i = 0; i < 12; i++) {
        const u = fract(s.burst * 0.62 + i * 0.249);
        const x = 144 + (i % 2 ? 1 : -1) * sin(u * PI * 0.6) * (34 + 8 * i);
        const y = 129 + 118 * u - 52 * sin(u * PI);
        petal(
          g,
          x,
          y,
          3 + 0.32 * i,
          t + i + 3 * u,
          i % 3 ? "#ff8297" : "#fffef0",
          "#ffe0a4",
          b * sin(PI * u),
        );
      }
    }
  });
  plane("near", (g) => {
    around(g, 146, 326, 0.01 * sin(t * 1.1), 1.025, 1.02 + 0.014 * sin(t * 1.4) + b * 0.052);
    draw(g, im.near);
    const beam = fract(t * 0.35);
    light(g, 144 + 12 * beam, 128 + 105 * beam, 3 + b * 5, "#dffff6", sin(beam * PI));
    glow(g, 156, 234, 38, "#fff9cc", b * 0.77);
    light(g, 156, 228, 3 + 9 * b, "#fff6ac", b);
    if (b) {
      for (let i = 0; i < 8; i++) {
        const a = (i * TAU) / 8 + t * 0.8;
        glint(
          g,
          126 + cos(a) * (43 + b * 24),
          258 + sin(a) * (18 + b * 13),
          1.2 + b * 1.7,
          b * 0.6,
          i % 2 ? "#fff4a9" : "#c4fff0",
          a,
        );
      }
    }
  });
}

function scene015(im, s, plane) {
  const t = finite(s?.t);
  const b = tap(s, 2.15);
  plane("far", (g) => {
    draw(g, im.far);
    arc(g, 151, 114, 73, 73, "#ffe29a", 0.7, 0.2, t * 0.05, t * 0.05 + 4.8);
    arc(g, 151, 114, 82, 82, "#ffd675", 0.45, 0.14, -t * 0.08, -t * 0.08 + 4.1);
    for (let i = 0; i < 7; i++) {
      const x = 29 + i * 34;
      const y = 254 + 7 * sin(t * 0.7 + i * 1.8);
      g.beginPath();
      g.arc(x, y, 1.1 + (i % 2) * 0.55, 0, TAU);
      g.fillStyle = i % 2 ? "#ffd979" : "#fff0a0";
      g.globalAlpha = 0.32;
      g.fill();
    }
    if (b) {
      arc(g, 151, 114, 91 + b * 12, 91 + b * 12, "#fff2b0", 1.25, b * 0.45, -t, -t + 5);
    }
  });
  plane("mid", (g) => {
    draw(g, im.mid);
    // Smoke begins at the lamp spout, then unwinds into the painted tail.
    for (let i = 0; i < 10; i++) {
      const u = fract(0.36 * t + 0.1 * i);
      const x = 153 - 29 * u + (7 + 12 * b) * sin(u * 12) * sin(u * PI);
      const y = 298 - u * (78 + 46 * b);
      g.save();
      g.globalAlpha = sin(PI * u) * (0.46 + 0.33 * b);
      g.fillStyle = i % 2 ? "#ffeacd" : "#d3c1fe";
      g.beginPath();
      g.arc(x, y, (3 + 11 * u) * (1 + b * 0.65), 0, TAU);
      g.fill();
      g.restore();
    }
    light(g, 154, 298, 4 + 1.5 * sin(3 * t) + 6 * b, "#ffe36e");
    if (b)
      for (let i = 0; i < 9; i++) {
        const u = fract(s.burst * 0.64 + i * 0.15);
        glint(g, 152 + cos(u * 5 + i) * 35 * u, 298 - 137 * u, 3 + 3 * u, b * sin(PI * u), "#ffdf66", u * 4);
      }
  });
  plane("near", (g) => {
    around(g, 126, 163, 0.042 * sin(t) + b * 0.13, 1.012);
    draw(g, im.near);
    const papers = [
      [43, 63, 8, 5, -0.3],
      [190, 70, 9, 5, 0.18],
      [204, 127, 8, 5, -0.1],
      [69, 164, 9, 5, 0.28],
      [177, 177, 11, 6, -0.22],
    ];
    papers.forEach(([x, y, w, h, a], i) => {
      const drift = sin(t * (0.75 + i * 0.07) + i) * (1.8 + b * 4);
      paper(g, x + drift, y - cos(t * 0.8 + i) * 1.6, w, h, a + 0.08 * sin(t + i), 0.23 + b * 0.24);
    });
    line(
      g,
      [
        [-20, 267],
        [46, 257],
        [110, 245],
        [174, 224],
        [270, 187],
      ],
      "#fff0bb",
      1.2,
      0.18 + b * 0.2,
    );
    if (b) {
      arc(g, 122, 226, 31 + b * 36, 17 + b * 19, "#ffe789", 1.1, b * 0.48, -t, -t + 4.7);
    }
  });
}

function scene016(im, s, plane) {
  const t = finite(s?.t);
  const b = tap(s, 2.1);
  plane("far", (g) => {
    draw(g, im.far);
    const a = t * 0.1;
    arc(g, 128, 126, 86, 86, "#fff0a5", 0.86, 0.25, a, a + 4.9);
    arc(g, 128, 126, 71, 71, "#c7ffe5", 0.62, 0.2, -a * 1.4, -a * 1.4 + 4.2);
    if (b) {
      for (let i = 0; i < 10; i++) {
        const aa = (i * TAU) / 10 + t;
        glint(
          g,
          128 + cos(aa) * (78 + b * 20),
          126 + sin(aa) * (78 + b * 20),
          1.2 + b * 1.6,
          b * 0.66,
          "#fff7b5",
          aa,
        );
      }
    }
  });
  plane("mid", (g) => {
    const beat = sin(t * 3.7);
    g.translate(2.7 * sin(t * 1.4), 4.7 * beat - 12 * b);
    around(g, 135, 118, 0.034 * sin(t * 1.8) - 0.088 * b, 1 + 0.019 * beat, 1 - 0.009 * beat);
    draw(g, im.mid);
    light(g, 37, 55, 4 + 2 * sin(t * 2.3) + 10 * b, "#ffd657");
    if (b) {
      const u = fract(s.burst / 1.32);
      arc(g, 37, 55, 8 + 69 * u, 8 + 59 * u, "#fffac0", 1.9, b * sin(PI * u));
      for (let i = 0; i < 14; i++) {
        const f = fract(0.5 * s.burst + i * 0.177);
        const a = i * 2.43 + f * 2.9;
        petal(
          g,
          37 + (110 + 8 * i) * f + 23 * sin(a) * f,
          55 + 165 * f * f + 33 * sin(a) * f,
          4 + 2 * sin(i),
          a,
          "#ffd237",
          "#b55a27",
          b * sin(PI * f),
        );
      }
    }
  });
  plane("near", (g) => {
    draw(g, im.near);
    const flowers = [
      [24, 282, 8, -0.25],
      [216, 306, 7, 0.3],
      [245, 264, 5, -0.1],
    ];
    flowers.forEach(([x, y, r, a], i) => {
      movingLeaf(g, x - 3, y + 10, 19 + i * 2, a + 0.3, t * 1.2 + i, i === 1 ? "#4cdf91" : "#6de49a", 0.36);
      flowerPulse(g, x, y, r, a, t * 1.6 + i * 2, b * 0.8);
    });
    if (b) {
      for (let i = 0; i < 12; i++) {
        const f = fract(t * (0.2 + rnd(i) * 0.11) + rnd(i + 20));
        const x = 125 + (rnd(i + 2) - 0.5) * 145 + (s.u - 125) * 0.12;
        const y = 160 + (rnd(i + 8) - 0.5) * 150 - f * 30;
        glint(g, x, y, 0.8 + f * 2.2, b * sin(PI * f) * 0.7, i % 2 ? "#fff2a5" : "#b2ffd8", f * 3);
      }
    }
  });
}

// Cache one alternate coat per decoded subject. Hue blending keeps the
// painted luminance and line work. Only the subject's alpha can receive it.
const coats = new WeakMap();
function alternateCoat(source) {
  if (!coats.has(source)) {
    const canvas = document.createElement("canvas");
    canvas.width = 500;
    canvas.height = 720;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(source, 0, 0, 500, 720);
    ctx.globalCompositeOperation = "hue";
    const color = ctx.createLinearGradient(0, 0, 360, 440);
    color.addColorStop(0, "#12ccff");
    color.addColorStop(0.62, "#a15df5");
    color.addColorStop(1, "#fc4287");
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, 500, 720);
    ctx.globalCompositeOperation = "destination-in";
    ctx.drawImage(source, 0, 0, 500, 720);
    coats.set(source, canvas);
  }
  return coats.get(source);
}
function scene035(im, s, plane) {
  const t = finite(s?.t);
  const b = tap(s, 2.2);
  plane("far", (g) => {
    draw(g, im.far);
    const a = t * 0.04;
    arc(g, 125, 145, 101, 86, "#b6ff75", 0.72, 0.19, a, a + 4.4);
    arc(g, 125, 145, 87, 73, "#edffae", 0.52, 0.17, -a * 1.6, -a * 1.6 + 4.8);
    if (b) {
      arc(g, 125, 145, 118 + b * 14, 100 + b * 10, "#efff9d", 1.2, b * 0.45, -t, -t + 5.1);
    }
  });
  plane("mid", (g) => {
    const lift = sin(t * 2.7);
    g.translate(2.4 * sin(t * 1.6), 3.3 * lift - 10 * b);
    around(g, 131, 112, 0.015 * sin(1.7 * t) + 0.055 * b, 0.988 + 0.009 * lift);
    draw(g, im.mid);
    if (b) {
      const r = 320 * ease(b);
      g.save();
      g.beginPath();
      g.arc(99, 154, r, 0, TAU);
      g.clip();
      draw(g, alternateCoat(im.mid));
      g.restore();
      arc(g, 99, 154, r, r, "#adeefa", 2.5, b * 0.84);
      for (let i = 0; i < 12; i++) {
        const a = t * 1.22 + (i * TAU) / 12;
        glint(g, 99 + cos(a) * r, 154 + sin(a) * r, 5, b, "#fffada", a);
      }
    }
    light(g, 56, 141, 3 + 2 * sin(3 * t), "#ffed86");
    light(g, 122, 117, 3 + 2 * cos(3 * t), "#ffed86");
  });
  plane("near", (g) => {
    draw(g, im.near);
    const leaves = [
      [-1, 16, 27, 2.3],
      [265, 326, 27, -2.2],
      [244, 362, 22, -1.9],
      [15, 367, 24, 1.7],
    ];
    leaves.forEach(([x, y, r, a], i) =>
      movingLeaf(g, x, y, r, a, t * 0.8 + i * 1.9, i % 2 ? "#5ccf69" : "#81df62", 0.22),
    );
    if (b) {
      const gust = b * sin(PI * sat(b));
      line(
        g,
        [
          [-8, 231],
          [39, 216],
          [91, 224],
          [149, 211],
          [207, 218],
          [260, 202],
        ],
        "#dfff9e",
        1.2,
        gust * 0.48,
      );
      for (let i = 0; i < 9; i++) {
        const f = fract(t * (0.16 + rnd(i) * 0.1) + rnd(i + 11));
        glint(
          g,
          125 + (rnd(i + 30) - 0.5) * 210 + f * 30,
          235 - f * 110,
          0.8 + 1.3 * f,
          gust * sin(PI * f) * 0.65,
          "#efffa0",
          f * TAU,
        );
      }
    }
  });
}

function scene098(im, s, plane) {
  const t = finite(s?.t);
  const b = tap(s, 2.2);
  plane("far", (g) => {
    draw(g, im.far);
    arc(g, 101, 67, 47, 47, "#ffedb0", 0.7, 0.19, t * 0.04, t * 0.04 + 4.5);
    arc(g, 101, 67, 55, 55, "#e4bd75", 0.45, 0.14, -t * 0.07, -t * 0.07 + 4.1);
    if (b) {
      arc(g, 101, 67, 65 + b * 12, 65 + b * 12, "#fff0b6", 1.2, b * 0.5, t, t + 4.8);
    }
  });
  plane("mid", (g) => {
    const stride = sin(t * 4.1);
    g.translate(3 * cos(t * 2.05) - 13 * b, 6 * stride - 23 * b);
    around(g, 118, 152, 0.052 * cos(t * 4.1) - 0.13 * b, 1, 1 - 0.016 * stride);
    draw(g, im.mid);
    light(g, 98, 159, 4 + 2 * cos(5 * t) + 4 * b, "#ffeb9c");
    if (b)
      for (let i = 0; i < 3; i++) {
        const r = 11 + 26 * fract(s.burst * 0.98 + i / 3);
        arc(g, 98, 159, r, r, "#ffe09d", 1.15, b * 0.78, PI * 0.3, PI * 0.79);
      }
  });
  plane("near", (g) => {
    draw(g, im.near);
    for (let i = 0; i < 5; i++) {
      const f = fract(t * 0.37 + i * 0.2);
      glint(g, 33 + 156 * f, 311 - 46 * f, 2 + 2 * sin(PI * f), sin(PI * f), "#ffe5a9");
    }
    if (b)
      for (let i = 0; i < 10; i++) {
        const f = sat((s.burst - i * 0.073) / 1.39);
        if (f <= 0 || f >= 1) continue;
        const x = 43 + i * 13 + 37 * f;
        const y = 306 - i * 3 - 4 * f * (1 - f) * (52 + 7 * (i % 5));
        coin(g, x, y, 5 + 2 * sin(PI * f), f * TAU * 1.65 + i, sin(PI * f) ** 0.45);
        glint(g, x + 3, y - 3, 3.7, sin(PI * f), "#fff9db");
      }
  });
}

function scene099(im, s, plane) {
  const t = finite(s?.t);
  const b = tap(s, 2.25);
  plane("far", (g) => {
    draw(g, im.far);
    const a = t * 0.075;
    arc(g, 102, 86, 50, 50, "#fff3b1", 0.75, 0.18, a, a + 4.8);
    arc(g, 102, 86, 62, 62, "#f5df9b", 0.48, 0.14, -a * 1.4, -a * 1.4 + 4.1);
    if (b) {
      arc(g, 102, 86, 72 + b * 13, 72 + b * 13, "#fff4bc", 1.15, b * 0.42, -t, -t + 4.9);
    }
  });
  plane("mid", (g) => {
    const wind = sin(t * 1.9) * 0.013 + b * 0.042 * sin(t * 4.6);
    around(g, 111, 318, wind, 1.035);
    draw(g, im.mid);
    light(g, 88, 58, 3 + 1.6 * sin(t * 2.1), "#fff5aa");
    if (b)
      for (let i = 0; i < 8; i++) {
        const f = fract(s.burst * 0.59 + i * 0.17);
        const y = 62 + i * 27 - 22 * sin(f * 5 + i);
        movingLeaf(g, 264 - 280 * f, y, 14 + i * 0.7, i + 6 * f, t, "#a0f374", b * sin(PI * f));
        if (i % 2) petal(g, 274 - 298 * f, y + 18, 5, i + f * 5, "#ff8eab", "#fff2be", b * sin(PI * f));
      }
  });
  plane("near", (g) => {
    draw(g, im.near);
    const leaves = [
      [12, 297, 24, 2.7],
      [226, 312, 25, -2.2],
      [212, 50, 21, -0.8],
      [248, 367, 20, -2.1],
    ];
    leaves.forEach(([x, y, r, a], i) =>
      movingLeaf(g, x, y, r, a, t * 0.82 + i * 1.7, i % 2 ? "#54db85" : "#7be48f", 0.28),
    );
    flowerPulse(g, 19, 331, 4.5, 0.2, t * 1.2, b * 0.6);
    flowerPulse(g, 226, 311, 4.2, 0.5, t * 1.3 + 1, b * 0.6);
    if (b) {
      for (let i = 0; i < 10; i++) {
        const f = fract(b * 0.46 + i * 0.13);
        glint(
          g,
          125 + (rnd(i + 3) - 0.5) * 220 + f * 14,
          238 - f * 125,
          0.8 + 1.4 * f,
          b * sin(PI * f) * 0.66,
          i % 2 ? "#fff0b2" : "#ffb2bd",
          f * 3,
        );
      }
    }
  });
}

export const wild = {
  "017": scene017,
  "015": scene015,
  "016": scene016,
  "035": scene035,
  "098": scene098,
  "099": scene099,
};
