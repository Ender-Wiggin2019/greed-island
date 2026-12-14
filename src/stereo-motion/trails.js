import { around, draw, fract, glint, glow, light, line, ripple, sat, sparks } from "./drawing.js";

const { sin, cos, PI, max, min } = Math;
const TAU = PI * 2;

function tapAmount(s, duration = 2.6) {
  const b = Number(s?.burst);
  if (!Number.isFinite(b) || b < 0 || b >= duration) return 0;
  return sin((PI * b) / duration) ** 0.78;
}

function tapProgress(s, duration = 2.6) {
  const b = Number(s?.burst);
  if (!Number.isFinite(b) || b < 0 || b >= duration) return 0;
  return min(1, max(0, b / duration));
}

function leaf(g, x, y, scale, angle, alpha = 1, hue = "#65d883") {
  g.save();
  g.globalAlpha *= alpha;
  g.translate(x, y);
  g.rotate(angle);
  g.scale(scale, scale);
  g.beginPath();
  g.moveTo(0, 0);
  g.quadraticCurveTo(-13, -19, -7, -38);
  g.quadraticCurveTo(3, -28, 7, -15);
  g.quadraticCurveTo(13, -8, 0, 0);
  g.closePath();
  g.fillStyle = hue;
  g.strokeStyle = "#174e4b";
  g.lineWidth = 1;
  g.fill();
  g.stroke();
  g.beginPath();
  g.moveTo(0, -1);
  g.lineTo(3, -31);
  g.strokeStyle = "#c4f38d";
  g.lineWidth = 0.7;
  g.stroke();
  g.restore();
}

function maple(g, x, y, scale, angle, alpha = 1, warm = "#f9952f") {
  g.save();
  g.globalAlpha *= alpha;
  g.translate(x, y);
  g.rotate(angle);
  g.scale(scale, scale);
  g.beginPath();
  g.moveTo(0, -20);
  g.lineTo(4, -10);
  g.lineTo(14, -13);
  g.lineTo(9, -4);
  g.lineTo(19, 1);
  g.lineTo(8, 3);
  g.lineTo(11, 13);
  g.lineTo(2, 7);
  g.lineTo(-4, 19);
  g.lineTo(-7, 7);
  g.lineTo(-17, 11);
  g.lineTo(-11, 2);
  g.lineTo(-20, -3);
  g.lineTo(-9, -6);
  g.closePath();
  g.fillStyle = warm;
  g.strokeStyle = "#8d2d3e";
  g.lineWidth = 0.9;
  g.fill();
  g.stroke();
  g.beginPath();
  g.moveTo(0, 12);
  g.lineTo(0, -15);
  g.strokeStyle = "#ffe36f";
  g.lineWidth = 0.65;
  g.stroke();
  g.restore();
}

function apple(g, x, y, scale, angle, alpha = 1) {
  g.save();
  g.globalAlpha *= alpha;
  g.translate(x, y);
  g.rotate(angle);
  g.scale(scale, scale);
  g.beginPath();
  g.moveTo(0, -10);
  g.bezierCurveTo(-17, -21, -25, -5, -14, 10);
  g.bezierCurveTo(-8, 18, -2, 14, 0, 12);
  g.bezierCurveTo(7, 18, 19, 5, 15, -8);
  g.bezierCurveTo(12, -17, 5, -15, 0, -10);
  g.closePath();
  g.fillStyle = "#ef3f42";
  g.strokeStyle = "#5a2040";
  g.lineWidth = 1.15;
  g.fill();
  g.stroke();
  g.fillStyle = "#bd1747";
  g.beginPath();
  g.moveTo(0, -8);
  g.bezierCurveTo(9, -13, 16, -4, 12, 6);
  g.bezierCurveTo(8, 14, 2, 15, 0, 11);
  g.fill();
  g.strokeStyle = "#4f2040";
  g.lineWidth = 2.2;
  g.beginPath();
  g.moveTo(0, -9);
  g.quadraticCurveTo(1, -17, 7, -21);
  g.stroke();
  g.fillStyle = "#9be75a";
  g.strokeStyle = "#245c39";
  g.lineWidth = 0.7;
  g.beginPath();
  g.moveTo(2, -16);
  g.quadraticCurveTo(-7, -24, -14, -19);
  g.quadraticCurveTo(-9, -12, 2, -16);
  g.fill();
  g.stroke();
  g.fillStyle = "#ffd08b";
  g.beginPath();
  g.ellipse(-8, -7, 3.2, 1.5, -0.62, 0, TAU);
  g.fill();
  g.restore();
}

function wheat(g, x, y, scale, angle, alpha = 1) {
  g.save();
  g.globalAlpha *= alpha;
  g.translate(x, y);
  g.rotate(angle);
  g.scale(scale, scale);
  g.strokeStyle = "#a9572d";
  g.lineWidth = 1.35;
  g.beginPath();
  g.moveTo(0, 0);
  g.quadraticCurveTo(-3, -42, 7, -83);
  g.stroke();
  for (let i = 0; i < 8; i += 1) {
    const yy = -14 - i * 8.2;
    g.save();
    g.translate(5 - i * 0.42, yy);
    g.rotate(i % 2 ? -0.42 : 0.42);
    g.beginPath();
    g.moveTo(0, 0);
    g.quadraticCurveTo(-11, -3, -6, -11);
    g.quadraticCurveTo(1, -7, 0, 0);
    g.fillStyle = "#f4bd43";
    g.strokeStyle = "#9c4f2e";
    g.lineWidth = 0.55;
    g.fill();
    g.stroke();
    g.restore();
  }
  g.restore();
}

// The inkpot and quill share one plate. The tip is the pivot while the pen
// rests, and follows the end of the pen stroke during the signature.
const penOutline = "M25 267 Q25 219 61 203L56 220L48 224L55 224L49 236L39 243L46 242L28 267Z";
const quill = new Path2D(penOutline);
const desk = new Path2D("M0 0H250V360H0Z M18 259L22 242L29 215L60 194L75 204L56 245L30 268L25 270L24 260Z");
// Part of the same feather is also baked into the town plate. Extend the
// roof under its old footprint so the nib can leave the pot without a ghost.
const roof = new Path2D("M19 263V232L39 202L68 199L70 229L56 253L34 269H22Z");
const tiles = new Path2D("M15 239L42 202H69L37 251H15Z");
const ridge = new Path2D("M21 249L54 202H69L37 251H21Z");
function behindQuill(g) {
  g.save();
  g.clip(roof);
  g.fillStyle = "#77314b";
  g.fillRect(15, 193, 64, 82);
  g.fillStyle = "#a34a60";
  g.fill(tiles);
  g.fillStyle = "#943f55";
  g.fill(ridge);
  g.fillStyle = "#efc5a1";
  g.fillRect(13, 253, 55, 18);
  g.fillStyle = "#57213f";
  g.fillRect(18, 263, 26, 9);
  g.restore();
}
function sign(g, art, t, p) {
  g.save();
  g.clip(desk, "evenodd");
  draw(g, art);
  g.restore();
  const reach = sat(p / 0.2) * sat((1 - p) / 0.22);
  const writing = sat((p - 0.2) / 0.52);
  const nib = (u) => [76 + 93 * u + sin(u * 10 * PI) * 3.3, 288 - 6 * u + sin(u * 10 * PI + 1.2) * 4.2];
  const [tx, ty] = nib(writing);
  const x = 26 + (tx - 26) * reach;
  const y = 268 + (ty - 268) * reach - 30 * sin(PI * reach);
  if (writing) {
    const strokes = Array.from({ length: 1 + Math.ceil(120 * writing) }, (_, i) =>
      nib(min(writing, i / 120)),
    );
    line(g, strokes, "#92412b", 1.65, 0.9 * reach);
    line(g, strokes, "#ffef92", 0.85, reach);
    light(g, tx, ty, 4.5, "#ffd66e", reach);
    const seal = sin(PI * sat((p - 0.61) / 0.39));
    glow(g, 151, 317, 33, "#ff9f36", seal);
    glint(g, 151, 317, 16, seal, "#ffffbe", seal * 0.5);
  }
  g.save();
  g.translate(x - 26, y - 268);
  around(g, 26, 268, 0.038 * sin(t * 1.6) + reach * (-0.38 + 0.12 * cos(10 * PI * writing)), 1);
  g.fillStyle = "#ffeace";
  g.fill(quill);
  g.clip(quill);
  draw(g, art);
  g.restore();
}

function dew(g, x, y, scale, alpha = 1) {
  g.save();
  g.globalAlpha *= alpha;
  g.translate(x, y);
  g.scale(scale, scale);
  g.beginPath();
  g.moveTo(0, -6);
  g.bezierCurveTo(6, 1, 6, 6, 0, 8);
  g.bezierCurveTo(-6, 6, -6, 1, 0, -6);
  g.fillStyle = "#b8ffff";
  g.strokeStyle = "#2c91a3";
  g.lineWidth = 0.65;
  g.fill();
  g.stroke();
  g.fillStyle = "#fffbd4";
  g.beginPath();
  g.ellipse(-2, -1, 1.5, 2.6, -0.35, 0, TAU);
  g.fill();
  g.restore();
}

function seed(g, x, y, scale, angle, alpha = 1) {
  g.save();
  g.globalAlpha *= alpha;
  g.translate(x, y);
  g.rotate(angle);
  g.scale(scale, scale);
  g.beginPath();
  g.moveTo(0, -7);
  g.quadraticCurveTo(7, -2, 0, 8);
  g.quadraticCurveTo(-7, -2, 0, -7);
  g.fillStyle = "#ffd75a";
  g.strokeStyle = "#9b4c31";
  g.lineWidth = 0.7;
  g.fill();
  g.stroke();
  g.restore();
}

function orbit(g, x, y, rx, ry, phase, alpha = 1, color = "#ffd77a") {
  g.save();
  g.globalAlpha *= alpha;
  g.translate(x, y);
  g.rotate(phase);
  g.beginPath();
  g.ellipse(0, 0, rx, ry, 0, 0, TAU);
  g.strokeStyle = color;
  g.lineWidth = 0.7;
  g.stroke();
  g.restore();
}

function trails000(im, s, plane) {
  const t = Number(s.t) || 0;
  const tap = tapAmount(s, 2.55);
  const p = tapProgress(s, 2.55);
  plane("far", (g) => {
    draw(g, im.far);
    glow(g, 79, 119, 52, "#fff2a0", 0.08 + 0.05 * sin(t * 1.3));
    g.save();
    g.translate(79, 119);
    g.rotate(t * 0.08 + (s.x || 0) * 0.05);
    g.globalAlpha = 0.07 + 0.035 * sin(t * 1.5);
    g.fillStyle = "#fff7bc";
    for (let i = 0; i < 5; i += 1) {
      g.rotate(0.62 + i * 0.04);
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(-11, -78);
      g.lineTo(8, -83);
      g.closePath();
      g.fill();
    }
    g.restore();
    sparks(g, t, 16, ["#fffbd1", "#bdf7ff"], 20, 158);
  });
  plane("mid", (g) => {
    const sway = 0.7 * sin(t * 0.72) + (s.x || 0) * 0.8;
    g.save();
    around(g, 128, 190, 0.002 * sway, 1 + 0.002 * sin(t), 1 + 0.004 * sin(t * 1.2));
    draw(g, im.mid);
    g.restore();
    behindQuill(g);
    // The tip of the pennant changes direction in the breeze.
    g.fillStyle = "#e53847";
    g.beginPath();
    g.moveTo(157, 40);
    g.quadraticCurveTo(165, 43 + sin(t * 3), 177, 39 + sin(t * 3.6) * 3);
    g.lineTo(171, 44);
    g.lineTo(175, 47 + sin(t * 3.6) * 2);
    g.quadraticCurveTo(162, 48 + sin(t * 3), 157, 44);
    g.fill();
    glow(g, 155, 198, 30, "#ffe793", 0.06 + tap * 0.12);
    glint(g, 155 + 8 * sin(t * 1.3), 198 + 7 * cos(t * 1.1), 2.4 + tap * 2, 0.55 + tap * 0.4, "#fff6b0");
  });
  plane("near", (g) => {
    sign(g, im.near, t, p);
    light(g, 151, 317, 2.4 + 1.6 * sin(t * 2), "#ffcb76", 0.64);
  });
}

function trails001(im, s, plane) {
  const t = Number(s.t) || 0;
  const tap = tapAmount(s, 2.7);
  const p = tapProgress(s, 2.7);
  plane("far", (g) => {
    draw(g, im.far);
    g.save();
    g.globalAlpha = 0.08 + 0.035 * sin(t * 0.8);
    g.fillStyle = "#b9ffd0";
    g.translate(0, 8 * sin(t * 0.32));
    g.beginPath();
    g.moveTo(-20, 260);
    g.quadraticCurveTo(62, 226, 141, 253);
    g.quadraticCurveTo(199, 276, 270, 237);
    g.lineTo(270, 279);
    g.quadraticCurveTo(185, 300, 100, 278);
    g.quadraticCurveTo(35, 260, -20, 284);
    g.closePath();
    g.fill();
    g.restore();
    for (let i = 0; i < 7; i += 1) {
      const u = fract(t * (0.08 + i * 0.011) + i * 0.19);
      dew(g, 28 + i * 33 + 6 * sin(t + i), 297 - 64 * u, 0.32 + 0.16 * sin(PI * u), 0.2 * sin(PI * u));
    }
  });
  plane("mid", (g) => {
    g.save();
    around(g, 127, 181, 0.004 * sin(t * 0.72) + (s.x || 0) * 0.004, 1, 1 + 0.006 * sin(t * 1.08));
    draw(g, im.mid);
    g.restore();
    const ear = 0.5 + 0.5 * sin(t * 1.6);
    g.save();
    g.globalAlpha = 0.32;
    g.strokeStyle = "#fff7c0";
    g.lineWidth = 1.2;
    g.beginPath();
    g.moveTo(85, 249);
    g.lineTo(82 + 2 * ear, 239);
    g.moveTo(184, 246);
    g.lineTo(188 - 2 * ear, 235);
    g.stroke();
    g.restore();
    glow(g, 128, 247, 26, "#b6f6ca", 0.04 + tap * 0.08);
  });
  plane("near", (g) => {
    draw(g, im.near);
    const wind = 0.06 * sin(t * 1.2) + (s.x || 0) * 0.025;
    leaf(g, 21, 239, 0.63, -0.82 + wind, 0.6, "#4acb84");
    leaf(g, 229, 267, 0.7, 0.72 - wind, 0.62, "#74d889");
    leaf(g, 47, 312, 0.48, -0.4 + wind, 0.48, "#42b77e");
    // A bead grows at the leaf tip, falls into the open water, and
    // throws up a crown of smaller drops before the rings reach the bank.
    const rain = (x, y, progress, size) => {
      if (progress <= 0 || progress >= 1) return;
      const fall = sat((progress - 0.18) / 0.41);
      const hit = (progress - 0.59) / 0.41;
      const land = x + (x > 125 ? -1 : 1) * 42;
      if (hit < 0)
        dew(g, x + (land - x) * fall, y + (306 - y) * fall * fall, size * sat(progress / 0.18), 0.96);
      if (hit >= 0) {
        ripple(g, land, 306, hit, 65 * size, 0.04);
        ripple(g, land, 306, (hit - 0.21) / 0.79, 41 * size, -0.02);
        for (let i = 0; i < 9; i++) {
          const h = hit * (1.4 + (i % 3) * 0.24);
          if (h >= 1) continue;
          dew(
            g,
            land + (i - 4) * size * 10 * h,
            306 - (80 + (i % 4) * 35) * size * h * (1 - h),
            0.27 * size * (1 - h),
            0.95,
          );
        }
      }
    };
    rain(53, 87, fract(t / 5.6), 0.62);
    rain(199, 77, p, 1.18);
    rain(53, 87, (p - 0.13) / 0.87, 0.91);
    if (tap) glow(g, 134, 307, 64, "#89faff", tap * 0.24);
  });
}

function trails005(im, s, plane) {
  const t = Number(s.t) || 0;
  const tap = tapAmount(s, 2.8);
  const p = tapProgress(s, 2.8);
  const cx = 159 + (s.u - 125) * 0.035;
  const cy = 237 + (s.v - 180) * 0.02;
  plane("far", (g) => {
    draw(g, im.far);
    orbit(g, cx, cy, 73 + 4 * sin(t * 0.8), 26 + 2 * cos(t), t * 0.14, 0.34 + tap * 0.3, "#ffd47c");
    orbit(g, cx, cy, 61, 17, -t * 0.19, 0.26 + tap * 0.28, "#ff9a54");
    glow(g, cx, cy, 31 + tap * 18, "#fff0a2", 0.08 + tap * 0.12);
  });
  plane("mid", (g) => {
    g.save();
    around(g, cx, cy, 0.004 * sin(t * 0.9), 1.009 + tap * 0.012);
    draw(g, im.mid);
    g.restore();
    glow(g, cx, cy, 24 + tap * 17, "#ffb44e", 0.07 + tap * 0.17);
    if (tap > 0.1) ripple(g, cx, cy, min(0.99, p * 1.2), 52 + tap * 18, t * 0.5);
  });
  plane("near", (g) => {
    draw(g, im.near);
    const leafData = [
      [42, 232, 0.9, -0.7, 0.1],
      [54, 304, 0.62, 1.6, 0.4],
      [204, 80, 0.58, 0.6, 0.8],
      [214, 157, 0.5, 1.1, 1.2],
      [208, 317, 0.92, 2.0, 1.6],
    ];
    for (const [x, y, size, base, phase] of leafData) {
      const u = fract(t * (0.055 + phase * 0.009) + phase * 0.18);
      const swirl = tap * (1 - u) * (0.6 + phase * 0.1);
      maple(
        g,
        x + swirl * (cx - x),
        y + swirl * (cy - y) - u * 8,
        size * (0.64 + 0.36 * sin(PI * u)),
        base + t * (0.12 + phase * 0.03) + swirl * 2.4,
        0.62 + 0.34 * sin(PI * u),
        phase > 0.8 ? "#f5a12e" : "#ff7134",
      );
    }
    if (tap > 0) {
      for (let i = 0; i < 6; i += 1) {
        const u = fract(p * 0.95 + i * 0.14);
        const a = (i * TAU) / 6 + t * 0.7 + p * 5;
        maple(
          g,
          cx + cos(a) * (78 - 59 * u),
          cy + sin(a) * (31 - 22 * u),
          0.55 - 0.31 * u,
          a + 1.4,
          tap * sin(PI * u),
          "#ffb342",
        );
      }
    }
  });
}

function trails007(im, s, plane) {
  const t = Number(s.t) || 0;
  const tap = tapAmount(s, 2.9);
  const p = tapProgress(s, 2.9);
  const wind = 0.05 * sin(t * 0.92) + (s.x || 0) * 0.028;
  plane("far", (g) => {
    draw(g, im.far);
    glow(g, 184, 70, 45, "#fff2a3", 0.08 + 0.06 * sin(t * 1.1));
    g.save();
    g.translate(184, 70);
    g.rotate(-0.18 + 0.04 * sin(t));
    g.globalAlpha = 0.08;
    g.fillStyle = "#fff9bd";
    for (let i = 0; i < 4; i += 1) {
      g.rotate(0.52);
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(-6, -83);
      g.lineTo(8, -87);
      g.closePath();
      g.fill();
    }
    g.restore();
  });
  plane("mid", (g) => {
    g.save();
    around(g, 126, 198, 0.005 * sin(t * 0.73), 1.016 + tap * 0.019, 1.012 + 0.006 * sin(t * 1.1));
    draw(g, im.mid);
    g.restore();
    const breath = 1 + 0.03 * sin(t * 1.35) + tap * 0.08;
    g.save();
    g.globalAlpha = 0.2 + tap * 0.35;
    g.translate(126, 194);
    g.scale(breath, breath);
    g.strokeStyle = "#ffe898";
    g.lineWidth = 0.8;
    g.beginPath();
    g.ellipse(0, 11, 44 + tap * 13, 25 + tap * 8, 0, 0, TAU);
    g.stroke();
    g.restore();
    glint(g, 126 + 12 * sin(t * 1.6), 164 + 8 * cos(t * 1.2), 2.2 + tap * 2.3, 0.55, "#fff7b2");
  });
  plane("near", (g) => {
    around(g, 125, 356, wind * 0.55 + tap * 0.045 * sin(p * 10), 1.04);
    draw(g, im.near);
    const stalks = [
      [-8, 326, 1.25, 0.22],
      [9, 345, 1.08, 0.35],
      [245, 339, 1.13, -0.14],
      [221, 369, 0.86, -0.22],
    ];
    for (const [x, y, size, phase] of stalks) wheat(g, x, y, size, phase + wind + 0.035 * sin(t + x), 0.34);
    if (tap)
      for (let i = 0; i < 24; i++) {
        const u = fract(p * 1.3 + i * 0.168);
        const side = i % 2 ? 1 : -1;
        seed(
          g,
          125 + side * (107 - 112 * u) + 12 * sin(6 * u + i),
          271 - 112 * sin(PI * u) - i * 1.7,
          0.4 + 0.22 * sin(u * 5 + i),
          i + 6 * u,
          tap * sin(PI * u),
        );
      }
    for (let i = 0; i < 5; i += 1) {
      const u = fract(t * (0.07 + i * 0.009) + i * 0.22);
      const x = 24 + i * 49 + 7 * sin(t + i);
      const y = 300 - 52 * u;
      seed(
        g,
        x + tap * 19 * sin(i),
        y - tap * 23 * p,
        0.32 + 0.18 * sin(PI * u),
        0.4 * sin(t + i),
        0.36 * sin(PI * u),
      );
    }
    if (tap > 0) {
      g.save();
      g.globalAlpha = tap * 0.54;
      g.strokeStyle = "#fff2a0";
      g.lineWidth = 1;
      g.beginPath();
      g.arc(126, 188, 35 + 31 * p, PI * 0.14, PI * 0.86);
      g.stroke();
      g.restore();
    }
  });
}

function trails009(im, s, plane) {
  const t = Number(s.t) || 0;
  const tap = tapAmount(s, 2.65);
  const p = tapProgress(s, 2.65);
  plane("far", (g) => {
    draw(g, im.far);
    glow(g, 180, 221, 45, "#fff2a3", 0.08 + 0.04 * sin(t * 1.24));
    for (let i = 0; i < 4; i += 1) {
      const y = 292 + i * 11;
      g.save();
      g.globalAlpha = 0.12 - i * 0.018;
      g.strokeStyle = "#ffeaa4";
      g.lineWidth = 1.1 - i * 0.12;
      g.beginPath();
      g.moveTo(130 + 10 * sin(t * 0.6 + i), y);
      g.quadraticCurveTo(180, y - 6 + 4 * sin(t + i), 236, y + 1);
      g.stroke();
      g.restore();
    }
  });
  plane("mid", (g) => {
    g.save();
    around(g, 127, 169, 0.003 * sin(t * 0.66) + tap * 0.007, 1.015, 1.013 + 0.004 * sin(t * 0.94));
    draw(g, im.mid);
    g.restore();
    line(
      g,
      [
        [79, 193],
        [92 + 2 * sin(t), 184],
        [105 + 4 * sin(t * 0.9), 179],
      ],
      "#8cdf65",
      0.85,
      0.38,
    );
    glow(g, 126, 151, 30, "#f8d56f", 0.035 + tap * 0.09);
  });
  plane("near", (g) => {
    draw(g, im.near);
    for (let i = 0; i < 3; i++) {
      const u = fract(t * 0.17 + i / 3);
      leaf(
        g,
        146 + i * 21 + 16 * sin(t * 1.5 + i),
        170 + 114 * u,
        0.26 + 0.15 * sin(PI * u),
        i + u * 5,
        sin(PI * u) * 0.84,
        "#93db4b",
      );
    }
    if (!p) return;
    const fall = sat(p / 0.36),
      hit = sat((p - 0.36) / 0.64);
    const x = 147 + 14 * fall + 12 * hit;
    const y = 159 + 108 * fall ** 2 - 21 * Math.exp(-5 * hit) * sin(hit * 16);
    const alpha = sat(p * 13) * sat((1 - p) * 6);
    apple(g, x, y, 0.66 + 0.13 * fall, 0.35 * sin(fall * 5) + hit * 0.5, alpha);
    glint(g, x - 5, y - 5, 2.6 + tap * 2, alpha, "#fff4b4");
    ripple(g, 161, 277, hit, 50, -0.04);
    ripple(g, 161, 277, (hit - 0.21) / 0.79, 40, 0.04);
    if (hit > 0)
      for (let i = 0; i < 12; i++) {
        const u = hit * (1.65 + (i % 3) * 0.35);
        if (u >= 1) continue;
        dew(g, 161 + (i - 5.5) * 9 * u, 275 - (105 + (i % 5) * 27) * u * (1 - u), 0.35 * (1 - u), 1 - u);
      }
  });
}

export const trails = {
  "000": trails000,
  "001": trails001,
  "005": trails005,
  "007": trails007,
  "009": trails009,
};
