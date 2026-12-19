// Canvas artwork for the Bilibili listing. All masks use the 750 × 1060 book cover's coordinates.
window.drawIslandScene = function drawIslandScene(ctx, art, variant) {
  const cream = "#fff9e5",
    sun = "#ffda40";
  function draw(d, col) {
    ctx.fillStyle = col;
    ctx.fill(new Path2D(d));
  }
  function fill(col) {
    ctx.fillStyle = col;
    ctx.fillRect(0, 0, 500, 500);
  }
  function transform(x, y, ang, s, f) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate((ang * Math.PI) / 180);
    ctx.scale(s, s);
    f();
    ctx.restore();
  }
  function disk(x, y, r, color) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
  }
  function star(x, y, w, col) {
    transform(x, y, 0, w, () => draw("M0 -1Q.23 -.25 .88 0Q.22 .23 0 1Q-.22 .23 -.88 0Q-.23 -.25 0 -1Z", col));
  }
  function fade(g, ...colors) {
    colors.forEach((col, i) => g.addColorStop(i / (colors.length - 1), col));
    return g;
  }
  function layer(img, x, y, w) {
    const sheet = art[img];
    ctx.drawImage(sheet, x, y, w, (w * sheet.height) / sheet.width);
  }
  const book = art.book;
  // Clip the printed rings and four arrowheads separately to leave the surrounding landscape behind.
  function compass(x, y, w, r) {
    transform(x, y, r, w / 580, () => {
      ctx.translate(-374, -551);
      ctx.beginPath();
      ctx.arc(374, 551, 218.5, 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(book, 0, 0);
    });
    transform(x, y, r, w / 580, () => {
      ctx.translate(-374, -551);
      const arrows = new Path2D(
        "M318 402L374 249L432 401L396 392L375 441L352 392Z M374.5 850L322 699L352 710L375 662L396 711L428 701Z M501 498L516 525L485 551L514 570L502 605L666 551L497 493Z M245 551L218 531L224 497L82 551L225 605L216 572Z",
      );
      ctx.clip(arrows);
      ctx.drawImage(book, 0, 0);
    });
  }

  function album() {
    // Keep the sun, palms, river and waves in their original positions. Crop away the binding and swords.
    fill("#1d184b");

    ctx.save();
    ctx.translate(250, 274);
    ctx.scale(0.623, 0.6);
    ctx.translate(-374, -551);
    ctx.clip(
      new Path2D(
        "M94 127H656V305H625V382H644V521L665 545V559L645 578V727L687 828L603 886H143L57 818L92 731V572L85 555V547L93 530V381H125V304H94Z",
      ),
    );
    ctx.drawImage(book, 0, 0);
    ctx.restore();
    for (const [x, yy, r] of [
      [48, 106, 11],
      [70, 87, 4],
      [446, 115, 6],
      [443, 354, 10],
      [466, 329, 4],
      [56, 341, 6],
    ])
      star(x, yy, r, r < 7 ? cream : sun);
  }
  function grove() {
    layer("groveFar", -17, -222, 533);
    const glade = fade(ctx.createLinearGradient(0, 100, 0, 500), "#04263020", "#1c867200", "#09245036");
    fill(glade);
    // Set a shadow and a few incomplete ripples on the surface of the pool.
    ctx.save();
    ctx.translate(272, 408);
    ctx.scale(1, 0.11);
    disk(0, 0, 115, fade(ctx.createRadialGradient(0, 0, 0, 0, 0, 115), "#003556a6", "#00355672", "#00355600"));
    for (const [rad, start, end] of [
      [96, 0.3, 3.4],
      [109, 3.7, 5.6],
      [131, 0.8, 2.2],
      [126, 5, 6.5],
    ]) {
      ctx.beginPath();
      ctx.arc(0, 0, rad, start, end);
      ctx.lineWidth = 5;
      ctx.strokeStyle = "#bcfff2";
      ctx.stroke();
    }
    ctx.restore();
    // Break the inverted seal into strips of reflected color.
    ctx.save();
    ctx.clip(
      new Path2D(
        "M92 411H411V418L208 416L381 421V429L137 430L342 433L394 442L186 444L375 448L327 452H201L317 455L140 458V450L212 449L113 445L108 434L178 432L123 423Z",
      ),
    );
    ctx.translate(250, 453);
    ctx.scale(1, -0.24);
    ctx.globalAlpha = 0.21;
    compass(0, 0, 342, -8);
    ctx.restore();
    draw(
      "M163 418L245 416L219 420L329 421L287 423L268 422L255 425L191 423L229 421Z M135 432L298 429L279 432L371 434L283 436L153 433L256 432Z M117 443L275 442L262 445L390 448L216 446Z M80 456L380 452L299 456L339 458L190 460Z",
      "#3bbfc3cb",
    );
    compass(250, 218, 342, -8);
    draw("M307 -5L450 -5L169 399L34 403Z", fade(ctx.createLinearGradient(308, 60, 147, 388), "#fffaca25", "#fff8b506"));
    draw("M353 2L384 0L127 370L86 393Z", "#ffffda13");
    draw("M458 -10L505 -10L219 403L180 420Z", fade(ctx.createLinearGradient(433, 20, 188, 401), "#fffde124", "#fffde100"));
    layer("groveNear", -43, -293, 592);
    for (const [x, y, r] of [
      [123, 117, 8],
      [374, 262, 6],
      [91, 337, 4],
      [425, 128, 4],
      [305, 420, 3],
      [155, 401, 4],
    ])
      star(x, y, r, cream);
  }

  function reef() {
    layer("reefFar", 0, -3, 500);
    compass(247, 226, 350, -12);
    draw("M191 0H278L91 409L5 453Z M299 0H329L290 300L215 316Z", "#89fffc20");

    ctx.save();
    ctx.translate(-19, 35);
    ctx.scale(1.06, 0.84);
    layer("reefNear", -89, -278, 670);
    ctx.restore();
    for (const [x, y, r] of [
      [93, 147, 10],
      [112, 122, 4],
      [390, 302, 7],
      [400, 323, 3],
    ])
      star(x, y, r, cream);
  }

  switch (variant) {
    case "album":
      return album();
    case "grove":
      return grove();
    case "reef":
      return reef();
    default:
      throw new Error("Unknown island scene: " + variant);
  }
};

// A fixed seed keeps the paper texture repeatable, even when other variants are skipped.
window.addPaperGrain = function addPaperGrain(canvas) {
  const ctx = canvas.getContext("2d");
  const { width, height } = canvas;
  const pixels = ctx.getImageData(0, 0, width, height);
  let seed = 7327;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296 - 0.5;
  }
  const stride = Math.ceil(Math.max(width, height) / 4) + 4;
  const grid = Array.from({ length: stride * stride }, random);
  function noise(x, y) {
    const col = Math.floor(x),
      row = Math.floor(y);
    const dx = x - col,
      dy = y - row,
      start = row * stride + col;
    const top = grid[start] * (1 - dx) + grid[start + 1] * dx;
    const bottom = grid[start + stride] * (1 - dx) + grid[start + stride + 1] * dx;
    return top * (1 - dy) + bottom * dy;
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const offset = (y * width + x) * 4;
      const grain = random() * 9 + random() * 5 + noise(x / 4, y / 4) * 8 + noise(x / 21, y / 21) * 5;
      for (let channel = 0; channel < 3; channel++) pixels.data[offset + channel] += grain;
    }
  }
  ctx.putImageData(pixels, 0, 0);
};

// Use the same chart background for every standalone SVG.
window.drawIslandBadge = function drawIslandBadge(ctx, mark) {
  const radial = ctx.createRadialGradient(218, 186, 16, 244, 221, 346);
  radial.addColorStop(0, "#44368c");
  radial.addColorStop(0.62, "#28205f");
  radial.addColorStop(1, "#15113d");
  ctx.fillStyle = radial;
  ctx.fillRect(0, 0, 500, 500);
  function sparkle(x, y, r, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(r, r);
    ctx.fillStyle = color;
    ctx.fill(new Path2D("M0 -1Q.19 -.19 .87 0Q.17 .16 0 1Q-.17 .16 -.87 0Q-.19 -.19 0 -1Z"));
    ctx.restore();
  }

  // Four families of contour lines, one for each corner of the map.
  ctx.save();
  ctx.translate(250, 250);
  ctx.strokeStyle = "#a696ff24";
  ctx.lineWidth = 2;
  for (let q = 0; q < 4; q++) {
    for (let n = 0; n < 11; n++) {
      const r = 40 + n * 17;
      ctx.beginPath();
      for (let step = -4; step <= 84; step++) {
        const a = (step * Math.PI) / 160;
        const bend = 1 + 0.12 * Math.sin(6 * a + q * 2.1 + r / 70) + 0.062 * Math.cos(10 * a + q * 0.7);
        ctx.lineTo(-260 + r * bend * Math.cos(a), -266 + r * bend * Math.sin(a));
      }
      ctx.stroke();
    }
    ctx.rotate(Math.PI / 2);
  }
  ctx.restore();
  for (const [x, y, r] of [
    [78, 90, 15],
    [58, 119, 5],
    [381, 51, 6],
    [423, 93, 11],
    [439, 125, 4],
    [84, 405, 9],
    [127, 444, 5],
    [422, 396, 16],
    [447, 374, 5],
  ])
    sparkle(x, y, r, r > 13 ? "#ffda48" : "#fffae2");
  ctx.drawImage(mark, 0, 0, 500, 500);
};
