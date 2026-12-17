import {
  ageOf,
  arcSweep,
  around,
  bolt,
  burstEnv,
  burstRadial,
  burstRings,
  clamp,
  coin,
  cos,
  diamond,
  draw,
  fract,
  glint,
  glow,
  hoverX,
  hoverY,
  light,
  note,
  orb,
  PI,
  rays,
  ring,
  rnd,
  seg,
  sin,
  slip,
  sparks,
  tapPoint,
  TAU,
} from "./motion-kit.js";

// 025 风险骰子 — tumbling obsidian d20 & electric fate burst
function paintRiskyDice(im, s, plane) {
  const { t } = s;
  const e = burstEnv(s, 1.6);
  plane("far", (g) => {
    draw(g, im.far);
    rays(g, 125, 170, 14, 16, 195, t * (0.45 + e * 2.2), "#8cf2ff", 0.14 + e * 0.2, 0.04);
  });
  plane("mid", (g) => {
    const spin = 0.06 * sin(t * 2.2) + e * PI * 1.5;
    around(g, 125, 168, spin, 1 + 0.08 * e);
    g.translate(hoverX(s, 1.8), 4.8 * sin(t * 2.3) - 10 * e + hoverY(s, 1.4));
    draw(g, im.mid);
    light(g, 125, 168, 4 + 3 * sin(t * 3.8) + e * 6, "#ff5868", 0.45 + e * 0.45);
  });
  plane("near", (g) => {
    draw(g, im.near);
    if (e > 0.04) {
      bolt(g, 18, 52, 92, 132, "#6cf0ff", e * 0.9, 11, 1.8);
      bolt(g, 232, 290, 160, 210, "#ff5c6c", e * 0.85, 29, 1.8);
    }
    burstRings(g, s, "#5ceeff", 82, 82, 1.45);
    burstRadial(g, s, "#ffe270", 12, 95, 1.35);
  });
}

// 026 七个工作小矮人 — moonlit workshop gears & hammering golden sparks
function paintNightDwarves(im, s, plane) {
  const { t } = s;
  const e = burstEnv(s, 1.55);
  plane("far", (g) => {
    draw(g, im.far);
    glow(g, 125, 58, 48, "#fff4b8", 0.26 + 0.08 * sin(t * 1.4));
    sparks(g, t, 16, ["#ffe98a", "#99d4ff"], 12, 150);
  });
  plane("mid", (g) => {
    g.translate(hoverX(s, 1.0), 1.8 * sin(t * 3.4) + hoverY(s, 0.7));
    draw(g, im.mid);
    for (let i = 0; i < 6; i++) {
      const a = t * (1.8 + e * 3) + (i * TAU) / 6;
      light(g, 125 + cos(a) * 44, 244 + sin(a) * 44, 2.2 + 1.5 * e, "#ffd954", 0.75);
    }
  });
  plane("near", (g) => {
    draw(g, im.near);
    glow(g, 38, 92, 34, "#ffd454", 0.24 + 0.1 * sin(t * 2.8));
    burstRadial(g, s, "#ffe066", 12, 84, 1.4, (ctx, px, py, _p, env, i) => {
      light(ctx, px, py, 2.2 + 2.4 * env, i % 2 ? "#ffe066" : "#ff8842", env * 0.9);
    });
  });
}

// 027 万用通行回数券 — VIP pass flash & gilded palace gate gleam
function paintVipPasses(im, s, plane) {
  const { t } = s;
  const e = burstEnv(s, 1.5);
  plane("far", (g) => {
    draw(g, im.far);
    rays(g, 125, 110, 8, 16, 175, 0.12 * sin(t * 0.6), "#ffd875", 0.1 + e * 0.14, 0.07);
  });
  plane("mid", (g) => {
    g.translate(hoverX(s, 1.1), 2.1 * sin(t * 1.5) + hoverY(s, 0.8));
    draw(g, im.mid);
    light(g, 74, 122, 3.2 + 2.2 * sin(t * 2.9) + e * 5, "#ffe488", 0.85);
  });
  plane("near", (g) => {
    draw(g, im.near);
    burstRadial(g, s, "#ff6870", 10, 88, 1.4, (ctx, px, py, p, env, i) => {
      slip(ctx, px, py, 12, 16, p * 3.5 + i, "#fff6de", "#e04650", env * 0.92);
    });
  });
}

// 028 见异思迁遥控器 — radiating hypnotic emotion radio waves
function paintCapriciousRemote(im, s, plane) {
  const { t } = s;
  const e = burstEnv(s, 1.6);
  const waveCols = ["#ff5a6e", "#66f0df", "#ffd84d", "#c872ff"];
  plane("far", (g) => {
    draw(g, im.far);
    for (let i = 0; i < 4; i++) {
      const u = fract(t * (0.42 + e * 0.5) + i * 0.25);
      ring(g, 125, 150, 26 + u * 130, 26 + u * 130, waveCols[i], 1.8, sin(PI * u) * (0.36 + e * 0.35));
    }
  });
  plane("mid", (g) => {
    around(g, 125, 224, 0.022 * sin(t * 2.4) + 0.04 * sin(e * PI * 3), 1 + 0.02 * e);
    g.translate(hoverX(s, 1.1), 1.8 * sin(t * 2.1) + hoverY(s, 0.8));
    draw(g, im.mid);
    light(g, 82, 134, 2.8 + 1.8 * sin(t * 4) + e * 3.5, "#66f0df", 0.8);
    light(g, 168, 134, 2.8 + 1.8 * cos(t * 4) + e * 3.5, "#ff6678", 0.8);
  });
  plane("near", (g) => {
    draw(g, im.near);
    burstRings(g, s, "#66f0df", 84, 84, 1.45);
  });
}

// 029 强制预约券 — floating cream pre-order vouchers & gold reservation seal
function paintPreOrderVouchers(im, s, plane) {
  const { t } = s;
  const e = burstEnv(s, 1.5);
  plane("far", (g) => {
    draw(g, im.far);
    sparks(g, t, 18, ["#ffe699", "#ffbe7a"], 20, 320);
  });
  plane("mid", (g) => {
    g.translate(hoverX(s, 1.3), 3.6 * sin(t * 1.6) - 6 * e + hoverY(s, 0.9));
    around(g, 125, 178, 0.02 * sin(t * 1.3), 1 + 0.02 * e);
    draw(g, im.mid);
    light(g, 168, 114, 3 + 2 * sin(t * 3) + e * 4.5, "#ffe478", 0.82);
  });
  plane("near", (g) => {
    draw(g, im.near);
    burstRings(g, s, "#ffd966", 74, 46, 1.4);
    burstRadial(g, s, "#ffe282", 10, 86, 1.4, (ctx, px, py, p, env, i) => {
      slip(ctx, px, py, 14, 7.5, p * 3 + i, "#fff6dc", "#5a96ff", env * 0.9);
    });
  });
}

// 030 愿望软垫 — bouncy levitating ruffled sky-blue cushion
function paintFavorCushion(im, s, plane) {
  const { t } = s;
  const e = burstEnv(s, 1.65);
  plane("far", (g) => {
    draw(g, im.far);
    glow(g, 125, 250, 76, "#7de4ff", 0.24 + 0.1 * sin(t * 1.9) + e * 0.26);
  });
  plane("mid", (g) => {
    const bounce = -9 * sin(e * PI) + 4.4 * sin(t * 1.75);
    const sx = 1 + 0.055 * sin(e * PI * 2);
    const sy = 1 - 0.045 * sin(e * PI * 2);
    around(g, 125, 160, 0.02 * sin(t * 1.4), sx, sy);
    g.translate(hoverX(s, 1.2), bounce + hoverY(s, 0.9));
    draw(g, im.mid);
  });
  plane("near", (g) => {
    g.translate(2 * sin(t * 0.9), 2 * cos(t * 1.1));
    draw(g, im.near);
    burstRings(g, s, "#8ceeff", 82, 42, 1.55);
    burstRadial(g, s, "#b8f4ff", 10, 78, 1.4, (ctx, px, py, _p, env) => {
      orb(ctx, px, py, 4.2, "#a6f0ff", env * 0.85);
    });
  });
}

// 032 黄莺糖 — spinning bullseye candy & acoustic vocal wave ribbons
function paintParrotCandy(im, s, plane) {
  const { t } = s;
  const e = burstEnv(s, 1.6);
  const cols = ["#ff4d5a", "#ffd633", "#58d4ff"];
  plane("far", (g) => {
    draw(g, im.far);
    for (let i = 0; i < 4; i++) {
      const u = fract(t * (0.38 + e * 0.45) + i * 0.25);
      ring(g, 125, 178, 22 + u * 124, 16 + u * 96, cols[i % 3], 1.6, sin(PI * u) * 0.42, -0.32);
    }
  });
  plane("mid", (g) => {
    around(g, 125, 178, 0.055 * sin(t * 2.1) + e * PI * 0.75, 1 + 0.04 * e);
    g.translate(hoverX(s, 1.4), 3.6 * sin(t * 2.0) + hoverY(s, 1.1));
    draw(g, im.mid);
    light(g, 125, 178, 3.2 + 2.4 * sin(t * 3.5) + e * 4.5, "#ffe466", 0.78);
  });
  plane("near", (g) => {
    around(g, 125, 178, 0.03 * sin(t * 1.6) + 0.08 * e, 1 + 0.03 * e);
    draw(g, im.near);
    burstRadial(g, s, "#ffd633", 12, 92, 1.4, (ctx, px, py, _p, env, i) => {
      note(ctx, px, py, 4.2, cols[i % 3], env * 0.92, sin(i) * 0.3);
    });
  });
}

// 034 万能问卷 — clipboard & golden pencil ticking truthful checkmarks
function paintUniversalSurvey(im, s, plane) {
  const { t } = s;
  const e = burstEnv(s, 1.55);
  plane("far", (g) => {
    draw(g, im.far);
    sparks(g, t, 16, ["#ff9ad4", "#ffe47a", "#9ceeff"], 20, 320);
  });
  plane("mid", (g) => {
    g.translate(hoverX(s, 1.1), 2.8 * sin(t * 1.6) + hoverY(s, 0.8));
    around(g, 125, 190, 0.02 * sin(t * 1.3), 1 + 0.02 * e);
    draw(g, im.mid);
    const checkCount = e > 0.02 ? Math.ceil((1 - e) * 4) : 1 + Math.floor(fract(t * 0.35) * 3);
    for (let i = 0; i < checkCount; i++) {
      const cx = 86 + i * 6;
      const cy = 144 + i * 32;
      seg(g, cx - 4, cy, cx, cy + 4, "#ff68b4", 2.1, 0.82);
      seg(g, cx, cy + 4, cx + 8, cy - 5, "#ff68b4", 2.1, 0.82);
    }
  });
  plane("near", (g) => {
    draw(g, im.near);
    burstRings(g, s, "#ff88cc", 70, 56, 1.4);
    burstRadial(g, s, "#ffe26a", 10, 82, 1.35);
  });
}

// 037 超一流运动员的蛋 — stadium wind & blazing homerun baseball arc
function paintFledglingAthlete(im, s, plane) {
  const { t } = s;
  const e = burstEnv(s, 1.45);
  plane("far", (g) => {
    draw(g, im.far);
    for (let i = 0; i < 5; i++) {
      const u = fract(t * 0.55 + i * 0.21);
      seg(g, -20 + u * 290, 40 + i * 24, 30 + u * 290, 32 + i * 24, "#ffffff", 1.3, sin(PI * u) * 0.45);
    }
  });
  plane("mid", (g) => {
    around(g, 132, 224, 0.025 * sin(t * 1.8) - 0.08 * e, 1 + 0.025 * e);
    g.translate(hoverX(s, 1.2) - 4 * e, 1.8 * sin(t * 2.0) + hoverY(s, 0.7));
    draw(g, im.mid);
  });
  plane("near", (g) => {
    draw(g, im.near);
    if (e > 0.02) {
      const p = 1 - e;
      const bx = 185 - p * 165;
      const by = 148 - sin(PI * p) * 95 - p * 45;
      seg(g, bx + 28, by + 12, bx, by, "#fff4b8", 2.8, e * 0.85);
      orb(g, bx, by, 6.5, "#ffffff", e * 0.95);
    }
    burstRings(g, s, "#6cd2ff", 78, 78, 1.35);
    burstRadial(g, s, "#ffe066", 12, 92, 1.3);
  });
}

// 038 超一流艺术家的蛋 — museum spotlights & vivid cel-shaded paint stars
function paintFledglingArtist(im, s, plane) {
  const { t } = s;
  const e = burstEnv(s, 1.6);
  const palette = ["#ff5c72", "#ffd94a", "#5ce88a", "#52c8ff", "#c86dff"];
  plane("far", (g) => {
    draw(g, im.far);
    rays(g, 110, 40, 6, 12, 240, 0.14 * sin(t * 0.8), "#fff0be", 0.1 + e * 0.12, 0.09);
  });
  plane("mid", (g) => {
    g.translate(hoverX(s, 1.1), 2.2 * sin(t * 1.6) + hoverY(s, 0.8));
    draw(g, im.mid);
    light(g, 76, 128, 3 + 1.8 * sin(t * 2.5) + e * 3.5, "#ffe47a", 0.8);
  });
  plane("near", (g) => {
    draw(g, im.near);
    burstRadial(g, s, "#5ce88a", 14, 92, 1.45, (ctx, px, py, _p, env, i) => {
      orb(ctx, px, py, 4.4 + (i % 3), palette[i % palette.length], env * 0.92);
    });
  });
}

// 039 大政治家的蛋 — assembly hall spotlight & paparazzi flash bursts
function paintFledglingPolitician(im, s, plane) {
  const { t } = s;
  const e = burstEnv(s, 1.5);
  plane("far", (g) => {
    draw(g, im.far);
    rays(g, 125, 24, 8, 10, 240, 0.1 * sin(t * 0.7), "#ffe49e", 0.1 + e * 0.14, 0.08);
  });
  plane("mid", (g) => {
    g.translate(hoverX(s, 1.0), 1.8 * sin(t * 1.5) - 3 * e + hoverY(s, 0.7));
    draw(g, im.mid);
    light(g, 198, 146, 3.2 + 2 * sin(t * 3.2) + e * 4.5, "#fff4b8", 0.85);
  });
  plane("near", (g) => {
    draw(g, im.near);
    for (let i = 0; i < 5; i++) {
      const p = fract(t * 0.75 + i * 0.23);
      if (p < 0.18) {
        light(g, 24 + rnd(i + 7) * 202, 238 + rnd(i + 13) * 90, 5 + 8 * sin((p * PI) / 0.18), "#ffffff", 0.85);
      }
    }
    burstRadial(g, s, "#ffffff", 12, 92, 1.3, (ctx, px, py, _p, env) => {
      light(ctx, px, py, 3.5 + 4 * env, "#ffe896", env * 0.95);
    });
  });
}

// 040 超一流音乐家的蛋 — dual concert spotlights & encore musical notes
function paintFledglingMusician(im, s, plane) {
  const { t } = s;
  const e = burstEnv(s, 1.6);
  const beat = 0.5 + 0.5 * sin(t * 5.2);
  plane("far", (g) => {
    draw(g, im.far);
    rays(g, 42, 30, 5, 10, 260, 0.24 * sin(t * 1.2), "#ffe066", 0.12 + beat * 0.08, 0.08);
    rays(g, 210, 30, 5, 10, 260, -0.24 * sin(t * 1.2 + 1), "#5ceeff", 0.12 + beat * 0.08, 0.08);
  });
  plane("mid", (g) => {
    g.translate(hoverX(s, 1.1), 2.4 * sin(t * 5.2) - 4 * e + hoverY(s, 0.8));
    draw(g, im.mid);
  });
  plane("near", (g) => {
    draw(g, im.near);
    for (let i = 0; i < 6; i++) {
      const u = fract(t * 0.32 + i * 0.18);
      note(g, 28 + rnd(i + 15) * 194, 330 - u * 260, 4.4, i % 2 ? "#ff78e8" : "#66f0ff", sin(PI * u) * 0.78, 0.25 * sin(t * 3 + i));
    }
    burstRadial(g, s, "#d96bff", 12, 94, 1.45, (ctx, px, py, _p, env, i) => {
      note(ctx, px, py - 14 * env, 4.8, i % 2 ? "#ffe066" : "#ff78e8", env * 0.95, 0.2 * sin(i));
    });
  });
}

// 041 超一流飞行员的蛋 — sunlit clouds, airship gleam & deck breeze
function paintFledglingPilot(im, s, plane) {
  const { t } = s;
  const e = burstEnv(s, 1.6);
  plane("far", (g) => {
    draw(g, im.far);
    light(g, 106, 78, 3.6 + 2 * sin(t * 2.4) + e * 4.5, "#ffe084", 0.8);
    for (let i = 0; i < 5; i++) {
      const u = fract(t * 0.28 + i * 0.22);
      seg(g, -20 + u * 290, 52 + i * 32, 22 + u * 290, 48 + i * 32, "#ffffff", 1.1, sin(PI * u) * 0.42);
    }
  });
  plane("mid", (g) => {
    g.translate(hoverX(s, 1.2), 2.4 * sin(t * 1.6) + hoverY(s, 0.8));
    draw(g, im.mid);
  });
  plane("near", (g) => {
    g.translate(3 * sin(t * 1.1), 1.6 * cos(t * 1.3));
    draw(g, im.near);
    burstRings(g, s, "#ffbe4f", 76, 48, 1.5);
    burstRadial(g, s, "#8ceaff", 10, 86, 1.35);
  });
}

// 042 超一流作家的蛋 — crimson library glow & fluttering manuscript sheets
function paintFledglingNovelist(im, s, plane) {
  const { t } = s;
  const e = burstEnv(s, 1.65);
  plane("far", (g) => {
    draw(g, im.far);
    glow(g, 125, 190, 86, "#ffd278", 0.18 + 0.08 * sin(t * 1.6));
    sparks(g, t, 14, ["#ffe8a6", "#ff9878"], 30, 260);
  });
  plane("mid", (g) => {
    g.translate(hoverX(s, 1.0), 1.8 * sin(t * 1.45) + hoverY(s, 0.7));
    draw(g, im.mid);
  });
  plane("near", (g) => {
    draw(g, im.near);
    for (let i = 0; i < 6; i++) {
      const u = fract(t * 0.22 + i * 0.18);
      slip(g, 34 + rnd(i + 5) * 182 + 16 * sin(t * 1.6 + i), 300 - u * 260, 11, 14, 0.5 * sin(t * 2 + i), "#fff8e4", "#d88868", sin(PI * u) * 0.72);
    }
    burstRadial(g, s, "#ffe8b0", 12, 92, 1.5, (ctx, px, py, p, env, i) => {
      slip(ctx, px, py - 18 * env, 12, 15, p * 4 + i, "#fff8e6", "#ff7854", env * 0.92);
    });
  });
}

// 043 大赌徒的蛋 — casino spotlight sweep, card reveal flash & chips
function paintFledglingGambler(im, s, plane) {
  const { t } = s;
  const e = burstEnv(s, 1.55);
  plane("far", (g) => {
    draw(g, im.far);
    rays(g, 92, 20, 4, 12, 270, 0.08 * sin(t * 0.9), "#ffe278", 0.14 + e * 0.14, 0.12);
  });
  plane("mid", (g) => {
    g.translate(hoverX(s, 1.2), 2.0 * sin(t * 1.65) + hoverY(s, 0.8));
    draw(g, im.mid);
    light(g, 118, 224, 3.2 + 2.2 * sin(t * 3.1) + e * 5.5, "#ff586e", 0.85);
  });
  plane("near", (g) => {
    draw(g, im.near);
    burstRadial(g, s, "#ff5468", 12, 90, 1.45, (ctx, px, py, p, env, i) => {
      if (i % 2 === 0) slip(ctx, px, py, 11, 15, p * 4 + i, "#fff9ec", "#ff485c", env * 0.95);
      else coin(ctx, px, py, 4.5, p * 10 + i, env * 0.9, "#ff485c", "#ffffff");
    });
  });
}

// 044 大演员的蛋 — studio spotlight dance & camera clapboard flash
function paintFledglingActor(im, s, plane) {
  const { t } = s;
  const e = burstEnv(s, 1.55);
  plane("far", (g) => {
    draw(g, im.far);
    rays(g, 125, 22, 6, 12, 270, 0.16 * sin(t * 1.1), "#fff6cc", 0.12 + e * 0.18, 0.1);
  });
  plane("mid", (g) => {
    around(g, 125, 210, 0.024 * sin(t * 1.55) + 0.03 * e, 1 + 0.02 * e);
    g.translate(hoverX(s, 1.2), 2.4 * sin(t * 1.75) + hoverY(s, 0.8));
    draw(g, im.mid);
  });
  plane("near", (g) => {
    draw(g, im.near);
    burstRings(g, s, "#8cf0ff", 78, 56, 1.45);
    burstRadial(g, s, "#fff4b8", 12, 88, 1.35, (ctx, px, py, _p, env) => {
      light(ctx, px, py, 3 + 3.5 * env, "#8cf0ff", env * 0.92);
    });
  });
}

// 045 大社长的蛋 — penthouse glass shimmer & glowing metropolis model beacons
function paintFledglingCEO(im, s, plane) {
  const { t } = s;
  const e = burstEnv(s, 1.55);
  plane("far", (g) => {
    draw(g, im.far);
    const sx = -40 + fract(t * 0.18) * 330;
    seg(g, sx, 0, sx - 60, 220, "#fff8dc", 18, 0.1);
  });
  plane("mid", (g) => {
    g.translate(hoverX(s, 1.1), 1.8 * sin(t * 1.4) + hoverY(s, 0.7));
    draw(g, im.mid);
  });
  plane("near", (g) => {
    draw(g, im.near);
    for (let i = 0; i < 6; i++) {
      const bx = 36 + i * 36;
      const bh = 28 + 34 * e + 10 * sin(t * 2.2 + i);
      seg(g, bx, 344, bx, 344 - bh, "#7cf4ff", 2.2, 0.35 + e * 0.55);
      light(g, bx, 344 - bh, 2 + 2.2 * e, "#ffe066", 0.55 + e * 0.4);
    }
    burstRings(g, s, "#ffd454", 82, 34, 1.5);
  });
}

export const gadgetsEggs = {
  "025": paintRiskyDice,
  "026": paintNightDwarves,
  "027": paintVipPasses,
  "028": paintCapriciousRemote,
  "029": paintPreOrderVouchers,
  "030": paintFavorCushion,
  "032": paintParrotCandy,
  "034": paintUniversalSurvey,
  "037": paintFledglingAthlete,
  "038": paintFledglingArtist,
  "039": paintFledglingPolitician,
  "040": paintFledglingMusician,
  "041": paintFledglingPilot,
  "042": paintFledglingNovelist,
  "043": paintFledglingGambler,
  "044": paintFledglingActor,
  "045": paintFledglingCEO,
};
