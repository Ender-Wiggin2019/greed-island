import {
  arcSweep,
  around,
  bolt,
  burstEnv,
  burstRadial,
  burstRings,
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
  orb,
  PI,
  rays,
  ring,
  rnd,
  seg,
  sin,
  slip,
  sparks,
  steamPuff,
  TAU,
} from "./motion-kit.js";

// 082 天罚之杖 — storm court thunder & crackling violet judgment lightning
function paintStaffJudgment(im, s, plane) {
  const { t } = s;
  const e = burstEnv(s, 1.55);
  plane("far", (g) => {
    draw(g, im.far);
    glow(g, 150, 74, 82 + 26 * e, "#c478ff", 0.22 + 0.12 * sin(t * 2.8) + e * 0.36);
    if (fract(t * 0.32) < 0.08) {
      bolt(g, 198, 12, 148, 128, "#e6b8ff", 0.85, Math.floor(t * 4), 1.8);
    }
  });
  plane("mid", (g) => {
    around(g, 118, 224, 0.025 * sin(t * 1.6) + 0.05 * e, 1 + 0.02 * e);
    g.translate(hoverX(s, 1.1), 2.2 * sin(t * 1.7) + hoverY(s, 0.8));
    draw(g, im.mid);
    light(g, 158, 146, 3.2 + 2.2 * sin(t * 3.4) + e * 5.2, "#e09cff", 0.88);
  });
  plane("near", (g) => {
    draw(g, im.near);
    if (e > 0.03) {
      bolt(g, 224, 14, 122, 178, "#d488ff", e * 0.96, 13, 2.4);
      bolt(g, 28, 26, 118, 168, "#fff2b0", e * 0.82, 27, 1.6);
    }
    burstRings(g, s, "#c878ff", 82, 82, 1.45);
  });
}

// 084 圣骑士的首饰 — radiant holy jade cross repelling dark curse smoke
function paintPaladinNecklace(im, s, plane) {
  const { t } = s;
  const e = burstEnv(s, 1.7);
  plane("far", (g) => {
    draw(g, im.far);
    rays(g, 125, 116, 12, 16, 220, t * 0.14, "#fff6cc", 0.14 + e * 0.2, 0.065);
  });
  plane("mid", (g) => {
    g.translate(hoverX(s, 1.1), 3.0 * sin(t * 1.5) - 4 * e + hoverY(s, 0.8));
    draw(g, im.mid);
    glow(g, 125, 116, 56 + 26 * e, "#7effc4", 0.28 + 0.12 * sin(t * 2.2) + e * 0.36);
    ring(g, 125, 116, 48 + 24 * e, 48 + 24 * e, "#a4ffd8", 1.5, 0.42 + e * 0.48);
    if (e > 0.03) {
      seg(g, 125, 58, 125, 174, "#ffffff", 3.2 * e, e * 0.85);
      seg(g, 68, 116, 182, 116, "#ffffff", 3.2 * e, e * 0.85);
    }
  });
  plane("near", (g) => {
    g.translate(8 * e, -6 * e);
    draw(g, im.near);
    burstRings(g, s, "#8effcf", 86, 86, 1.6);
    burstRadial(g, s, "#fff4c0", 12, 92, 1.45, (ctx, px, py, _p, env, i) => {
      light(ctx, px, py, 2.6 + 2.8 * env, i % 2 ? "#8effcf" : "#fff6c2", env * 0.94);
    });
  });
}

// 086 挫折之弓 — swirling warp vortex & streaking leaving arrow
function paintQuiverFrustration(im, s, plane) {
  const { t } = s;
  const e = burstEnv(s, 1.55);
  plane("far", (g) => {
    draw(g, im.far);
    arcSweep(g, 176, 72, 42, 32, t * (1.8 + e * 3), "#9cf0ff", 0.48 + e * 0.38, 1.6, 1.4);
    arcSweep(g, 176, 72, 26, 20, -t * 2.2, "#ffe0ff", 0.42, 1.2, 1.3);
  });
  plane("mid", (g) => {
    around(g, 125, 224, 0.025 * sin(t * 1.8) - 0.055 * e, 1 + 0.025 * e);
    g.translate(hoverX(s, 1.2), 2.4 * sin(t * 1.9) + hoverY(s, 0.8));
    draw(g, im.mid);
    if (e > 0.02) {
      const p = 1 - e;
      const ax = 114 + p * 72;
      const ay = 220 - p * 158;
      seg(g, ax - 24, ay + 42, ax, ay, "#ffffff", 2.8, e * 0.95);
      seg(g, ax - 28, ay + 46, ax, ay, "#70e8ff", 5.2, e * 0.45);
      light(g, ax, ay, 4 + 4 * e, "#ffffff", e);
    }
  });
  plane("near", (g) => {
    draw(g, im.near);
    burstRings(g, s, "#ff6884", 78, 62, 1.45);
  });
}

// 088 不死的大金槌 — spinning storm rings & booming golden hammer slam
function paintEternalHammer(im, s, plane) {
  const { t } = s;
  const e = burstEnv(s, 1.5);
  plane("far", (g) => {
    draw(g, im.far);
    arcSweep(g, 125, 168, 96, 62, t * (0.9 + e * 2.4), "#7ef4ff", 0.38 + e * 0.36, 1.8, 1.3);
  });
  plane("mid", (g) => {
    const slam = 0.04 * sin(t * 1.8) - 0.14 * sin(e * PI);
    around(g, 125, 174, slam, 1 + 0.06 * e);
    g.translate(hoverX(s, 1.3), 3.6 * sin(t * 1.9) + 12 * e + hoverY(s, 1.0));
    draw(g, im.mid);
    light(g, 108, 166, 3.6 + 2.4 * sin(t * 3.4) + e * 6, "#ffe470", 0.9);
  });
  plane("near", (g) => {
    around(g, 125, 180, 0.02 * sin(t * 1.6), 1 + 0.08 * e);
    draw(g, im.near);
    burstRings(g, s, "#ffaa36", 92, 68, 1.4);
    burstRadial(g, s, "#7ef4ff", 14, 98, 1.35);
  });
}

// 089 税务长的护手 — gleaming gold monocle coin & spiraling levied cards
function paintTaxGauntlet(im, s, plane) {
  const { t } = s;
  const e = burstEnv(s, 1.6);
  plane("far", (g) => {
    draw(g, im.far);
    rays(g, 125, 42, 8, 14, 240, 0.08 * sin(t * 0.7), "#ffd872", 0.1 + e * 0.14, 0.07);
  });
  plane("mid", (g) => {
    g.translate(hoverX(s, 1.0), 1.8 * sin(t * 1.5) + hoverY(s, 0.7));
    draw(g, im.mid);
    light(g, 104, 134, 3.6 + 2.4 * sin(t * 3.2) + e * 5.2, "#ffe470", 0.92);
    glow(g, 82, 232, 34 + 14 * e, "#66f092", 0.2 + e * 0.3);
  });
  plane("near", (g) => {
    draw(g, im.near);
    burstRadial(g, s, "#66f092", 12, 92, 1.5, (ctx, px, py, p, env, i) => {
      if (i % 3 === 0) coin(ctx, px, py, 4.6, p * 12 + i, env * 0.92);
      else slip(ctx, px, py, 10, 14, p * 4 + i, "#281e46", "#ffd866", env * 0.92);
    });
  });
}

// 090 记忆之盔 — rising cyan memory runes & photographic archive flash
function paintMemoryHelmet(im, s, plane) {
  const { t } = s;
  const e = burstEnv(s, 1.6);
  plane("far", (g) => {
    draw(g, im.far);
    glow(g, 125, 148, 86, "#46c4ff", 0.2 + 0.1 * sin(t * 2.1) + e * 0.3);
  });
  plane("mid", (g) => {
    g.translate(hoverX(s, 0.9), 2.2 * sin(t * 1.45) + hoverY(s, 0.7));
    draw(g, im.mid);
    for (let i = 0; i < 6; i++) {
      const a = (i * TAU) / 6 + t * 0.4;
      light(g, 125 + cos(a) * 58, 144 + sin(a) * 44, 2.2 + 1.6 * sin(t * 3 + i) + e * 3.5, "#78e0ff", 0.8);
    }
  });
  plane("near", (g) => {
    draw(g, im.near);
    for (let i = 0; i < 7; i++) {
      const u = fract(t * 0.24 + i * 0.16);
      diamond(g, 34 + rnd(i + 19) * 182, 330 - u * 230, 2.6 + (i % 3), "#7ae4ff", sin(PI * u) * 0.75, t + i);
    }
    burstRings(g, s, "#52c8ff", 82, 82, 1.5);
  });
}

// 091 模型王 — snapping model parts & comic plastic-kit assembly flash
function paintPlasticKing(im, s, plane) {
  const { t } = s;
  const e = burstEnv(s, 1.5);
  plane("far", (g) => {
    draw(g, im.far);
    rays(g, 125, 162, 10, 14, 210, t * 0.2, "#ffffff", 0.1 + e * 0.16, 0.05);
  });
  plane("mid", (g) => {
    const snap = 1 - 0.05 * sin(e * PI);
    around(g, 125, 174, 0.025 * sin(t * 1.9) + 0.04 * e, snap);
    g.translate(hoverX(s, 1.3), 3.6 * sin(t * 2.0) - 6 * e + hoverY(s, 0.9));
    draw(g, im.mid);
  });
  plane("near", (g) => {
    draw(g, im.near);
    burstRings(g, s, "#ffe266", 80, 62, 1.4);
    burstRadial(g, s, "#52c8ff", 12, 92, 1.35, (ctx, px, py, p, env, i) => {
      slip(ctx, px, py, 9, 5, p * 5 + i, i % 2 ? "#46b8ff" : "#ffe054", "#ffffff", env * 0.92);
    });
  });
}

// 093 人生图鉴 — warm horizon sun & cascading red-tabbed biography pages
function paintBookOfLife(im, s, plane) {
  const { t } = s;
  const e = burstEnv(s, 1.65);
  plane("far", (g) => {
    draw(g, im.far);
    glow(g, 48, 72, 66, "#ff5858", 0.24 + 0.1 * sin(t * 1.6));
  });
  plane("mid", (g) => {
    g.translate(hoverX(s, 1.0), 2.4 * sin(t * 1.4) - 4 * e + hoverY(s, 0.8));
    draw(g, im.mid);
  });
  plane("near", (g) => {
    draw(g, im.near);
    for (let i = 0; i < 6; i++) {
      const u = fract(t * 0.2 + i * 0.18);
      slip(g, 30 + rnd(i + 2) * 190 + 12 * sin(t + i), 326 - u * 270, 11, 14, 0.4 * sin(t * 1.8 + i), "#ffffff", "#e04646", sin(PI * u) * 0.72);
    }
    burstRadial(g, s, "#ff5858", 12, 90, 1.5, (ctx, px, py, p, env, i) => {
      slip(ctx, px, py - 18 * env, 12, 15, p * 3.5 + i, "#fffef8", "#e84848", env * 0.92);
    });
  });
}

// 095 秘密斗篷 — swirling crimson watching eyes & emerald stealth concealment veil
function paintSecretCape(im, s, plane) {
  const { t } = s;
  const e = burstEnv(s, 1.7);
  plane("far", (g) => {
    around(g, 125, 130, 0.045 * sin(t * 0.9), 1.03);
    draw(g, im.far);
    glow(g, 125, 130, 82, "#ff3848", 0.14 + 0.08 * sin(t * 2.2) * (1 - e));
  });
  plane("mid", (g) => {
    g.translate(hoverX(s, 1.2), 2.6 * sin(t * 1.6) + hoverY(s, 0.8));
    g.globalAlpha = 1 - 0.28 * e;
    draw(g, im.mid);
    g.globalAlpha = 1;
    light(g, 122, 148, 2.8 + 1.8 * sin(t * 2.9) + e * 4, "#ffe066", 0.85);
  });
  plane("near", (g) => {
    draw(g, im.near);
    for (let i = 0; i < 6; i++) {
      const u = fract(t * (0.24 + e * 0.35) + i * 0.18);
      steamPuff(g, 28 + rnd(i + 6) * 194, 330 - u * 240, 26 + 18 * e, "#44e878", sin(PI * u) * (0.18 + e * 0.32));
    }
    burstRings(g, s, "#52ff88", 84, 84, 1.6);
  });
}

// 096 千里眼之蛇 — warm canopy sunbeams & luminous falling Sight card
function paintClairvoyantSnake(im, s, plane) {
  const { t } = s;
  const e = burstEnv(s, 1.65);
  plane("far", (g) => {
    draw(g, im.far);
    rays(g, 165, 24, 6, 12, 240, 0.08 * sin(t * 0.7), "#fff4b0", 0.12 + e * 0.14, 0.08);
  });
  plane("mid", (g) => {
    around(g, 125, 152, 0.022 * sin(t * 1.5), 1 + 0.02 * e);
    g.translate(hoverX(s, 1.0), 2.4 * sin(t * 1.6) + hoverY(s, 0.8));
    draw(g, im.mid);
    glow(g, 128, 250, 32 + 20 * e, "#66d8ff", 0.26 + 0.12 * sin(t * 2.4) + e * 0.38);
    ring(g, 128, 250, 22 + 16 * e, 14 + 10 * e, "#96f0ff", 1.3, 0.42 + e * 0.48);
  });
  plane("near", (g) => {
    draw(g, im.near);
    burstRings(g, s, "#62d4ff", 78, 50, 1.55);
    burstRadial(g, s, "#9cf4ff", 10, 84, 1.45, (ctx, px, py, _p, env, i) => {
      light(ctx, px, py, 2.5 + 2.5 * env, i % 2 ? "#7ceaff" : "#fff4b0", env * 0.9);
    });
  });
}

// 097 3D相机 — red/blue anaglyph twin-lens beams & materializing 3D white lilies
function paint3DCamera(im, s, plane) {
  const { t } = s;
  const e = burstEnv(s, 1.55);
  plane("far", (g) => {
    draw(g, im.far);
    rays(g, 125, 134, 10, 14, 210, t * 0.16, "#fff6c2", 0.12 + e * 0.18, 0.06);
  });
  plane("mid", (g) => {
    around(g, 125, 134, 0.025 * sin(t * 1.6) - 0.04 * e, 1 + 0.025 * e);
    g.translate(hoverX(s, 1.2), 2.8 * sin(t * 1.75) + hoverY(s, 0.9));
    draw(g, im.mid);
    light(g, 100, 146, 2.8 + 1.8 * sin(t * 3.2) + e * 4.5, "#46c8ff", 0.88);
    light(g, 152, 154, 2.8 + 1.8 * cos(t * 3.2) + e * 4.5, "#ff5470", 0.88);
    if (e > 0.04) {
      glow(g, 134, 90, 42 + 62 * e, "#ffffff", e * 0.86);
      light(g, 134, 90, 7 + 12 * e, "#fff8d4", e);
    }
  });
  plane("near", (g) => {
    g.translate(0, -5 * e + 1.8 * sin(t * 1.8));
    draw(g, im.near);
    burstRadial(g, s, "#ffffff", 14, 94, 1.45, (ctx, px, py, _p, env, i) => {
      diamond(ctx, px, py - 14 * env, 3.2 + (i % 3), i % 3 === 0 ? "#4ec8ff" : i % 3 === 1 ? "#ff5a74" : "#ffffff", env * 0.94, i, true);
    });
  });
}

export const relicsGear = {
  "082": paintStaffJudgment,
  "084": paintPaladinNecklace,
  "086": paintQuiverFrustration,
  "088": paintEternalHammer,
  "089": paintTaxGauntlet,
  "090": paintMemoryHelmet,
  "091": paintPlasticKing,
  "093": paintBookOfLife,
  "095": paintSecretCape,
  "096": paintClairvoyantSnake,
  "097": paint3DCamera,
};
