// Two purpose-drawn fighters. Parts live in local bone space; an elbow/knee is
// solved from the endpoints so hands can actually meet and feet can stay planted.
const INK = "#251633";
const LIT = "#fff5d7";
const GOLD = "#ffc43c";
const COSTUMES = [
  {
    skin: "#cd7344",
    lit: "#f5a15a",
    shade: "#934039",
    hair: "#102939",
    hi: "#215064",
    jacket: "#fff2cd",
    coat: "#e1af74",
    trim: "#0a807e",
    light: "#63f5db",
    dark: "#075361",
    leg: "#493686",
    crease: "#25214f",
    boot: "#783c33",
    strap: "#f2b86f",
    eye: "#db732c",
  },
  {
    skin: "#f79263",
    lit: "#ffbc83",
    shade: "#b0474d",
    hair: "#962342",
    hi: "#f24b32",
    jacket: "#4e2652",
    coat: "#301831",
    trim: "#e5334e",
    light: "#ff9464",
    dark: "#911937",
    leg: "#3b2144",
    crease: "#221833",
    boot: "#542141",
    strap: "#f25342",
    eye: "#ad372c",
  },
];
const paths = new Map();
function paint(c, d, fill, stroke = INK, width = 2.7) {
  if (!paths.has(d)) paths.set(d, new Path2D(d));
  const path = paths.get(d);
  if (fill) {
    c.fillStyle = fill;
    c.fill(path);
  }
  if (stroke) {
    c.strokeStyle = stroke;
    c.lineWidth = width;
    c.stroke(path);
  }
}
function dot(c, x, y, rx, ry, fill) {
  c.beginPath();
  c.ellipse(x, y, rx, ry, 0, 0, 2 * Math.PI);
  c.fillStyle = fill;
  c.fill();
}
function local(c, pos, angle, draw) {
  c.save();
  c.translate(...pos);
  c.rotate(angle);
  draw();
  c.restore();
}
function joint(a, b, r, s, bend) {
  const x = b[0] - a[0],
    y = b[1] - a[1],
    d = Math.max(0.01, Math.hypot(x, y));
  const u = Math.min(d, Math.max(0, (r * r + d * d - s * s) / (2 * d)));
  const v = Math.sqrt(Math.max(0, r * r - u * u)) * bend;
  return [a[0] + (u * x - v * y) / d, a[1] + (u * y + v * x) / d];
}
function bone(c, a, b, len, draw) {
  const dx = b[0] - a[0],
    dy = b[1] - a[1];
  local(c, a, Math.atan2(dy, dx), () => {
    c.scale(Math.hypot(dx, dy) / len, 1);
    draw();
  });
}
const pt = (p, x, y) => [p[0] + x, p[1] + y];

export function skeleton(t, m, rival) {
  const { punch, kick, block, flinch, gather, watch, open, hide, low } = m;
  const bob = Math.sin(t * 4.7 + (rival ? 2 : 0)) * 2.3;
  const hip = [
    -7 + 20 * punch + 10 * kick - 12 * flinch - 5 * gather,
    -91 + bob + 6 * gather + 4 * block - 12 * kick,
  ];
  const tilt = 0.13 + 0.32 * punch - 0.55 * flinch - 0.4 * kick - 0.18 * open - 0.32 * gather + 0.11 * watch;
  const neck = pt(hip, 71 * Math.sin(tilt), -71 * Math.cos(tilt));
  const head = pt(neck, 9 + 5 * punch - 8 * flinch, -32 + 7 * block + 6 * hide);
  const back = pt(neck, 10 + 4 * gather, 15);
  const shoulder = pt(neck, -11 + 23 * punch, 12);
  const front = pt(
    neck,
    63 - 22 * hide - 20 * block + 12 * open - 24 * punch - 12 * flinch,
    -2 + 11 * gather + 34 * open + 8 * hide + 20 * punch + bob + (-5 + 37 * low) * block,
  );
  const hand = pt(
    neck,
    23 + 91 * punch + 32 * block - 36 * gather - 38 * open + 18 * watch - 14 * flinch,
    19 + 17 * gather + 37 * open - 4 * watch + (-20 + 39 * low) * block - 3 * punch + 18 * flinch + 18 * hide,
  );
  // Lift the knee before the foot travels out, and retract on the same arc.
  const foot = [54 + 72 * kick * kick, -12 - 110 * kick - 21 * Math.sin(kick * Math.PI)];
  const heel = [-77 + 23 * kick, -12];
  const legBase = pt(hip, 9, 3);
  const other = pt(hip, -9, 0);
  const armBend = joint(shoulder, hand, 49, 52, 1);
  return {
    hip,
    neck,
    head,
    tilt,
    shoulder,
    front,
    back,
    hand,
    heel,
    foot,
    elbow: armBend,
    fore: joint(back, front, 48, 50, 1),
    knee: joint(legBase, foot, 57, 58, -1),
    legBase,
    rearKnee: joint(other, heel, 53, 55, -1),
    other,
    eye: pt(head, 20, -3),
    heart: pt(neck, 3, 28),
    boot: pt(foot, 18, 0),
  };
}

function drawLeg(c, p, hip, knee, foot, rear, kick) {
  bone(c, hip, knee, 54, () => {
    paint(c, "M-6 -15 Q20 -23 38 -18 L49 -19 62 -7 61 10 52 17 39 14 36 18 8 18 -9 13Z", rear ? p.crease : p.leg);
    paint(c, "M2 2 31 8 50 4 40 13 23 17 0 14Z", p.crease, null);
    if (!rear) paint(c, "M7 -14 34 -15 22 -11 30 -10 14 -6Z", p.strap, null);
  });
  bone(c, knee, foot, 55, () => {
    paint(c, "M-5 -15 13 -16 28 -11 34 -14 42 -6 41 11 26 16 8 14 -3 11Z", rear ? p.crease : p.leg);
    paint(c, "M3 8 21 4 12 10 28 12 18 15 2 12Z", p.crease, null);
    paint(c, "M25 -11 53 -10 58 10 25 12Z", p.boot);
    paint(c, "M23 -13 32 -12 33 12 25 14Z", p.strap);
    paint(c, "M38 -8 43 -9 41 8 37 8Z", p.strap, null);
  });
  local(c, foot, rear ? -0.12 : -kick * 0.85, () => {
    paint(c, "M-13 -9 5 -11 16 -5 26 -3 Q33 0 31 8 L27 11 -11 11 -15 7Z", p.boot);
    paint(c, "M-13 4 31 4 31 9 26 11 -11 11 -14 8Z", p.crease, INK, 1.8);
    paint(c, "M1 -8 8 -9 16 -5 11 -1Z", p.strap, null);
  });
}

function glove(c, p, position, angle, power, open) {
  local(c, position, angle, () => {
    c.scale(1 + power * 0.15, 1 + power * 0.15);
    if (open) {
      paint(
        c,
        "M-13 8 -14 -6 -8 -19 Q-4 -24 -3 -18 L-4 -7 4 -27 Q9 -29 8 -21 L6 -10 13 -22 Q17 -23 16 -17 L12 -7 18 -14 Q22 -13 19 -6 L11 11 -4 15Z",
        p.lit,
      );
      paint(c, "M-10 12 -16 -1 -5 -6 12 0 9 13 -3 16Z", p.trim);
      paint(c, "M-8 8 -6 2 6 6 3 11Z", p.light, null);
      return;
    }
    paint(c, "M-17 -10 -8 -17 8 -17 16 -11 18 -1 15 10 6 16 -9 14 -17 9Z", p.trim);
    paint(c, "M-13 4 -6 7 4 6 12 1 14 9 4 15 -8 12 -15 9Z", p.dark, null);
    paint(c, "M-10 -12 2 -16 10 -14 -2 -10 -7 -2Z", p.light, null);
    paint(c, "M11 -13 17 -10 18 -3 16 4 11 10 5 8 3 3 5 -5Z", p.lit, INK, 1.8);
    paint(c, "M6 -5 17 -3M5 1 16 4", null, INK, 1.4);
    paint(c, "M-4 10 2 4 9 6 12 11 5 15 -2 14Z", p.skin, INK, 1.8);
    paint(c, "M-3 -7 1 -4 -4 0 -8 -3Z", LIT, null);
  });
}
function drawArm(c, p, a, b, end, rear, m) {
  bone(c, a, b, 49, () => {
    paint(c, "M-6 -12 Q7 -18 19 -12 L37 -12 51 -9 55 6 47 11 33 11 24 14 4 14 -9 8Z", rear ? p.skin : p.lit);
    paint(c, "M5 0 31 8 43 4 49 7 38 10 15 12 4 9Z", rear ? p.shade : p.skin, null);
    paint(c, "M-12 -11 Q-3 -21 11 -17 L20 -13 14 2 17 15 1 16 -12 7Z", p.jacket);
    paint(c, "M15 -14 21 -13 16 3 18 15 12 15 10 0Z", p.trim, INK, 1.7);
  });
  bone(c, b, end, 50, () => {
    paint(c, "M-4 -9 Q12 -16 24 -13 L43 -10 43 10 22 12 5 9 -3 6Z", rear ? p.skin : p.lit);
    paint(c, "M0 0 19 8 39 5 39 10 20 11 4 8Z", rear ? p.shade : p.skin, null);
    paint(c, "M20 -14 37 -12 40 11 23 14 18 7Z", p.dark);
    paint(c, "M23 -13 28 -13 24 10 21 9Z", p.light, null);
    paint(c, "M30 -10 33 -10 30 10 27 9Z", p.trim, null);
  });
  glove(
    c,
    p,
    end,
    rear ? -0.69 + m.open * 0.9 : -0.45 + m.punch * 0.51 - m.block * 0.45 - m.gather * 0.5,
    rear ? 0 : m.punch,
    !rear && m.block > 0.42,
  );
}

function hairTails(c, p, s, t, rival, m) {
  local(c, s.head, -0.12 + m.flinch * 0.4 + Math.sin(t * 4.7) * 0.037, () => {
    if (rival) {
      local(c, [-27, -23], 0.1 * Math.sin(t * 4.7) - m.punch * 0.23 + m.flinch * 0.28, () => {
        paint(
          c,
          "M0 -2 Q-34 -45 -69 -24 L-56 -24 Q-112 -19 -96 37 L-90 24 Q-86 61 -120 72 Q-77 83 -59 51 L-62 67 Q-24 57 -25 26 Q-20 5 -4 10Z",
          p.hair,
        );
        paint(
          c,
          "M-7 2 Q-34 -39 -67 -21 L-50 -22 Q-106 -8 -90 35 Q-89 0 -59 5 L-68 10 Q-42 4 -47 31 Q-45 48 -60 55 Q-24 45 -32 22 Q-32 3 -7 2Z",
          p.hi,
          null,
        );
        paint(c, "M-24 -7 Q-55 -25 -74 -5 Q-52 -17 -24 -7Z", p.light, null);
        paint(c, "M-18 8 -15 -11 -9 -14 -4 -10 -7 8Z", GOLD);
      });
    } else {
      for (let i = 0; i < 2; i++) {
        local(c, [-31, -9], 0.12 + i * 0.35 + 0.1 * Math.sin(t * 5.7 + i * 1.75) + m.punch * 0.35, () => {
          paint(
            c,
            "M4 -4 Q-28 -10 -55 9 Q-67 20 -89 12 L-82 22 -91 28 Q-61 31 -45 19 Q-21 4 2 8Z",
            i ? GOLD : "#ef7e26",
            INK,
            2,
          );
          paint(c, "M0 -3 Q-33 -6 -53 10 L-36 6 -13 2Z", LIT, null);
        });
      }
    }
  });
}

function drawHead(c, p, s, t, rival, m) {
  const blink = (t + (rival ? 1 : 0)) % 4.7 < 0.09 || m.flinch > 0.54;
  local(c, s.head, s.tilt * 0.35 - 0.08 - m.flinch * 0.2 + 0.12 * m.watch + 0.14 * m.gather, () => {
    // Cheek, ear and pointed chin, then two layers of windswept hair.
    paint(c, "M-29 -14 Q-14 -45 16 -31 Q35 -24 32 -8 L33 0 38 7 32 10 30 22 15 31 -6 24 -24 13Z", p.lit);
    paint(c, "M-27 -10 -4 -7 -10 0 -8 12 6 23 19 27 15 30 -7 23 -26 12Z", p.skin, null);
    paint(c, "M-21 -4 Q-29 -12 -34 -5 Q-38 3 -29 10 Q-24 14 -18 10", p.skin, INK, 2.1);
    paint(c, "M-30 2Q-27 -4 -23 3L-25 7", null, p.shade, 2.3);
    if (rival) {
      paint(
        c,
        "M-29 -6 Q-44 -21 -29 -35 Q-19 -45 1 -39 Q28 -45 36 -25 L42 -14 34 -17 Q25 -2 7 -12 L4 -7 -2 -15 -17 11 -21 -6Z",
        p.hair,
      );
      paint(
        c,
        "M-29 -11 Q-37 -32 -7 -35 Q29 -43 37 -19 Q18 -33 11 -22 Q16 -16 27 -16 Q14 -10 1 -22 L-14 -8 -9 -22 Q-20 -16 -21 -5Z",
        p.hi,
        null,
      );
      paint(c, "M-20 -28 Q-2 -40 19 -31 L9 -31 12 -29 -3 -30Z", p.light, null);
      paint(c, "M-26 10 -19 15 -23 23 -29 16Z", GOLD, INK, 1.7);
    } else {
      paint(
        c,
        "M-25 -6 -42 -5 -35 -13 -52 -21 -38 -24 -48 -39 -23 -36 -33 -50 -3 -42 -8 -54 Q12 -53 28 -35 L32 -42 Q45 -31 39 -15 L34 -6 28 -14 28 -11 9 -18 -6 -9 -7 -14 -18 2 -21 -6Z",
        p.hair,
      );
      paint(c, "M-46 -31 -12 -28 -22 -39 0 -31 -3 -45 11 -35 0 -23 -25 -19Z", p.hi, null);
      paint(c, "M-36 -20 Q-8 -27 34 -18 L33 -9 Q2 -15 -31 -6Z", GOLD, INK, 1.9);
      paint(c, "M-8 -50 Q11 -49 24 -32 Q40 -14 33 -3 Q28 -20 17 -20 L-2 -18 7 -24 15 -25Z", p.trim, INK, 1.6);
      paint(c, "M-3 -48 Q16 -43 28 -24 L16 -34Z", p.light, null);
    }
    if (blink) paint(c, "M6 4 17 0 25 3", null, INK, 3.4);
    else {
      paint(c, "M5 -4 26 0 Q20 12 10 7Z", m.watch > 0.44 ? p.light : LIT, INK, 1.8);
      dot(c, 19, 3, 3.8, 5, INK);
      dot(c, 20, 4, 2, 2, p.eye);
      dot(c, 20.7, 1, 1.2, 1.2, LIT);
    }
    paint(c, "M3 -10 26 -3 24 0 8 -4Z", INK, null);
    paint(c, "M31 3 33 6 32 9 28 8Z", p.skin, null);
    if (m.flinch > 0.5) paint(c, "M13 18 17 14 27 15 23 20Z", LIT, INK, 1.8);
    else if (m.punch > 0.45 || m.open > 0.3 || rival)
      paint(c, "M11 12Q17 17 28 13L24 19Q15 20 11 12Z", LIT, INK, 1.6);
    else paint(c, "M15 17 24 15", null, INK, 2.2);
    paint(c, "M-2 7 5 9 1 11Z", p.shade, null);
  });
}
function tunic(c, p, s, rival) {
  local(c, s.hip, s.tilt, () => {
    paint(c, "M-11 -79 12 -80 12 -61 2 -49 -10 -59Z", p.skin);
    paint(c, "M-26 -55 -12 -70 1 -59 15 -68 23 -60 28 -41 19 -14 23 6 -22 4 -16 -20 -29 -32Z", p.jacket);
    paint(c, "M-27 -51 -4 -29 14 -22 -1 -21 15 -12 -16 -11Z", p.coat, null);
    paint(c, "M-23 -67 -17 -76 2 -60 14 -70 21 -69 7 -49 1 -15 -5 -14 -2 -48Z", p.trim, INK, 1.7);
    if (rival) {
      paint(c, "M-23 -62 -31 -76 -17 -74 0 -58 -6 -44Z", p.coat);
      paint(c, "M-22 -19 13 -14 21 -19 17 -6 -20 -7Z", p.skin, INK, 1.7);
    } else {
      paint(c, "M-5 -42 11 -40 10 -36 -6 -37ZM-7 -28 9 -27 8 -23 -8 -24Z", p.boot, INK, 1.5);
      paint(c, "M-21 -4 15 -6 25 12 12 9 7 24 -31 12Z", p.jacket);
      paint(c, "M3 0 10 1 4 20 -1 18Z", p.trim, null);
    }
    paint(c, "M-22 -13 20 -10 22 1 -21 -1Z", p.dark, INK, 2);
    paint(c, "M-21 -11 11 -7 -22 -6Z", p.trim, null);
    paint(c, "M3 -8 11 -11 15 -4 9 1 3 -2Z", GOLD, INK, 1.5);
  });
}
export function drawFighter(c, s, t, rival, m) {
  const p = COSTUMES[+rival];
  c.lineJoin = "round";
  c.lineCap = "round";
  hairTails(c, p, s, t, rival, m);
  drawLeg(c, p, s.other, s.rearKnee, s.heel, true, 0);
  drawArm(c, p, s.back, s.fore, s.front, true, m);
  drawLeg(c, p, s.legBase, s.knee, s.foot, false, m.kick);
  tunic(c, p, s, rival);
  drawHead(c, p, s, t, rival, m);
  drawArm(c, p, s.shoulder, s.elbow, s.hand, false, m);
}
