import {
  around,
  bubble,
  draw,
  fract,
  glint,
  glow,
  light,
  line,
  ripple,
  rnd,
  sat,
  sparks,
} from "./drawing.js";

const { sin, cos, PI, abs } = Math;
const tau = PI * 2;
const pulse = (age, span) => (age < 0 || age >= span ? 0 : sin((PI * age) / span));
const smooth = (x) => sat(x) ** 2 * (3 - 2 * sat(x));
const swing = new Path2D(
  "M-151 -14C-89 -72 115 -53 144 -8C112 -46 -75 -61 -151 -14ZM-150 -3C-112 59 88 67 151 5C105 52 -107 42 -150 -3Z",
);

// 033. Preserve the printed shadow. The iced biscuit flips about its own
// axis as the five small cookies tumble, each following a different arc.
const sweets = [
  [17, 77, 1.1, 0.4],
  [227, 279, 1.55, 0.28],
  [32, 300, 1.24, -0.32],
  [173, 338, 0.9, 0.55],
  [224, 52, 0.83, 0.12],
];
const sugar = ["#ffedbc", "#f64484", "#58ebc7", "#ffb432"];
function cookies(im, { t, burst: b }, plane) {
  const lift = pulse(b, 1.64);
  plane("far", (g) => {
    draw(g, im.far);
    for (let i = 0; i < 20; i++) {
      const u = fract(t * 0.094 + i * 0.1741);
      glint(g, rnd(100 + i) * 250, 336 - u * 334, 1.1 + 1.3 * rnd(i), sin(PI * u) * 0.79, "#fffde8", u * 1.9);
    }
  });
  plane("mid", (g) => {
    const rotation = tau * smooth(b / 1.64);
    g.translate(0, 3.8 * sin(t * 1.91) - 24 * lift);
    around(g, 121, 162, 0.034 * sin(t * 1.52) + 0.11 * lift, 0.99 + 0.01 * sin(t * 2.34));
    g.translate(121, 162);
    g.rotate(-0.37);
    g.scale(1, Math.sign(cos(rotation)) * Math.max(0.043, abs(cos(rotation))));
    g.rotate(0.37);
    g.translate(-121, -162);
    draw(g, im.mid);
    for (const [i, [x, y]] of [
      [45, 206],
      [68, 167],
      [151, 101],
      [207, 162],
    ].entries()) {
      light(g, x, y, 2 + 4 * (0.5 + 0.5 * sin(t * 3.25 - i * 1.57)) ** 4, "#ffea7b");
    }
  });
  plane("near", (g) => {
    g.save();
    around(g, 125, 180, 0.016 * sin(t * 1.35) + 0.04 * lift, 1.018 + 0.02 * lift);
    draw(g, im.near);
    g.restore();
    for (let i = 0; i < 36; i++) {
      const u = fract(t * (0.129 + 0.07 * rnd(i)) + i * 0.337);
      const x = rnd(i + 53) * 235 + 6 + 5 * sin(u * tau + i);
      const y = (i % 2 ? 19 : 247) + u * 85;
      const a = t * 1.7 + i * 4.2;
      line(
        g,
        [
          [x, y],
          [x + cos(a) * 4, y + sin(a) * 4],
        ],
        sugar[i % 4],
        1.2 + rnd(i),
        sin(PI * u),
      );
    }
    if (b < 2.4)
      for (let i = 0; i < 41; i++) {
        const u = (b - 0.25 - 0.24 * rnd(i)) / 1.73;
        if (u <= 0 || u >= 1) continue;
        const x = 124 + u * 350 * (rnd(i + 32) - 0.5),
          y = 146 - (78 + 145 * rnd(i + 38)) * u + 336 * u * u;
        const a = i + 10 * u;
        line(
          g,
          [
            [x, y],
            [x + 4 * cos(a), y + 5 * sin(a)],
          ],
          sugar[i % 4],
          2.4,
          sat(5 * sin(PI * u)),
        );
      }
  });
}

// 065. Render the full Nano Banana witch & golden vial cleanly, then stream a
// luminous elixir droplet into the rejuvenation mirror below.
function drop(g, x, y, rx, ry, neck) {
  g.save();
  g.translate(x, y);
  g.scale(rx, ry);
  g.beginPath();
  g.moveTo(0, -neck);
  g.bezierCurveTo(0.25, -0.94, 1.06, -0.53, 0.97, 0.17);
  g.bezierCurveTo(0.89, 1.32, -0.89, 1.23, -0.99, 0.19);
  g.bezierCurveTo(-1.05, -0.47, -0.18, -0.84, 0, -neck);
  const syrup = g.createLinearGradient(-1, 0, 1, 0.36);
  for (const [f, color] of [
    [0, "#dc780a"],
    [0.32, "#ffc314"],
    [0.62, "#ffe94c"],
    [0.9, "#fba928"],
    [1, "#fb6077"],
  ])
    syrup.addColorStop(f, color);
  g.fillStyle = syrup;
  g.fill();
  g.strokeStyle = "#802553";
  g.lineWidth = 0.084;
  g.stroke();
  g.beginPath();
  g.ellipse(-0.48, 0.1, 0.15, 0.46, -0.2, 0, tau);
  g.fillStyle = "#fffcec";
  g.fill();
  g.restore();
}
function elixir(im, { t, burst: b }, plane) {
  const excited = b < 1.64;
  const cycle = excited ? 0.34 + (0.66 * b) / 1.64 : fract(t / 4.55 + 0.29);
  const free = sat((cycle - 0.43) / 0.27);
  const hit = (cycle - 0.69) / 0.31;
  const flash = pulse(hit, 1) ** 0.65;
  plane("far", (g) => {
    draw(g, im.far);
    glow(g, 126, 250, 96, "#ffdc53", 0.16 + 0.11 * sin(t * 2.2) + 0.46 * flash);
    for (let i = 0; i < 11; i++) {
      const f = fract(t * (0.08 + 0.06 * rnd(i)) + i * 0.237);
      bubble(
        g,
        im,
        15 + rnd(i + 10) * 196 + 8 * sin(f * 6 + i),
        307 - 154 * f,
        1.9 + 3.7 * rnd(i),
        sin(PI * f) * 0.82,
      );
    }
  });
  plane("mid", (g) => {
    g.save();
    around(g, 148, 60, 0.012 * sin(t * 1.45) + 0.024 * flash, 1.01);
    draw(g, im.mid);
    g.restore();
    // Shimmer on the painted golden drop & animate a falling pearl drop into the mirror
    light(g, 127, 152, 5.5 + 3.2 * sin(t * 2.9), "#fff0ab", 0.72);
    if (free > 0.02 && free < 1) {
      const x = 127 + 2 * sin(t * 3.1);
      const y = 160 + 112 * free * free;
      drop(g, x, y, 6.2 - 1.2 * free, 9.2 - 2.4 * free, 1.35);
      light(g, x + 1.5, y + 2, 4.5, "#fff4b6", 0.88);
    }
    light(g, 74, 118, 3.4 + 2.4 * sin(2.74 * t), "#fff3b7");
  });
  plane("near", (g) => {
    draw(g, im.near);
    const f = fract(t * 0.34);
    light(
      g,
      36 + f * 178,
      316 - 14 * sin(PI * f),
      5.5 + 3.5 * sin(PI * f),
      "#ffd271",
      sat(5 * sin(PI * f)),
    );
    if (hit < 0 || hit > 1) return;
    ripple(g, 126, 278, hit, excited ? 82 : 48, -0.18);
    glow(g, 126, 274, 58, "#fff69e", flash * 0.82);
    for (let j = 0; j < (excited ? 24 : 10); j++) {
      const distance = (rnd(j + 11) - 0.5) * (excited ? 196 : 110) * hit;
      const height = (excited ? 185 : 112) * (0.6 + 0.7 * rnd(j)) * hit * (1 - hit);
      const radius = (1.6 + rnd(j + 7) * 2.5) * flash;
      glint(g, 126 + distance, 274 - height + 9 * hit, radius * 1.9, flash, "#fff7ae", hit * 1.6 + j);
    }
    if (excited) {
      const x = 42 + 166 * smooth(hit);
      glow(g, x, 304 - 18 * hit, 54, "#fff4ba", flash * 0.7);
      glint(g, x, 304 - 18 * hit, 19 * flash, flash, "#fffef3");
    }
  });
}

// 1011. Render the dimensional twin-apple cloning pedestals with sweeping
// holographic cyan scan rings and an energy replication pulse on tap.
function beam(g, x, y, width, k) {
  g.save();
  g.globalAlpha *= k;
  g.translate(x, y);
  g.beginPath();
  g.ellipse(0, 0, width, 6.5, -0.06, 0, tau);
  g.fillStyle = "#59fff743";
  g.fill();
  g.strokeStyle = "#cafcfc";
  g.lineWidth = 1.3;
  g.stroke();
  light(g, -width * 0.9, 1, 5, "#3dfff3");
  g.restore();
}
function copy(im, { t, burst: b }, plane) {
  const phase = b < 2.34 ? b / 2.34 : fract(t * 0.29);
  const active = b < 2.34;
  const k = active ? pulse(b, 2.34) : 0;
  plane("far", (g) => {
    draw(g, im.far);
    g.beginPath();
    g.moveTo(72, 64);
    g.lineTo(206, 64);
    g.lineTo(226, 240);
    g.lineTo(66, 240);
    const l = g.createLinearGradient(0, 64, 0, 240);
    l.addColorStop(0, "#9effff72");
    l.addColorStop(1, "#55fff600");
    g.fillStyle = l;
    g.globalAlpha = 0.44 + 0.36 * k + 0.1 * sin(t * 3);
    g.fill();
    for (let j = 0; j < 20; j++) {
      const f = fract(t * (0.26 + 0.13 * rnd(j)) + j * 0.417);
      glint(g, 76 + 132 * rnd(j + 7), 78 + 150 * f, 1.2 + 1.6 * rnd(j + 33), sin(PI * f), "#abfff7");
    }
  });
  plane("mid", (g) => {
    g.save();
    around(g, 125, 195, 0.006 * sin(t * 1.5), 1.006 + 0.014 * k);
    draw(g, im.mid);
    g.restore();
    // Sweeping cyan scanner rings over both crimson apples
    beam(g, 166, 174 + 62 * phase, 42, 0.28 + 0.68 * sin(phase * PI));
    beam(g, 60, 128 + 52 * fract(phase + 0.35), 32, 0.24 + 0.62 * sin(fract(phase + 0.35) * PI));
    glow(g, 166, 208, 28, "#67fff5", 0.14 + 0.08 * sin(t * 2.6) + 0.26 * k);
    glow(g, 60, 156, 22, "#67fff5", 0.14 + 0.08 * cos(t * 2.4) + 0.28 * k);
    if (active) {
      const u = smooth(phase);
      const ax = 166 - 106 * u;
      const ay = 204 - 48 * u - 38 * sin(PI * u);
      glow(g, ax, ay, 24, "#8bffff", sin(PI * u) * 0.65);
      glint(g, ax, ay, 9 * sin(PI * u), 0.92, "#e8ffff", u * 3);
    }
    light(g, 194, 242, 4 + 2 * sin(t * 3), "#ffdf84");
  });
  plane("near", (g) => {
    draw(g, im.near);
    for (let j = 0; j < 10; j++) {
      const u = fract(t * (0.16 + 0.09 * rnd(j)) + j * 0.432);
      bubble(
        g,
        im,
        (j % 2 ? 212 : 34) + 22 * rnd(j + 47) + 4 * sin(u * 7 + j),
        252 - u * 168,
        2.2 + rnd(j) * 3.8,
        0.74 * sin(u * PI),
      );
    }
  });
}

// 102. The twelve zodiac markers behind the voucher light up in sequence. A
// press blooms a golden star seal burst over the mint emerald voucher.
const stamp = new Path2D("M0 -15L3.5 -4L13 0L3.5 4L0 15L-3.5 4L-13 0L-3.5 -4Z");
const flares = [
  [38, 72, 12],
  [216, 186, 11],
  [202, 282, 13],
  [34, 234, 9],
  [194, 48, 8],
];
function voucher(im, { t, burst: b, x }, plane) {
  const stampIn = smooth((b - 0.09) / 0.26) * (1 - smooth((b - 1.39) / 0.52));
  const punch = pulse(b - 0.1, 0.35);
  const shine = fract(0.28 * t + 0.28);
  const wheel = t * 0.36 + smooth(b / 1.37) * tau;
  plane("far", (g) => {
    draw(g, im.far);
    for (let i = 0; i < 12; i++) {
      const a = (i * PI) / 6,
        bright = (0.5 + 0.5 * cos(wheel * 2 - a)) ** 9;
      const r = 92;
      light(g, 124 + r * sin(a), 156 - r * cos(a), 6.5 * bright + 2, "#ffdc61", 0.25 + 0.71 * bright);
    }
    for (let i = 0; i < 3; i++) {
      const a = wheel + (i * tau) / 3;
      light(g, 124 + 108 * cos(a), 156 + 108 * sin(a), 5.4 + 2.2 * sin(t + i), "#8bffef");
    }
  });
  plane("mid", (g) => {
    around(g, 82, 351, 0.015 * sin(t * 2.2) + 0.009 * x - 0.032 * punch, 1, 1 - 0.025 * punch);
    draw(g, im.mid);
    // Luminous glint sweeping smoothly along the mint emerald voucher face
    const sx = 98 + 64 * shine;
    const sy = 196 - 88 * shine;
    glow(g, sx, sy, 26, "#d9fff5", sin(PI * shine) * 0.34);
    glint(g, sx, sy, 6.5 * sin(PI * shine), 0.78, "#fffde6", shine * 1.4);
    if (stampIn > 0) {
      g.save();
      g.translate(132, 152);
      g.rotate(0.4);
      g.globalAlpha = stampIn * 0.92;
      const size = 1 + (1 - stampIn) * 0.75;
      g.scale(size, size);
      g.beginPath();
      g.arc(0, 0, 22, 0, tau);
      g.lineWidth = 1.9;
      g.strokeStyle = "#ffed8e";
      g.stroke();
      g.fillStyle = "#ffea73";
      g.fill(stamp);
      glint(g, -2, -4, 8, stampIn, "#fffdea");
      g.restore();
    }
  });
  plane("near", (g) => {
    g.save();
    g.translate(0, 3.2 * sin(1.57 * t) - 10 * pulse(b, 1.43));
    draw(g, im.near);
    g.restore();
    for (const [i, [fx, fy, r]] of flares.entries()) {
      const a = t * 1.98 + i;
      const k = 0.8 + 0.2 * sin(a * 1.34);
      const px = fx + 4 * cos(a),
        py = fy + 5 * sin(a);
      glow(g, px, py, 1.35 * r, "#ffdc67", 0.34 * k);
      glint(g, px, py, 1.15 * r * k, 0.92, i % 2 ? "#ff7b6c" : "#ffdf6d", 0.15 * sin(a));
      glint(g, px, py, 0.65 * r * k, 1, "#fffada", 0.15 * sin(a));
    }
    if (b < 1.6)
      for (let j = 0; j < 17; j++) {
        const u = sat((b - 0.29 - 0.12 * rnd(j)) / 1.13);
        const a = (j * tau) / 17 + u * 0.58,
          r = 21 + (102 + 56 * rnd(j + 1)) * (1 - (1 - u) ** 2);
        glint(
          g,
          132 + r * cos(a),
          148 + r * sin(a),
          3 + 6 * rnd(j + 12),
          sin(PI * u),
          j % 3 ? "#fff0a1" : "#9afff5",
          a + u,
        );
      }
  });
}

// 110. The seal sends the envelope into the light above the castle.
// An arc of gold foil and drifting feathers frame the dimensional ribbons.
function invitation(im, { t, burst: b, x }, plane) {
  const active = b < 2.82;
  const lift = active ? smooth((b - 0.16) / 1.29) * (1 - smooth((b - 1.62) / 1.19)) : 0;
  const ring = pulse(b, 0.87);
  const gold = pulse(b - 1.01, 1.2);
  const ax = (u) => 124 + 34 * u - 38 * sin(u * PI);
  const ay = (u) => 186 - 118 * u - 14 * sin(u * tau);
  plane("far", (g) => {
    draw(g, im.far);
    glow(g, 160, 48, 76, "#ffeb89", 0.13 + 0.06 * sin(t * 2) + gold * 0.64);
    for (let j = 0; j < 3; j++) {
      const a = t * 0.63 + (j * tau) / 3;
      light(g, 160 + 50 * cos(a), 48 + 46 * sin(a), 3.6, "#ffe672");
    }
    sparks(g, t, 31, ["#fff6c3", "#feeed5"], 14, 272);
    if (lift > 0)
      for (let i = 0; i < 27; i++) {
        const f = i / 27;
        if (f > lift) break;
        const k = sat(4 * (lift - f)) * sat(5 * (1 - lift) + 0.5);
        glint(
          g,
          ax(f) + 7 * cos(i * 2 + t * 3),
          ay(f) + 8 * sin(i * 5 + t * 3),
          2 + 3 * rnd(i),
          k,
          "#fff0ae",
          f * 3,
        );
      }
  });
  plane("mid", (g) => {
    const size = 1 - 0.72 * lift + 0.05 * ring;
    g.translate(ax(lift) + 2.8 * sin(t * 1.16) + 1.9 * x, ay(lift) + 4.8 * sin(t * 1.83));
    g.rotate(0.032 * cos(t * 1.9) + 0.28 * lift - 0.26 * sin(tau * lift));
    g.scale(size, size);
    g.translate(-124, -186);
    draw(g, im.mid);
    glow(g, 122, 186, 30, "#ff8028", 0.13 + 0.35 * ring);
    light(g, 122, 186, 7.5 + 2.8 * sin(t * 2.98) + 12 * ring, "#ffde56");
    const f = fract(t * 0.31);
    light(g, 34 + 152 * f, 162 - 54 * f, 4.8, "#fff1b0", sin(PI * f));
    if (ring > 0) {
      g.beginPath();
      g.arc(122, 186, 36 + 51 * b, 0, tau);
      g.strokeStyle = "#fff3b0";
      g.globalAlpha = ring * 0.86;
      g.lineWidth = 1.1;
      g.stroke();
    }
  });
  plane("near", (g) => {
    g.save();
    around(g, 125, 290, 0.022 * sin(t * 1.25) + 0.055 * lift, 1.025, 1 + 0.025 * sin(t * 1.6));
    draw(g, im.near);
    g.restore();
    for (let j = 0; j < 7; j++) {
      const u = fract(t * (0.067 + 0.019 * rnd(j)) + j * 0.347 + 0.09 * lift);
      const f = j % 2 ? 1 : -1,
        y = 26 + 311 * u;
      const x = 125 + f * (65 + 25 * sin(u * 7.6 + j * 2) + 19 * rnd(28 + j)) + 10 * sin(t * 1.6 + j);
      const k = 0.56 + 0.48 * rnd(j + 16);
      g.save();
      g.translate(x, y);
      g.rotate(f * 0.87 + 0.82 * sin(t * 1.6 + j * 2));
      g.globalAlpha = sat(5 * sin(PI * u));
      g.scale(k, k);
      if (im.feather) g.drawImage(im.feather, -9, -36, 30, 44);
      g.restore();
    }
    light(g, 54, 292 + 3 * sin(t * 1.3), 6 + 2.8 * sin(t * 1.8), "#ffcb60");
  });
}

export const curios = { "033": cookies, "065": elixir, 1011: copy, 102: voucher, 110: invitation };
