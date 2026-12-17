import {
  abs,
  ageOf,
  arcSweep,
  around,
  burstEnv,
  burstRadial,
  burstRings,
  clamp,
  coin,
  cos,
  diamond,
  draw,
  droplet,
  fract,
  glint,
  glow,
  heart,
  hoverX,
  hoverY,
  leaf,
  light,
  orb,
  PI,
  pulse,
  rays,
  ring,
  ripple,
  rnd,
  scanBar,
  seg,
  sin,
  slip,
  sparks,
  steamPuff,
  tapPoint,
  TAU,
} from "./motion-kit.js";

// 003 涌水之壶 — cascading eternal spring stream & splash droplets
function paintPitcher(im, s, plane) {
  const { t, burst: b } = s;
  const e = burstEnv(s, 1.5);
  plane("far", (g) => {
    draw(g, im.far);
    glow(g, 125, 316, 72, "#4fe3ff", 0.24 + 0.1 * sin(t * 2.2) + e * 0.22);
    sparks(g, t, 14, ["#fff7bf", "#a6f3ff"], 18, 120);
  });
  plane("mid", (g) => {
    around(g, 118, 118, 0.028 * sin(t * 1.7) + 0.055 * e, 1 + 0.014 * e);
    g.translate(hoverX(s, 1.2), 2.4 * sin(t * 1.9) + hoverY(s, 0.8));
    draw(g, im.mid);
    for (let i = 0; i < 8; i++) {
      const u = fract(t * (0.85 + e * 0.7) + i * 0.125);
      const wx = 158 + 18 * sin(u * PI) - u * 24;
      const wy = 92 + u * 218;
      droplet(g, wx, wy, 2.2 + 1.8 * sin(PI * u), "#d8fbff", 0.72 * sin(PI * u), 0.14);
    }
    light(g, 152, 82, 2.8 + 1.6 * sin(t * 3.1) + e * 2.5, "#9cf3ff", 0.8);
  });
  plane("near", (g) => {
    g.translate(0, -3.5 * e + 1.4 * sin(t * 2.1));
    draw(g, im.near);
    ripple(g, 125, 318, fract(t * 0.48), 84);
    if (b < 1.6) ripple(g, 125, 314, clamp(b / 1.4, 0, 1), 108);
    burstRadial(g, s, "#8ef2ff", 12, 86, 1.35, (ctx, px, py, _p, env, i) => {
      droplet(ctx, px, py - 18 * env, 2.6 + (i % 3), i % 2 ? "#e8fdff" : "#58dcff", env * 0.9);
    });
  });
}

// 004 美肌温泉 — rising golden spa mist & warm thermal ripples
function paintHotSprings(im, s, plane) {
  const { t } = s;
  const e = burstEnv(s, 1.7);
  plane("far", (g) => {
    draw(g, im.far);
    for (let i = 0; i < 7; i++) {
      const u = fract(t * 0.14 + i * 0.157);
      steamPuff(g, 35 + i * 32 + 10 * sin(t + i), 300 - u * 210, 34 + 14 * u, "#ffd6a0", sin(PI * u) * (0.18 + e * 0.14));
    }
  });
  plane("mid", (g) => {
    g.translate(hoverX(s, 0.9), 1.8 * sin(t * 1.4) + hoverY(s, 0.7));
    draw(g, im.mid);
    glow(g, 125, 226, 56, "#ffd24d", 0.2 + 0.1 * sin(t * 2.6) + e * 0.25);
    for (let i = 0; i < 6; i++) {
      const u = fract(t * 0.9 + i * 0.166);
      orb(g, 118 + 14 * sin(i * 2.1 + t), 156 + u * 116, 3.2, "#fff3b0", sin(PI * u) * 0.72);
    }
  });
  plane("near", (g) => {
    g.translate(0, 1.8 * sin(t * 1.2 + 1));
    draw(g, im.near);
    for (let i = 0; i < 6; i++) {
      const u = fract(t * (0.2 + e * 0.22) + i * 0.19);
      const sx = 28 + rnd(i + 4) * 194 + 12 * sin(t * 1.1 + i);
      steamPuff(g, sx, 336 - u * 145, 24 + 18 * u, "#fff2d6", sin(PI * u) * (0.22 + e * 0.25));
    }
    burstRings(g, s, "#ffe078", 74, 34, 1.6);
  });
}

// 006 产酒之泉 — moonlit cascading veil & suspended amber nectar droplet
function paintLiquorSpring(im, s, plane) {
  const { t } = s;
  const e = burstEnv(s, 1.65);
  plane("far", (g) => {
    draw(g, im.far);
    glow(g, 206, 46, 52, "#ffd185", 0.26 + 0.1 * sin(t * 1.5));
    sparks(g, t, 18, ["#fff2bf", "#8deeff"], 12, 165);
  });
  plane("mid", (g) => {
    g.translate(hoverX(s, 0.9), 2.1 * sin(t * 1.5) + hoverY(s, 0.7));
    draw(g, im.mid);
    const dropY = 142 + 12 * sin(t * 2.3) + 46 * e;
    glow(g, 125, dropY, 22 + 14 * e, "#ffbf47", 0.42 + 0.25 * e);
    droplet(g, 125, dropY, 4.6 + 1.5 * e, "#ffd460", 0.86);
    for (let i = 0; i < 6; i++) {
      const u = fract(t * 0.62 + i * 0.17);
      const side = i % 2 === 0 ? 52 + i * 5 : 198 - i * 5;
      seg(g, side, 128 + u * 130, side, 152 + u * 130, "#ccf7ff", 1.2, sin(PI * u) * 0.55);
    }
  });
  plane("near", (g) => {
    draw(g, im.near);
    ripple(g, 125, 314, fract(t * 0.36), 86);
    burstRings(g, s, "#ffd466", 78, 30, 1.55);
    burstRadial(g, s, "#ffcf58", 10, 74, 1.4, (ctx, px, py, _p, env, i) => {
      orb(ctx, px, py - 14 * env, 3.2 + (i % 3), i % 2 ? "#ffe896" : "#88f4ff", env * 0.85);
    });
  });
}

// 010 黄金旅游书 — floating coastal guidebook & glowing charted route
function paintGuidebook(im, s, plane) {
  const { t } = s;
  const e = burstEnv(s, 1.6);
  plane("far", (g) => {
    draw(g, im.far);
    sparks(g, t, 14, ["#fff4ba", "#9ff4ff"], 16, 170);
    glint(g, 188 + 4 * sin(t * 0.8), 72 + 2 * cos(t), 3.4, 0.65, "#fff8cc", t * 0.5);
  });
  plane("mid", (g) => {
    around(g, 128, 178, 0.025 * sin(t * 1.4) + 0.04 * e, 1 + 0.02 * e);
    g.translate(hoverX(s, 1.4), 3.6 * sin(t * 1.65) + hoverY(s, 1.0));
    draw(g, im.mid);
    arcSweep(g, 126, 176, 72, 46, t * 0.7, "#ffe47a", 0.34 + e * 0.45, 1.5, 0.9);
  });
  plane("near", (g) => {
    draw(g, im.near);
    if (e > 0.02) {
      const p = 1 - e;
      for (let i = 0; i < 6; i++) {
        const f = clamp((p * 1.4) - i * 0.12, 0, 1);
        if (f <= 0) continue;
        const rx = 42 + i * 32;
        const ry = 258 - i * 30 - 16 * sin(i * 1.1);
        light(g, rx, ry, 2.5 + 3 * sin(PI * f), "#ffe066", sin(PI * f));
      }
    }
    burstRings(g, s, "#ffd95e", 66, 48, 1.45);
  });
}

// 011 黄金天秤 — destiny scales tilting with pointer & gold lightning path
function paintGoldenScales(im, s, plane) {
  const { t } = s;
  const e = burstEnv(s, 1.65);
  plane("far", (g) => {
    draw(g, im.far);
    glow(g, 125, 290, 70, "#ffcf48", 0.24 + 0.14 * sin(t * 2.1) + e * 0.28);
    rays(g, 125, 145, 10, 20, 180, t * 0.14, "#ffe28a", 0.08 + e * 0.12, 0.06);
  });
  plane("mid", (g) => {
    const sway = 0.045 * sin(t * 1.35) + hoverX(s, 0.065) + 0.085 * sin(e * PI * 2);
    around(g, 125, 140, sway, 1 + 0.015 * e);
    draw(g, im.mid);
    light(g, 52, 166, 3.2 + 1.8 * sin(t * 2.8) + e * 3, "#ffe478", 0.8);
    light(g, 198, 166, 3.2 + 1.8 * cos(t * 2.8) + e * 3, "#ffe478", 0.8);
  });
  plane("near", (g) => {
    draw(g, im.near);
    burstRadial(g, s, "#ffe06e", 12, 84, 1.45);
    burstRings(g, s, "#ffd447", 72, 52, 1.5);
  });
}

// 013 幸运存折 — shimmering lucky coin fountain & floating four-leaf clovers
function paintLuckBankbook(im, s, plane) {
  const { t } = s;
  const e = burstEnv(s, 1.7);
  plane("far", (g) => {
    draw(g, im.far);
    rays(g, 125, 180, 12, 18, 190, t * 0.18, "#fff4b0", 0.1 + e * 0.12, 0.05);
  });
  plane("mid", (g) => {
    g.translate(hoverX(s, 1.2), 3.4 * sin(t * 1.8) - 6 * e + hoverY(s, 0.9));
    around(g, 125, 175, 0.022 * sin(t * 1.45), 1 + 0.025 * e);
    draw(g, im.mid);
    light(g, 125, 148, 3.5 + 2 * sin(t * 3.2) + e * 3.2, "#ff8fb4", 0.82);
  });
  plane("near", (g) => {
    draw(g, im.near);
    for (let i = 0; i < 6; i++) {
      const u = fract(t * 0.26 + i * 0.18);
      const cx = 32 + rnd(i + 11) * 186;
      const cy = 320 - u * 270;
      coin(g, cx, cy, 4.2, t * 4.2 + i, sin(PI * u) * 0.72);
    }
    burstRadial(g, s, "#5ef29e", 14, 92, 1.5, (ctx, px, py, p, env, i) => {
      if (i % 2 === 0) coin(ctx, px, py - 20 * env, 5.2, p * 12 + i, env * 0.95);
      else leaf(ctx, px, py, 5.5, "#5ef29e", env * 0.9, p * 4 + i);
    });
  });
}

// 014 断缘之剪 — dramatic golden shear flash & fluttering cut pink ribbon
function paintScissors(im, s, plane) {
  const { t } = s;
  const e = burstEnv(s, 1.4);
  plane("far", (g) => {
    draw(g, im.far);
    glow(g, 125, 175, 92, "#4694ff", 0.14 + 0.07 * sin(t * 1.7) + e * 0.22);
  });
  plane("mid", (g) => {
    const snap = -0.075 * e + 0.024 * sin(t * 1.8);
    around(g, 124, 178, snap, 1 + 0.02 * e);
    g.translate(hoverX(s, 1.3), hoverY(s, 1.0));
    draw(g, im.mid);
    if (e > 0.04) {
      seg(g, 48, 286, 206, 86, "#ffffff", 2.8 * e + 0.7, e * 0.95);
      seg(g, 44, 290, 202, 90, "#ff8ec4", 5.5 * e, e * 0.45);
    }
    light(g, 136, 152, 2.5 + 1.4 * sin(t * 2.9), "#ffe28a", 0.75);
  });
  plane("near", (g) => {
    g.translate(0, 2.5 * sin(t * 1.5));
    draw(g, im.near);
    burstRadial(g, s, "#ff92c8", 10, 86, 1.3, (ctx, px, py, p, env, i) => {
      slip(ctx, px, py, 8, 2.8, p * 5 + i, "#ff8ec4", "#ffd9ec", env * 0.9);
    });
  });
}

// 018 小恶魔的媚眼 — playful winking imp, neon hearts & drifting rose petals
function paintImpWink(im, s, plane) {
  const { t } = s;
  const e = burstEnv(s, 1.6);
  plane("far", (g) => {
    draw(g, im.far);
    glow(g, 125, 165, 86, "#d95cff", 0.22 + 0.1 * sin(t * 2.2) + e * 0.24);
    sparks(g, t, 16, ["#ff85d0", "#82ffe4", "#fff4b8"], 24, 240);
  });
  plane("mid", (g) => {
    g.translate(hoverX(s, 1.4), 3.4 * sin(t * 2.0) - 5 * e + hoverY(s, 1.0));
    around(g, 125, 165, 0.03 * sin(t * 1.6) + 0.05 * e, 1 + 0.025 * e);
    draw(g, im.mid);
    light(g, 146, 118, 2.8 + 2.2 * sin(t * 3.4) + e * 5.2, "#ff78dc", 0.88);
  });
  plane("near", (g) => {
    draw(g, im.near);
    for (let i = 0; i < 7; i++) {
      const u = fract(t * 0.24 + i * 0.16);
      heart(g, 28 + rnd(i + 9) * 194 + 8 * sin(t * 2 + i), 320 - u * 260, 4.2 + (i % 3), i % 2 ? "#ff68be" : "#ff9ce0", sin(PI * u) * 0.72, 0.2 * sin(t + i));
    }
    burstRadial(g, s, "#ff6ec4", 12, 92, 1.45, (ctx, px, py, p, env, i) => {
      heart(ctx, px, py, 5 + (i % 3) * 1.4, i % 2 ? "#ff62b8" : "#80ffdf", env * 0.92, p * 2 - 0.5);
    });
  });
}

// 019 游魂枕 — serene drifting cyan astral spirit & nocturnal starlight rings
function paintPoltergeistPillow(im, s, plane) {
  const { t } = s;
  const e = burstEnv(s, 1.8);
  plane("far", (g) => {
    draw(g, im.far);
    sparks(g, t, 24, ["#a6f4ff", "#ffe99e", "#88b4ff"], 10, 260);
    ring(g, 125, 120, 62 + 12 * sin(t * 1.3), 42 + 8 * sin(t * 1.3), "#74ecff", 0.9, 0.32 + e * 0.3);
  });
  plane("mid", (g) => {
    g.translate(hoverX(s, 1.0), 4.2 * sin(t * 1.35) - 7 * e + hoverY(s, 1.0));
    draw(g, im.mid);
    glow(g, 125, 118, 66 + 18 * e, "#66ecff", 0.22 + 0.1 * sin(t * 1.9) + e * 0.28);
  });
  plane("near", (g) => {
    draw(g, im.near);
    for (let i = 0; i < 8; i++) {
      const u = fract(t * 0.2 + i * 0.14);
      orb(g, 40 + rnd(i + 21) * 170 + 10 * sin(t + i), 290 - u * 230, 3.8 + (i % 3), "#8ff4ff", sin(PI * u) * 0.68);
    }
    burstRings(g, s, "#7ef4ff", 76, 56, 1.7);
  });
}

// 020 心度计 — mood clock sweep & dual sunny/crystal emotion pulse
function paintMoodClock(im, s, plane) {
  const { t } = s;
  const e = burstEnv(s, 1.6);
  plane("far", (g) => {
    draw(g, im.far);
    glow(g, 125, 160, 82, sin(t * 1.2) > 0 ? "#ff70b8" : "#5ee4ff", 0.2 + e * 0.2);
  });
  plane("mid", (g) => {
    around(g, 134, 134, 0.032 * sin(t * 1.9) + 0.14 * sin(e * PI), 1 + 0.02 * e);
    g.translate(hoverX(s, 1.1), 2.4 * sin(t * 1.6) + hoverY(s, 0.9));
    draw(g, im.mid);
    const handAngle = -PI / 2 + 0.7 * sin(t * 1.5) * (1 - e);
    seg(g, 134, 134, 134 + cos(handAngle) * 28, 134 + sin(handAngle) * 28, "#ffe46e", 2.2, 0.78);
    arcSweep(g, 134, 134, 46, 46, t * 1.2 + e * TAU, "#ff82c4", 0.45 + e * 0.4, 1.8, 1.1);
  });
  plane("near", (g) => {
    draw(g, im.near);
    burstRings(g, s, "#ff78be", 68, 68, 1.5);
    burstRadial(g, s, "#ffe066", 12, 82, 1.35, (ctx, px, py, _p, env, i) => {
      diamond(ctx, px, py, 2.4 + (i % 3), i % 2 ? "#ff70b8" : "#66ebff", env * 0.88, i, true);
    });
  });
}

// 021 骷髅眼镜 — fluoroscope emerald x-ray scanline sweep
function paintXRayGoggles(im, s, plane) {
  const { t } = s;
  const e = burstEnv(s, 1.5);
  plane("far", (g) => {
    draw(g, im.far);
    glow(g, 125, 168, 86, "#4dff96", 0.2 + 0.1 * sin(t * 3.1) + e * 0.25);
  });
  plane("mid", (g) => {
    g.translate(hoverX(s, 1.5), 1.8 * sin(t * 1.7) + hoverY(s, 1.0));
    draw(g, im.mid);
    const sy = 96 + fract(t * 0.42) * 168;
    scanBar(g, sy, 14, "#5effa0", 0.4 + e * 0.35);
    ring(g, 102, 178, 32, 32, "#9effc6", 1.1, 0.4 + e * 0.45);
    ring(g, 152, 178, 32, 32, "#9effc6", 1.1, 0.4 + e * 0.45);
  });
  plane("near", (g) => {
    draw(g, im.near);
    if (e > 0.02) {
      scanBar(g, 50 + (1 - e) * 260, 22, "#7dffb0", e * 0.72);
    }
    burstRings(g, s, "#64ffaa", 76, 76, 1.4);
  });
}

// 022 脱拉A梦 — Toraemon pocket gems & golden coin spill
function paintToraemon(im, s, plane) {
  const { t } = s;
  const e = burstEnv(s, 1.6);
  const gemColors = ["#ff5470", "#46d8ff", "#ffd94a", "#66ff9e", "#c973ff"];
  plane("far", (g) => {
    draw(g, im.far);
    rays(g, 125, 140, 8, 12, 175, t * 0.08, "#e6ff9e", 0.09, 0.07);
  });
  plane("mid", (g) => {
    g.translate(hoverX(s, 1.2), 3.0 * sin(t * 2.1) - 6 * e + hoverY(s, 0.8));
    around(g, 125, 200, 0.024 * sin(t * 1.5), 1 + 0.03 * e);
    draw(g, im.mid);
    light(g, 125, 224, 3.2 + 2 * sin(t * 3.4) + e * 4.5, "#ffe46e", 0.85);
  });
  plane("near", (g) => {
    draw(g, im.near);
    burstRadial(g, s, "#ffd94a", 14, 96, 1.45, (ctx, px, py, p, env, i) => {
      if (i % 3 === 0) coin(ctx, px, py - 22 * env, 4.8, p * 10 + i, env * 0.95);
      else diamond(ctx, px, py - 14 * env, 3.8 + (i % 3), gemColors[i % gemColors.length], env * 0.92, p * 3 + i, true);
    });
  });
}

// 023 即兴书 — swirling story magic & flying illustrated tales
function paintThousandTales(im, s, plane) {
  const { t } = s;
  const e = burstEnv(s, 1.7);
  plane("far", (g) => {
    draw(g, im.far);
    sparks(g, t, 22, ["#fff5be", "#7ceeff", "#ff9ac4"], 14, 280);
    arcSweep(g, 125, 175, 92, 118, t * 0.5, "#9cf0ff", 0.25 + e * 0.3, 1.5, 1.2);
  });
  plane("mid", (g) => {
    g.translate(hoverX(s, 1.2), 3.4 * sin(t * 1.55) - 5 * e + hoverY(s, 0.9));
    draw(g, im.mid);
    for (let i = 0; i < 5; i++) {
      const u = fract(t * 0.24 + i * 0.2);
      slip(g, 42 + i * 42 + 12 * sin(t * 1.8 + i), 280 - u * 230, 10, 7, sin(t * 2 + i) * 0.7, "#fff9e4", "#66c2ff", sin(PI * u) * 0.72);
    }
  });
  plane("near", (g) => {
    draw(g, im.near);
    burstRadial(g, s, "#8eeaff", 12, 92, 1.5, (ctx, px, py, p, env, i) => {
      slip(ctx, px, py - 16 * env, 11, 7.5, p * 4 + i, "#fff9e4", i % 2 ? "#ff6884" : "#52c8ff", env * 0.9);
    });
  });
}

// 024 如果电视 — branching alternate-future projection beams & CRT shimmer
function paintHypotheticalTV(im, s, plane) {
  const { t } = s;
  const e = burstEnv(s, 1.5);
  const channels = ["#4eeeff", "#ff72cc", "#ffd94a"];
  plane("far", (g) => {
    draw(g, im.far);
    const ch = channels[Math.floor(t * (1.2 + e * 4)) % 3];
    glow(g, 152, 162, 92, ch, 0.2 + e * 0.24);
  });
  plane("mid", (g) => {
    g.translate(hoverX(s, 1.0), 1.6 * sin(t * 1.8) + hoverY(s, 0.8));
    draw(g, im.mid);
    for (let i = 0; i < 3; i++) {
      const y = 78 + i * 68 + 10 * sin(t * 2.5 + i);
      scanBar(g, y, 6, channels[i], 0.28 + e * 0.35);
    }
  });
  plane("near", (g) => {
    draw(g, im.near);
    burstRings(g, s, "#52f2ff", 78, 52, 1.4);
    burstRadial(g, s, "#ff78d4", 10, 84, 1.35, (ctx, px, py, _p, env, i) => {
      diamond(ctx, px, py, 2.8 + (i % 3), channels[i % 3], env * 0.9, 0, true);
    });
  });
}

export const springsTools = {
  "003": paintPitcher,
  "004": paintHotSprings,
  "006": paintLiquorSpring,
  "010": paintGuidebook,
  "011": paintGoldenScales,
  "013": paintLuckBankbook,
  "014": paintScissors,
  "018": paintImpWink,
  "019": paintPoltergeistPillow,
  "020": paintMoodClock,
  "021": paintXRayGoggles,
  "022": paintToraemon,
  "023": paintThousandTales,
  "024": paintHypotheticalTV,
};
