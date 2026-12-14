// Every scene is painted in the source illustrator's 250 x 360 coordinate system.
const { sin, cos, PI, sqrt, max, min } = Math,
  TAU = 2 * PI;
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
  if (alpha <= 0) return;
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
// Orthographic globe renderer. Longitude is resolved once per screen texel.
// The hidden hemisphere continues the existing painted oceans at the two limbs.
const worlds = new WeakMap();
function sphere(im) {
  const size = im.naturalWidth <= 640 ? 256 : 400,
    W = 2048,
    H = size,
    src = document.createElement("canvas"),
    tile = document.createElement("canvas");
  src.width = 1024;
  src.height = 1474;
  const c = src.getContext("2d", { willReadFrequently: true });
  c.drawImage(im, 0, 0, src.width, src.height);
  const pixel = new Uint32Array(c.getImageData(0, 0, src.width, src.height).data.buffer);
  const map = new Uint32Array(W * H),
    u = new Uint16Array(size * size),
    start = new Uint16Array(size),
    end = new Uint16Array(size);
  tile.width = tile.height = size;
  const ctx = tile.getContext("2d"),
    data = ctx.createImageData(size, size),
    out = new Uint32Array(data.data.buffer);
  const phase = Array.from({ length: W }, (_, i) => sin((TAU * i) / W));
  for (let j = 0; j < H; j++) {
    const y = ((j + 0.5) * 2) / H - 1,
      span = sqrt(1 - y * y),
      row = Math.round(557 + y * 252) * src.width;
    start[j] = Math.ceil((1 - span) * 0.5 * size - 0.5);
    end[j] = size - start[j];
    for (let i = 0; i < W; i++) map[j * W + i] = pixel[row + Math.round(514 + phase[i] * span * 239)];
    for (let i = start[j]; i < end[j]; i++)
      u[j * size + i] = Math.round((Math.asin((((i + 0.5) * 2) / size - 1) / span) * W) / TAU + W) & (W - 1);
  }
  let previous;
  return (angle) => {
    const p = Math.round((angle * W) / TAU) & (W - 1);
    if (p !== previous) {
      for (let j = 0; j < H; j++) {
        const row = j * W;
        for (let k = j * size + start[j], stop = j * size + end[j]; k < stop; k++)
          out[k] = map[row + ((u[k] + p) & (W - 1))];
      }
      ctx.putImageData(data, 0, 0);
      previous = p;
    }
    return tile;
  };
}
function meteor(g, x, y, angle, size, al) {
  g.save();
  g.translate(x, y);
  g.rotate(angle);
  g.scale(size, size);
  const streak = g.createLinearGradient(-87, 0, 1, 0);
  streak.addColorStop(0, "#8eceff00");
  streak.addColorStop(0.7, "#89eaff99");
  streak.addColorStop(1, "#fffbc7");
  g.globalAlpha *= al;
  g.fillStyle = streak;
  g.beginPath();
  g.moveTo(-87, 0);
  g.lineTo(-2, -1.3);
  g.lineTo(0, 1.25);
  g.closePath();
  g.fill();
  light(g, 0, 0, 5.5, "#99efff", 1);
  g.restore();
}
export function planet(im, s, plane) {
  const { t, burst: b } = s;
  if (!worlds.has(im.mid)) worlds.set(im.mid, sphere(im.mid));
  const texture = worlds.get(im.mid);
  plane("far", (g) => {
    draw(g, im.far);
    glow(g, 128, 159, 131, "#3f65c9", 0.49);
    sparks(g, t, 110, ["#fffdd2", "#bdf6ff", "#7dd4ff"], 19, 294);
    const p = fract((t + 2.6) / 6.7);
    if (p < 0.29) meteor(g, 273 - (310 * p) / 0.29, 22 + (141 * p) / 0.29, 2.71, 0.86, sin((p * PI) / 0.29));
    for (let i = 0; i < 9; i++) {
      let u = (b - i * 0.119) / (0.72 + rnd(i) * 0.42);
      if (u < 0 || u > 1) continue;
      meteor(
        g,
        100 + rnd(i + 23) * 249 - u * 289,
        12 + rnd(i + 9) * 125 + u * 150,
        2.66,
        0.48 + rnd(i + 5) * 0.81,
        Math.min(1, sin(u * PI) * 2.4),
      );
    }
  });
  plane("mid", (g) => {
    const cx = 125.5,
      cy = 136,
      osc = sin(t * 1.34);
    g.save();
    g.translate(1.68 * sin(t * 0.92), 4.65 * osc);
    glow(g, cx, cy, 103, "#44d5ff", 0.74);
    const a = t * 0.95 + 0.18;
    function arc(front) {
      g.save();
      g.translate(cx, cy);
      g.rotate(-0.382);
      const z = front ? 0 : PI;
      for (let k = 0; k < 2; k++) {
        g.beginPath();
        g.ellipse(0, 0, 96 + k * 3, 26 + k * 2, 0, z, z + PI);
        g.lineWidth = k ? 0.37 : 0.81;
        g.strokeStyle = k ? "#adf4ff75" : "#d0faffb5";
        g.stroke();
      }
      for (let j = 0; j < 3; j++) {
        const angle = a + (j * TAU) / 3;
        for (let k = 23; k >= 0; k--) {
          const theta = angle - 0.015 * k;
          if (sin(theta) >= 0 !== front) continue;
          const px = cos(theta) * 96,
            py = sin(theta) * 26;
          if (k === 0) {
            light(g, px, py, j === 0 ? 6.5 : 3.65, j === 0 ? "#ffe083" : "#85ecff");
          } else {
            g.beginPath();
            g.arc(px, py, (1 - k / 24) * (j === 0 ? 1.55 : 0.8), 0, TAU);
            g.fillStyle = j === 0 ? "#ffeca9" : "#97f1ff";
            g.fill();
          }
        }
      }
      g.restore();
    }
    arc(false);
    draw(g, im.mid);
    g.save();
    g.translate(cx, cy);
    g.scale(1, 1.043);
    g.drawImage(texture(t * 0.241 + s.x * 0.09), -58.8, -58.8, 117.6, 117.6);
    g.beginPath();
    g.arc(0, 0, 59.6, 0, TAU);
    g.clip();
    const shade = g.createRadialGradient(-23, -23, 5, -20, -22, 88);
    shade.addColorStop(0, "#bffaff42");
    shade.addColorStop(0.45, "#234ad400");
    shade.addColorStop(0.77, "#100a7645");
    shade.addColorStop(0.93, "#10154b99");
    shade.addColorStop(1, "#5aeaff45");
    g.fillStyle = shade;
    g.fillRect(-62, -62, 124, 124);
    const rim = g.createRadialGradient(0, 0, 46, 0, 0, 60);
    rim.addColorStop(0, "#68dfff00");
    rim.addColorStop(1, "#7cf7ff77");
    g.fillStyle = rim;
    g.fillRect(-61, -61, 122, 122);
    g.restore();
    arc(true);
    light(g, 88, 88, 3.7 + 1.95 * sin(t * 2.1), "#aafaff", 0.94);
    g.restore();
  });
  plane("near", (g) => {
    draw(g, im.near);
    light(g, 187, 222, 3 + 2.9 * sin(t * 1.8 + 2), "#79ebff", 0.9);
    if (b < 1.69) {
      const a = sat(b / 1.69);
      meteor(g, 290 - a * 330, 74 + a * 198, 2.6, 1.45, sin(PI * a));
    }
  });
}
// A leaf is a ruled surface hinged at the book's own spine. Its free edge
// lags the binding, so the gold underside comes into view before it lands.
function turnPage(g, u) {
  if (u <= 0 || u >= 1) return;
  const angle = PI * u,
    a = sin(angle);
  function pt(f, h) {
    const bend = angle - 0.38 * sin(PI * f) * a + 0.12 * h * a;
    const x = 121 + 6.5 * h + f * (92 + 5 * h) * cos(bend);
    const y =
      168 +
      65.2 * h -
      f * (30 + 10 * cos(bend)) -
      sin(bend) * f * (91 + 25 * h) -
      sin(PI * f) * (13 + 18 * a);
    return [x, y];
  }
  g.save();
  around(g, 124.5, 187.6, -PI / 18, 1);
  const grad = g.createLinearGradient(115, 218, ...pt(0.84, 0.4));
  grad.addColorStop(0, "#f4a321");
  grad.addColorStop(0.23, "#ffe585");
  grad.addColorStop(0.65, cos(angle) > 0.1 ? "#ffffe9" : "#fff5bf");
  grad.addColorStop(1, "#ffd166");
  const points = [];
  for (let i = 0; i <= 22; i++) points.push(pt(i / 22, 0));
  for (let i = 1; i <= 10; i++) points.push(pt(1, i / 10));
  for (let i = 22; i >= 0; i--) points.push(pt(i / 22, 1));
  g.globalAlpha = sat(min(u, 1 - u) * 11);
  g.beginPath();
  for (const p of points) g.lineTo(...p);
  g.closePath();
  g.fillStyle = grad;
  g.fill();
  g.strokeStyle = "#ffeeb2";
  g.lineWidth = 0.88;
  g.stroke();
  for (let j = 0; j < 6; j++) {
    const list = [];
    for (let i = 0; i <= 16; i++)
      list.push(pt(0.16 + (i / 16) * (j % 3 === 2 ? 0.51 : 0.69), 0.19 + j * 0.104));
    line(g, list, "#db851b", j === 0 ? 1.18 : 0.78, 0.63);
  }
  g.restore();
}
export function dictionary(im, s, plane) {
  const { t, burst: b } = s,
    breath = sin(t * 1.27);
  plane("far", (g) => {
    draw(g, im.far);
    sparks(g, t, 52, ["#fff6a3", "#fffdeb"], 25, 331);
    g.save();
    g.translate(125, 151);
    g.rotate(-t * 0.16);
    for (let i = 0; i < 16; i++) {
      g.rotate(TAU / 16);
      glint(g, 101, 0, 1.85 + (i % 3), 0.86, "#fff4a2", PI / 2);
    }
    g.restore();
  });
  plane("mid", (g) => {
    g.save();
    g.translate(0, 2.35 * breath);
    draw(g, im.binding);
    const auto = fract((t + 1.15) / 5.45) * 3.0;
    const p = b < 2.3 ? b / 1.68 : auto;
    const lift = p < 1.18 ? sin((PI * p) / 1.18) : 0;
    g.save();
    around(g, 134.7, 232.7, -0.045 + 0.063 * sin(t * 1.93) - 0.12 * lift, 1, 1 + 0.028 * breath);
    draw(g, im.leftLeaf);
    g.restore();
    turnPage(g, p);
    g.save();
    around(
      g,
      134.7,
      232.7,
      0.085 * sin(t * 1.76 + 0.6) + 0.19 * lift,
      1 - 0.15 * lift,
      1 + 0.027 * sin(t * 1.3),
    );
    draw(g, im.rightLeaf);
    g.restore();
    if (b < 2.35) turnPage(g, (b - 0.42) / 1.72);
    g.save();
    g.globalAlpha = 0.76 + 0.23 * sin(t * 2.7);
    draw(g, im.letters);
    g.restore();
    light(g, 132, 198, 11 + 5 * sin(t * 2.28) + lift * 11, "#ffed80", 0.9);
    for (let j = 0; j < 29; j++) {
      const f = fract(rnd(3 * j) + t * (0.105 + rnd(j) * 0.2)),
        v = 1 - f;
      const x = 129 + sin(f * 4.8 + j * 2.4) * f * 99 + (rnd(j + 23) - 0.5) * 24,
        y = 198 - f * (112 + 62 * rnd(j + 33));
      glint(g, x, y, (1 + rnd(j + 13) * 2.6) * (1 + lift * 0.9), sin(f * PI), "#fff9bb", f * 0.46);
    }
    g.restore();
  });
  plane("near", (g) => {
    draw(g, im.ribbon);
    for (let i = 0; i < 8; i++) {
      const f = fract(i * 0.378 + t * (0.078 + 0.039 * rnd(i))),
        theta = f * TAU + i * 1.28;
      const x = (i % 2 ? 202 : 37) + 24 * sin(theta) + 6 * sin(t * 2.3 + i);
      const y = 323 - f * 312,
        l = 38 + 28 * rnd(i + 17),
        k = 0.82 + 0.22 * sin(theta * 2);
      g.save();
      g.translate(x, y);
      g.rotate(0.58 * sin(theta + i) + 0.15 * sin(t * 2 + i));
      g.scale(0.52 + 0.47 * cos(theta * 1.7), k);
      g.globalAlpha = sat(min(f, 1 - f) * 5);
      g.drawImage(im.slip, -l / 2, -l / 2, l, l);
      g.restore();
    }
    [
      [187, 74, 10],
      [59, 141, 7],
      [46, 233, 5],
      [172, 268, 10],
      [207, 168, 4],
      [54, 87, 5],
    ].forEach(([x, y, r], i) => light(g, x, y, r * (0.63 + 0.36 * sin(i * 2.6 + t * 2.38)), "#ffda51"));
    if (b < 1.84) {
      for (let i = 0; i < 18; i++) {
        const z = sat((b - 0.32 * rnd(i)) / 1.46);
        if (!z || z === 1) continue;
        const x = 132 + (rnd(i + 32) - 0.5) * 280 * (1 - (1 - z) ** 2),
          y = 199 - (130 + rnd(i + 44) * 110) * z + 70 * z * z;
        g.save();
        g.translate(x, y);
        g.rotate(i + z * 6);
        g.scale(0.6 + 0.37 * cos(i + z * 8), 1);
        g.globalAlpha = sin(PI * z);
        g.drawImage(im.slip, -18, -18, 36, 36);
        g.restore();
      }
    }
  });
}
const fishBig = new Path2D("M87 19H251V222H175L136 228L106.5 229L103.2 225L103 193L87 168Z");
const fishLittle = new Path2D("M0 148H89L107 216L103 227L122 251L96 246L83 234H55L19 232H0Z");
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
export function pond(im, s, plane) {
  const { t, burst: b } = s;
  const startle = b > 1.7 ? 0 : sin((b * PI) / 1.7) ** 1.5;
  plane("far", (g) => {
    draw(g, im.far);
    g.save();
    g.globalCompositeOperation = "screen";
    for (let i = 0; i < 7; i++) {
      const offset = sin(t * 0.72 + i * 2.2) * 12;
      g.fillStyle = "rgba(117,235,255," + (0.045 + 0.025 * cos(t * 0.76 + i)) + ")";
      g.beginPath();
      g.moveTo(i * 18, 0);
      g.lineTo(18 + i * 18, 0);
      g.lineTo(i * 57 - 14 + offset, 224);
      g.closePath();
      g.fill();
    }
    g.restore();
    for (let i = 0; i < 12; i++) {
      const u = fract(i * 0.258 + t * (0.067 + rnd(i) * 0.07));
      bubble(
        g,
        im,
        rnd(i + 45) * 250 + 7 * sin(8 * u + i),
        325 - 300 * u,
        1.5 + rnd(i) * 2.4,
        0.74 * sin(PI * u),
      );
    }
  });
  plane("mid", (g) => {
    const beat = t * 1.28;
    const bx = -4 + 7 * sin(t * 0.82) - startle * 12,
      by = 6 + 8 * cos(beat) - startle * 13;
    const sx = 5 + 9 * cos(t * 0.96) - startle * 7,
      sy = 5 + 10 * sin(t * 1.5 + 0.9) + startle * 11;
    ripple(g, 117 + bx, 223 + by, fract(t * 0.49), 57, -0.19);
    ripple(g, 105 + sx, 240 + sy, fract(t * 0.63 + 0.41), 41, 0.15);
    g.save();
    g.translate(sx, sy);
    around(g, 53, 202, 0.086 * sin(t * 3.45) + 0.19 * startle, 0.985);
    g.clip(fishLittle);
    draw(g, im.mid);
    g.restore();
    g.save();
    g.translate(bx, by);
    around(g, 157, 117, 0.055 * sin(t * 2.22) + 0.13 * startle, 1);
    g.clip(fishBig);
    draw(g, im.mid);
    // The right pectoral fin pivots at its root; the base remains under the scales.
    const angle = 0.12 * sin(t * 4.3),
      f = sin(t * 3.2) * 2.8;
    g.save();
    around(g, 200, 139, angle, 1);
    g.beginPath();
    g.moveTo(199, 134);
    g.quadraticCurveTo(219, 142 + f, 231, 163 + f);
    g.lineTo(222, 162 + f);
    g.lineTo(218, 169 + f);
    g.quadraticCurveTo(208, 165, 199, 134);
    g.fillStyle = "#f8ae24";
    g.fill();
    line(
      g,
      [
        [202, 139],
        [222, 160 + f],
      ],
      "#cb7624",
      0.85,
    );
    line(
      g,
      [
        [201, 143],
        [216, 163 + f],
      ],
      "#ce7d2c",
      0.72,
    );
    g.restore();
    light(g, 135, 64, 3 + sin(t * 3) * 2, "#fff2b2");
    g.restore();
    for (let i = 0; i < 4; i++) {
      const f = fract((t + i * 0.79) / 3.2);
      bubble(
        g,
        im,
        117 + bx - f * 25 + sin(7 * f + i) * 4,
        132 + by - 108 * f,
        2.3 + f * 2.8,
        sat(sin(f * PI) * 2.5),
      );
    }
  });
  plane("near", (g) => {
    g.save();
    around(g, 34, 360, 0.036 * sin(t * 1.5), 1);
    draw(g, im.kelpA);
    g.restore();
    g.save();
    around(g, 228, 360, 0.052 * sin(t * 1.5 + 0.9), 1);
    draw(g, im.kelpB);
    g.restore();
    draw(g, im.cliffs);
    for (let i = 0; i < 12; i++) {
      const u = fract(rnd(i + 26) + t * (0.075 + 0.046 * rnd(i))),
        x = (i % 2 ? 36 : 201) + 32 * (rnd(i + 93) - 0.5) + sin(u * 11 + i) * 8;
      const y = 328 - u * 323,
        r = (3.2 + rnd(i * 3) * 7.8) * (1 + u * 0.18);
      bubble(g, im, x, y, r, sat(min(u, 1 - u) * 7));
      if (i % 3 === 0) light(g, x - r * 0.5, y - r * 0.54, r * 0.49, "#c7ffff", sat(min(u, 1 - u) * 7));
    }
    if (b < 2.3) {
      const x = 125 + (s.u - 125) / 1.12,
        y = 180 + (s.v - 180) / 1.12;
      for (let i = 0; i < 3; i++) ripple(g, x, y, (b - 0.22 * i) / 1.45, 105, -0.17);
      for (let i = 0; i < 14; i++) {
        const f = sat((b - i * 0.019) / 1.35);
        if (f > 0 && f < 1)
          bubble(
            g,
            im,
            x + cos(i * 2.4) * (30 + 66 * rnd(i)) * f,
            y + sin(i * 2.4) * 45 * f - 86 * f * f,
            2 + rnd(i) * 6,
            sin(PI * f),
          );
      }
    }
  });
}
const gemPath = new Path2D(
  "M42 250 45 177 58 161 70 146 74.8 138 77 131 82 123 100 92 109 77 142 63 146 54 165 50 201 49 200 135 165 162 157 182 125 227 87 246 69 253Z",
);
const lands = new Path2D("M-10 217L49 225L55 291L124 295L142 280L169 243L197 220L262 218V400H-10Z");
function chunk(g, im, x, y, w, h, toX, toY, spin, z) {
  g.save();
  g.translate(toX, toY);
  g.rotate(spin);
  g.scale(z, z);
  g.drawImage(
    im,
    ((x - w / 2) * im.width) / 250,
    ((y - h / 2) * im.height) / 360,
    (w * im.width) / 250,
    (h * im.height) / 360,
    -w / 2,
    -h / 2,
    w,
    h,
  );
  g.restore();
}
export function crystal(im, s, plane) {
  const { t, burst: b } = s,
    pulse = b < 2.2 ? sin(PI * (b / 2.2) ** 0.62) : 0;
  plane("far", (g) => {
    draw(g, im.far);
    glow(g, 128, 151, 127, "#0beaca", 0.43);
    sparks(g, t, 56, ["#faffbe", "#88fff7"], 40, 288);
    for (let j = 0; j < 5; j++) {
      const a = t * 0.42 + (j * TAU) / 5;
      const pts = [];
      for (let i = 0; i <= 18; i++) {
        const u = a + i * 0.014;
        pts.push([124 + cos(u) * 114, 164 + sin(u) * 40 - cos(u) * 41]);
      }
      line(g, pts, "#fff9aa", 0.84, 0.78);
    }
  });
  plane("mid", (g) => {
    function rocks(front) {
      for (let i = 0; i < 7; i++) {
        const a = t * (0.54 + i * 0.013) + (i * TAU) / 7,
          z = sin(a);
        if (z >= 0 !== front) continue;
        const r = (91 + 7 * sin(i * 7.54)) * (1 + 0.27 * pulse),
          x = 124 + cos(a) * r,
          y = 156 + z * (53 + 13 * pulse) - cos(a) * 39 + sin(i * 3.7) * 14;
        const scale = (0.57 + 0.18 * z) * (0.55 + 0.6 * rnd(i + 18));
        chunk(g, im.near, 173, 215, 40, 36, x, y, -a * 1.32 + 2 * i + pulse * (i % 2 ? 1 : -1), scale);
      }
    }
    rocks(false);
    g.save();
    g.translate(1.8 * sin(t * 0.9), 8 * sin(t * 1.54) - 7 * pulse);
    around(g, 124, 151, 0.045 * sin(t * 1.26 + 0.6) + 0.06 * pulse, 1);
    g.save();
    g.clip(gemPath);
    draw(g, im.mid);
    g.restore();
    const facet = new Path2D("M56 240 58 178 121 79 174 57 193 61 184 117 98 214Z");
    g.save();
    g.clip(facet);
    g.globalCompositeOperation = "screen";
    const u = fract(t / 3.6) * 370 - 54;
    const k = g.createLinearGradient(0, u - 53, 40, u + 19);
    k.addColorStop(0, "#cffef400");
    k.addColorStop(0.4, "#cffef454");
    k.addColorStop(0.52, "#ffffffbe");
    k.addColorStop(0.61, "#c2ffff42");
    k.addColorStop(1, "#c2ffff00");
    g.fillStyle = k;
    g.fillRect(35, 35, 185, 242);
    g.restore();
    light(g, 171, 58, 5 + 2 * sin(t * 2), "#89fff1");
    light(g, 57, 235, 4 + 2.8 * cos(t * 2.35), "#85ffff");
    g.restore();
    rocks(true);
    if (b < 1.62) ripple(g, 124, 155, b / 1.62, 141, -0.45);
  });
  plane("near", (g) => {
    g.save();
    g.clip(lands);
    draw(g, im.near);
    g.restore();
    for (const [i, [x, y, w, h]] of [
      [146, 40, 26, 21],
      [60.6, 137.5, 31, 32],
      [73, 276, 34, 29],
      [108, 260, 34, 28],
      [197, 127, 20, 20],
    ].entries()) {
      chunk(
        g,
        im.near,
        x,
        y,
        w,
        h,
        x + 3 * sin(t + i) + pulse * (x - 125) * 0.19,
        y + 5 * cos(t * 1.36 + i * 2.3) + pulse * (y - 152) * 0.2,
        0.3 * sin(i + t * 0.71) + pulse * 0.5,
        1,
      );
    }
  });
}
