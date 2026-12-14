import { around, bubble, draw, fract, glint, glow, light, rnd, sat, sparks } from "./drawing.js";

const { sin, cos, PI } = Math;
const tau = 2 * PI;

function cut(g, image, mask) {
  g.save();
  g.clip(mask);
  draw(g, image);
  g.restore();
}

// 031. The paper, the two wings and the halo have distinct pivots. The wing
// roots extend a little behind the fold so they stay attached on a downstroke.
const wings = [
  new Path2D("M3 131L50 145L66.9 181L76 204L88 235L79 250H16Z"),
  new Path2D("M181 51L224 28L249 61L244 205L195 187L190 167L179.3 117Z"),
];
const letter = new Path2D("M54 142L117 152L175 101L190.2 168L202 205L151 262L91 248L76 205L65 178Z");
const halo = new Path2D("M64 82H161V118L105 139H64Z");
const mailbox = new Path2D("M0 299L69 281L148 283L222 231H250V360H0Z");
const plume = new Path2D("M0 0Q-12 -16 0 -28L-1 -21Q5 -34 19 -34Q12 -29 12 -19L7 -17L11 -17Q9 -4 0 0Z");
const vane = new Path2D("M0 0Q-6 -13 13 -29L4 -15L8 -16Z");
const quill = new Path2D("M-2 5Q2 -16 15 -31");

function feather(g, x, y, size, angle, opacity) {
  g.save();
  g.translate(x, y);
  g.rotate(angle);
  g.scale(size, size);
  g.globalAlpha = opacity;
  g.lineJoin = "round";
  g.fillStyle = "#ffc5e4";
  g.fill(plume);
  g.strokeStyle = "#9f3d99";
  g.lineWidth = 0.85;
  g.stroke(plume);
  g.fillStyle = "#ed7db6";
  g.fill(vane);
  g.strokeStyle = "#fff1e6";
  g.lineWidth = 1.4;
  g.stroke(quill);
  g.restore();
}

export function postcard(im, s, plane) {
  const { t, burst: b } = s;
  const flight = b < 2.45 ? sin(PI * (b / 2.45) ** 0.67) : 0;
  const flap = sin(3.2 * t + flight * 3.6);
  plane("far", (g) => {
    draw(g, im.far);
    sparks(g, t, 51, ["#ffefcb", "#ffd5e8", "#cfcaff"], 16, 245);
    glow(g, 170, 92, 62, "#ffb977", 0.07 + 0.11 * (0.5 + 0.5 * sin(1.46 * t)));
  });
  plane("mid", (g) => {
    g.translate(3.2 * sin(t * 0.86) + s.x * 1.5, 6.5 * sin(t * 1.6) - 32 * flight);
    around(g, 125, 177, 0.025 * sin(1.6 * t + 0.8) - 0.055 * flight, 1);
    for (const [i, wing] of wings.entries()) {
      g.save();
      const side = i ? 1 : -1;
      around(
        g,
        i ? 186 : 76,
        i ? 161 : 212,
        side * (0.155 * flap + 0.045 * flight),
        1 - 0.068 * (1 + flap),
        1 - 0.032 * flap,
      );
      g.translate(-side * 2.4, 0);
      cut(g, im.mid, wing);
      g.restore();
    }
    cut(g, im.mid, letter);
    g.save();
    g.translate(1.2 * cos(t * 2), -2.2 - 4 * sin(2.1 * t) - 4 * flight);
    around(g, 113, 112, 0.066 * sin(t * 2), 1 + 0.025 * flap);
    cut(g, im.mid, halo);
    const a = 2.4 * t;
    light(g, 113 + 36 * cos(a) + 3.5 * sin(a), 110 - 16 * cos(a) + 8.2 * sin(a), 4 + 2.5 * flight, "#ffcc62");
    g.restore();
  });
  plane("near", (g) => {
    for (let i = 0; i < 6; i++) {
      const p = fract(0.14 + 0.173 * i + t * (0.061 + 0.025 * rnd(i)));
      const side = i % 2 ? 1 : -1;
      feather(
        g,
        125 + side * (58 + 42 * rnd(i + 8)) + 13 * sin(t * 1.2 + i * 2),
        25 + p * 286,
        0.48 + 0.39 * rnd(i),
        -0.44 + side * 0.92 + 0.58 * sin(t * 1.46 + i),
        sat(sin(PI * p) * 3.6),
      );
    }
    if (b < 2.65)
      for (let i = 0; i < 12; i++) {
        const u = (b - i * 0.045) / 1.98;
        if (u < 0 || u > 1) continue;
        const a = i % 2 ? 1 : -1;
        feather(
          g,
          125 + a * (49 + 75 * (1 - (1 - u) ** 3)) + 10 * sin(7 * u + i),
          178 - 86 * sin(PI * u) + u * (106 + 42 * rnd(i)),
          0.46 + 0.48 * rnd(i + 8),
          a * (u * 4.3 + 0.45) + 0.5 * sin(i + 6 * u),
          sat(4 * sin(PI * u)),
        );
      }
    cut(g, im.near, mailbox);
    light(g, 219, 270, 3 + 1.4 * cos(t * 2.2), "#ffc0d6");
  });
}

// 002. The tide follows the curved bay inside the picture. A second breaker
// passes in front of the frame, with individual spray falling back under gravity.
const seaWindow = new Path2D("M66.5 155L73 117L140 108L170 109L191 137L129 146Z");
const shore = new Path2D(
  "M73 118C100 115 130 108 152 111C170 114 139 118 146 119C194 120 185 130 130 146L66 155Z",
);
const foam = new Path2D("M73 118C100 115 130 108 152 111C170 114 139 118 146 119C194 120 185 130 130 146");
const reef = new Path2D(
  "M0 255H20L29 259L38 257L43 251L50 248L64 249L90 276L138 286L166 273L198 267L202 247L225 241L232 218H250V360H0Z",
);

function breaker(g, amount, strength) {
  if (amount <= 0 || amount >= 1) return;
  const angle = PI * (1 - amount);
  const x = 125 + 132 * cos(angle),
    y = 92 + 96 * sin(angle);
  g.save();
  g.translate(x, y);
  g.rotate(Math.atan2(-96 * cos(angle), 132 * sin(angle)));
  g.globalAlpha = sat(5 * sin(angle)) * (0.64 + 0.34 * strength);
  g.scale(0.72 + 0.38 * strength, 0.78 + 0.65 * strength);
  g.beginPath();
  g.moveTo(-49, -7);
  g.quadraticCurveTo(-36, 1, -22, -3);
  g.bezierCurveTo(-12, -9, -4, -10, 6, -7);
  g.quadraticCurveTo(2, -5, -2, -1);
  g.quadraticCurveTo(7, -3, 14, -1);
  g.bezierCurveTo(-8, 7, -30, 5, -49, -7);
  g.fillStyle = "#80fdf1";
  g.fill();
  g.beginPath();
  g.moveTo(-26, -2);
  g.bezierCurveTo(-16, -4, -12, -12, 6, -7);
  g.quadraticCurveTo(-6, -6, -4, -2);
  g.quadraticCurveTo(-12, -5, -26, -2);
  g.fillStyle = "#fffef1";
  g.fill();
  for (let j = 0; j < 8; j++) {
    const u = fract(amount * 4.6 + j * 0.218);
    g.beginPath();
    g.ellipse(
      4 - 24 * u + 12 * rnd(j),
      -6 - (18 + 21 * rnd(j + 7)) * u * (1 - u),
      1.7 * (1 - u) + 0.4,
      1 - u + 0.3,
      -0.65,
      0,
      tau,
    );
    g.fill();
  }
  g.restore();
}

export function coast(im, s, plane) {
  const { t, burst: b } = s;
  const swell = b < 2 ? sin((PI * b) / 2) ** 1.4 : 0;
  plane("far", (g) => {
    draw(g, im.far);
    glow(g, 172, 70, 52, "#fffdc7", 0.18 + 0.09 * sin(t * 1.8));
    for (let i = 0; i < 8; i++) {
      g.beginPath();
      const x = 17 + i * 37;
      g.moveTo(105 + x * 0.15, 70);
      g.lineTo(x - 54 + 18 * sin(i + t * 0.65), 360);
      g.lineTo(x - 24 + 17 * sin(i + t * 0.65), 360);
      g.fillStyle = "rgba(114,254,255," + (0.045 + 0.038 * sin(t + i)) + ")";
      g.fill();
    }
    for (let i = 0; i < 13; i++) {
      const u = fract(i * 0.347 + t * (0.071 + 0.062 * rnd(i)));
      bubble(
        g,
        im,
        250 * rnd(i + 21) + 5 * sin(t + i),
        338 - 216 * u,
        1.7 + 2.55 * rnd(i),
        sin(PI * u) * 0.7,
      );
    }
  });
  plane("mid", (g) => {
    draw(g, im.mid);
    g.save();
    g.clip(seaWindow);
    const tide = 0.5 + 0.5 * sin(2.32 * t);
    g.translate(tide * 4 + 6 * swell, 0);
    g.fillStyle = "#2d61bf";
    g.fill(shore);
    g.save();
    g.clip(shore);
    g.beginPath();
    g.moveTo(61, 117);
    g.lineTo(150 + 5 * tide, 113);
    g.bezierCurveTo(101, 122, 196, 121, 126 + 7 * tide, 134);
    g.quadraticCurveTo(90, 139, 137, 143);
    g.lineTo(46, 166);
    g.closePath();
    g.fillStyle = "#21489d";
    g.fill();
    for (let j = 0; j < 12; j++) {
      const u = fract(t * (0.2 + 0.08 * rnd(j)) + j * 0.409);
      g.globalAlpha = sin(PI * u) * 0.89;
      g.fillStyle = j % 3 ? "#9ceff4" : "#fffedb";
      g.beginPath();
      g.ellipse(72 + 83 * rnd(j + 5) + u * 13, 119 + 22 * rnd(j), 1 + 6 * sin(PI * u), 0.36, -0.09, 0, tau);
      g.fill();
    }
    g.restore();
    for (let j = 0; j < 3; j++) {
      g.save();
      g.translate(-j * (5 + 1.5 * tide) - 2, 0);
      g.lineWidth = j ? 1 : 3.6 + swell * 2.7;
      g.strokeStyle = j ? "#65e3ec" : "#fff9dc";
      g.globalAlpha = j ? 0.43 + 0.32 * sin(t * 2.3 - j) : 0.95;
      g.stroke(foam);
      g.restore();
    }
    g.restore();
    breaker(g, fract(t * 0.28), 0);
    breaker(g, b / 1.28, 1);
    for (const [j, [x, y]] of [
      [61, 58],
      [138, 168],
      [209, 124],
      [177, 48],
    ].entries())
      light(g, x, y, 3.5 + 2.9 * sin(t * 2.97 + j * 1.8), "#89fffc");
  });
  plane("near", (g) => {
    cut(g, im.near, reef);
    for (let i = 0; i < 11; i++) {
      const u = fract(i * 0.226 + t * (0.093 + 0.06 * rnd(i + 12)));
      const x = (i % 2 ? 22 : 162) + 58 * rnd(i) + 5 * sin(i + t * 1.9);
      bubble(
        g,
        im,
        x,
        297 - 157 * u,
        (3.1 + 9.3 * rnd(i + 26)) * (0.83 + u * 0.25),
        sat(4 * sin(PI * u)) * 0.95,
      );
    }
    if (b < 2)
      for (let j = 0; j < 30; j++) {
        const u = (b - 0.27 - 0.33 * rnd(j + 6)) / 1.28;
        if (u <= 0 || u >= 1) continue;
        const x = 138 + (rnd(j) * 2 - 1) * (20 + 137 * u);
        const y = 182 - (137 + 120 * rnd(j + 4)) * u + 313 * u * u;
        bubble(g, im, x, y, 1.25 + 3.4 * rnd(j + 38), sat(4 * sin(PI * u)));
      }
    light(g, 213, 289, 4 + 2.8 * cos(t * 1.57), "#6ffeff");
  });
}

// 077. Facets reflect the light sweep at different angles. The four strings
// use the same curved layout and bead spacing as the original drawing.
const stone = new Path2D("M75 144L87 113L145 97L162 115L182 186L166 211L95 229L75 210Z");
const table = new Path2D("M91 125L139 112L150 124L160 176L150 190L106 201L92 193Z");
const orbit = new Path2D(
  "M-151 -14C-89 -72 115 -53 144 -8C112 -46 -75 -61 -151 -14ZM-150 -3C-112 59 88 67 151 5C105 52 -107 42 -150 -3Z",
);
const strings = [
  [-19, 74, 0.94, -7, 14, 0.55],
  [165, 50, 1.16, -10, 9, 0.58],
  [131, 300, 1.41, -27, 11, 0.68],
  [-34, 236, 1.29, 23, 8, 0.85],
];
const gemTear = new Path2D("M0 -19L10 -4L5 11L-2 16L-9 -4Z");
function shineAcross(g, mask, angle, u, opacity) {
  if (u <= 0 || u >= 1) return;
  g.save();
  g.clip(mask);
  g.translate(127, 164);
  g.rotate(angle);
  const x = -123 + 246 * u;
  const shine = g.createLinearGradient(x - 27, 0, x + 27, 0);
  for (const [at, col] of [
    [0, "#baffed00"],
    [0.38, "#9effcb61"],
    [0.48, "#f7ffe7df"],
    [0.58, "#effff659"],
    [1, "#baffed00"],
  ])
    shine.addColorStop(at, col);
  g.globalCompositeOperation = "screen";
  g.globalAlpha = opacity;
  g.fillStyle = shine;
  g.fillRect(x - 28, -121, 56, 242);
  g.restore();
}

function pearls(g, spec, n, t, b) {
  const [x, y, size, deg, count, bend] = spec;
  g.save();
  g.translate(x, y);
  g.rotate((deg * PI) / 180);
  g.scale(size, size);
  const highlight = fract(t * 0.29 + 0.27 * n);
  const pearl = g.createLinearGradient(-4.5, -6.5, 4.4, 6.5);
  for (const [at, c] of [
    [0, "#fffef1"],
    [0.33, "#b6f9ff"],
    [0.67, "#60b7f6"],
    [1, "#6d60e8"],
  ])
    pearl.addColorStop(at, c);
  const bead = (x, y, r, c) => {
    g.beginPath();
    g.arc(x, y, r, 0, tau);
    g.fillStyle = c;
    g.fill();
  };
  for (let i = 0; i < count; i++) {
    const f = i / (count - 1);
    const k = n % 2 ? 1 - f : f;
    const p = sat((b - 0.38 * k - 0.1 * n) / 0.86);
    const kick = sin(PI * p);
    const dy = sin(2.12 * t + i * 0.41 + n * 1.89) * 3.5 - (n >= 2 ? 1 : -1) * kick * 10.5;
    const px = i * 12 + 1.3 * sin(t * 1.25 + 0.4 * i + n),
      py = bend * (i - count / 2) ** 2 + dy;
    g.save();
    g.translate(px, py);
    bead(0, 0, 6.55, pearl);
    g.strokeStyle = "#413a75";
    g.lineWidth = 0.45;
    g.stroke();
    bead(-1.75, -1.8, 4.4, "#fff9e9");
    bead(-2.5, -3.4, 1.8, "#fffefc");
    const flash = Math.exp(-590 * (k - highlight) ** 2) + kick * 0.79;
    if (flash > 0.02) light(g, -2, -1, 7 * flash, "#fff4a1", sat(flash));
    if (n === 3 && i === count - 1) {
      g.rotate(0.25 + 0.2 * sin(2 * t) + kick * 0.3);
      g.translate(0, 7);
      g.scale(0.63, 0.63);
      g.fillStyle = "#6849ae";
      g.fill(gemTear);
      g.strokeStyle = "#281a56";
      g.lineWidth = 1;
      g.stroke(gemTear);
      g.fillStyle = "#cf77fc";
      g.fill(new Path2D("M0 -19L4 -2L-2 16L-5 -3Z"));
      glint(g, -2, -3, 6);
    }
    g.restore();
  }
  g.restore();
}

export function emerald(im, s, plane) {
  const { t, burst: b } = s;
  const pulse = b < 1.9 ? sin(PI * (b / 1.9) ** 0.64) : 0;
  plane("far", (g) => {
    draw(g, im.far);
    sparks(g, t, 44, ["#ffffe1", "#81ffff", "#aeffd9"]);
    for (let i = 0; i < 8; i++) {
      const a = 0.28 * t + (i * tau) / 8;
      glint(g, 127 + 99 * cos(a), 168 + 99 * sin(a), 2.7 + 1.9 * cos(t * 2 + i), 0.77, "#aaffed", a);
    }
  });
  plane("mid", (g) => {
    g.translate(1.45 * sin(t), 3.9 * sin(t * 1.65));
    around(g, 127, 163, 0.036 * sin(1.6 * t) + 0.035 * s.x, 0.99 + 0.012 * sin(t * 1.52) + 0.04 * pulse);
    draw(g, im.mid);
    const travel = fract(t * 0.265 + 0.11) * 1.46;
    shineAcross(g, stone, 0.57, travel, 0.57);
    shineAcross(g, table, -0.44, travel - 0.09, 0.41);
    shineAcross(g, stone, 0.58, b / 1.14, 0.98);
    shineAcross(g, table, -0.48, (b - 0.18) / 0.84, 0.86);
    for (const [j, [x, y]] of [
      [92, 136],
      [154, 106],
      [130, 193],
      [176, 193],
      [86, 231],
    ].entries()) {
      const ray = (0.5 + 0.5 * sin(t * 2.65 + j * 1.4)) ** 4;
      light(g, x, y, 3 + 6.6 * ray + 6 * pulse, "#faffb0", 0.43 + 0.52 * ray);
    }
    if (pulse > 0) glow(g, 125, 160, 95, "#b5fff7", 0.28 * pulse);
  });
  plane("near", (g) => {
    strings.forEach((spec, n) => pearls(g, spec, n, t, b));
    g.save();
    g.translate(127, 169);
    g.rotate((-35 * PI) / 180 + 0.057 * sin(t * 1.31) + pulse * 0.21);
    g.scale(1.08, 1.08 + 0.09 * cos(t * 1.34));
    g.fillStyle = "#fff9e3";
    g.globalAlpha = 0.93;
    g.fill(orbit);
    g.restore();
    if (b < 2.3)
      for (let i = 0; i < 23; i++) {
        const u = (b - rnd(i + 9) * 0.49) / 1.47;
        if (u <= 0 || u >= 1) continue;
        const a = (tau * i) / 23 + 0.55 * u;
        const r = 51 + (78 + 64 * rnd(i + 6)) * (1 - (1 - u) ** 2);
        glint(
          g,
          127 + r * cos(a),
          168 + 1.13 * r * sin(a),
          2.6 + 7 * rnd(i),
          sin(PI * u),
          i % 3 ? "#eaffda" : "#fff9af",
          a + u,
        );
      }
  });
}
