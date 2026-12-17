import {
  arcSweep,
  around,
  bolt,
  burstEnv,
  burstRadial,
  burstRings,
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
  light,
  orb,
  PI,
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
  TAU,
} from "./motion-kit.js";

// 064 魔女的媚药 — swirling pink heart mist & glowing love chalice
function paintLovePotion(im, s, plane) {
  const { t } = s;
  const e = burstEnv(s, 1.65);
  plane("far", (g) => {
    draw(g, im.far);
    glow(g, 125, 224, 88, "#ff62b0", 0.22 + 0.1 * sin(t * 2.1) + e * 0.25);
  });
  plane("mid", (g) => {
    g.translate(hoverX(s, 1.0), 2.2 * sin(t * 1.55) + hoverY(s, 0.7));
    draw(g, im.mid);
    for (let i = 0; i < 6; i++) {
      const u = fract(t * 0.75 + i * 0.166);
      droplet(g, 108 + 8 * sin(u * PI), 182 + u * 86, 3.2, "#ff78be", sin(PI * u) * 0.85);
    }
  });
  plane("near", (g) => {
    draw(g, im.near);
    for (let i = 0; i < 8; i++) {
      const u = fract(t * 0.26 + i * 0.14);
      heart(g, 34 + rnd(i + 5) * 182 + 10 * sin(t * 2 + i), 322 - u * 250, 4.4 + (i % 3), "#ff68b8", sin(PI * u) * 0.78, 0.2 * sin(t + i));
    }
    burstRadial(g, s, "#ff68b8", 14, 92, 1.5, (ctx, px, py, _p, env, i) => {
      heart(ctx, px, py - 14 * env, 5.5 + (i % 3), i % 2 ? "#ff68b8" : "#ffb8e0", env * 0.94);
    });
  });
}

// 066 魔女的瘦身药 — spilling crimson capsules & tipping golden weight scale
function paintDietPills(im, s, plane) {
  const { t } = s;
  const e = burstEnv(s, 1.6);
  plane("far", (g) => {
    draw(g, im.far);
    sparks(g, t, 14, ["#e69eff", "#ff7288"], 18, 250);
  });
  plane("mid", (g) => {
    g.translate(hoverX(s, 1.0), 2.0 * sin(t * 1.6) + hoverY(s, 0.7));
    draw(g, im.mid);
    for (let i = 0; i < 6; i++) {
      const u = fract(t * (0.55 + e * 0.5) + i * 0.17);
      orb(g, 84 + i * 11, 142 + u * 138, 3.6, i % 2 ? "#ff5268" : "#ffffff", sin(PI * u) * 0.82);
    }
  });
  plane("near", (g) => {
    around(g, 125, 316, 0.036 * sin(t * 1.8) + 0.085 * sin(e * PI * 2), 1);
    draw(g, im.near);
    burstRadial(g, s, "#ff586e", 12, 86, 1.4, (ctx, px, py, _p, env, i) => {
      orb(ctx, px, py, 4.2, i % 2 ? "#ff4c64" : "#ffe49e", env * 0.9);
    });
  });
}

// 067 长老的增高药 — ascending height-boost arrows & glowing orange pills
function paintGrowthPills(im, s, plane) {
  const { t } = s;
  const e = burstEnv(s, 1.55);
  plane("far", (g) => {
    draw(g, im.far);
    for (let i = 0; i < 6; i++) {
      const u = fract(t * (0.45 + e * 0.6) + i * 0.18);
      const ax = 42 + i * 32;
      const ay = 278 - u * 210;
      seg(g, ax - 5, ay + 6, ax, ay, "#b8ff62", 1.8, sin(PI * u) * 0.75);
      seg(g, ax + 5, ay + 6, ax, ay, "#b8ff62", 1.8, sin(PI * u) * 0.75);
    }
  });
  plane("mid", (g) => {
    g.translate(hoverX(s, 1.0), 2.4 * sin(t * 1.7) - 5 * e + hoverY(s, 0.8));
    draw(g, im.mid);
    light(g, 92, 134, 3 + 2 * sin(t * 3.1) + e * 4.5, "#ffba42", 0.85);
  });
  plane("near", (g) => {
    draw(g, im.near);
    burstRadial(g, s, "#ffbe44", 12, 92, 1.4, (ctx, px, py, _p, env, i) => {
      orb(ctx, px, py - 24 * env, 4.4, i % 2 ? "#ffaa2e" : "#c4ff64", env * 0.92);
    });
  });
}

// 068 长老的精力增强药 — high-voltage electric starburst & violet power surge
function paintVirilityPills(im, s, plane) {
  const { t } = s;
  const e = burstEnv(s, 1.5);
  plane("far", (g) => {
    draw(g, im.far);
    rays(g, 125, 178, 14, 14, 210, t * (0.4 + e * 1.8), "#d278ff", 0.14 + e * 0.2, 0.05);
  });
  plane("mid", (g) => {
    g.translate(hoverX(s, 1.1), 2.6 * sin(t * 2.5) - 5 * e + hoverY(s, 0.8));
    draw(g, im.mid);
    glow(g, 125, 180, 42 + 24 * e, "#c866ff", 0.24 + e * 0.35);
  });
  plane("near", (g) => {
    draw(g, im.near);
    if (e > 0.03) {
      bolt(g, 18, 80, 88, 184, "#d078ff", e * 0.92, 17, 1.8);
      bolt(g, 232, 96, 162, 198, "#5ef2ff", e * 0.92, 37, 1.8);
    }
    burstRings(g, s, "#d278ff", 82, 82, 1.4);
  });
}

// 069 长老的生发药 — emerald elixir ripples & energetic sprouting bounce
function paintHairRestorer(im, s, plane) {
  const { t } = s;
  const e = burstEnv(s, 1.55);
  plane("far", (g) => {
    draw(g, im.far);
    ripple(g, 125, 224, fract(t * 0.38), 108);
  });
  plane("mid", (g) => {
    around(g, 118, 220, 0.02 * sin(t * 2.0), 1 + 0.03 * e, 1 + 0.045 * e);
    g.translate(hoverX(s, 1.0), 2.0 * sin(t * 2.1) + hoverY(s, 0.8));
    draw(g, im.mid);
    glow(g, 125, 190, 44 + 16 * e, "#52ff82", 0.22 + e * 0.28);
  });
  plane("near", (g) => {
    draw(g, im.near);
    burstRadial(g, s, "#5eff8a", 12, 88, 1.4, (ctx, px, py, _p, env, i) => {
      droplet(ctx, px, py - 18 * env, 3.6 + (i % 3), i % 2 ? "#5eff88" : "#ff9a36", env * 0.92);
    });
  });
}

// 070 疯狂博士的肌肉增强剂 — fizzing crimson beaker & throbbing power shadow
function paintSteroids(im, s, plane) {
  const { t } = s;
  const e = burstEnv(s, 1.5);
  plane("far", (g) => {
    draw(g, im.far);
    glow(g, 125, 290, 74, "#ff4868", 0.16 + 0.1 * sin(t * 3.0) + e * 0.3);
  });
  plane("mid", (g) => {
    around(g, 125, 148, 0.025 * sin(t * 2.4) + 0.05 * sin(e * PI * 3), 1 + 0.03 * e);
    g.translate(hoverX(s, 1.1), 2.2 * sin(t * 2.3) + hoverY(s, 0.8));
    draw(g, im.mid);
    for (let i = 0; i < 6; i++) {
      const u = fract(t * (0.7 + e) + i * 0.18);
      orb(g, 166 + 16 * sin(i * 2.3 + t), 154 - u * 78, 3.2 + (i % 3), "#ff6284", sin(PI * u) * 0.85);
    }
  });
  plane("near", (g) => {
    draw(g, im.near);
    burstRings(g, s, "#ff5474", 78, 78, 1.4);
    burstRadial(g, s, "#ff7092", 12, 88, 1.35);
  });
}

// 071 疯狂博士的费洛蒙剂 — hypnotic rose-pink vapor stream & fluttering hearts
function paintPheromones(im, s, plane) {
  const { t } = s;
  const e = burstEnv(s, 1.7);
  plane("far", (g) => {
    draw(g, im.far);
    for (let i = 0; i < 6; i++) {
      const u = fract(t * 0.2 + i * 0.17);
      steamPuff(g, 40 + u * 180, 160 - u * 120 + 14 * sin(t * 1.8 + i), 28 + 12 * u, "#ff82d0", sin(PI * u) * (0.22 + e * 0.18));
    }
  });
  plane("mid", (g) => {
    g.translate(hoverX(s, 1.1), 2.4 * sin(t * 1.8) - 4 * e + hoverY(s, 0.8));
    draw(g, im.mid);
    light(g, 184, 240, 3.2 + 2 * sin(t * 3.2) + e * 4.2, "#ff78d4", 0.84);
  });
  plane("near", (g) => {
    draw(g, im.near);
    for (let i = 0; i < 8; i++) {
      const u = fract(t * 0.3 + i * 0.13);
      heart(g, 24 + rnd(i + 8) * 202, 330 - u * 280, 4.4 + (i % 3), "#ff6ec8", sin(PI * u) * 0.78, 0.25 * sin(t * 2 + i));
    }
    burstRadial(g, s, "#ff6ec4", 14, 96, 1.55, (ctx, px, py, _p, env, i) => {
      heart(ctx, px, py - 12 * env, 5.5 + (i % 3), i % 2 ? "#ff68c4" : "#ffd2f0", env * 0.94);
    });
  });
}

// 072 疯狂博士的整形机器 — overhead surgical beam & green face-mapping scan
function paintPlasticSurgery(im, s, plane) {
  const { t } = s;
  const e = burstEnv(s, 1.55);
  plane("far", (g) => {
    draw(g, im.far);
    glow(g, 140, 34, 72, "#9cffc4", 0.28 + 0.1 * sin(t * 2.0) + e * 0.24);
  });
  plane("mid", (g) => {
    g.translate(hoverX(s, 1.0), 1.8 * sin(t * 1.5) + hoverY(s, 0.7));
    draw(g, im.mid);
    scanBar(g, 114 + (0.5 + 0.5 * sin(t * 2.8)) * 124, 12, "#58ff9c", 0.44 + e * 0.38);
  });
  plane("near", (g) => {
    draw(g, im.near);
    light(g, 76, 316, 2.2 + 1.5 * sin(t * 4.5), "#ffd84d", 0.78);
    light(g, 168, 316, 2.2 + 1.5 * cos(t * 4.5), "#58ff9c", 0.78);
    burstRings(g, s, "#5effa0", 74, 62, 1.45);
  });
}

// 073 黑暗翡翠 — spectral cyan flames, hovering black magatama & curse ward
function paintNightJade(im, s, plane) {
  const { t } = s;
  const e = burstEnv(s, 1.65);
  plane("far", (g) => {
    draw(g, im.far);
    glow(g, 125, 134, 88 + 22 * e, "#3ec8ff", 0.28 + 0.12 * sin(t * 2.4) + e * 0.28);
    sparks(g, t, 20, ["#66dcff", "#d4f8ff"], 18, 240);
  });
  plane("mid", (g) => {
    g.translate(hoverX(s, 1.2), 3.6 * sin(t * 1.6) - 5 * e + hoverY(s, 0.9));
    draw(g, im.mid);
    arcSweep(g, 125, 126, 46, 46, t * 1.4 + e * 3, "#66dcff", 0.45 + e * 0.45, 1.6, 1.1);
    light(g, 118, 116, 2.8 + 1.8 * sin(t * 3.1) + e * 4, "#9ef2ff", 0.85);
  });
  plane("near", (g) => {
    draw(g, im.near);
    burstRings(g, s, "#52d4ff", 82, 82, 1.55);
  });
}

// 074 贤者的海蓝宝石 — luminous aquamarine cabochon & warm wisdom aura
function paintSageAquamarine(im, s, plane) {
  const { t } = s;
  const e = burstEnv(s, 1.7);
  plane("far", (g) => {
    draw(g, im.far);
    rays(g, 125, 118, 10, 14, 210, t * 0.14, "#ffe89e", 0.11 + e * 0.14, 0.06);
  });
  plane("mid", (g) => {
    g.translate(hoverX(s, 1.3), 4.0 * sin(t * 1.55) - 6 * e + hoverY(s, 1.0));
    around(g, 125, 122, 0.025 * sin(t * 1.25), 1 + 0.03 * e);
    draw(g, im.mid);
    glow(g, 125, 122, 62 + 18 * e, "#66e8ff", 0.28 + 0.12 * sin(t * 2.2) + e * 0.3);
    light(g, 112, 92, 3.6 + 2.2 * sin(t * 2.9) + e * 4, "#e6fbff", 0.9);
  });
  plane("near", (g) => {
    draw(g, im.near);
    burstRings(g, s, "#72eeff", 82, 58, 1.6);
    burstRadial(g, s, "#9cf6ff", 12, 88, 1.5, (ctx, px, py, _p, env) => {
      orb(ctx, px, py - 14 * env, 4.2, "#8cf2ff", env * 0.9);
    });
  });
}

// 075 奇运亚历山大变色石 — rotating fortune vortex & crimson-emerald color shift
function paintWildAlexandrite(im, s, plane) {
  const { t } = s;
  const e = burstEnv(s, 1.65);
  const shiftCol = sin(t * 1.6 + e * 5) > 0 ? "#ff4d6a" : "#42ffa8";
  plane("far", (g) => {
    draw(g, im.far);
    rays(g, 125, 172, 12, 14, 215, t * (0.28 + e * 1.2), shiftCol, 0.13 + e * 0.18, 0.06);
  });
  plane("mid", (g) => {
    around(g, 125, 168, 0.04 * sin(t * 1.7) + 0.08 * e, 1 + 0.035 * e);
    g.translate(hoverX(s, 1.5), 3.6 * sin(t * 1.8) + hoverY(s, 1.1));
    draw(g, im.mid);
    glow(g, 125, 168, 56 + 18 * e, shiftCol, 0.25 + e * 0.35);
    light(g, 112, 134, 3.4 + 2.4 * sin(t * 3.6) + e * 5, "#ffffff", 0.92);
  });
  plane("near", (g) => {
    around(g, 125, 178, 0.025 * sin(t * 1.3) + 0.05 * e, 1 + 0.03 * e);
    draw(g, im.near);
    burstRadial(g, s, shiftCol, 12, 94, 1.5, (ctx, px, py, p, env, i) => {
      if (i % 2 === 0) slip(ctx, px, py, 10, 14, p * 4 + i, "#fff7e6", "#ff4d6a", env * 0.92);
      else diamond(ctx, px, py, 4.2, "#4effb0", env * 0.92, p * 3 + i, true);
    });
  });
}

// 076 流浪的红宝石 — mountain roads compass glint & faceted violet-ruby hover
function paintRoamingRuby(im, s, plane) {
  const { t } = s;
  const e = burstEnv(s, 1.6);
  plane("far", (g) => {
    draw(g, im.far);
    sparks(g, t, 16, ["#ffc4f2", "#a6f6ff"], 20, 200);
  });
  plane("mid", (g) => {
    g.translate(hoverX(s, 1.5), 4.2 * sin(t * 1.65) - 6 * e + hoverY(s, 1.1));
    around(g, 125, 176, 0.032 * sin(t * 1.4) + 0.06 * e, 1 + 0.03 * e);
    draw(g, im.mid);
    light(g, 112, 142, 3.4 + 2.2 * sin(t * 3.1) + e * 4.5, "#ff9ee8", 0.9);
    light(g, 146, 204, 2.6 + 1.8 * cos(t * 2.7), "#e8b4ff", 0.82);
  });
  plane("near", (g) => {
    draw(g, im.near);
    burstRings(g, s, "#df78ff", 78, 56, 1.5);
    burstRadial(g, s, "#ff96e0", 10, 86, 1.4);
  });
}

// 078 孤独的蓝宝石 — distant taper candle flicker & poignant sapphire tear ripple
function paintLonelySapphire(im, s, plane) {
  const { t } = s;
  const e = burstEnv(s, 1.75);
  plane("far", (g) => {
    draw(g, im.far);
    glow(g, 125, 76, 36 + 8 * sin(t * 4.4), "#ffd670", 0.28 + 0.1 * sin(t * 4.4));
  });
  plane("mid", (g) => {
    g.translate(hoverX(s, 1.0), 2.4 * sin(t * 1.35) + hoverY(s, 0.8));
    draw(g, im.mid);
    glow(g, 125, 198, 52 + 18 * e, "#3e96ff", 0.26 + 0.12 * sin(t * 2.0) + e * 0.32);
    light(g, 122, 178, 3.4 + 2.2 * sin(t * 2.6) + e * 4.5, "#9ee8ff", 0.9);
  });
  plane("near", (g) => {
    draw(g, im.near);
    for (let i = 0; i < 6; i++) {
      const u = fract(t * 0.24 + i * 0.18);
      droplet(g, 36 + rnd(i + 11) * 178, 86 + u * 234, 3.2, "#78c8ff", sin(PI * u) * 0.65);
    }
    burstRings(g, s, "#5cb4ff", 76, 44, 1.65);
  });
}

// 079 彩虹钻石 — dazzling full-spectrum seven-color prism supernova
function paintRainbowDiamond(im, s, plane) {
  const { t } = s;
  const e = burstEnv(s, 1.7);
  const spectrum = ["#ff4d6a", "#ffae36", "#ffe84d", "#4eff96", "#46d8ff", "#a86eff", "#ff6ee8"];
  plane("far", (g) => {
    draw(g, im.far);
    for (let i = 0; i < 7; i++) {
      rays(g, 125, 168, 2, 18, 220, t * (0.22 + e * 0.9) + (i * PI) / 7, spectrum[i], 0.12 + e * 0.14, 0.055);
    }
  });
  plane("mid", (g) => {
    around(g, 125, 168, 0.045 * sin(t * 1.7) + 0.1 * e, 1 + 0.05 * e);
    g.translate(hoverX(s, 1.6), 4.2 * sin(t * 1.85) + hoverY(s, 1.2));
    draw(g, im.mid);
    for (let i = 0; i < 5; i++) {
      const a = (i * TAU) / 5 + t * 0.5;
      light(g, 125 + cos(a) * 38, 168 + sin(a) * 32, 2.6 + 2 * sin(t * 3.8 + i) + e * 3.5, spectrum[i], 0.88);
    }
  });
  plane("near", (g) => {
    draw(g, im.near);
    burstRadial(g, s, "#ffffff", 14, 102, 1.55, (ctx, px, py, _p, env, i) => {
      light(ctx, px, py, 3 + 3.4 * env, spectrum[i % spectrum.length], env * 0.96);
    });
    burstRings(g, s, "#ff96f0", 88, 88, 1.55);
  });
}

export const elixirsGems = {
  "064": paintLovePotion,
  "066": paintDietPills,
  "067": paintGrowthPills,
  "068": paintVirilityPills,
  "069": paintHairRestorer,
  "070": paintSteroids,
  "071": paintPheromones,
  "072": paintPlasticSurgery,
  "073": paintNightJade,
  "074": paintSageAquamarine,
  "075": paintWildAlexandrite,
  "076": paintRoamingRuby,
  "078": paintLonelySapphire,
  "079": paintRainbowDiamond,
};
