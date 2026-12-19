// 500 px book emblems. Each material sits behind the same transparent SVG.
window.drawBookMaterial = function drawBookMaterial(ctx, style, foil) {
  const tau = 2 * Math.PI,
    ink = "#16132e",
    cream = "#fff6e0";
  let seed = 17431;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const canvas = (w) => Object.assign(document.createElement("canvas"), { width: w, height: w });
  function path(d, color, stroke, width = 1) {
    const p = new Path2D(d);
    if (color) {
      ctx.fillStyle = color;
      ctx.fill(p);
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = width;
      ctx.stroke(p);
    }
  }
  function at(x, y, degrees, fn) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate((degrees * Math.PI) / 180);
    fn();
    ctx.restore();
  }
  function corner(fn) {
    for (let i = 0; i < 4; i++)
      at(250, 250, i * 90, () => {
        ctx.translate(-250, -250);
        fn(i);
      });
  }
  function glow(x, y, r, colors) {
    rect(gradient(ctx.createRadialGradient(x, y, 0, x, y, r), colors));
  }
  function gradient(g, colors) {
    colors.forEach((item, i) => {
      if (Array.isArray(item)) g.addColorStop(...item);
      else g.addColorStop(i / (colors.length - 1), item);
    });
    return g;
  }
  function linear(x1, y1, x2, y2, colors) {
    return gradient(ctx.createLinearGradient(x1, y1, x2, y2), colors);
  }
  function rect(color) {
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, 500, 500);
  }
  function circ(x, y, r, color) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, tau);
    ctx.fillStyle = color;
    ctx.fill();
  }
  function arc(x, y, r, a, b, col, w) {
    ctx.beginPath();
    ctx.arc(x, y, r, a, b);
    ctx.lineWidth = w;
    ctx.strokeStyle = col;
    ctx.stroke();
  }
  function star(x, y, r, col, degrees = 0) {
    at(x, y, degrees, () => {
      ctx.scale(r, r);
      path("M0 -1Q.17 -.18 .88 0Q.18 .16 0 1Q-.18 .16 -.88 0Q-.17 -.18 0 -1Z", col);
    });
  }
  function grainLayer(kind) {
    // A woven cover or pearlescent film, sampled independently of the printed mark.
    const tex = canvas(1000),
      t = tex.getContext("2d"),
      arr = t.createImageData(1000, 1000),
      px = arr.data;
    const field = Float32Array.from({ length: 512 * 512 }, () => random() - 0.5);
    function noiseAt(x, y) {
      const u = Math.floor(x),
        v = Math.floor(y),
        dx = x - u,
        dy = y - v;
      const a = v * 512 + u,
        b = a + 512;
      return (field[a] * (1 - dx) + field[a + 1] * dx) * (1 - dy) + (field[b] * (1 - dx) + field[b + 1] * dx) * dy;
    }
    for (let y = 0; y < 1000; y++)
      for (let x = 0; x < 1000; x++) {
        const index = (y * 1000 + x) * 4;
        const coarse = noiseAt(x / 57, y / 57) * 13 + noiseAt(x / 18, y / 18) * 12 + noiseAt(x / 8, y / 8) * 8,
          noise = (random() - 0.5) * 21;
        const wx = x + 0.94 * noiseAt(x / 43, y / 38),
          wy = y + 1.17 * noiseAt(x / 18, y / 34);
        const a = Math.sin((tau * wx) / 4.8),
          b = Math.sin((tau * wy) / 4.32);
        const twill = (a * 0.62 + b * 0.42 + a * b * 0.81) * 17;
        const level =
          128 + coarse + noise + (kind === "cloth" ? twill : kind === "silk" ? Math.sin((wx + wy) / 1.29) * 9 : 0);
        px[index] = px[index + 1] = px[index + 2] = level;
        px[index + 3] = 255;
      }
    t.putImageData(arr, 0, 0);
    ctx.save();
    ctx.globalCompositeOperation = "overlay";
    ctx.drawImage(tex, 0, 0, 500, 500);
    ctx.restore();
  }
  function flares(count, spread, color, angle) {
    at(250, 250, angle, () => {
      for (let j = 0; j < count; j++) {
        ctx.rotate(tau / count);
        path("M0 0L380 " + spread + " V-" + spread + "Z", color);
      }
    });
  }
  function ringShadow() {
    // Shadow outside the printed ring only.
    glow(250, 256, 183, [
      [0, "#0b092eed"],
      [0.89, "#0b092eb7"],
      [1, "#0b092e00"],
    ]);
  }
  function pressed(draw) {
    ctx.save();
    ctx.translate(0, 0.96);
    draw("#ac9cff55");
    ctx.restore();
    ctx.save();
    ctx.translate(0, -0.6);
    draw("#0d0b3fa1");
    ctx.restore();
  }
  function sheen() {
    rect(linear(24, 0, 489, 500, ["#232369", "#3e2591", "#202066", "#321778", "#140f52"]));
    glow(11, 102, 305, ["#05cdedbd", "#3a74eb6f", "#2c1a8700"]);
    glow(471, 410, 266, ["#00fff997", "#3169e546", "#1c138500"]);
    glow(478, 30, 249, ["#ff63eb90", "#e652fa3c", "#23138300"]);
    glow(0, 481, 214, ["#b969ff9e", "#2f198800"]);
    const cols = ["#c3ffff", "#31f1ff", "#7c5cff", "#f1c0ff", "#5686ff", "#c0ffc8", "#36a1ff"];
    const mesh = [];
    for (let y = 0; y < 18; y++) {
      let row = [];
      for (let x = 0; x < 18; x++) row.push([(x - 1) * 35 + (random() - 0.5) * 34, (y - 1) * 35 + (random() - 0.5) * 32]);
      mesh.push(row);
    }
    function triangle(a, b, d) {
      ctx.globalAlpha = 0.035 + Math.pow(random(), 2.9) * 0.26;
      path("M" + a + "L" + b + "L" + d + "Z", random() < 0.38 ? "#120b4d" : cols[Math.floor(random() * cols.length)]);
    }
    ctx.save();
    for (let y = 0; y < 17; y++)
      for (let x = 0; x < 17; x++) {
        const [u, v] = [mesh[y], mesh[y + 1]];
        triangle(u[x], u[x + 1], v[x]);
        triangle(v[x], u[x + 1], v[x + 1]);
      }
    ctx.restore();
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    rect(
      linear(0, 0, 370, 253, [
        [0, "#98e5ff00"],
        [0.1, "#beb5ff08"],
        [0.21, "#63fcf823"],
        [0.219, "#d3fcffa1"],
        [0.236, "#b0f8ff15"],
        [0.3, "#6be9fc44"],
        [0.41, "#7bcafe00"],
        [0.61, "#f7c4ff00"],
        [0.88, "#2584ff2b"],
        [0.9, "#7fffeb68"],
        [0.92, "#fcffc04a"],
        [0.93, "#ffadd81e"],
        [1, "#f3a4ff05"],
      ]),
    );
    ctx.globalAlpha = 0.27;
    ctx.fillStyle = ctx.createPattern(foil, "repeat");
    ctx.fillRect(0, 0, 500, 500);
    ctx.restore();
    for (let i = 0; i < 220; i++) {
      const x = random() * 500,
        y = random() * 500,
        r = random();
      if (r > 0.89) star(x, y, r * 4.0, "#d5fbffba");
      else circ(x, y, 0.25 + r, "#c3ebff99");
    }
    glow(250, 250, 263, [
      [0, "#18124c"],
      [0.62, "#17104dcb"],
      [0.95, "#221b690c"],
      [1, "#18124c00"],
    ]);
    for (const [x, y, r] of [
      [72, 91, 20],
      [96, 57, 6],
      [440, 107, 10],
      [394, 43, 5],
      [423, 407, 17],
      [447, 388, 6],
      [100, 449, 9],
      [59, 373, 6],
    ]) {
      glow(x, y, r * 2.5, ["#bfffffc2", "#78e9ff30", "#fbc2ff00"]);
      star(x, y, r, cream);
    }
    grainLayer("film");
    ringShadow();
  }
  function pop() {
    rect(linear(181, 7, 296, 495, ["#fe7971", "#ef4655", "#ba154c", "#861147"]));
    glow(197, 165, 325, ["#ffb535", "#ff7748ae", "#ffaf3700"]);
    flares(20, 31, "#fdce5356", 0);
    for (let i = -1; i < 56; i++)
      for (let j = -1; j < 56; j++) {
        const x = i * 9 + (j % 2) * 4.5,
          y = j * 9;
        const r = Math.min(3.3, (Math.hypot(x - 250, y - 228) - 167) / 42);
        if (r > 0.2) circ(x, y, r, "#66043767");
      }
    glow(250, 244, 246, [
      [0, "#ffdd62"],
      [0.72, "#ffc642c0"],
      [1, "#ffb63300"],
    ]);
    corner(() => {
      path("M0 117L113 0H151L0 156Z M0 190L148 0H196L0 160Z", "#ffe67221");
    });
    for (const [x, y, r] of [
      [60, 83, 21],
      [88, 53, 8],
      [418, 68, 12],
      [450, 100, 6],
      [416, 421, 24],
      [443, 392, 9],
      [58, 405, 14],
      [87, 439, 5],
    ]) {
      star(x + 1, y + 4, r * 1.12, "#7f0e409a");
      star(x, y, r, "#fff8c5");
    }
    grainLayer("silk");
    circ(253, 253, 168, "#7a1735");
    circ(250, 250, 168, "#fff2bb");
  }
  function foilHaze() {
    sheen();
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    // Thin rainbow highlights printed on a diagonal, with a dark centre for the crest.
    const lights = linear(0, 0, 305, 232, [
      [0, "#0a006300"],
      [0.08, "#dd67ff19"],
      [0.18, "#5844fa20"],
      [0.25, "#158dff71"],
      [0.266, "#b3fff865"],
      [0.292, "#48ffd76b"],
      [0.33, "#fcffd161"],
      [0.351, "#ff806134"],
      [0.38, "#ed50ed33"],
      [0.4, "#3f31e11b"],
      [0.47, "#8120ff00"],
      [0.76, "#3313f000"],
      [0.91, "#b336ff23"],
      [0.946, "#fd64cf61"],
      [0.974, "#ffe5536f"],
      [1, "#3cffc643"],
    ]);
    ctx.beginPath();
    ctx.rect(0, 0, 500, 500);
    ctx.arc(250, 250, 184, 0, tau, true);
    ctx.clip("evenodd");
    rect(lights);
    ctx.restore();
    glow(250, 250, 246, [
      [0, "#120c33"],
      [0.658, "#1a143ef1"],
      [0.78, "#22154a65"],
      [1, "#10103900"],
    ]);
    ringShadow();
  }

  function binding() {
    rect(linear(20, 0, 330, 490, ["#221753", "#393384", "#251c66", "#110f40"]));
    glow(100, 64, 346, ["#847afe88", "#684ebe38", "#6547c000"]);
    glow(430, 436, 235, ["#4543b15e", "#3d287400"]);
    // Recessed lines and the cloth weave are printed under the foil.
    flares(60, 7, "#ccaaff11", 0);
    pressed((col) =>
      corner(() => {
        path("M32 136V83Q78 78 83 32H136 M38 129V88Q83 82 88 38H129", null, col, 1.75);
        arc(250, 250, 179, Math.PI * 1.09, Math.PI * 1.41, col, 2.2);
        arc(250, 250, 186, Math.PI * 1.114, Math.PI * 1.386, col, 1.3);
        arc(250, 250, 208, Math.PI * 1.137, Math.PI * 1.363, col, 1.4);
        arc(250, 250, 215, Math.PI * 1.153, Math.PI * 1.347, col, 1.25);
      }),
    );
    corner(() => {
      path("M13 135V32L32 13H135", null, "#100d285b", 1.6);
    });
    grainLayer("cloth");
    // Cut out the four corners before applying a single continuous gold reflection.
    const metal = canvas(ctx.canvas.width),
      surface = ctx;
    ctx = metal.getContext("2d");
    ctx.setTransform(surface.getTransform());
    corner(() => {
      path("M17 157V34L34 17H157L157 20H47L20 47V157Z", cream);
      path("M18.5 171L14 158L18.5 144L23 158Z M171 18.5L158 14L144 18.5L158 23Z", cream);
      path("M17 119V35L35 17H119L101 21H69Q63 63 21 69V101Z", cream);
      path("M26 137V74Q69 69 74 26H137L118 28H76Q71 71 28 76V118Z", cream);
      star(78, 78, 12, cream);
      path("M70 172A196.18 196.18 0 0 1 172 70 A216 216 0 0 0 70 172Z", cream);
    });
    ctx.globalCompositeOperation = "destination-out";
    corner(() => {
      star(37.5, 37.5, 10, ink);
    });
    ctx.globalCompositeOperation = "source-in";
    rect(
      linear(0, 0, 445, 336, [
        [0, "#ad5e31"],
        [0.055, "#ffd475"],
        [0.074, "#fff4bd"],
        [0.127, "#ffd472"],
        [0.21, "#cd832d"],
        [0.31, "#f6b444"],
        [0.38, "#fff7c8"],
        [0.42, "#ffdf61"],
        [0.475, "#b06622"],
        [0.54, "#ffcd61"],
        [0.63, "#fff8bd"],
        [0.72, "#d68725"],
        [0.86, "#ffcf73"],
        [0.93, "#fff6c7"],
        [0.98, "#ffd96f"],
        [1, "#b46920"],
      ]),
    );
    ctx.globalCompositeOperation = "source-atop";
    corner(() => {
      path("M17 35L35 17H69L40 23L23 40L17 69Z", "#fffad080");
      path("M21 69Q63 63 69 21Q58 56 21 69Z", "#a74d25bc");
      path("M78 65Q80 76 90 78Q80 80 78 90Z", "#fffbe27d");
    });
    ctx = surface;
    ctx.save();
    ctx.shadowColor = "#080529c2";
    ctx.shadowBlur = 5;
    ctx.shadowOffsetY = -6;
    ctx.drawImage(metal, 0, 0, 500, 500);
    ctx.shadowColor = "#ffedab5c";
    ctx.shadowOffsetY = 5;
    ctx.shadowBlur = 2;
    ctx.drawImage(metal, 0, 0, 500, 500);
    ctx.restore();
    for (const [x, y, s] of [
      [58, 21, 8],
      [476, 450, 5],
    ]) {
      glow(x, y, s * 4, ["#ffe99380", "#fff08e22", "#ffe36700"]);
      star(x, y, s, "#fffbe1");
    }
    ringShadow();
  }
  switch (style) {
    case "cloth":
      return binding();
    case "foil":
      return foilHaze();
    case "pop":
      return pop();
    default:
      throw new Error("Unknown book material: " + style);
  }
};
