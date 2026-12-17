import {
  arcSweep,
  around,
  burstEnv,
  burstRadial,
  burstRings,
  clamp,
  cos,
  diamond,
  draw,
  droplet,
  fract,
  glint,
  glow,
  hoverX,
  hoverY,
  leaf,
  light,
  note,
  orb,
  PI,
  rays,
  ring,
  ripple,
  rnd,
  scanBar,
  seg,
  sin,
  sparks,
  steamPuff,
  TAU,
} from "./motion-kit.js";

// 046 金粉少女 — spiraling metallic gold dust motes in warm wooden bath
function paintGoldDustGirl(im, s, plane) {
  const { t } = s;
  const e = burstEnv(s, 1.75);
  plane("far", (g) => {
    draw(g, im.far);
    glow(g, 125, 192, 92, "#ffd94a", 0.24 + 0.1 * sin(t * 1.8) + e * 0.26);
    sparks(g, t, 28, ["#fff6bd", "#ffd644", "#ffae36"], 16, 336);
  });
  plane("mid", (g) => {
    g.translate(hoverX(s, 1.0), 2.4 * sin(t * 1.5) + hoverY(s, 0.8));
    draw(g, im.mid);
    for (let i = 0; i < 8; i++) {
      const a = t * (1.2 + e * 1.8) + (i * TAU) / 8;
      orb(g, 125 + cos(a) * (54 + 14 * e), 188 + sin(a) * 36 - 14 * e, 3.2, "#ffe466", 0.72);
    }
  });
  plane("near", (g) => {
    draw(g, im.near);
    burstRadial(g, s, "#ffd94a", 16, 98, 1.6, (ctx, px, py, _p, env, i) => {
      light(ctx, px, py - 18 * env, 2.2 + 2.6 * env, i % 2 ? "#fff6be" : "#ffca36", env * 0.95);
    });
  });
}

// 047 睡眠少女 — serene dream clocks & drifting lilac night stars
function paintSleepingGirl(im, s, plane) {
  const { t } = s;
  const e = burstEnv(s, 1.8);
  plane("far", (g) => {
    draw(g, im.far);
    sparks(g, t, 24, ["#fff2ba", "#ccb2ff", "#9cd2ff"], 10, 210);
    ring(g, 166, 62, 24 + 6 * e, 24 + 6 * e, "#ffe084", 1.1, 0.45 + e * 0.4);
    const ha = t * (0.5 + e * 4);
    seg(g, 166, 62, 166 + cos(ha) * 14, 62 + sin(ha) * 14, "#ffe896", 1.4, 0.75);
  });
  plane("mid", (g) => {
    g.translate(hoverX(s, 0.8), 2.6 * sin(t * 1.1) + hoverY(s, 0.6));
    draw(g, im.mid);
  });
  plane("near", (g) => {
    draw(g, im.near);
    burstRings(g, s, "#caa2ff", 74, 52, 1.7);
  });
}

// 048 香气少女 — swirling mint scent ribbons & drifting crimson rose petals
function paintAromaGirl(im, s, plane) {
  const { t } = s;
  const e = burstEnv(s, 1.7);
  plane("far", (g) => {
    draw(g, im.far);
    glow(g, 125, 168, 84, "#72ffdb", 0.18 + 0.08 * sin(t * 1.6) + e * 0.22);
  });
  plane("mid", (g) => {
    g.translate(hoverX(s, 1.0), 2.8 * sin(t * 1.5) + hoverY(s, 0.8));
    draw(g, im.mid);
    arcSweep(g, 125, 175, 76, 46, t * 0.9, "#78ffe0", 0.42 + e * 0.4, 2.0, 1.3);
  });
  plane("near", (g) => {
    draw(g, im.near);
    for (let i = 0; i < 8; i++) {
      const u = fract(t * 0.22 + i * 0.14);
      leaf(g, 24 + rnd(i + 4) * 202 + 16 * sin(t * 1.6 + i), 320 - u * 280, 4.6, i % 2 ? "#ff4e70" : "#80ffe2", sin(PI * u) * 0.75, t + i);
    }
    burstRadial(g, s, "#ff6482", 14, 94, 1.55, (ctx, px, py, p, env, i) => {
      leaf(ctx, px, py - 12 * env, 5.4, i % 2 ? "#ff4c6e" : "#78ffe0", env * 0.92, p * 3 + i);
    });
  });
}

// 049 掌上人鱼 — sparkling palm pool caustics & musical pearl song bubbles
function paintMiniMermaid(im, s, plane) {
  const { t } = s;
  const e = burstEnv(s, 1.7);
  plane("far", (g) => {
    draw(g, im.far);
    ripple(g, 125, 184, fract(t * 0.34), 108);
    sparks(g, t, 18, ["#b8f8ff", "#e8c4ff"], 18, 330);
  });
  plane("mid", (g) => {
    g.translate(hoverX(s, 1.1), 2.8 * sin(t * 1.65) - 4 * e + hoverY(s, 0.8));
    draw(g, im.mid);
    light(g, 118, 172, 2.8 + 1.8 * sin(t * 2.8) + e * 3.5, "#d89eff", 0.78);
  });
  plane("near", (g) => {
    draw(g, im.near);
    for (let i = 0; i < 6; i++) {
      const u = fract(t * 0.28 + i * 0.17);
      note(g, 48 + rnd(i + 3) * 154, 286 - u * 230, 4.2, i % 2 ? "#e4a6ff" : "#8cf6ff", sin(PI * u) * 0.78, 0.2 * sin(t * 2 + i));
    }
    burstRings(g, s, "#8ef6ff", 78, 52, 1.55);
    burstRadial(g, s, "#d898ff", 10, 86, 1.45, (ctx, px, py, _p, env, i) => {
      note(ctx, px, py - 16 * env, 4.8, i % 2 ? "#ffe896" : "#8cf6ff", env * 0.95);
    });
  });
}

// 050 掌上恐龙 — prehistoric sunbeams & lively evolution hop
function paintMiniDino(im, s, plane) {
  const { t } = s;
  const e = burstEnv(s, 1.5);
  plane("far", (g) => {
    draw(g, im.far);
    rays(g, 180, 30, 6, 12, 240, 0.06 * sin(t * 0.7), "#e6ff96", 0.1 + e * 0.14, 0.08);
  });
  plane("mid", (g) => {
    const hop = -10 * sin(e * PI) + 2.4 * sin(t * 2.2);
    g.translate(hoverX(s, 1.1), hop + hoverY(s, 0.8));
    around(g, 122, 180, 0.025 * sin(t * 2.0) - 0.05 * e, 1 + 0.03 * e);
    draw(g, im.mid);
  });
  plane("near", (g) => {
    g.translate(2 * sin(t * 1.3), 1.4 * cos(t * 1.1));
    draw(g, im.near);
    burstRings(g, s, "#a4ff58", 74, 48, 1.4);
    burstRadial(g, s, "#d2ff6e", 10, 84, 1.35);
  });
}

// 052 珍珠蝗虫 — crimson meadow wind & pulsing lustrous abdomen pearl
function paintPearlLocusts(im, s, plane) {
  const { t } = s;
  const e = burstEnv(s, 1.55);
  plane("far", (g) => {
    draw(g, im.far);
    for (let i = 0; i < 5; i++) {
      const u = fract(t * 0.48 + i * 0.21);
      seg(g, -20 + u * 290, 44 + i * 36, 36 + u * 290, 34 + i * 36, "#fff2cc", 1.3, sin(PI * u) * 0.45);
    }
  });
  plane("mid", (g) => {
    g.translate(hoverX(s, 1.3), 2.8 * sin(t * 2.4) - 8 * e + hoverY(s, 0.9));
    around(g, 130, 180, 0.03 * sin(t * 2.0) - 0.05 * e, 1 + 0.025 * e);
    draw(g, im.mid);
    const pGlow = 0.5 + 0.5 * sin(t * 3.0);
    glow(g, 138, 186, 26 + 18 * e, "#fffbe6", 0.35 + 0.25 * pGlow + 0.35 * e);
    light(g, 138, 186, 3.6 + 2.4 * pGlow + e * 5, "#ffffff", 0.92);
  });
  plane("near", (g) => {
    around(g, 125, 340, 0.022 * sin(t * 1.7), 1);
    draw(g, im.near);
    burstRings(g, s, "#fff6cc", 74, 54, 1.45);
  });
}

// 053 国王白大甲虫 — twilight forest & expanding royal pheromone waves
function paintWhiteStag(im, s, plane) {
  const { t } = s;
  const e = burstEnv(s, 1.65);
  plane("far", (g) => {
    draw(g, im.far);
    sparks(g, t, 20, ["#9ef6ff", "#fff5c4"], 14, 240);
  });
  plane("mid", (g) => {
    g.translate(hoverX(s, 1.0), 2.2 * sin(t * 1.4) + hoverY(s, 0.7));
    around(g, 125, 178, 0.02 * sin(t * 1.3) + 0.04 * e, 1 + 0.02 * e);
    draw(g, im.mid);
    for (let i = 0; i < 3; i++) {
      const u = fract(t * (0.32 + e * 0.4) + i * 0.33);
      ring(g, 134, 152, 22 + u * 96, 16 + u * 72, "#92f6ff", 1.2, sin(PI * u) * (0.36 + e * 0.4), -0.45);
    }
  });
  plane("near", (g) => {
    draw(g, im.near);
    burstRadial(g, s, "#a4f8ff", 12, 88, 1.5, (ctx, px, py, _p, env) => {
      orb(ctx, px, py, 3.8, "#9ef6ff", env * 0.88);
    });
  });
}

// 054 千年凤蝶 — luminous blue-magenta butterfly wing breathing & scale shower
function paintMillenniumButterfly(im, s, plane) {
  const { t } = s;
  const e = burstEnv(s, 1.7);
  plane("far", (g) => {
    draw(g, im.far);
    rays(g, 125, 86, 10, 14, 210, t * 0.12, "#fff8d4", 0.11 + e * 0.14, 0.06);
  });
  plane("mid", (g) => {
    const flap = 1 - 0.09 * (0.5 + 0.5 * sin(t * 3.4 + e * 6));
    around(g, 125, 136, 0.03 * sin(t * 1.6), flap, 1 + 0.02 * sin(t * 3.4));
    g.translate(hoverX(s, 1.5), 4.2 * sin(t * 1.9) - 7 * e + hoverY(s, 1.1));
    draw(g, im.mid);
  });
  plane("near", (g) => {
    draw(g, im.near);
    for (let i = 0; i < 12; i++) {
      const u = fract(t * 0.28 + i * 0.091);
      glint(g, 34 + rnd(i + 2) * 182 + 12 * sin(t + i), 80 + u * 230, 1.6 + (i % 3) * 0.8, sin(PI * u) * 0.8, i % 2 ? "#e878ff" : "#6ec8ff", t + i);
    }
    burstRadial(g, s, "#df72ff", 16, 98, 1.55, (ctx, px, py, _p, env, i) => {
      diamond(ctx, px, py, 3.2 + (i % 3), i % 2 ? "#e868ff" : "#56d0ff", env * 0.92, i + t, true);
    });
  });
}

// 055 复仇商店 — crimson alley flash & dramatic club slam shockwave
function paintRevengeShop(im, s, plane) {
  const { t } = s;
  const e = burstEnv(s, 1.4);
  plane("far", (g) => {
    draw(g, im.far);
    glow(g, 125, 145, 92, "#ff3b30", 0.18 + 0.1 * sin(t * 3.2) + e * 0.35);
  });
  plane("mid", (g) => {
    const slam = 0.075 * sin(e * PI) + 0.02 * sin(t * 1.8);
    around(g, 125, 220, slam, 1 + 0.035 * e);
    g.translate(hoverX(s, 1.0) + (e > 0.2 ? 3 * sin(t * 48) : 0), hoverY(s, 0.7));
    draw(g, im.mid);
  });
  plane("near", (g) => {
    draw(g, im.near);
    if (e > 0.04) {
      seg(g, 30, 80, 220, 270, "#ff5848", 3.5 * e, e * 0.9);
      seg(g, 220, 80, 30, 270, "#ffe066", 2.5 * e, e * 0.85);
    }
    burstRings(g, s, "#ff5244", 86, 86, 1.35);
  });
}

// 056 回忆照相馆 — vintage tripod camera shutter flash & nostalgic portrait glow
function paintMemoryStudio(im, s, plane) {
  const { t } = s;
  const e = burstEnv(s, 1.55);
  plane("far", (g) => {
    draw(g, im.far);
    sparks(g, t, 14, ["#ffe8a6", "#88d8e6"], 20, 220);
  });
  plane("mid", (g) => {
    g.translate(hoverX(s, 0.9), 2.4 * sin(t * 1.4) + hoverY(s, 0.7));
    draw(g, im.mid);
    glow(g, 125, 144, 68 + 26 * e, "#ffe8a0", 0.22 + 0.1 * sin(t * 2.1) + e * 0.45);
  });
  plane("near", (g) => {
    draw(g, im.near);
    if (e > 0.03) {
      glow(g, 125, 294, 48 + 75 * e, "#ffffff", e * 0.82);
      light(g, 125, 294, 8 + 14 * e, "#fff6c2", e);
    }
    burstRings(g, s, "#ffe28a", 72, 72, 1.45);
  });
}

// 057 藏身处不动产 — glowing secret yellow vault door & golden skeleton key gleam
function paintHideoutRealtor(im, s, plane) {
  const { t } = s;
  const e = burstEnv(s, 1.6);
  plane("far", (g) => {
    draw(g, im.far);
    glow(g, 125, 134, 72 + 24 * e, "#ffd854", 0.24 + 0.1 * sin(t * 1.9) + e * 0.35);
  });
  plane("mid", (g) => {
    g.translate(hoverX(s, 1.0), 1.8 * sin(t * 1.55) + hoverY(s, 0.7));
    draw(g, im.mid);
    light(g, 66, 224, 3.2 + 2 * sin(t * 3.1) + e * 5.2, "#ffe266", 0.88);
  });
  plane("near", (g) => {
    draw(g, im.near);
    burstRings(g, s, "#ffd84d", 68, 68, 1.5);
    burstRadial(g, s, "#ffe884", 10, 82, 1.35);
  });
}

// 058 秘密录像带出租店 — glowing cobalt VHS playback scanlines & hush glint
function paintSecretsVideo(im, s, plane) {
  const { t } = s;
  const e = burstEnv(s, 1.55);
  plane("far", (g) => {
    draw(g, im.far);
    glow(g, 168, 250, 74, "#58b8ff", 0.22 + 0.1 * sin(t * 2.3) + e * 0.28);
  });
  plane("mid", (g) => {
    g.translate(hoverX(s, 1.0), 1.8 * sin(t * 1.5) + hoverY(s, 0.7));
    draw(g, im.mid);
    light(g, 166, 254, 3 + 1.8 * sin(t * 3.4) + e * 4, "#7cd0ff", 0.82);
  });
  plane("near", (g) => {
    draw(g, im.near);
    if (e > 0.02) {
      scanBar(g, 70 + (1 - e) * 220, 16, "#5cc0ff", e * 0.65);
    }
    burstRings(g, s, "#62c4ff", 72, 46, 1.45);
  });
}

// 059 速成外语学校 — electric chalk arrows & popping speech-bubble energy
function paintLanguageSchool(im, s, plane) {
  const { t } = s;
  const e = burstEnv(s, 1.55);
  const cols = ["#66f0ff", "#ffe054", "#cc78ff"];
  plane("far", (g) => {
    draw(g, im.far);
    glow(g, 92, 118, 72, "#78e8ff", 0.16 + 0.08 * sin(t * 2.2) + e * 0.22);
  });
  plane("mid", (g) => {
    g.translate(hoverX(s, 1.2), 2.2 * sin(t * 2.0) - 4 * e + hoverY(s, 0.8));
    draw(g, im.mid);
  });
  plane("near", (g) => {
    g.translate(0, 2.2 * sin(t * 2.2 + 1));
    draw(g, im.near);
    burstRadial(g, s, "#78f0ff", 12, 88, 1.4, (ctx, px, py, _p, env, i) => {
      ring(ctx, px, py, 6 + 6 * env, 4.5 + 4 * env, cols[i % 3], 1.5, env * 0.9);
    });
  });
}

// 060 失物速递 — highway speed streaks & energetic courier sprint bounce
function paintLongLostDelivery(im, s, plane) {
  const { t } = s;
  const e = burstEnv(s, 1.45);
  plane("far", (g) => {
    draw(g, im.far);
    for (let i = 0; i < 6; i++) {
      const u = fract(t * (0.85 + e * 1.1) + i * 0.17);
      seg(g, 125 + (i - 2.5) * 32, 160, 125 + (i - 2.5) * 76, 160 + u * 200, "#ffffff", 1.2, sin(PI * u) * 0.45);
    }
  });
  plane("mid", (g) => {
    const stride = Math.abs(sin(t * 6.2)) * -5.2 - 6 * e;
    g.translate(hoverX(s, 1.3), stride + hoverY(s, 0.7));
    draw(g, im.mid);
    light(g, 125, 184, 2.6 + 1.8 * sin(t * 3.6) + e * 4.5, "#ffe04a", 0.82);
  });
  plane("near", (g) => {
    draw(g, im.near);
    burstRings(g, s, "#ffd84d", 78, 56, 1.35);
    burstRadial(g, s, "#7ceaff", 10, 92, 1.3);
  });
}

// 061 投币式体检 — continuous emerald body-scanner laser sweep
function paintVendingCheckup(im, s, plane) {
  const { t } = s;
  const e = burstEnv(s, 1.5);
  plane("far", (g) => {
    draw(g, im.far);
    glow(g, 125, 185, 86, "#4eff96", 0.18 + 0.08 * sin(t * 2.4) + e * 0.25);
  });
  plane("mid", (g) => {
    g.translate(hoverX(s, 0.8), hoverY(s, 0.6));
    draw(g, im.mid);
    const scanY = 66 + (0.5 + 0.5 * sin(t * (2.4 + e * 4.2))) * 230;
    scanBar(g, scanY, 16, "#5effa6", 0.52 + e * 0.35);
  });
  plane("near", (g) => {
    draw(g, im.near);
    burstRings(g, s, "#5effa6", 74, 74, 1.4);
  });
}

// 062 国王俱乐部 — rotating royal crown rays & golden star confetti
function paintClubYouRule(im, s, plane) {
  const { t } = s;
  const e = burstEnv(s, 1.7);
  plane("far", (g) => {
    draw(g, im.far);
    rays(g, 125, 122, 12, 16, 220, t * 0.18, "#ffe46e", 0.14 + e * 0.16, 0.06);
  });
  plane("mid", (g) => {
    g.translate(hoverX(s, 0.9), 1.4 * sin(t * 1.4) + hoverY(s, 0.6));
    draw(g, im.mid);
    light(g, 125, 136, 4 + 2.4 * sin(t * 2.8) + e * 5.2, "#fff2a6", 0.88);
  });
  plane("near", (g) => {
    draw(g, im.near);
    sparks(g, t, 18, ["#ffe678", "#ff6878", "#ffffff"], 120, 344);
    burstRadial(g, s, "#ffd84d", 14, 94, 1.55, (ctx, px, py, _p, env, i) => {
      light(ctx, px, py - 16 * env, 2.5 + 2.8 * env, i % 2 ? "#ffe878" : "#ff6274", env * 0.95);
    });
  });
}

// 063 虚拟餐厅 — cyan holographic table shimmer & floating cyber feast scan
function paintVirtualRestaurant(im, s, plane) {
  const { t } = s;
  const e = burstEnv(s, 1.55);
  plane("far", (g) => {
    draw(g, im.far);
    glow(g, 125, 152, 86, "#46f0ff", 0.22 + 0.1 * sin(t * 2.6) + e * 0.25);
  });
  plane("mid", (g) => {
    g.translate(hoverX(s, 1.0), 3.0 * sin(t * 1.9) - 5 * e + hoverY(s, 0.8));
    draw(g, im.mid);
    scanBar(g, 82 + fract(t * 0.5) * 186, 12, "#58f4ff", 0.36 + e * 0.38);
  });
  plane("near", (g) => {
    draw(g, im.near);
    burstRings(g, s, "#52f2ff", 80, 48, 1.45);
    burstRadial(g, s, "#ff789c", 12, 86, 1.35, (ctx, px, py, _p, env, i) => {
      diamond(ctx, px, py, 2.6 + (i % 3), i % 2 ? "#58f4ff" : "#ff82a8", env * 0.9, 0, true);
    });
  });
}

export const companionsShops = {
  "046": paintGoldDustGirl,
  "047": paintSleepingGirl,
  "048": paintAromaGirl,
  "049": paintMiniMermaid,
  "050": paintMiniDino,
  "052": paintPearlLocusts,
  "053": paintWhiteStag,
  "054": paintMillenniumButterfly,
  "055": paintRevengeShop,
  "056": paintMemoryStudio,
  "057": paintHideoutRealtor,
  "058": paintSecretsVideo,
  "059": paintLanguageSchool,
  "060": paintLongLostDelivery,
  "061": paintVendingCheckup,
  "062": paintClubYouRule,
  "063": paintVirtualRestaurant,
};
