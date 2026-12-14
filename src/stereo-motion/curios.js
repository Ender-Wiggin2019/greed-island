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
    g.translate(135, 190);
    g.rotate(-0.44 + 0.036 * sin(t * 1.7) + 0.16 * lift);
    g.scale(1.14, 1.13 - 0.46 * lift);
    g.fillStyle = "#fff8cabc";
    g.fill(swing);
    g.restore();
    for (const [i, [x, y, k, theta]] of sweets.entries()) {
      const jump = pulse(b - 0.08 * i, 1.5);
      g.save();
      g.translate(
        x + 7 * sin(t * 1.18 + i * 2) + (125 - x) * 0.38 * jump,
        y + 6 * cos(t * 1.7 + i * 1.7) - (15 + 7 * i) * jump,
      );
      g.rotate(theta + 0.24 * sin(t * 1.28 + i) + (i % 2 ? 1 : -1) * tau * smooth((b - 0.08 * i) / 1.5));
      g.scale(k, k);
      g.drawImage(im.chip, -22, -24, 44, 48);
      g.restore();
    }
    for (let i = 0; i < 38; i++) {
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

// 065. Leave the witch's hand and the rim of the vial untouched, then
// rebuild the suspended drop so that it can stretch, detach and splash.
const vial = new Path2D("M0 0H250V360H153V183L135 153L118 157L116 216H0Z");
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
  const growing = smooth(cycle / 0.36);
  const hit = (cycle - 0.69) / 0.31;
  const flash = pulse(hit, 1) ** 0.65;
  plane("far", (g) => {
    draw(g, im.far);
    glow(g, 134, 209, 100, "#ffdc53", 0.16 + 0.11 * sin(t * 2.2) + 0.46 * flash);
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
    g.clip(vial);
    draw(g, im.mid);
    g.restore();
    const k = 0.43 + 0.57 * growing;
    const x = 126.6 + 3.8 * k + 3.8 * free + 1.3 * sin(t * 3.1) * k;
    const y = 155 + 28 * k + 42 * free * free;
    if (free < 1) {
      const tail = 1 + (1 - free) * 0.74;
      drop(g, x, y, k * (13.1 - 1.7 * free), k * (17 - 5 * free), tail);
      light(g, x + 3 * k, y + 4 * k, 5 * k, "#fff0ab");
    }
    if (cycle > 0.47) {
      const tiny = smooth((cycle - 0.47) / 0.53) * 0.43;
      drop(g, 126.6 + 3.8 * tiny, 155 + 28 * tiny, 13.1 * tiny, 17 * tiny, 1.74);
    }
    light(g, 69, 89, 3.4 + 2.7 * sin(2.74 * t), "#fff3b7");
  });
  plane("near", (g) => {
    draw(g, im.near);
    const f = fract(t * 0.34);
    light(
      g,
      42 + f * 174,
      311 - 88 * f - 15 * sin(PI * f),
      6 + 4 * sin(PI * f),
      "#ffd271",
      sat(5 * sin(PI * f)),
    );
    if (hit < 0 || hit > 1) return;
    ripple(g, 135, 222, hit, excited ? 83 : 47, -0.22);
    glow(g, 141, 222, 53, "#fff69e", flash * 0.86);
    for (let j = 0; j < (excited ? 24 : 10); j++) {
      const distance = (rnd(j + 11) - 0.5) * (excited ? 198 : 110) * hit;
      const height = (excited ? 202 : 120) * (0.6 + 0.7 * rnd(j)) * hit * (1 - hit);
      const radius = (1.6 + rnd(j + 7) * 2.6) * flash;
      glint(g, 135 + distance, 220 - height + 9 * hit, radius * 1.9, flash, "#fff7ae", hit * 1.6 + j);
    }
    if (excited) {
      const x = 45 + 160 * smooth(hit);
      glow(g, x, 267 - 33 * hit, 58, "#fff4ba", flash * 0.7);
      glint(g, x, 267 - 33 * hit, 21 * flash, flash, "#fffef3");
    }
  });
}

// 1011. The scanning head transfers a second apple into the smaller
// chamber, revealing its silhouette line by line above the platform.
function platform(g, im, x, y, k, t) {
  g.save();
  g.translate(x, y);
  g.scale(k, k);
  g.drawImage(im.machine, -62, -18, 124, 94);
  for (let i = 0; i < 7; i++) {
    const p = (0.5 + 0.5 * cos(t * 5.3 - i * 1.2)) ** 6;
    glow(g, -51 + 17 * i, 11 + 13 * sin(0.52 * i), 5.3, "#74fff1", p);
  }
  g.restore();
}
function apple(g, im, x, y, size, phase) {
  g.save();
  g.translate(x, y);
  g.rotate(phase);
  g.scale(size, size);
  g.drawImage(im.apple, -37, -38, 74, 76);
  g.restore();
}
function beam(g, x, y, width, k) {
  g.save();
  g.globalAlpha *= k;
  g.translate(x, y);
  g.beginPath();
  g.ellipse(0, 0, width, 7, -0.09, 0, tau);
  g.fillStyle = "#59fff743";
  g.fill();
  g.strokeStyle = "#cafcfc";
  g.lineWidth = 1.3;
  g.stroke();
  light(g, -width * 0.92, 1, 5.3, "#3dfff3");
  g.restore();
}
function copy(im, { t, burst: b }, plane) {
  const phase = b < 2.34 ? b / 2.34 : fract(t * 0.29);
  const active = b < 2.34;
  const bigY = 178 + 3.6 * sin(1.9 * t);
  const smallY = 137 - 3.4 * cos(2.1 * t);
  const k = active ? pulse(b, 2.34) : 0;
  plane("far", (g) => {
    draw(g, im.far);
    g.beginPath();
    g.moveTo(87, 73);
    g.lineTo(207, 73);
    g.lineTo(230, 218);
    g.lineTo(88, 226);
    const l = g.createLinearGradient(0, 70, 0, 226);
    l.addColorStop(0, "#9effff72");
    l.addColorStop(1, "#55fff600");
    g.fillStyle = l;
    g.globalAlpha = 0.48 + 0.36 * k + 0.11 * sin(t * 3);
    g.fill();
    for (let j = 0; j < 23; j++) {
      const f = fract(t * (0.26 + 0.13 * rnd(j)) + j * 0.417);
      glint(g, 94 + 112 * rnd(j + 7), 83 + 127 * f, 1.2 + 1.7 * rnd(j + 33), sin(PI * f), "#abfff7");
    }
  });
  plane("mid", (g) => {
    platform(g, im, 54, 178, 0.84, t);
    platform(g, im, 160, 235, 1.26, t + 0.44);
    const reveal = active ? smooth((phase - 0.27) / 0.53) : 1;
    if (active) {
      g.save();
      g.globalAlpha = 0.11 + 0.83 * (1 - smooth(phase / 0.21));
      apple(g, im, 58, smallY, 1.03, 0.05 * sin(t));
      g.restore();
      if (phase < 0.76) {
        const u = smooth((phase - 0.1) / 0.66);
        g.save();
        g.globalAlpha = 0.6 * sin(PI * u);
        g.globalCompositeOperation = "screen";
        apple(
          g,
          im,
          159 - 101 * u,
          bigY + (smallY - bigY) * u - 38 * sin(u * PI),
          1.42 - 0.39 * u,
          -0.09 * sin(u * tau),
        );
        g.restore();
      }
    }
    g.save();
    g.beginPath();
    g.rect(15, smallY - 39, 85, 78 * reveal);
    g.clip();
    apple(g, im, 58, smallY, 1.03, 0.05 * sin(t));
    g.restore();
    if (active && reveal > 0 && reveal < 1)
      beam(g, 58, smallY - 39 + 78 * reveal, 37, sat(5 * sin(PI * reveal)));
    apple(g, im, 159, bigY, 1.42, 0.042 * sin(t * 1.87));
    beam(g, 159, bigY - 45 + 92 * phase, 54, 0.25 + 0.72 * sin(phase * PI));
    light(g, 195, 239, 4 + 2 * sin(t * 3), "#ffdf84");
  });
  plane("near", (g) => {
    draw(g, im.near);
    for (let j = 0; j < 10; j++) {
      const u = fract(t * (0.16 + 0.09 * rnd(j)) + j * 0.432);
      bubble(
        g,
        im,
        (j % 2 ? 215 : 102) + 20 * rnd(j + 47) + 4 * sin(u * 7 + j),
        241 - u * 164,
        2.2 + rnd(j) * 4,
        0.77 * sin(u * PI),
      );
    }
  });
}

// 102. The twelve markers behind the voucher light up in sequence. A press
// leaves an embossed star inside the green panel, aligned with the paper.
const stamp = new Path2D("M0 -15L3.5 -4L13 0L3.5 4L0 15L-3.5 4L-13 0L-3.5 -4Z");
const flares = [
  [42, 79, 14],
  [218, 192, 12],
  [201, 278, 15],
  [36, 231, 9],
  [191, 52, 7],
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
      g.save();
      g.translate(122, 154);
      g.rotate(a);
      g.fillStyle = i % 2 ? "#fff2b3" : "#ff4d53";
      g.globalAlpha = 0.76 * bright;
      g.fillRect(-10, -103, 20, 21);
      g.restore();
      light(g, 122 + r * sin(a), 154 - r * cos(a), 7 * bright + 2, "#ffdc61", 0.25 + 0.71 * bright);
    }
    for (let i = 0; i < 3; i++) {
      const a = wheel + (i * tau) / 3;
      light(g, 122 + 110 * cos(a), 154 + 110 * sin(a), 5.6 + 2.2 * sin(t + i), "#8bffef");
    }
  });
  plane("mid", (g) => {
    around(g, 77, 351, 0.016 * sin(t * 2.4) + 0.009 * x - 0.038 * punch, 1, 1 - 0.029 * punch);
    draw(g, im.mid);
    g.translate(131, 150);
    g.rotate(0.406);
    g.save();
    g.beginPath();
    g.rect(-38, -71, 76, 139);
    g.clip();
    g.rotate(0.21);
    g.translate(0, -112 + 218 * shine);
    const band = g.createLinearGradient(0, -17, 0, 17);
    band.addColorStop(0, "#d1fff500");
    band.addColorStop(0.5, "#fffde695");
    band.addColorStop(1, "#ccfffa00");
    g.fillStyle = band;
    g.fillRect(-87, -17, 174, 34);
    g.restore();
    if (stampIn > 0) {
      g.globalAlpha = stampIn;
      const size = 1 + (1 - stampIn) * 0.88;
      g.scale(size, size);
      g.beginPath();
      g.arc(0, 0, 21, 0, tau);
      g.fillStyle = "#008a79";
      g.fill();
      g.lineWidth = 1.8;
      g.strokeStyle = "#ffed8e";
      g.stroke();
      g.setLineDash([1, 2.6]);
      g.beginPath();
      g.arc(0, 0, 17, 0, tau);
      g.stroke();
      g.fillStyle = "#ffea73";
      g.fill(stamp);
      glint(g, -3, -5, 7, stampIn, "#fffdea");
    }
  });
  plane("near", (g) => {
    g.save();
    g.translate(0, 4 * sin(1.57 * t) - 14 * pulse(b, 1.43));
    draw(g, im.sash);
    g.restore();
    for (const [i, [x, y, r]] of flares.entries()) {
      const a = t * 1.98 + i;
      const k = 0.82 + 0.18 * sin(a * 1.34);
      const px = x + 5 * cos(a),
        py = y + 6 * sin(a);
      glow(g, px, py, 1.47 * r, "#ffdc67", 0.38 * k);
      glint(g, px, py, 1.5 * r * k, 0.96, "#442066", 0.15 * sin(a));
      glint(g, px, py, 1.36 * r * k, 1, i % 2 ? "#ff7b6c" : "#ffdf6d", 0.15 * sin(a));
      glint(g, px, py, 0.79 * r * k, 1, "#fffada", 0.15 * sin(a));
    }
    if (b < 1.6)
      for (let j = 0; j < 17; j++) {
        const u = sat((b - 0.29 - 0.12 * rnd(j)) / 1.13);
        const a = (j * tau) / 17 + u * 0.58,
          r = 21 + (102 + 56 * rnd(j + 1)) * (1 - (1 - u) ** 2);
        glint(
          g,
          132 + r * cos(a),
          146 + r * sin(a),
          3 + 6 * rnd(j + 12),
          sin(PI * u),
          j % 3 ? "#fff0a1" : "#9afff5",
          a + u,
        );
      }
  });
}

// 110. The seal sends the envelope into the light above the castle.
// An arc of gold foil and a few feathers mark the flight path.
function invitation(im, { t, burst: b, x }, plane) {
  const active = b < 2.82;
  const lift = active ? smooth((b - 0.16) / 1.29) * (1 - smooth((b - 1.62) / 1.19)) : 0;
  const ring = pulse(b, 0.87);
  const gold = pulse(b - 1.01, 1.2);
  const ax = (u) => 124 + 36 * u - 41 * sin(u * PI);
  const ay = (u) => 189 - 109 * u - 15 * sin(u * tau);
  plane("far", (g) => {
    draw(g, im.far);
    glow(g, 159, 70, 79, "#ffeb89", 0.13 + 0.06 * sin(t * 2) + gold * 0.64);
    for (let j = 0; j < 3; j++) {
      const a = t * 0.63 + (j * tau) / 3;
      light(g, 159 + 54 * cos(a), 63 + 54 * sin(a), 3.8, "#ffe672");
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
    const size = 1 - 0.77 * lift + 0.052 * ring;
    g.translate(ax(lift) + 2.9 * sin(t * 1.16) + 1.9 * x, ay(lift) + 5.2 * sin(t * 1.83));
    g.rotate(0.036 * cos(t * 1.9) + 0.29 * lift - 0.27 * sin(tau * lift));
    g.scale(size, size);
    g.translate(-124, -189);
    draw(g, im.mid);
    glow(g, 124, 189, 30, "#ff8028", 0.13 + 0.35 * ring);
    light(g, 124, 189, 8 + 3 * sin(t * 2.98) + 13 * ring, "#ffde56");
    const f = fract(t * 0.31);
    light(g, 29 + 154 * f, 157 - 57 * f, 5, "#fff1b0", sin(PI * f));
    if (ring > 0) {
      g.beginPath();
      g.arc(124, 189, 36 + 51 * b, 0, tau);
      g.strokeStyle = "#fff3b0";
      g.globalAlpha = ring * 0.86;
      g.lineWidth = 1.1;
      g.stroke();
    }
  });
  plane("near", (g) => {
    g.save();
    around(g, 125, 183, 0.046 * sin(t * 1.2) + 0.12 * lift, 1.045, 1 + 0.05 * sin(t * 1.6));
    draw(g, im.bands);
    g.restore();
    g.save();
    g.translate(0, 3.3 * sin(t * 1.3) + 4 * lift);
    draw(g, im.stream);
    g.restore();
    for (let j = 0; j < 7; j++) {
      const u = fract(t * (0.067 + 0.019 * rnd(j)) + j * 0.347 + 0.09 * lift);
      const f = j % 2 ? 1 : -1,
        y = 26 + 311 * u;
      const x = 125 + f * (65 + 25 * sin(u * 7.6 + j * 2) + 19 * rnd(28 + j)) + 10 * sin(t * 1.6 + j);
      const k = 0.58 + 0.52 * rnd(j + 16);
      g.save();
      g.translate(x, y);
      g.rotate(f * 0.87 + 0.82 * sin(t * 1.6 + j * 2));
      g.globalAlpha = sat(5 * sin(PI * u));
      g.scale(k, k);
      g.drawImage(im.feather, -9, -36, 30, 44);
      g.restore();
    }
    light(g, 54, 290 + 3.3 * sin(t * 1.3), 6 + 3 * sin(t * 1.8), "#ffcb60");
  });
}

export const curios = { "033": cookies, "065": elixir, 1011: copy, 102: voucher, 110: invitation };
