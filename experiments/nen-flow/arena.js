import { drawFighter, skeleton } from "./fighters.js";

const TAU = 2 * Math.PI;
const clamp = (x) => Math.max(0, Math.min(1, x));
const smooth = (x) => ((x = clamp(x)), x * x * (3 - 2 * x));
const shift = ([x, y], dx, dy) => [x + dx, y + dy];
const mix = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
function disc(c, x, y, r, color, alpha = 1, ry = r) {
  c.save();
  c.globalAlpha *= alpha;
  c.fillStyle = color;
  c.beginPath();
  c.ellipse(x, y, r, ry, 0, 0, TAU);
  c.fill();
  c.restore();
}
function light(c, x, y, r, color, alpha = 1) {
  const grad = c.createRadialGradient(x, y, 1, x, y, r);
  grad.addColorStop(0, "#fffde2");
  grad.addColorStop(0.32, color);
  grad.addColorStop(1, color + "00");
  disc(c, x, y, r, grad, alpha);
}
function star(c, x, y, r, color, angle = 0) {
  c.save();
  c.translate(x, y);
  c.rotate(angle);
  c.fillStyle = color;
  c.beginPath();
  c.moveTo(0, -r);
  c.quadraticCurveTo(0.12 * r, -0.1 * r, 0.75 * r, 0);
  c.quadraticCurveTo(0.08 * r, 0.08 * r, 0, r);
  c.quadraticCurveTo(-0.12 * r, 0.1 * r, -0.75 * r, 0);
  c.quadraticCurveTo(-0.08 * r, -0.08 * r, 0, -r);
  c.fill();
  c.restore();
}
function stroke(c, color, alpha, width, draw) {
  c.save();
  c.globalAlpha *= alpha;
  c.strokeStyle = color;
  c.lineWidth = width;
  c.lineCap = "round";
  c.beginPath();
  draw();
  c.stroke();
  c.restore();
}

// The resting aura breathes around the centre of mass. Wind rises fastest at
// the edges. When a limb concentrates the aura, the body shell dims in return.
function envelope(c, s, t, color, energy) {
  const x = s.heart[0] * 0.6,
    y = s.heart[1] + 9,
    a = 0.86 - 0.5 * energy;
  c.save();
  c.translate(x, y);
  light(c, 0, -22, 164, color, a * 0.55);
  for (let j = 0; j < 2; j++) {
    c.beginPath();
    for (let i = 0; i <= 80; i++) {
      const theta = (i * TAU) / 80;
      const f = Math.sin(theta * 7 + t * 5 + j * 3) * 3 + Math.sin(theta * 4 - t * 6) * 4;
      const X = (76 + f + j * 9) * Math.cos(theta) + Math.sin(theta * 2 + t * 3) * 3;
      const Y = (124 + j * 4 + f) * Math.sin(theta) - 10 - 12 * Math.max(0, Math.sin(theta * 11 + t * 4)) ** 6;
      if (!i) c.moveTo(X, Y);
      else c.lineTo(X, Y);
    }
    c.fillStyle = color;
    c.globalAlpha = a * (j ? 0.09 : 0.15);
    c.fill();
    c.lineWidth = j ? 1.4 : 2;
    c.strokeStyle = j ? color : "#fffdeb";
    c.globalAlpha = a * (j ? 0.46 : 0.66);
    c.stroke();
  }
  c.globalAlpha = a;
  for (let i = 0; i < 24; i++) {
    const u = (t * (0.38 + (i % 5) * 0.045) + i * 0.618) % 1;
    const side = i % 2 ? -1 : 1;
    const X = (60 + 28 * Math.sin(u * 3 + i * 3.1) + 10 * Math.cos(i * 0.38 + u * 6)) * side;
    const Y = 103 - u * 260;
    c.globalAlpha = Math.sin(Math.PI * u) * a;
    if (i % 5) {
      stroke(c, color, 0.84, (i % 3) + 1, () => {
        c.moveTo(X, Y);
        c.quadraticCurveTo(X + side * 6, Y - 9, X + side * (4 + Math.sin(t * 2 + i) * 5), Y - 18 - (i % 8));
      });
    } else star(c, X, Y, 4 + u * 4, "#fffbe2", i);
  }
  c.restore();
}

// Quadratic paths are rebuilt from the live skeleton, not screen coordinates.
// A leading pulse runs out from the chest; smaller streams feed it, then
// reverse during recovery, with an offset across the three ribbons.
function transfer(c, s, t, anchor, color, energy, travel, recede) {
  if (energy < 0.001 || !anchor) return;
  const eye = anchor === "eye";
  const origin = s.heart;
  const end = s[anchor];
  const via = eye ? shift(s.neck, -10, -16) : anchor === "boot" ? s.knee : anchor === "front" ? s.fore : s.elbow;
  c.save();
  c.globalAlpha = clamp(energy);
  for (let j = 0; j < 3; j++) {
    const ctrl = shift(via, 9 * Math.sin(t * 8 + j * 2), 8 * Math.cos(t * 7 + j * 2));
    const along = (u) => mix(mix(origin, ctrl, u), mix(ctrl, end, u), u);
    const head = clamp(travel - j * 0.07);
    for (let i = 0; i < 13; i++) {
      const u1 = (head * i) / 13,
        u2 = (head * (i + 1)) / 13;
      const p = along(recede ? 1 - u1 : u1),
        q = along(recede ? 1 - u2 : u2);
      const wave = 0.5 + 0.5 * Math.cos(9 * u1 - 10 * t + 2 * j);
      stroke(
        c,
        j === 1 ? "#ffffe9" : color,
        ((0.19 + 0.61 * wave) * (i + 3)) / 16,
        j === 0 ? 8 : j === 1 ? 2 : 3,
        () => {
          c.moveTo(...p);
          c.lineTo(...q);
        },
      );
    }
    const wave = ((t * 1.94 + j * 0.325) % 1) * head;
    const point = along(recede ? 1 - wave : wave);
    disc(c, ...point, j === 1 ? 3 : 2, "#fffde5", 0.94);
  }
  const u = recede ? 1 - travel : travel;
  const focal = mix(mix(origin, via, u), mix(via, end, u), u);
  const [x, y] = focal;
  const R = (eye ? 18 : 35) + Math.sin(t * 11) * 2;
  light(c, x, y, R * 1.55, color, 0.85);
  for (let i = 0; i < 3; i++) {
    stroke(c, i === 0 ? "#fffde5" : color, i === 0 ? 0.94 : 0.8, i === 0 ? 2.5 : 4, () => {
      const w = t * 6 + (i * TAU) / 3;
      c.ellipse(x, y, R + i * 2, R * (eye ? 0.52 : 0.8), i * 1.8 + t * 2, w, w + 3.8);
    });
  }
  for (let i = 0; i < 7; i++) {
    const a = t * 3 + (TAU * i) / 7,
      r = R * (1 + 0.31 * Math.sin(t * 10 + i * 4.7));
    star(c, x + Math.cos(a) * r, y + Math.sin(a) * r, 3 + (i % 3) * 2, "#fff7d5", a);
  }
  if (eye) {
    stroke(c, "#fffce7", 0.96, 2.4, () => {
      c.moveTo(x - 15, y);
      c.lineTo(x + 61, y - 6);
    });
    star(c, x, y, 16, "#ffffff");
  }
  c.restore();
}

function shock(c, x, y, u, good, block) {
  if (u > 1 || u < 0) return;
  const color = good ? "#ffcb29" : "#ff4259";
  c.save();
  c.translate(x, y);
  c.globalAlpha = 1 - smooth(u);
  light(c, 0, 0, 119, color, 0.9);
  stroke(c, "#fffddf", 0.95, 4 * (1 - u), () => c.arc(0, 0, 18 + 93 * Math.sqrt(u), 0, TAU));
  if (block) {
    for (let i = 0; i < 3; i++)
      stroke(c, i ? "#fffbde" : "#46f6ff", 1 - i * 0.2, 7 - i * 2, () => {
        c.ellipse(-26 - i * 5, 0, 41 + i * 6, 83, 0.1, -1.5, 1.5);
      });
  }
  for (let i = 0; i < 15; i++) {
    const a = (i * TAU) / 15,
      r = 12 + 95 * u,
      len = (30 + ((i * 37) % 55)) * (1 - u * 0.5);
    c.save();
    c.rotate(a);
    c.fillStyle = i % 3 ? "#fffce3" : color;
    c.beginPath();
    c.moveTo(r, -5);
    c.lineTo(r + len, 0);
    c.lineTo(r, 5);
    c.closePath();
    c.fill();
    c.restore();
  }
  star(c, 0, 0, 67 * (1 - u), "#fffbed", u + 0.2);
  c.restore();
}

function motion(game, t, rival, reduced) {
  const { move, phase, progress, elapsed, pressed, ok } = game;
  const { kind, low } = move;
  const cue = phase === "cue",
    result = phase === "resolve";
  const energy = cue ? smooth(elapsed / 225) : result ? 1 - smooth((progress - 0.15) / 0.85) : 0;
  const impact = cue ? smooth(1 - game.remaining / 154) : result ? 1 - smooth((progress - 0.15) / 0.78) : 0;
  const end = 1 - impact,
    recover = result ? smooth((progress - 0.27) / 0.67) : 0;
  // The two master moves share the same initial pose. On the reveal the
  // palm may settle, shed its aura or redirect it towards the leg.
  const reveals = game.level === 2 && !game.sight && (kind === "guard" || kind === "feint");
  const age = game.time - (game.cuedAt ?? game.time);
  const reveal = reveals ? smooth((age - game.config.window * 0.34) / (low ? 225 : 147)) : 1;
  const intent = rival ? kind : pressed;
  const answering = !rival && phase === "digit";
  const charge = rival ? energy : (answering ? 1 : energy) * smooth((game.time - (game.at ?? game.time)) / 170);
  const guard = rival ? kind === "guard" : intent === "strike";
  const stagger = result && (rival ? ok && kind === "strike" : !ok && kind === "guard");
  const hit = stagger ? Math.sin(Math.PI * Math.pow(progress, 0.65)) : 0;
  const gathering = rival ? kind === "guard" || kind === "feint" : intent === "strike";
  const feint = rival && kind === "feint";
  const m = {
    punch: guard && !(rival && low) ? impact : 0,
    kick: rival && kind === "guard" && low ? impact : 0,
    block: !rival && intent === "guard" ? charge : 0,
    flinch: hit,
    gather: gathering ? charge * end * (feint ? 1 - 0.94 * reveal : 1) : 0,
    watch: !rival && intent === "focus" ? charge : 0,
    open: rival && kind === "strike" ? energy * end : 0,
    hide: rival && kind === "focus" ? energy : 0,
    low: low ? reveal : 0,
  };
  const s = skeleton(reduced ? 0 : t, m, rival);
  const anchor = rival
    ? kind === "guard" || feint
      ? low
        ? "boot"
        : "hand"
      : kind === "focus"
        ? "front"
        : null
    : intent === "focus"
      ? "eye"
      : intent
        ? "hand"
        : null;
  const travel = reduced
    ? 1
    : recover > 0
      ? recover
      : smooth((rival ? age : game.time - (game.at ?? game.time)) / 225);
  return { m, s, anchor, reveal, energy: charge, impact, hit, travel, returning: recover > 0 };
}

// Pixel density is capped for sustained mobile play. The fighters and effects
// share one render clock, so pause and long frames never desynchronise them.
export function drawArena(canvas, game, reduced = false) {
  const w = canvas.clientWidth,
    h = canvas.clientHeight;
  if (!w || !h) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  const c = canvas.getContext("2d");
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.clearRect(0, 0, w, h);
  const t = reduced ? 0 : game.time / 1000;
  const compact = w / h < 0.76;
  const base = h * (compact ? 0.842 : 0.88);
  const scale = Math.min(w / (compact ? 460 : 515), h / 463);
  const player = motion(game, t, false, reduced),
    foe = motion(game, t + 0.18, true, reduced);
  const { kind, low } = game.move,
    u = game.progress;
  const attack = kind === "guard",
    counter = game.pressed === "strike";
  const reach = attack ? foe.s[low ? "boot" : "hand"][0] : player.s.hand[0];
  const impact = attack || counter ? foe.impact : 0;
  const gap = Math.min(215, Math.max(compact ? 109 : 127, (w / scale) * 0.23));
  // A step closes the remaining distance. Decouple it from reach during the
  // recovery so a retracting hand never pulls the torso towards its target.
  const contactSpan = attack ? (low ? 144 : 165) + (game.pressed === "guard" ? 57 : 4) : 171;
  const travel = (gap * 2 - contactSpan - 13) * impact;
  const recoil = reduced ? 0 : 30;
  const left = -gap + travel * (attack ? 0.25 : 0.75) - player.hit * recoil;
  const right = gap - travel * (attack ? 0.75 : 0.25) + foe.hit * recoil;
  const clash = game.phase === "resolve" && (attack || (kind === "strike" && counter));
  const shake = !reduced && clash ? Math.sin(u * 48) * 4 * (1 - smooth(u * 1.6)) : 0;
  c.save();
  c.translate(w / 2 + shake, base);
  c.scale(scale, scale);
  if (!reduced) {
    for (let i = 0; i < 32; i++) {
      const x = ((((i * 0.618 + t * 0.016) % 1) - 0.5) * w) / scale;
      const y = (-((t * (0.06 + (i % 3) * 0.014) + i * 0.121) % 1) * base) / scale;
      star(c, x + Math.sin(t + i) * 14, y, 1.5 + (i % 4), "#fff8c4", t * 0.71 + i);
    }
  }
  for (const [actor, x, rival] of [
    [player, left, false],
    [foe, right, true],
  ]) {
    c.save();
    c.translate(x, 0);
    if (rival) c.scale(-1, 1);
    const { s, m, energy, anchor } = actor;
    const color = rival ? "#ff6339" : anchor === "eye" ? "#be83ff" : "#21f7e0";
    const focus = rival && kind === "feint" ? energy * (1 - actor.reveal) : energy;
    disc(c, 0, 0, 91, "#782645", 0.32, 10);
    disc(c, s.heel[0], 0, 30, "#63243c", 0.38, 5);
    disc(c, s.foot[0], 0, 27, "#63243c", 0.38 * (1 - m.kick), 5);
    envelope(c, s, t, color, focus);
    if (m.hide > 0) c.globalAlpha = 1 - m.hide * (game.pressed === "focus" ? 0.06 : 0.58);
    drawFighter(c, s, t, rival, m);
    c.globalAlpha = 1;
    if (rival && m.open > 0.1) {
      light(c, ...s.heart, 33, "#ffcd2e", m.open);
      star(c, ...s.heart, 16 * m.open, "#ffffd9", t);
    }
    if (!rival && m.block > 0.2) {
      stroke(c, "#92fff4", 0.85 * m.block, 4, () => {
        c.ellipse(s.hand[0] - 4, s.hand[1], 28, 54, -0.17, -1.3, 1.3);
      });
    }
    if (rival && m.hide > 0) {
      for (let i = 0; i < 3; i++)
        stroke(c, "#431554", 0.55 * m.hide, 6 - i, () => {
          c.ellipse(0, -130 + i * 9, 104, 29, 0.5 - i * 0.42, t * 6 + i, t * 6 + i + 3.8);
        });
    }
    if (rival && kind === "feint" && actor.reveal > 0 && actor.reveal < 1) {
      const k = actor.reveal;
      for (let i = 0; i < 9; i++) {
        const a = (TAU * i) / 9;
        disc(
          c,
          s.hand[0] + Math.cos(a) * (21 + 60 * k),
          s.hand[1] + Math.sin(a) * (21 + 60 * k),
          4 * (1 - k),
          "#fff1d3",
          1 - k,
        );
      }
    }
    // A redirected master strike retracts the same pulse to the torso,
    // then feeds it down the thigh. The guard follows the shift in height.
    if (rival && anchor === "boot" && actor.reveal < 1) {
      const split = 0.43,
        p = actor.reveal;
      if (p === 0) transfer(c, s, t, "hand", color, focus, actor.travel, false);
      else if (p < split) transfer(c, s, t, "hand", color, focus, p / split, true);
      else transfer(c, s, t, "boot", color, focus, (p - split) / (1 - split), false);
    } else transfer(c, s, t, anchor, color, focus, actor.travel, actor.returning);
    c.restore();
  }
  if (clash) {
    const x = attack ? right - reach : left + reach,
      y = attack ? foe.s[low ? "boot" : "hand"][1] : player.s.hand[1];
    shock(c, x, y, reduced ? 0.45 : u * 1.3, game.ok, attack && game.ok);
  }
  c.restore();
}
