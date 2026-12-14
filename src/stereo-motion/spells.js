import { around, draw, fract, glint, glow, light, line } from "./drawing.js";

// Spell plates use the same 250 × 360 coordinate system as the supplied V2
// artwork.  The small drawn overlays below are deliberately object-specific:
// coins leave the thief's hand, leaves answer the chameleon's disguise, cards
// travel into a collector's grasp, and the bundle actually gives something up.
const { sin, cos, PI, min, max } = Math;
const TAU = PI * 2;

const finite = (value, fallback = 0) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
};
const clamp = (value, lo = 0, hi = 1) => max(lo, min(hi, finite(value, lo)));
const ageOf = (s, duration) => {
  const age = finite(s?.burst, 99);
  return age >= 0 && age < duration ? age : -1;
};
const burst = (s, duration = 2.4) => {
  const age = ageOf(s, duration);
  if (age < 0) return 0;
  return sin(PI * clamp(age / duration)) ** 0.82;
};
const burstProgress = (s, duration = 2.4) => {
  const age = ageOf(s, duration);
  return age < 0 ? -1 : clamp(age / duration);
};
const pointer = (s) => ({ x: clamp(finite(s?.x), -1, 1), y: clamp(finite(s?.y), -1, 1) });
const hover = (s, amount = 1) => (s?.over ? amount : 0);
const phase = (t, speed, offset = 0) => sin(t * speed + offset);
const cycle = (t, speed, offset = 0) => fract(t * speed + offset);

function pointOnQuadratic(a, b, c, p) {
  const q = 1 - p;
  return [q * q * a[0] + 2 * q * p * b[0] + p * p * c[0], q * q * a[1] + 2 * q * p * b[1] + p * p * c[1]];
}

function strokePath(g, points, color, width = 1, alpha = 1, close = false) {
  if (alpha <= 0 || points.length < 2) return;
  g.save();
  g.globalAlpha *= alpha;
  g.strokeStyle = color;
  g.lineWidth = width;
  g.lineCap = "round";
  g.lineJoin = "round";
  g.beginPath();
  g.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i += 1) g.lineTo(points[i][0], points[i][1]);
  if (close) g.closePath();
  g.stroke();
  g.restore();
}

function ellipse(g, x, y, rx, ry, fill, stroke = null, width = 1, alpha = 1) {
  if (alpha <= 0) return;
  g.save();
  g.globalAlpha *= alpha;
  g.beginPath();
  g.ellipse(x, y, rx, ry, 0, 0, TAU);
  if (fill) {
    g.fillStyle = fill;
    g.fill();
  }
  if (stroke) {
    g.strokeStyle = stroke;
    g.lineWidth = width;
    g.stroke();
  }
  g.restore();
}

function ring(g, x, y, rx, ry, color, width = 1, alpha = 1, start = 0, end = TAU, rotation = 0) {
  if (alpha <= 0) return;
  g.save();
  g.globalAlpha *= alpha;
  g.translate(x, y);
  g.rotate(rotation);
  g.beginPath();
  g.ellipse(0, 0, rx, ry, 0, start, end);
  g.strokeStyle = color;
  g.lineWidth = width;
  g.stroke();
  g.restore();
}

function coin(g, x, y, radius, rotation = 0, alpha = 1, tint = "#f8af2f") {
  if (radius <= 0 || alpha <= 0) return;
  g.save();
  g.globalAlpha *= alpha;
  g.translate(x, y);
  g.rotate(rotation);
  g.beginPath();
  g.ellipse(0, 0, radius, radius * 0.68, 0, 0, TAU);
  g.fillStyle = tint;
  g.fill();
  g.strokeStyle = "#8a3c2c";
  g.lineWidth = max(0.7, radius * 0.12);
  g.stroke();
  g.beginPath();
  g.ellipse(0, 0, radius * 0.68, radius * 0.43, 0, 0, TAU);
  g.strokeStyle = "#ffe47a";
  g.lineWidth = max(0.45, radius * 0.07);
  g.stroke();
  g.beginPath();
  g.moveTo(0, -radius * 0.38);
  g.lineTo(radius * 0.16, -radius * 0.08);
  g.lineTo(radius * 0.48, 0);
  g.lineTo(radius * 0.16, radius * 0.08);
  g.lineTo(0, radius * 0.38);
  g.lineTo(-radius * 0.16, radius * 0.08);
  g.lineTo(-radius * 0.48, 0);
  g.lineTo(-radius * 0.16, -radius * 0.08);
  g.closePath();
  g.fillStyle = "#fff0a4";
  g.fill();
  g.restore();
}

function cardGlyph(g, x, y, width, height, rotation = 0, alpha = 1, front = "#1d8de5", accent = "#f5fbff") {
  if (alpha <= 0) return;
  g.save();
  g.globalAlpha *= alpha;
  g.translate(x, y);
  g.rotate(rotation);
  g.beginPath();
  g.moveTo(-width * 0.5 + 2, -height * 0.5);
  g.lineTo(width * 0.5 - 2, -height * 0.5);
  g.quadraticCurveTo(width * 0.5, -height * 0.5, width * 0.5, -height * 0.5 + 2);
  g.lineTo(width * 0.5, height * 0.5 - 2);
  g.quadraticCurveTo(width * 0.5, height * 0.5, width * 0.5 - 2, height * 0.5);
  g.lineTo(-width * 0.5 + 2, height * 0.5);
  g.quadraticCurveTo(-width * 0.5, height * 0.5, -width * 0.5, height * 0.5 - 2);
  g.lineTo(-width * 0.5, -height * 0.5 + 2);
  g.quadraticCurveTo(-width * 0.5, -height * 0.5, -width * 0.5 + 2, -height * 0.5);
  g.closePath();
  g.fillStyle = front;
  g.fill();
  g.strokeStyle = "#28184f";
  g.lineWidth = max(0.75, width * 0.07);
  g.stroke();
  g.strokeStyle = accent;
  g.globalAlpha *= 0.76;
  g.lineWidth = max(0.45, width * 0.035);
  g.strokeRect(-width * 0.34, -height * 0.36, width * 0.68, height * 0.72);
  g.beginPath();
  g.moveTo(0, -height * 0.18);
  g.lineTo(width * 0.11, -height * 0.02);
  g.lineTo(width * 0.28, 0);
  g.lineTo(width * 0.11, height * 0.02);
  g.lineTo(0, height * 0.2);
  g.lineTo(-width * 0.11, height * 0.02);
  g.lineTo(-width * 0.28, 0);
  g.lineTo(-width * 0.11, -height * 0.02);
  g.closePath();
  g.fillStyle = accent;
  g.fill();
  g.restore();
}

function leaf(g, x, y, scale, rotation, alpha = 1, fill = "#4bd27b") {
  if (alpha <= 0 || scale <= 0) return;
  g.save();
  g.globalAlpha *= alpha;
  g.translate(x, y);
  g.rotate(rotation);
  g.scale(scale, scale);
  g.beginPath();
  g.moveTo(0, 0);
  g.bezierCurveTo(8, -21, 22, -25, 37, -20);
  g.bezierCurveTo(30, -5, 14, 3, 0, 0);
  g.closePath();
  g.fillStyle = fill;
  g.fill();
  g.strokeStyle = "#18456c";
  g.lineWidth = 1.05;
  g.stroke();
  g.strokeStyle = "#c2f36b";
  g.lineWidth = 0.65;
  g.beginPath();
  g.moveTo(1, -1);
  g.quadraticCurveTo(17, -10, 31, -18);
  g.stroke();
  g.restore();
}

function ribbon(g, points, color, width, alpha = 1) {
  if (points.length < 3 || alpha <= 0) return;
  g.save();
  g.globalAlpha *= alpha;
  g.strokeStyle = color;
  g.lineWidth = width;
  g.lineCap = "round";
  g.lineJoin = "round";
  g.beginPath();
  g.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length - 1; i += 2) {
    const control = points[i];
    const end = points[i + 1] || points[i];
    g.quadraticCurveTo(control[0], control[1], end[0], end[1]);
  }
  g.stroke();
  g.restore();
}

function shard(g, x, y, size, rotation, color, alpha = 1) {
  if (alpha <= 0 || size <= 0) return;
  g.save();
  g.globalAlpha *= alpha;
  g.translate(x, y);
  g.rotate(rotation);
  g.beginPath();
  g.moveTo(-size * 0.5, -size * 0.2);
  g.lineTo(size * 0.45, -size * 0.48);
  g.lineTo(size * 0.2, size * 0.5);
  g.lineTo(-size * 0.56, size * 0.23);
  g.closePath();
  g.fillStyle = color;
  g.fill();
  g.strokeStyle = "#2c236d";
  g.lineWidth = max(0.45, size * 0.06);
  g.stroke();
  g.restore();
}

function drawThief(im, s, plane) {
  const t = finite(s?.t);
  const b = burst(s, 2.25);
  const p = burstProgress(s, 2.25);
  const m = pointer(s);
  plane("far", (g) => {
    draw(g, im.far);
    // The shop's radial sign catches a slow stolen-gold sweep, rather than a
    // card-wide bob.  It keeps the awning and crowd painted by the artist.
    g.save();
    g.translate(129, 160);
    g.rotate(t * 0.055 + m.x * 0.04);
    g.globalAlpha = 0.08 + hover(s, 0.035);
    for (let i = 0; i < 5; i += 1) {
      g.rotate(TAU / 5);
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(92, -7);
      g.lineTo(112, 4);
      g.closePath();
      g.fillStyle = i % 2 ? "#ffd56d" : "#fff1b0";
      g.fill();
    }
    g.restore();
  });
  plane("mid", (g) => {
    around(g, 150, 95, -0.008 * sin(t * 1.4) + 0.058 * b, 1 + 0.05 * b);
    g.translate(0, 1.8 * sin(t * 1.65) - 7 * b);
    draw(g, im.mid);
    const tremor = 0.8 * sin(t * 2.1) + 1.8 * b * sin(t * 8.4);
    // A little pressure line follows the thief's hovering fingertips.
    strokePath(
      g,
      [
        [139 + tremor, 194],
        [151 + tremor * 0.4, 204],
        [162 + tremor, 208],
      ],
      "#fff3c7",
      1.25,
      0.35 + 0.26 * b,
    );
    ring(
      g,
      157 + tremor,
      211,
      15 + 4 * b,
      5 + 1.5 * b,
      "#ffd764",
      0.85,
      0.18 + 0.32 * b,
      0.2,
      PI * 1.7,
      -0.12,
    );
    light(g, 154 + 1.5 * sin(t * 1.8), 207 + tremor, 2.4 + 1.8 * b, "#ffe28a", 0.44 + 0.25 * hover(s));
  });
  plane("near", (g) => {
    draw(g, im.near);
    // Idle: one loose coin rolls at the lip of the counter.
    const roll = cycle(t + 0.4, 0.16);
    coin(
      g,
      184 + 19 * roll,
      272 - 11 * sin(PI * roll),
      7.2,
      -0.22 + roll * TAU,
      0.38 + 0.24 * sin(PI * roll),
      "#f4a627",
    );
    if (p >= 0) {
      // Tap: the target's coin leaves the marked pocket and drops into the
      // thief's stash.  The pointer determines where the theft began.
      const start = [clamp(132 + m.x * 45, 92, 192), clamp(196 + m.y * 35, 166, 240)];
      const end = [203, 307];
      for (let i = 0; i < 4; i += 1) {
        const u = clamp(p * 1.14 - i * 0.13);
        if (u <= 0 || u >= 1) continue;
        const q = pointOnQuadratic(start, [211 - i * 5, 183 + i * 15], end, u);
        const r = 6.3 + 2.9 * sin(PI * u);
        coin(g, q[0], q[1], r, u * 7 + i, sin(PI * u) * (0.55 + 0.42 * b));
        if (i === 0) glow(g, q[0], q[1], 13, "#ffcf55", 0.13 * b);
      }
      ring(
        g,
        start[0],
        start[1],
        11 + 24 * p,
        5 + 8 * p,
        "#ffe99c",
        1.1,
        (1 - p) * 0.65,
        -0.4,
        PI * 1.7,
        -0.2,
      );
    }
  });
}

function drawMimic(im, s, plane) {
  const t = finite(s?.t);
  const b = burst(s, 2.5);
  const p = burstProgress(s, 2.5);
  const m = pointer(s);
  plane("far", (g) => {
    draw(g, im.far);
    // The sun behind the leaves brightens in the direction of the disguise.
    glow(g, 124 + m.x * 5, 111 + m.y * 3, 61 + 8 * b, "#fff18a", 0.07 + 0.12 * b + 0.02 * phase(t, 1.4));
    ring(
      g,
      125,
      111,
      51 + 5 * b,
      51 + 5 * b,
      "#fff4ae",
      0.75,
      0.12 + 0.15 * b,
      -t * 0.16,
      -t * 0.16 + PI * 1.45,
    );
  });
  plane("mid", (g) => {
    draw(g, im.mid);
    // The chameleon eye tracks the card that is about to be copied.
    const eyeX = 199;
    const eyeY = 96;
    const blink = max(0, sin(t * 1.28 + 1.4)) ** 90;
    const pupilX = eyeX + 3.7 * m.x + 1.5 * sin(t * 1.8);
    const pupilY = eyeY + 2.3 * m.y;
    ellipse(g, eyeX, eyeY, 8.8, 8.1 * (1 - 0.72 * blink), "#b8d85c", "#2f3653", 1.2, 0.72);
    ellipse(g, pupilX, pupilY, 2.5, max(0.55, 2.3 * (1 - 0.8 * blink)), "#1a2351", null, 1, 0.94);
    glint(g, pupilX - 0.8, pupilY - 0.8, 1.1, 0.8, "#fff8cb");
    strokePath(
      g,
      [
        [164, 131],
        [169 + 2 * phase(t, 1.7), 126],
        [175, 129],
      ],
      "#d6f074",
      0.8,
      0.3 + 0.25 * hover(s),
    );
    if (p >= 0) {
      const pulse = sin(PI * p);
      ring(g, eyeX, eyeY, 11 + 10 * pulse, 9 + 7 * pulse, "#b9ff86", 1.05, 0.7 * pulse, -0.4, PI * 1.7);
      strokePath(
        g,
        [
          [178, 112],
          [184 + 8 * pulse, 120 - 14 * pulse],
          [194 + 12 * pulse, 106 - 16 * pulse],
        ],
        "#c9f875",
        1.25,
        0.5 * pulse,
      );
    }
  });
  plane("near", (g) => {
    g.save();
    around(g, 125, 180, 0.024 * sin(t * 1.4) + b * 0.036, 1.038);
    draw(g, im.near);
    g.restore();
    // Foreground leaves sway independently, giving the branch a readable
    // depth cue even while the original chameleon remains crisp.
    for (let i = 0; i < 4; i += 1) {
      const side = i % 2 ? 1 : -1;
      const u = cycle(t + i * 0.17, 0.075 + i * 0.007);
      leaf(
        g,
        14 + (i % 2) * 204 + side * 8 * sin(TAU * u),
        220 + i * 32,
        0.52 + 0.12 * (i % 3),
        side * (0.58 + 0.25 * sin(t * 0.9 + i)),
        0.34 + 0.2 * sin(PI * u),
        i % 2 ? "#45c876" : "#7fe76b",
      );
    }
    if (p >= 0) {
      // Tap: the card is swallowed by a green mimic wave at the mouth.
      const u = clamp(p * 1.18);
      const q = pointOnQuadratic([34, 292], [95, 208], [208, 127], u);
      cardGlyph(
        g,
        q[0],
        q[1],
        24 - 8 * u,
        34 - 11 * u,
        -0.32 + 1.4 * u,
        sin(PI * u) ** 0.55,
        "#d93657",
        "#ffe16e",
      );
      ring(
        g,
        q[0],
        q[1],
        10 + 15 * sin(PI * u),
        6 + 10 * sin(PI * u),
        "#d9fb79",
        0.9,
        0.65 * sin(PI * u),
        -0.2,
        PI * 1.6,
      );
      for (let i = 0; i < 3; i += 1) {
        const a = -0.8 + i * 0.8;
        strokePath(
          g,
          [
            [q[0] + cos(a) * 8, q[1] + sin(a) * 5],
            [q[0] + cos(a) * (17 + 8 * u), q[1] + sin(a) * (11 + 6 * u)],
          ],
          "#ddff8a",
          0.8,
          0.45 * sin(PI * u),
        );
      }
    }
  });
}

function drawLeave(im, s, plane) {
  const t = finite(s?.t);
  const b = burst(s, 2.6);
  const p = burstProgress(s, 2.6);
  plane("far", (g) => {
    draw(g, im.far);
    const swell = 0.5 + 0.5 * phase(t, 1.1);
    glow(g, 126, 89, 56 + 12 * b, "#bcf5ff", 0.12 + 0.11 * swell + 0.16 * b);
    ring(
      g,
      126,
      89,
      37 + 11 * swell + 18 * b,
      22 + 7 * swell + 12 * b,
      "#d9ffff",
      0.85,
      0.26 + 0.24 * b,
      t * 0.12,
      t * 0.12 + PI * 1.7,
      -0.14,
    );
    if (p >= 0) {
      const open = sin(PI * clamp(p * 1.15));
      for (let i = 0; i < 8; i += 1) {
        const a = (i * TAU) / 8 + t * 0.2;
        line(
          g,
          [
            [126 + cos(a) * 24, 89 + sin(a) * 15],
            [126 + cos(a) * (44 + 26 * open), 89 + sin(a) * (29 + 18 * open)],
          ],
          "#d7ffff",
          0.85 + open * 0.55,
          open * 0.42,
        );
      }
    }
  });
  plane("mid", (g) => {
    g.save();
    const lift = p < 0 ? 0 : sin(PI * p) ** 1.45;
    around(g, 132, 70, 0.021 * sin(t * 1.2) + 0.14 * lift, 1 + 0.024 * sin(t * 1.73) - 0.78 * lift);
    g.translate(0, -9 * lift);
    draw(g, im.mid);
    g.restore();
    glow(g, 132, 70, 49 + 24 * b, "#d5ffff", b * 0.46);
    // A narrow blue-white wake follows the anonymous traveler, not the whole
    // plate. It points toward the exit aperture above the figure.
    const drift = 2.6 * phase(t, 1.32) + 4.8 * b * phase(t, 6.1);
    ribbon(
      g,
      [
        [64 + drift, 288],
        [93, 274 - 10 * b],
        [116, 232],
        [137, 182],
        [148, 132],
      ],
      "#8beeff",
      2.2 + 2.2 * b,
      0.26 + 0.2 * b,
    );
    light(g, 127 + 2 * phase(t, 1.5), 94, 3.2 + 2 * b, "#d8ffff", 0.46 + 0.32 * b);
    if (p >= 0) {
      const pull = sin(PI * clamp(p * 1.12));
      line(
        g,
        [
          [65, 303],
          [91 - 10 * pull, 272 - 16 * pull],
        ],
        "#d7ffff",
        1.35,
        0.25 + 0.45 * pull,
      );
      line(
        g,
        [
          [187, 280],
          [158 + 12 * pull, 231 + 8 * pull],
        ],
        "#d7ffff",
        1.15,
        0.2 + 0.4 * pull,
      );
    }
  });
  plane("near", (g) => {
    draw(g, im.near);
    const w = 0.5 + 0.5 * phase(t, 0.85);
    ribbon(
      g,
      [
        [32, 344],
        [68, 331 + 8 * w],
        [104, 347 - 6 * w],
        [141, 317 + 10 * w],
        [212, 285],
      ],
      "#73eaff",
      1.15 + 1.2 * w,
      0.44,
    );
    for (let i = 0; i < 5; i += 1) {
      const u = cycle(t * (0.07 + i * 0.009), 1, i * 0.21);
      shard(
        g,
        70 + i * 33 + 7 * sin(TAU * u),
        246 + i * 14 - 18 * sin(PI * u),
        4 + (i % 2) * 2,
        u * TAU + i,
        i % 2 ? "#6edfff" : "#9568ff",
        0.24 + 0.25 * sin(PI * u),
      );
    }
    if (p >= 0) {
      const open = sin(PI * clamp(p));
      for (let i = 0; i < 7; i += 1) {
        const a = -1.1 + i * 0.35;
        const distance = 24 + 62 * open + i * 4;
        shard(
          g,
          126 + cos(a) * distance,
          91 + sin(a) * distance * 0.58,
          3 + 2 * open,
          a + PI / 4,
          i % 2 ? "#8beeff" : "#b293ff",
          open * 0.55,
        );
      }
    }
  });
}

function drawLevy(im, s, plane) {
  const t = finite(s?.t);
  const b = burst(s, 2.35);
  const p = burstProgress(s, 2.35);
  plane("far", (g) => {
    draw(g, im.far);
    // The ochre field is a tabletop: a slow surveying line crosses it as the
    // collector chooses a nearby player's card.
    const sweep = cycle(t + 0.17, 0.055);
    line(
      g,
      [
        [16 + sweep * 215, 245],
        [46 + sweep * 215, 241 - 8 * phase(t, 1.2)],
      ],
      "#fff1bd",
      0.7,
      0.18,
    );
    line(
      g,
      [
        [27 + sweep * 215, 258],
        [58 + sweep * 215, 254 - 8 * phase(t, 1.2)],
      ],
      "#7f3e39",
      0.5,
      0.15,
    );
    ring(
      g,
      116,
      263,
      44 + hover(s, 4),
      30 + hover(s, 3),
      "#ffe6a4",
      0.6,
      0.12 + hover(s, 0.07),
      t * 0.05,
      t * 0.05 + PI * 1.2,
      -0.2,
    );
  });
  plane("mid", (g) => {
    // The hand pivots at the wrist, carrying the original blue print.
    around(g, 47, 351, 0.026 * sin(t * 1.22) - 0.064 * b, 1.023);
    draw(g, im.mid);
    light(g, 152, 115, 5 + 1.8 * sin(t * 2.1) + 10 * b, "#91eeff");
    if (b) ring(g, 152, 115, 17 + 22 * b, 17 + 22 * b, "#c6ffff", 1.2, b * 0.84, t, t + 5.25);
  });
  plane("near", (g) => {
    draw(g, im.near);
    const target = [139, 115];
    if (p < 0) return;
    for (let i = 0; i < 6; i++) {
      const u = clamp(p * 1.64 - i * 0.124);
      if (u <= 0 || u >= 1) continue;
      const q = pointOnQuadratic([i % 2 ? 249 : 2, 191 + 24 * i], [i % 2 ? 205 : 46, 56 + i * 14], target, u);
      cardGlyph(
        g,
        q[0],
        q[1],
        22 - 10 * u,
        34 - 16 * u,
        -0.68 + u * 2.45 + i,
        sin(PI * u) ** 0.5,
        i % 2 ? "#1c8de4" : "#0874c8",
        "#dffeff",
      );
    }
  });
}

function drawMug(im, s, plane) {
  const t = finite(s?.t);
  const b = burst(s, 2.55);
  const p = burstProgress(s, 2.55);
  plane("far", (g) => {
    draw(g, im.far);
    const horizon = 0.5 + 0.5 * phase(t, 0.8);
    glow(g, 104, 194, 57 + 8 * horizon, "#ffdb62", 0.06 + 0.05 * horizon);
    for (let i = 0; i < 4; i += 1) {
      line(
        g,
        [
          [34 + i * 49, 244],
          [70 + i * 45 + 3 * phase(t, 0.7, i), 222],
        ],
        i % 2 ? "#ffec98" : "#ff9450",
        0.7,
        0.14 + 0.08 * horizon,
      );
    }
  });
  plane("mid", (g) => {
    const tug = b * sin(4 * PI * b);
    around(g, 119, 215, 0.005 * sin(t * 1.7) + 0.025 * tug, 1.025 + 0.021 * tug, 1.028 - 0.018 * tug);
    draw(g, im.mid);
    const knot = [119 + 2 * phase(t, 1.8), 215 + 2 * phase(t, 1.45, 0.4)];
    const squeeze = 1 + 0.08 * phase(t, 1.32) + 0.17 * b;
    ring(
      g,
      knot[0],
      knot[1],
      17 * squeeze,
      10 / squeeze,
      "#b6f279",
      0.8,
      0.22 + 0.24 * b,
      -0.4,
      PI * 1.7,
      0.15,
    );
    strokePath(
      g,
      [
        [98, 271],
        [112 + 3 * phase(t, 2.2), 278],
        [129, 273],
      ],
      "#b5ed73",
      1.25,
      0.26 + 0.22 * b,
    );
    strokePath(
      g,
      [
        [107, 285],
        [125 + 3 * phase(t, 1.8), 292],
        [142, 282],
      ],
      "#0d7059",
      0.85,
      0.34 + 0.18 * b,
    );
    if (p >= 0) {
      const open = sin(PI * clamp(p * 1.08));
      line(
        g,
        [
          [102, 254],
          [92 - 12 * open, 239 - 8 * open],
        ],
        "#e9ffb0",
        1.05,
        0.24 + 0.38 * open,
      );
      line(
        g,
        [
          [137, 255],
          [149 + 14 * open, 239 - 9 * open],
        ],
        "#e9ffb0",
        1.05,
        0.24 + 0.38 * open,
      );
    }
  });
  plane("near", (g) => {
    draw(g, im.near);
    const bag = [120, 215];
    // Idle: the tie tugs against the cloth; the two surrounding slash marks
    // are animated as the bundle resists being taken.
    const tug = 1.8 * phase(t, 1.9) + 3.5 * b * phase(t, 7);
    line(
      g,
      [
        [96, 267],
        [82 - tug, 252 - 2 * phase(t, 1.2)],
      ],
      "#f6ad45",
      1.2,
      0.34 + 0.25 * b,
    );
    line(
      g,
      [
        [147, 268],
        [163 + tug, 251 - 2 * phase(t, 1.4)],
      ],
      "#f6ad45",
      1.2,
      0.34 + 0.25 * b,
    );
    if (p >= 0) {
      // Tap: the selected card is pulled out of the green bundle and toward
      // the pointer, with two smaller cards following its wake.
      const target = [clamp(s.u, 28, 222), clamp(s.v, 54, 276)];
      for (let i = 0; i < 3; i += 1) {
        const u = clamp(p * 1.16 - i * 0.14);
        if (u <= 0 || u >= 1) continue;
        const q = pointOnQuadratic(bag, [190 - i * 55, 52 - i * 15], target, u);
        cardGlyph(
          g,
          q[0],
          q[1],
          21 + 5 * u,
          32 + 7 * u,
          -0.42 + u * (2.5 + i * 0.2),
          sin(PI * u) * 0.88,
          i === 0 ? "#23a4d8" : "#1c7ec8",
          "#dcffb7",
        );
        if (i === 0) glow(g, q[0], q[1], 16, "#73edca", 0.16 * b);
      }
      ring(
        g,
        bag[0],
        bag[1],
        11 + 20 * sin(PI * clamp(p)),
        7 + 12 * sin(PI * clamp(p)),
        "#afff83",
        1.05,
        0.62 * sin(PI * clamp(p)),
        -0.4,
        PI * 1.8,
        0.15,
      );
    }
  });
}

export const spells = {
  1007: drawThief,
  1010: drawMimic,
  1014: drawLeave,
  1018: drawLevy,
  1021: drawMug,
};
