// The Book! card back uses public/art/brand/island-mark-180.png. Its ring radii,
// quartered cross and arrow notches are traced here for the larger store export.
window.drawIslandMark = function drawIslandMark(c, variant, at, tone) {
  const ink = "#130f36",
    cream = "#fff7d8",
    honey = "#ffd552";
  const night = variant === "night",
    sunset = variant === "sunset";
  function paint(d, fill, width = 0, stroke = ink) {
    const p = new Path2D(d);
    if (fill) {
      c.fillStyle = fill;
      c.fill(p);
    }
    if (width) {
      c.strokeStyle = stroke;
      c.lineWidth = width;
      c.lineJoin = "round";
      c.stroke(p);
    }
  }
  function disc(x, y, r, fill, width = 0, stroke = ink) {
    c.beginPath();
    c.arc(x, y, r, 0, 2 * Math.PI);
    if (fill) {
      c.fillStyle = fill;
      c.fill();
    }
    if (width) {
      c.lineWidth = width;
      c.strokeStyle = stroke;
      c.stroke();
    }
  }
  const vertical = (a, b, ...colors) => tone(c.createLinearGradient(0, a, 0, b), colors);
  function sparkle(x, y, r, color, angle = 0) {
    at(x, y, angle, () => {
      c.scale(r, r * 1.25);
      paint("M0 -1 Q.12 -.13 .92 0 Q.12 .13 0 1 Q-.12 .13 -.92 0 Q-.12 -.13 0 -1Z", color);
    });
  }
  function rays(cx, cy, count, color) {
    for (let i = 0; i < count; i++) at(cx, cy, (i * 360) / count + 4, () => paint("M0 0L520 -38V38Z", color));
  }
  function cloud(x, y, s) {
    at(x, y, 0, () => {
      c.scale(s, s);
      paint("M0 0V-51Q26 -60 49 -34Q72 -44 82 -16Q106 -26 116 -9L161 0Z", "#fffbde");
      paint("M0 0V-20L17 -17L31 -32L28 -13L55 -21L47 -9L100 -6L117 0Z", sunset ? "#ffa768" : "#ffd994");
    });
  }
  function leaves(x, y, s, angle, fill) {
    at(x, y, angle, () => {
      c.scale(s, s);
      // A pair of overhanging palm fronds frames the sky, clear of the red points.
      paint("M-15 32 Q72 -18 159 35 Q121 23 95 30 L86 26 L89 32 L68 37 L55 32 L60 40 L28 52 L16 48 L18 56 L-12 78Z", fill);
      paint("M-8 37 Q81 37 112 126 Q85 93 71 93 L66 83 L65 89 L44 79 L34 63 L34 73 L-7 56Z", fill);
      paint("M-6 44 Q54 91 22 159 Q23 130 13 119 L15 103 L9 110 L-7 89Z", fill);
      paint("M-15 33 Q29 -30 135 -42 Q63 -23 44 7 L34 9 L38 13 L-6 52Z", fill);
      paint("M-8 49 Q62 -3 141 28 Q68 5 -8 49 M-6 44 Q54 50 98 104 Q65 53 -6 44", "#42cbcb66");
    });
  }
  function shore() {
    c.fillStyle = sunset
      ? vertical(0, 360, "#392987", "#c44e89", "#ff9162", "#ffe987")
      : vertical(0, 366, "#1147b5", "#038adb", "#39deeb", "#fff2a1");
    c.fillRect(0, 0, 500, 500);
    disc(250, 296, 248, tone(c.createRadialGradient(250, 296, 90, 250, 296, 248), ["#ffeeb5", "#fffbaf96", "#fff49d00"]));
    rays(237, 303, 19, "#fffac52e");
    for (let j = 0; j < 23; j++) {
      for (let i = 0; i < 54; i++) {
        const x = i * 9.5 + 4.75 * (j % 2),
          y = j * 8.2;
        const r = Math.min(2.3, (Math.hypot(x - 250, y - 224) - 195) / 44);
        if (r > 0) disc(x, y, r, "#18055223");
      }
    }
    cloud(-3, 178, 1.18);
    cloud(-2, 139, 0.51);
    at(500, 0, 0, () => {
      c.scale(-1, 1);
      cloud(-2, 151, 1.1);
      cloud(-3, 163, 0.64);
    });
    // Keep the horizon below the crossbar. Three wave layers frame the south point.
    c.fillStyle = vertical(308, 500, "#41e2db", "#047dc8", "#242175");
    c.fillRect(0, 308, 500, 192);
    paint(
      "M0 309V275L22 288L31 284L56 296L76 284L145 298L184 303L228 309Z M500 310V267L467 284L438 292L429 289L381 301L320 307Z",
      "#3b86ae",
    );
    paint("M0 314L90 310L51 316L194 313L85 321L109 324L15 330Z M500 313L402 316L433 321L361 331L500 320Z", cream);
    const deep = sunset ? "#261541" : "#12265b";
    leaves(-4, -6, 0.98, -4, deep);
    at(504, 0, 0, () => {
      c.scale(-1, 1);
      leaves(0, -24, 1.14, 4, deep);
    });
    paint("M0 366V343L30 339L48 349L67 345L118 366Z M500 365V337L475 338L461 346L430 351L371 366Z", deep);
    paint("M0 344L19 339L38 345L31 346L13 343L0 354Z M500 335L473 338L462 343L475 341L500 345Z", "#298aaa");
    paint("M0 370Q76 349 153 390T364 385Q460 344 500 350V500H0Z", "#0857a4");
    paint(
      "M0 365Q47 360 117 384T257 407L195 420L114 407L139 402Q48 367 0 365 M500 363Q456 344 374 384L404 386L335 403Q452 396 500 363Z",
      "#30dedd",
    );
    paint(
      "M0 387 C60 347 100 395 146 439 C87 406 70 413 42 438 C131 411 230 516 373 437 C432 405 439 348 500 360 V500H0Z",
      "#039aca",
    );
    paint(
      "M0 387C76 338 92 420 160 443L118 438L141 453Q58 400 0 416Z M500 360C430 339 442 425 319 461L394 452L369 463Q440 451 460 415Q483 382 500 395Z",
      "#fff9df",
    );
    paint("M0 395Q60 356 103 419Q63 383 57 400Q20 389 0 404 M500 375Q479 360 446 402Q475 379 500 390Z", "#83f2e1");
    paint("M0 421Q60 402 126 454L83 444Q151 513 339 465L313 478Q429 473 500 401V500H0Z", "#18367b");
    paint("M0 419Q47 398 106 439Q27 413 0 450Z M500 398Q481 395 448 438Q479 422 500 426Z", "#33d6d8");
    paint(
      "M0 500V469Q70 422 137 479Q84 449 54 470Q83 465 115 486Q82 476 68 500 M500 500V462Q475 449 445 464Q491 450 468 481L427 500Z",
      "#0755a3",
    );
    for (const [x, y, r] of [
      [19, 362, 5],
      [27, 350, 2],
      [44, 362, 3],
      [466, 344, 4],
      [479, 349, 2],
      [406, 413, 4],
      [413, 403, 2],
      [149, 459, 3],
      [116, 410, 4],
      [57, 444, 5],
      [66, 455, 2],
    ])
      disc(x, y, r, cream);
    paint("M0 471L71 493L68 480L131 500H0Z M355 500L451 471L431 489L500 457V500Z", "#0c205e");
    for (const [x, y, r] of [
      [132, 80, 17],
      [160, 59, 6],
      [370, 72, 10],
      [422, 181, 7],
      [64, 309, 10],
      [450, 299, 7],
      [94, 366, 5],
      [425, 365, 6],
    ])
      sparkle(x, y, r, cream, 9);
  }
  // Gold corner stamps, compass ticks and stars echo the book cover.
  function book() {
    c.fillStyle = tone(c.createRadialGradient(244, 231, 14, 246, 236, 354), ["#477cce", "#30319c", "#141342", "#0a0b2c"]);
    c.fillRect(0, 0, 500, 500);
    rays(250, 244, 24, "#8172fb24");
    for (let i = 0; i < 60; i++) {
      const x = (i * 127.56 + 42) % 500,
        y = (i * i * 51.21 + 94) % 500;
      if (Math.hypot(x - 250, y - 245) > 176) disc(x, y, (i % 5) * 0.42 + 0.6, i % 2 ? "#a4afffa8" : "#ffda84ae");
    }
    disc(250, 245, 194, null, 1.5, "#ffd67989");
    disc(250, 245, 201, null, 1, "#ffd6795c");
    for (let i = 0; i < 72; i++)
      at(250, 245, 5 * i, () => {
        if (i % 9) paint("M-1 -188L0 " + (i % 3 ? -195 : -201) + "L1 -188Z", "#ffde81bb");
      });
    for (let i = 0; i < 4; i++)
      at(250, 250, i * 90, () => {
        paint("M-233 -102V-206L-206 -233H-102L-178 -229L-204 -229L-229 -204L-229 -178Z", honey);
        paint("M-214 -126V-214H-126L-181 -209L-207 -207Z", "#feec9b");
        paint("M-234 -99L-227 -84L-232 -70L-238 -84ZM-99 -234L-84 -227L-70 -232L-84 -238Z", honey);
        at(-146, -146, -45, () => {
          paint("M0 -35L8 -7L30 0L8 7L0 35L-8 7L-30 0L-8 -7Z", "#ffca38", 4);
          paint("M0 -35V0L-30 0L-8 -7ZM0 35V0H30L8 7Z", "#ffffd6");
        });
        sparkle(-182, -183, 9, cream);
        sparkle(-87, -169, 4, cream);
        sparkle(-203, -39, 7, honey);
        sparkle(-67, -194, 5, cream);
      });
  }
  function emblem() {
    // Original nested rings with an enamel rim and a narrow ink extrusion.
    const arrow = "M0 -221L43 -112L15 -120L0 -81L-15 -120L-43 -112Z";
    const quarters = (draw) => {
      for (let i = 0; i < 4; i++) at(0, 0, 90 * i, draw);
    };
    const size = night ? 0.967 : 0.92;
    c.save();
    c.translate(250, night ? 245 : 240);
    c.scale(size, size);
    disc(0, 8, 167, ink);
    paint("M-221 0L-112 51V39Z M221 0L112 51V39Z M0 229L43 120H-43Z", ink, 10);
    const paper = vertical(-160, 160, "#ffffed", "#fff4bf", "#fff9d9", "#ffda88");
    const jade = vertical(-133, 133, "#74fa8a", "#33db73", "#17bf73", "#0d905d");
    disc(0, 0, 162, paper, 9);
    disc(0, 0, 154, null, 4, "#e79830");
    disc(0, 0, 155, null, 2, "#ffed93");
    disc(0, 0, 140, jade, 8);
    disc(0, 0, 111, paper, 9);
    quarters(() => paint("M-6 -120H6V-63H-6Z M-39 -119H39L36 -109L6 -106H-6L-36 -109Z", ink));
    disc(0, 0, 69, jade, 10);
    disc(0, 0, 35, vertical(-30, 30, "#fffbdc", "#fffacc", "#ffe6a4"), 10);
    disc(-11, -12, 9, "#fffff5");
    disc(1, -20, 3, "#fffff5");
    for (const r of [156, 134, 104, 61]) {
      c.beginPath();
      c.arc(0, 0, r, Math.PI * 1.12, Math.PI * 1.46);
      c.lineWidth = 4;
      c.strokeStyle = "#ffffff9a";
      c.stroke();
      c.beginPath();
      c.arc(0, 0, r, Math.PI * 1.52, Math.PI * 1.6);
      c.stroke();
    }
    quarters(() => {
      paint(arrow, vertical(-221, -84, "#ff5260", "#ff363e", "#e91a35"), 8);
      paint("M0 -210L-35 -120L-11 -127L0 -92Z", "#ff746d");
      paint("M0 -210L-35 -120L-27 -123Z", "#ffc896");
      paint("M0 -92L11 -127L35 -121L29 -137L0 -129Z", "#d3263d");
      paint("M0 -92L-11 -127L-34 -121L-29 -137L0 -129Z", "#fa4b52");
    });
    sparkle(-103, -116, 11, "#fffef0", 8);
    sparkle(126, 90, 7, "#fffef0", -6);
    c.restore();
  }
  if (night) book();
  else shore();
  emblem();
};
