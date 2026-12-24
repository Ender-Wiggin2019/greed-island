import React, { useId, useState } from "react";
import { FOE_PORTRAIT_SHEETS, foePortraitSheet } from "./foe-portrait-assets.js";

/* ============================================================================
 * FoePortrait — illustrated duel opponents (Book! edition)
 *
 * Vector fallback: flat cel-shaded busts in the 卡牌艺术风格参考 style: one saturated ground
 * with a patterned fill (rays, bubbles, flames, lattice), four-point sparkles,
 * a thin ink keyline on the subject only, one hard diagonal shadow split and a
 * light risograph grain. Every opponent shares one face rig, so all of them can
 * act out the same moods the duel drives:
 *
 *   idle · angry · hurt · stun · smug · scared · focus · defeated
 *
 * The vector portraits can also pulse individual props while charging.
 * ========================================================================== */

const INK = "#16132e";
const INK_2 = "#2b2557";
const WHITE = "#fffaf0";
const PAPER_3 = "#efdcb2";
const SUN = "#ffd23f";
const SUN_HI = "#ffe98a";
const SUN_DEEP = "#ffab1f";
const CORAL = "#ff5d5d";
const CORAL_HI = "#ff8f8a";
const CORAL_DEEP = "#d63a4a";
const SEA = "#24c8c0";
const SEA_HI = "#8ff5e8";
const SEA_DEEP = "#128f9e";
const LEAF = "#6bd35a";
const LEAF_HI = "#c9f59b";
const LEAF_DEEP = "#2f9a4a";
const PINK = "#ff7ac6";
const PINK_DEEP = "#c2309a";
const SKY = "#4ab3ff";
const SKY_DEEP = "#2373d6";
const VIOLET = "#a77bff";
const VIOLET_DEEP = "#6b3fd6";
const NIGHT_700 = "#2d2075";
const NIGHT_600 = "#3b2a92";
const NIGHT_500 = "#4d38b3";
const BROWN = "#7a4a1c";
const BROWN_2 = "#9a6230";

const LINE = { stroke: INK, strokeWidth: 1.6, strokeLinejoin: "round", strokeLinecap: "round" };

/* ---------------------------------------------------------------------------
 * Shared anatomy (120 × 120 canvas, head centred at x = 60)
 * ------------------------------------------------------------------------- */

const HEAD = "M38.5 52 Q38.5 30.5 60 30.5 Q81.5 30.5 81.5 52 L81 64.5 Q79.5 72 72 78.5 Q66 83 60 83 Q54 83 48 78.5 Q40.5 72 39 64.5 Z";
const HEAD_YOUNG = "M38 54 Q38 31 60 31 Q82 31 82 54 Q82 66 76 74 Q69 82 60 82 Q51 82 44 74 Q38 66 38 54 Z";
const HEAD_WIDE = "M35.5 50 Q36.5 29 60 28.5 Q83.5 29 84.5 50 L85.5 66 Q84.5 77 75 82 L60 85.5 L45 82 Q35.5 77 34.5 66 Z";
const HEAD_LONG = "M40 50 Q40 29 60 29 Q80 29 80 50 L79.6 66 Q78 75 71 80.5 Q65.5 85 60 85 Q54.5 85 49 80.5 Q42 75 40.4 66 Z";
const EAR_L = "M39.6 53 Q33.6 51.6 33.8 58.4 Q34.4 64.4 40 64.2 Z";
const EAR_R = "M80.4 53 Q86.4 51.6 86.2 58.4 Q85.6 64.4 80 64.2 Z";
const NECK = "M51.5 74 L51.5 92 L68.5 92 L68.5 74 Z";
const NECK_THICK = "M47 74 L46 90 L74 90 L73 74 Z";
const BODY = "M8 122 L12.5 104 Q17.5 92 35.5 88.5 L50 86 Q60 92 70 86 L84.5 88.5 Q102.5 92 107.5 104 L112 122 Z";
const BODY_SLIM = "M14 122 L17 105 Q21 93 37 89.5 L50 87 Q60 92.5 70 87 L83 89.5 Q99 93 103 105 L106 122 Z";
const BODY_HULK = "M-2 122 L2 100 Q8 85 32 81 L46 79 Q60 85 74 79 L88 81 Q112 85 118 100 L122 122 Z";

/** Hard diagonal shadow split (light from upper left). */
const SHADE_SPLIT = "M63 -4 L124 -4 L124 124 L72 124 L58 74 Z";

/* ---------------------------------------------------------------------------
 * Ground patterns
 * ------------------------------------------------------------------------- */

function sparklePath(x, y, r) {
  const k = r * 0.18;
  return `M${x} ${y - r} Q${x + k} ${y - k} ${x + r} ${y} Q${x + k} ${y + k} ${x} ${y + r} Q${x - k} ${y + k} ${x - r} ${y} Q${x - k} ${y - k} ${x} ${y - r} Z`;
}

function Sparkles({ items, fill = WHITE }) {
  return (
    <g className="fp-sparkles">
      {items.map(([x, y, r], i) => (
        <path key={i} d={sparklePath(x, y, r)} fill={fill} />
      ))}
    </g>
  );
}

function Rays({ cx = 60, cy = 62, n = 16, r = 120, fill, opacity = 1, spin = 0 }) {
  const wedges = [];
  const step = (Math.PI * 2) / n;
  for (let i = 0; i < n; i += 2) {
    const a0 = i * step + spin;
    const a1 = a0 + step;
    wedges.push(
      `M${cx} ${cy} L${(cx + Math.cos(a0) * r).toFixed(1)} ${(cy + Math.sin(a0) * r).toFixed(1)} L${(cx + Math.cos(a1) * r).toFixed(1)} ${(cy + Math.sin(a1) * r).toFixed(1)} Z`,
    );
  }
  return <path d={wedges.join(" ")} fill={fill} opacity={opacity} />;
}

function Dots({ gap = 12, r = 1.6, fill, opacity = 1, offset = 0 }) {
  const out = [];
  for (let y = gap / 2; y < 122; y += gap) {
    const row = Math.round(y / gap);
    for (let x = (row % 2 ? gap / 2 : 0) + offset; x < 124; x += gap) out.push(`M${x} ${y}m-${r} 0a${r} ${r} 0 1 0 ${r * 2} 0a${r} ${r} 0 1 0 -${r * 2} 0`);
  }
  return <path d={out.join("")} fill={fill} opacity={opacity} />;
}

function Bubbles({ items, fill, opacity = 1, ring }) {
  return (
    <g opacity={opacity}>
      {items.map(([x, y, r], i) => (
        <g key={i}>
          <circle cx={x} cy={y} r={r} fill={fill} />
          {ring && <path d={`M${x - r * 0.55} ${y - r * 0.2} Q${x - r * 0.5} ${y - r * 0.6} ${x - r * 0.1} ${y - r * 0.65}`} stroke={ring} strokeWidth="1.2" fill="none" strokeLinecap="round" />}
        </g>
      ))}
    </g>
  );
}

function Zigzag({ fill, opacity = 1, amp = 5, gap = 16, y0 = 4 }) {
  const rows = [];
  for (let y = y0; y < 126; y += gap) {
    let d = `M-4 ${y}`;
    for (let x = -4; x < 126; x += amp * 2) d += ` L${x + amp} ${y - amp} L${x + amp * 2} ${y}`;
    d += ` L126 ${y + 5} `;
    for (let x = 126; x > -4; x -= amp * 2) d += ` L${x - amp} ${y + 5 - amp} L${x - amp * 2} ${y + 5}`;
    rows.push(d + " Z");
  }
  return <path d={rows.join(" ")} fill={fill} opacity={opacity} />;
}

function Stripes({ fill, opacity = 1, w = 7, gap = 18, angle = -30 }) {
  const out = [];
  for (let x = -120; x < 240; x += gap) out.push(`M${x} -10 h${w} l-60 140 h-${w} Z`);
  return <path d={out.join(" ")} fill={fill} opacity={opacity} transform={`rotate(${angle + 30} 60 60)`} />;
}

function Lattice({ stroke, opacity = 1, gap = 20 }) {
  const out = [];
  for (let k = -120; k < 240; k += gap) {
    out.push(`M${k} 0 L${k + 120} 120`);
    out.push(`M${k} 120 L${k + 120} 0`);
  }
  return <path d={out.join(" ")} stroke={stroke} strokeWidth="2.4" opacity={opacity} fill="none" />;
}

function Flames({ fill, fill2, opacity = 1 }) {
  return (
    <g opacity={opacity}>
      <path d="M-4 124 L-4 96 Q4 86 6 70 Q14 84 16 96 Q22 78 30 66 Q32 86 38 94 L40 124 Z M80 124 L82 94 Q88 86 90 66 Q98 78 104 96 Q106 84 114 70 Q116 86 124 96 L124 124 Z" fill={fill} />
      <path d="M-4 124 L-2 106 Q6 98 8 86 Q14 98 16 108 Q22 96 26 88 Q30 102 32 124 Z M88 124 Q90 102 94 88 Q98 96 104 108 Q106 98 112 86 Q114 98 122 106 L124 124 Z" fill={fill2} />
    </g>
  );
}

function LeafFans({ fill, opacity = 1 }) {
  const fan = (x, y, rot, s = 1) => (
    <g transform={`translate(${x} ${y}) rotate(${rot}) scale(${s})`}>
      <path d="M0 0 L-14 -26 Q-6 -30 0 -32 Q6 -30 14 -26 Z M0 0 L-24 -10 Q-22 -20 -16 -25 Z M0 0 L24 -10 Q22 -20 16 -25 Z" fill={fill} />
    </g>
  );
  return (
    <g opacity={opacity}>
      {fan(10, 34, -30, 1)}
      {fan(108, 30, 26, 0.9)}
      {fan(18, 100, -60, 0.8)}
      {fan(104, 96, 64, 0.85)}
      {fan(60, 8, 180, 0.6)}
    </g>
  );
}

function Burst({ cx = 60, cy = 58, r1 = 58, r2 = 38, n = 14, fill, opacity = 1 }) {
  const pts = [];
  for (let i = 0; i < n * 2; i += 1) {
    const a = (Math.PI * i) / n - Math.PI / 2;
    const r = i % 2 ? r2 : r1;
    pts.push(`${(cx + Math.cos(a) * r).toFixed(1)},${(cy + Math.sin(a) * r).toFixed(1)}`);
  }
  return <polygon points={pts.join(" ")} fill={fill} opacity={opacity} />;
}

function star4(cx, cy, r, ri = r * 0.38) {
  const pts = [];
  for (let i = 0; i < 8; i += 1) {
    const a = (Math.PI * i) / 4 - Math.PI / 2;
    const rr = i % 2 ? ri : r;
    pts.push(`${(cx + Math.cos(a) * rr).toFixed(2)},${(cy + Math.sin(a) * rr).toFixed(2)}`);
  }
  return pts.join(" ");
}

function starN(cx, cy, r, ri, n) {
  const pts = [];
  for (let i = 0; i < n * 2; i += 1) {
    const a = (Math.PI * i) / n - Math.PI / 2;
    const rr = i % 2 ? ri : r;
    pts.push(`${(cx + Math.cos(a) * rr).toFixed(2)},${(cy + Math.sin(a) * rr).toFixed(2)}`);
  }
  return pts.join(" ");
}

/* ---------------------------------------------------------------------------
 * Face rig
 * ------------------------------------------------------------------------- */

const BASE_MOODS = {
  idle: { eyes: "open", brows: "flat", mouth: "smirk" },
  angry: { eyes: "angry", brows: "angry", mouth: "teeth", vein: true },
  hurt: { eyes: "hurt", brows: "worried", mouth: "open", sweat: true },
  stun: { eyes: "stun", brows: "worried", mouth: "wavy" },
  smug: { eyes: "sly", brows: "raise", mouth: "grin" },
  scared: { eyes: "wide", brows: "worried", mouth: "wavy", sweat: true },
  focus: { eyes: "sly", brows: "angry", mouth: "flat" },
  defeated: { eyes: "x", brows: "worried", mouth: "open", sweat: true },
};

export const PORTRAIT_MOODS = Object.keys(BASE_MOODS);

const BROWS = {
  flat: { l: [0, 0], r: [0, 0] },
  angry: { l: [-2.2, 2.8], r: [-2.2, 2.8] },
  worried: { l: [1.8, -2.6], r: [1.8, -2.6] },
  raise: { l: [-1.2, -2.8], r: [0.6, 0.8] },
  low: { l: [0.8, 1.6], r: [0.8, 1.6] },
};

function Eye({ cx, cy, style, side, s = 1, iris = INK, look = 0 }) {
  const w = 5.6 * s;
  const sign = side === "l" ? 1 : -1; // inner corner direction (toward the nose)
  switch (style) {
    case "hurt":
      return (
        <path
          d={`M${cx - 3.6 * sign} ${cy - 3.4} L${cx + 3 * sign} ${cy} L${cx - 3.6 * sign} ${cy + 3.4}`}
          fill="none"
          stroke={INK}
          strokeWidth="2.3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      );
    case "stun":
      return (
        <path
          d={`M${cx} ${cy} m-0.6 0 a1 1 0 1 1 1.6 0.3 a2.3 2.3 0 1 1 -3.6 -0.8 a3.6 3.6 0 1 1 6.2 1.6`}
          fill="none"
          stroke={INK}
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      );
    case "x":
      return (
        <path d={`M${cx - 3.4} ${cy - 3.2} L${cx + 3.4} ${cy + 3.2} M${cx + 3.4} ${cy - 3.2} L${cx - 3.4} ${cy + 3.2}`} stroke={INK} strokeWidth="2.2" strokeLinecap="round" />
      );
    case "happy":
      return <path d={`M${cx - 4.6} ${cy + 1.4} Q${cx} ${cy - 4.6} ${cx + 4.6} ${cy + 1.4}`} fill="none" stroke={INK} strokeWidth="2.1" strokeLinecap="round" />;
    case "closed":
      return <path d={`M${cx - 4.8} ${cy} Q${cx} ${cy + 2.6} ${cx + 4.8} ${cy}`} fill="none" stroke={INK} strokeWidth="2" strokeLinecap="round" />;
    case "wide":
      return (
        <g>
          <circle cx={cx} cy={cy} r={4.9 * s} fill={WHITE} stroke={INK} strokeWidth="1.4" />
          <circle cx={cx + look} cy={cy + 0.3} r={1.5 * s} fill={iris} />
        </g>
      );
    case "sly":
      return (
        <g>
          <path d={`M${cx - w} ${cy - 0.2} L${cx + w} ${cy - 1.2} Q${cx + 0.4} ${cy + 4.4 * s} ${cx - w} ${cy - 0.2} Z`} fill={WHITE} stroke={INK} strokeWidth="1.3" strokeLinejoin="round" />
          <circle cx={cx + 1.2 * -sign + look} cy={cy + 1.1} r={1.9 * s} fill={iris} />
          <path d={`M${cx - w - 0.6} ${cy - 0.2} L${cx + w + 0.6} ${cy - 1.3}`} stroke={INK} strokeWidth="2.1" strokeLinecap="round" />
        </g>
      );
    case "angry":
      return (
        <g>
          <path
            d={`M${cx - w * sign} ${cy - 2.4} L${cx + w * sign} ${cy + 0.6} Q${cx + 0.4 * sign} ${cy + 4.6 * s} ${cx - w * sign} ${cy - 2.4} Z`}
            fill={WHITE}
            stroke={INK}
            strokeWidth="1.3"
            strokeLinejoin="round"
          />
          <circle cx={cx + 0.6 * sign + look} cy={cy + 1.2} r={1.9 * s} fill={iris === INK ? CORAL_DEEP : iris} />
          <circle cx={cx + 0.6 * sign + look} cy={cy + 1.2} r={0.8 * s} fill={INK} />
        </g>
      );
    case "open":
    default:
      return (
        <g>
          <path d={`M${cx - w} ${cy} Q${cx} ${cy - 5 * s} ${cx + w} ${cy} Q${cx} ${cy + 4.3 * s} ${cx - w} ${cy} Z`} fill={WHITE} stroke={INK} strokeWidth="1.3" strokeLinejoin="round" />
          <circle cx={cx + look} cy={cy} r={2.3 * s} fill={iris} />
          <circle cx={cx + look + 0.8} cy={cy - 0.9} r={0.75 * s} fill={WHITE} />
        </g>
      );
  }
}

function Brow({ cx, y, side, tilt, color = INK, thick = 2.5 }) {
  const [o, i] = tilt;
  const sign = side === "l" ? 1 : -1;
  const ox = cx - 6 * sign;
  const ix = cx + 5 * sign;
  return (
    <path
      d={`M${ox} ${y + o} L${ix} ${y + i - thick * 0.15} L${ix} ${y + i + thick} L${ox} ${y + o + thick * 0.6} Z`}
      fill={color}
      stroke={color}
      strokeWidth="0.8"
      strokeLinejoin="round"
    />
  );
}

function Mouth({ kind, x = 60, y = 71, w = 1 }) {
  const X = (dx) => x + dx * w;
  switch (kind) {
    case "grin":
      return (
        <g>
          <path d={`M${X(-10)} ${y - 2.5} Q${x} ${y + 0.5} ${X(10)} ${y - 2.5} Q${X(8)} ${y + 7.5} ${x} ${y + 7.5} Q${X(-8)} ${y + 7.5} ${X(-10)} ${y - 2.5} Z`} fill={INK} stroke={INK} strokeWidth="1.2" strokeLinejoin="round" />
          <path d={`M${X(-9)} ${y - 1.8} Q${x} ${y + 1} ${X(9)} ${y - 1.8} L${X(8.4)} ${y + 0.9} Q${x} ${y + 3.2} ${X(-8.4)} ${y + 0.9} Z`} fill={WHITE} />
          <path d={`M${X(-4)} ${y + 5.6} Q${x} ${y + 3.2} ${X(4)} ${y + 5.6} Q${x} ${y + 7} ${X(-4)} ${y + 5.6} Z`} fill={CORAL} />
        </g>
      );
    case "manic":
      return (
        <g>
          <path d={`M${X(-14)} ${y - 5} Q${x} ${y + 1} ${X(14)} ${y - 5} Q${X(11)} ${y + 9} ${x} ${y + 9} Q${X(-11)} ${y + 9} ${X(-14)} ${y - 5} Z`} fill={INK} stroke={INK} strokeWidth="1.2" strokeLinejoin="round" />
          <path
            d={`M${X(-13)} ${y - 4.2} Q${x} ${y + 1.8} ${X(13)} ${y - 4.2} L${X(11.5)} ${y - 1.2} L${X(9.5)} ${y + 0.6} L${X(7)} ${y - 0.2} L${X(4.5)} ${y + 1.6} L${X(2)} ${y + 0.6} L${X(-0.5)} ${y + 2} L${X(-3)} ${y + 0.6} L${X(-5.5)} ${y + 1.6} L${X(-8)} ${y - 0.2} L${X(-10)} ${y + 0.6} L${X(-11.8)} ${y - 1.4} Z`}
            fill={WHITE}
          />
          <path d={`M${X(-5)} ${y + 7.4} Q${x} ${y + 4.2} ${X(5)} ${y + 7.4} Q${x} ${y + 8.8} ${X(-5)} ${y + 7.4} Z`} fill={CORAL} />
        </g>
      );
    case "teeth":
      return (
        <g>
          <rect x={X(-8.5)} y={y - 3} width={17 * w} height={7} rx="2.4" fill={WHITE} stroke={INK} strokeWidth="1.5" />
          <path d={`M${X(-8.2)} ${y + 0.5} H${X(8.2)} M${X(-4)} ${y - 2.6} V${y + 3.6} M${x} ${y - 2.6} V${y + 3.6} M${X(4)} ${y - 2.6} V${y + 3.6}`} stroke={INK} strokeWidth="1" />
        </g>
      );
    case "flat":
      return <path d={`M${X(-6)} ${y} L${X(6)} ${y - 0.4}`} stroke={INK} strokeWidth="1.9" strokeLinecap="round" />;
    case "frown":
      return <path d={`M${X(-6.5)} ${y + 2} Q${x} ${y - 3} ${X(6.5)} ${y + 2}`} fill="none" stroke={INK} strokeWidth="1.9" strokeLinecap="round" />;
    case "smile":
      return <path d={`M${X(-7)} ${y - 1.4} Q${x} ${y + 5} ${X(7)} ${y - 1.4}`} fill="none" stroke={INK} strokeWidth="1.9" strokeLinecap="round" />;
    case "open":
      return (
        <g>
          <path d={`M${X(-5.4)} ${y + 1} Q${X(-5)} ${y - 4} ${x} ${y - 4} Q${X(5)} ${y - 4} ${X(5.4)} ${y + 1} Q${X(5)} ${y + 6} ${x} ${y + 6} Q${X(-5)} ${y + 6} ${X(-5.4)} ${y + 1} Z`} fill={INK} />
          <path d={`M${X(-3.4)} ${y + 4} Q${x} ${y + 1} ${X(3.4)} ${y + 4} Q${x} ${y + 5.8} ${X(-3.4)} ${y + 4} Z`} fill={CORAL} />
        </g>
      );
    case "wavy":
      return (
        <path
          d={`M${X(-7.5)} ${y + 0.6} l${2.5 * w} -2 l${2.5 * w} 2 l${2.5 * w} -2 l${2.5 * w} 2 l${2.5 * w} -2 l${2.5 * w} 2`}
          fill="none"
          stroke={INK}
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      );
    case "o":
      return <ellipse cx={x} cy={y + 1} rx="2.6" ry="3.2" fill={INK} />;
    case "smirk":
    default:
      return (
        <g>
          <path d={`M${X(-7)} ${y + 0.4} Q${X(-1)} ${y + 3.4} ${X(7)} ${y - 2.6}`} fill="none" stroke={INK} strokeWidth="1.9" strokeLinecap="round" />
          <path d={`M${X(6)} ${y - 4} L${X(8.2)} ${y - 1.6}`} stroke={INK} strokeWidth="1.2" strokeLinecap="round" />
        </g>
      );
  }
}

function Sweat({ x = 82, y = 42 }) {
  return (
    <path d={`M${x} ${y} Q${x + 4.4} ${y + 6} ${x + 2.2} ${y + 8.4} Q${x - 0.6} ${y + 9.6} ${x - 2} ${y + 7.2} Q${x - 2.6} ${y + 5} ${x} ${y} Z`} fill={SKY} stroke={INK} strokeWidth="1.1" className="fp-sweat" />
  );
}

function Vein({ x = 77, y = 38 }) {
  return (
    <g className="fp-vein" stroke={CORAL_DEEP} strokeWidth="1.8" strokeLinecap="round" fill="none">
      <path d={`M${x - 4} ${y - 1} Q${x - 1} ${y - 1} ${x - 1} ${y - 4}`} />
      <path d={`M${x + 4} ${y - 1} Q${x + 1} ${y - 1} ${x + 1} ${y - 4}`} />
      <path d={`M${x - 4} ${y + 1} Q${x - 1} ${y + 1} ${x - 1} ${y + 4}`} />
      <path d={`M${x + 4} ${y + 1} Q${x + 1} ${y + 1} ${x + 1} ${y + 4}`} />
    </g>
  );
}

function Face({ rig, mood }) {
  const {
    cx = 60,
    eyeY = 57,
    eyeDX = 9,
    browY = 48.5,
    mouthY = 71.5,
    eyeScale = 1,
    iris = INK,
    browColor = INK,
    browThick = 2.5,
    hideMouth = false,
    hideEye = null,
    hideBrow = null,
    nose = true,
    blush = false,
    freckles = false,
    mouthW = 1,
    look = 0,
    sweatAt,
    veinAt,
  } = rig;
  const brow = BROWS[mood.brows] || BROWS.flat;
  const lx = cx - eyeDX;
  const rx = cx + eyeDX;
  return (
    <g className="fp-face">
      {blush && (
        <g fill={CORAL} opacity="0.42">
          <ellipse cx={lx - 3} cy={eyeY + 8} rx="4.2" ry="2.2" />
          <ellipse cx={rx + 3} cy={eyeY + 8} rx="4.2" ry="2.2" />
        </g>
      )}
      {freckles && (
        <g fill={BROWN_2} opacity="0.75">
          <circle cx={lx - 4} cy={eyeY + 7} r="0.9" />
          <circle cx={lx - 1} cy={eyeY + 8.4} r="0.9" />
          <circle cx={lx - 5.4} cy={eyeY + 9.6} r="0.9" />
          <circle cx={rx + 4} cy={eyeY + 7} r="0.9" />
          <circle cx={rx + 1} cy={eyeY + 8.4} r="0.9" />
          <circle cx={rx + 5.4} cy={eyeY + 9.6} r="0.9" />
        </g>
      )}
      {nose && (
        <path d={`M${cx + 0.6} ${eyeY + 1.6} L${cx - 3} ${eyeY + 9.2} Q${cx - 0.4} ${eyeY + 10.6} ${cx + 2.6} ${eyeY + 9.4}`} fill="none" stroke={INK} strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" />
      )}
      {hideEye !== "l" && <Eye cx={lx} cy={eyeY} style={mood.eyes} side="l" s={eyeScale} iris={iris} look={look} />}
      {hideEye !== "r" && <Eye cx={rx} cy={eyeY} style={mood.eyes} side="r" s={eyeScale} iris={iris} look={look} />}
      {hideBrow !== "l" && <Brow cx={lx} y={browY} side="l" tilt={brow.l} color={browColor} thick={browThick} />}
      {hideBrow !== "r" && <Brow cx={rx} y={browY} side="r" tilt={brow.r} color={browColor} thick={browThick} />}
      {!hideMouth && <Mouth kind={mood.mouth} x={cx} y={mouthY} w={mouthW} />}
      {mood.sweat && <Sweat {...(sweatAt || {})} />}
      {mood.vein && <Vein {...(veinAt || {})} />}
    </g>
  );
}

/* ---------------------------------------------------------------------------
 * Opponents
 * shapes: [d, fill, opts?] — opts.shade=false keeps a shape out of the shadow
 * split, opts.line=false drops the ink keyline.
 * ------------------------------------------------------------------------- */

const S = (d, fill, opts = {}) => ({ d, fill, ...opts });

const FOES = {
  /* 河滩扒手 — deep hood, polka-dot bandana, a palmed card. */
  "npc-pickpocket": {
    ground: SEA,
    bg: (
      <>
        <Zigzag fill={SEA_DEEP} opacity={0.42} amp={6} gap={18} />
        <Sparkles items={[[16, 20, 6], [104, 24, 4.5], [98, 70, 3.5], [14, 76, 3]]} fill={SEA_HI} />
      </>
    ),
    shapes: [
      S("M18 122 L21 94 Q23 62 32 42 Q42 18 60 12 Q78 18 88 42 Q97 62 99 94 L102 122 Z", NIGHT_600),
      S("M57 14 Q64 1 82 -1 Q73 7 72 19 Z", NIGHT_600),
      S(BODY_SLIM, NIGHT_700),
      S(NECK, "#e2a77d"),
      S(HEAD, "#f2c09a"),
      S("M33.5 64 Q31 30 60 23 Q89 30 86.5 64 L83 64 Q83 41 60 36.5 Q37 41 37 64 Z", NIGHT_500),
      S("M38 61 Q60 56.5 82 61 L81 68 Q77 79 60 87 Q43 79 39 68 Z", CORAL),
      S("M80 63 L95 58 L91 68 Z", CORAL),
      S("M80.5 65.5 L93 74 L86 77 Z", CORAL_DEEP),
    ],
    details: (
      <>
        <g fill={SUN}>
          <circle cx="47" cy="66" r="1.6" />
          <circle cx="56" cy="71" r="1.6" />
          <circle cx="66" cy="66" r="1.6" />
          <circle cx="73" cy="72" r="1.6" />
          <circle cx="60" cy="79" r="1.6" />
          <circle cx="50" cy="75" r="1.4" />
        </g>
        <path d="M40 63.4 Q60 59 80 63.4" stroke={CORAL_HI} strokeWidth="1.6" fill="none" />
        <path d="M36 50 Q42 34 60 30" stroke={NIGHT_600} strokeWidth="1.3" fill="none" opacity="0.8" />
        <path d="M42 104 L60 112 L78 104" stroke={SEA} strokeWidth="2.4" fill="none" strokeLinecap="round" />
      </>
    ),
    rig: { skin: "#f2c09a", hideMouth: true, nose: false, eyeY: 54.5, browY: 46.5, sweatAt: { x: 79, y: 41 }, veinAt: { x: 76, y: 41 } },
    moods: {
      idle: { eyes: "sly", brows: "raise", mouth: "smirk" },
      smug: { eyes: "happy", brows: "raise", mouth: "smirk" },
    },
    prop: (
      <g className="fp-prop">
        <g transform="rotate(16 98 92)">
          <rect x="90" y="78" width="15" height="21" rx="2" fill={WHITE} stroke={INK} strokeWidth="1.5" />
          <rect x="92.6" y="80.6" width="9.8" height="15.8" rx="1" fill={SUN} />
          <polygon points={star4(97.5, 88.5, 4.4)} fill={CORAL} />
        </g>
        <path d="M88 101 Q86 94 90 92 L96 95 Q99 98 96 101 Z" fill="#f2c09a" stroke={INK} strokeWidth="1.4" strokeLinejoin="round" />
      </g>
    ),
  },

  /* 落单的新手玩家 — oversized cap, freckles, backpack straps, nerves. */
  "npc-rookie": {
    ground: LEAF,
    bg: (
      <>
        <Bubbles items={[[14, 18, 9], [104, 14, 6], [110, 60, 8], [10, 66, 5], [100, 104, 7], [20, 108, 6]]} fill={LEAF_HI} opacity={0.75} ring={WHITE} />
        <Sparkles items={[[30, 8, 4], [88, 40, 3.5], [8, 42, 3]]} />
      </>
    ),
    shapes: [
      S(BODY, SKY),
      S("M38 86 L30 122 L40 122 L46 88 Z M82 86 L90 122 L80 122 L74 88 Z", CORAL),
      S(NECK, "#e8b88c"),
      S(EAR_L, "#f6cfa6"),
      S(EAR_R, "#f6cfa6"),
      S(HEAD_YOUNG, "#f6cfa6"),
      S("M38.4 50 L34 58 L40 56.4 L38.6 63 L43 54 Z M81.6 50 L86 58 L80 56.4 L81.4 63 L77 54 Z", BROWN),
      S("M36.5 48 Q36 24 60 23 Q84 24 83.5 48 Z", SUN),
      S("M36.5 47.5 Q31 47 18 53 Q22 58 40 53 L42 48 Z", SUN_DEEP),
    ],
    details: (
      <>
        <path d="M60 23.4 V47.4 M47 26 Q49 37 48 47.4 M73 26 Q71 37 72 47.4" stroke={SUN_DEEP} strokeWidth="1.3" fill="none" />
        <circle cx="60" cy="23.6" r="2.4" fill={CORAL} stroke={INK} strokeWidth="1.2" />
        <polygon points={star4(66, 37.5, 5.6)} fill={CORAL} stroke={INK} strokeWidth="1" />
        <path d="M38 47.6 H83" stroke={INK} strokeWidth="1.6" />
        <rect x="37" y="102" width="9" height="7" rx="1.5" fill={SUN} stroke={INK} strokeWidth="1.3" />
        <rect x="74" y="102" width="9" height="7" rx="1.5" fill={SUN} stroke={INK} strokeWidth="1.3" />
        <path d="M54 98 L60 104 L66 98" stroke={WHITE} strokeWidth="2.2" fill="none" strokeLinecap="round" />
      </>
    ),
    rig: { eyeScale: 1.18, eyeY: 59, browY: 51.5, mouthY: 72.5, freckles: true, blush: true, sweatAt: { x: 82, y: 50 } },
    moods: {
      idle: { eyes: "open", brows: "worried", mouth: "wavy", sweat: true },
      angry: { eyes: "angry", brows: "angry", mouth: "frown" },
      smug: { eyes: "happy", brows: "flat", mouth: "smile" },
      focus: { eyes: "open", brows: "angry", mouth: "frown" },
    },
  },

  /* 夜市赝品师 — tilted top hat, monocle, curled moustache, a gold tooth. */
  "npc-forger": {
    ground: VIOLET,
    bg: (
      <>
        <Lattice stroke={VIOLET_DEEP} opacity={0.45} gap={22} />
        <Sparkles items={[[14, 16, 5], [106, 18, 6], [104, 78, 3.5], [16, 84, 3.5]]} fill={SUN_HI} />
      </>
    ),
    shapes: [
      S(BODY, SEA_DEEP),
      S("M50 86 L60 106 L70 86 Z", WHITE),
      S(NECK, "#d9a174"),
      S(EAR_L, "#e8b48a"),
      S(EAR_R, "#e8b48a"),
      S(HEAD_LONG, "#e8b48a"),
      S("M40 50 Q38 58 40.4 63 L43 52 Z M80 50 Q82 58 79.6 63 L77 52 Z", "#b8b2d6"),
    ],
    details: (
      <>
        <path d="M44 88 L56 108 M76 88 L64 108" stroke={INK} strokeWidth="1.4" />
        <g transform="rotate(-9 60 34)">
          <path d="M45 4 L75 4 L73.4 33 L46.6 33 Z" fill={NIGHT_700} stroke={INK} strokeWidth="1.6" strokeLinejoin="round" />
          <path d="M47 25.4 L73 25.4 L72.6 31 L47.4 31 Z" fill={SUN} />
          <path d="M50 7 L52 30" stroke={NIGHT_500} strokeWidth="2.4" />
          <path d="M33 34.5 Q60 28 87 34.5 Q87 38.6 60 37.4 Q33 38.6 33 34.5 Z" fill={NIGHT_700} stroke={INK} strokeWidth="1.6" strokeLinejoin="round" />
          <polygon points={star4(66, 28.2, 2.8)} fill={CORAL} />
        </g>
      </>
    ),
    rig: { eyeY: 56.5, browY: 48, mouthY: 74.5, mouthW: 0.85, veinAt: { x: 77, y: 44 } },
    moods: {
      idle: { eyes: "sly", brows: "raise", mouth: "grin" },
      smug: { eyes: "happy", brows: "raise", mouth: "grin" },
    },
    front: (
      <>
        <path d="M60 64.6 Q54 62.4 49 65.6 Q46 68.6 42.6 66 Q45.6 71.6 51 69.4 Q56 67.6 60 68.2 Q64 67.6 69 69.4 Q74.4 71.6 77.4 66 Q74 68.6 71 65.6 Q66 62.4 60 64.6 Z" fill={INK_2} stroke={INK} strokeWidth="1" strokeLinejoin="round" />
        <rect x="61.4" y="72.9" width="3" height="2.6" rx="0.6" fill={SUN} />
        <circle cx="69" cy="56.5" r="7.2" fill={SKY} fillOpacity="0.22" stroke={SUN} strokeWidth="2" />
        <path d="M64.6 53 Q66.6 51 69.4 51" stroke={WHITE} strokeWidth="1.4" fill="none" strokeLinecap="round" />
        <path d="M75.6 59 Q82 70 84 86" stroke={SUN} strokeWidth="1.1" fill="none" strokeDasharray="1.6 1.4" />
      </>
    ),
    prop: (
      <g className="fp-prop">
        <polygon points="60,89 51,84.5 51,93.5" fill={PINK} stroke={INK} strokeWidth="1.3" strokeLinejoin="round" />
        <polygon points="60,89 69,84.5 69,93.5" fill={PINK} stroke={INK} strokeWidth="1.3" strokeLinejoin="round" />
        <rect x="57.6" y="86.6" width="4.8" height="4.8" rx="1" fill={PINK_DEEP} stroke={INK} strokeWidth="1.2" />
      </g>
    ),
  },

  /* 磁力赏金猎人 — wide-brim hat, scarred cheek, striped scarf, horseshoe magnet. */
  "npc-bounty-hunter": {
    ground: SUN_DEEP,
    bg: (
      <>
        <Rays cx={60} cy={120} n={22} r={170} fill={SUN} opacity={0.65} />
        <Sparkles items={[[12, 14, 5], [106, 12, 4], [8, 60, 3]]} fill={WHITE} />
      </>
    ),
    shapes: [
      S(BODY, NIGHT_600),
      S(NECK, "#b67a50"),
      S(EAR_L, "#c98a5e"),
      S(EAR_R, "#c98a5e"),
      S(HEAD, "#c98a5e"),
      S("M37 76 Q60 90 83 76 L88 94 Q60 104 32 94 Z", SKY),
      S("M84 84 L100 96 L94 104 L82 92 Z", SKY_DEEP),
      S("M43 33 Q45 12 60 11 Q75 12 77 33 Z", BROWN),
      S("M16 37 Q60 22 104 37 Q99 44 60 40 Q21 44 16 37 Z", BROWN_2),
    ],
    details: (
      <>
        <path d="M44 28.4 Q60 25 76 28.4 L76.6 33 Q60 30 43.4 33 Z" fill={CORAL} />
        <path d="M60 12 L58 26" stroke={INK} strokeWidth="1.3" opacity="0.6" />
        <path d="M41 86 L79 86 M37 92.4 L83 92.4" stroke={WHITE} strokeWidth="2" opacity="0.85" strokeLinecap="round" />
        <g fill={INK} opacity="0.32">
          <circle cx="47" cy="73" r="0.8" /><circle cx="51" cy="76" r="0.8" /><circle cx="55" cy="78" r="0.8" />
          <circle cx="65" cy="78" r="0.8" /><circle cx="69" cy="76" r="0.8" /><circle cx="73" cy="73" r="0.8" />
          <circle cx="44" cy="69" r="0.8" /><circle cx="76" cy="69" r="0.8" />
        </g>
        <path d="M43.4 60 L50 70.5" stroke={CORAL_DEEP} strokeWidth="1.8" strokeLinecap="round" />
        <path d="M44.6 64.6 L47.8 63 M46.4 67.4 L49.6 65.8" stroke={CORAL_DEEP} strokeWidth="1.1" strokeLinecap="round" />
      </>
    ),
    rig: { eyeY: 56, browY: 48.5, mouthY: 71, veinAt: { x: 78, y: 46 }, sweatAt: { x: 80, y: 44 } },
    moods: {
      idle: { eyes: "sly", brows: "low", mouth: "flat" },
      smug: { eyes: "sly", brows: "raise", mouth: "smirk" },
    },
    prop: (
      <g className="fp-prop">
        <path d="M44 100 Q44 112 52 112 Q60 112 60 100 L55.6 100 Q55.6 107 52 107 Q48.4 107 48.4 100 Z" fill={CORAL} stroke={INK} strokeWidth="1.4" strokeLinejoin="round" />
        <rect x="43.6" y="96" width="4.8" height="4.4" fill={WHITE} stroke={INK} strokeWidth="1.2" />
        <rect x="55.6" y="96" width="4.8" height="4.4" fill={WHITE} stroke={INK} strokeWidth="1.2" />
        <path d="M41 92 l-3 -3 M63 92 l3 -3 M52 90 v-4" stroke={WHITE} strokeWidth="1.5" strokeLinecap="round" />
      </g>
    ),
  },

  /* 巴拉 — hulking brawler, dark spiked crest, taped cheek, tank top. */
  "npc-bara": {
    ground: CORAL,
    bg: (
      <>
        <Flames fill={CORAL_HI} fill2={SUN_DEEP} opacity={0.9} />
        <Burst cx={60} cy={52} r1={62} r2={46} n={12} fill={CORAL_DEEP} opacity={0.35} />
        <Sparkles items={[[14, 16, 5], [106, 22, 5], [100, 54, 3]]} fill={SUN_HI} />
      </>
    ),
    shapes: [
      S(BODY_HULK, "#c47f52"),
      S("M22 122 L28 92 Q34 88 42 86 L48 98 Q60 104 72 98 L78 86 Q86 88 92 92 L98 122 Z", INK_2),
      S(NECK_THICK, "#b06e44"),
      S(EAR_L, "#c47f52"),
      S(EAR_R, "#c47f52"),
      S(HEAD_WIDE, "#c47f52"),
      S("M49 33 L46 14 L53 23 L56 8 L60.5 21 L66 8 L68 23 L74.5 14 L71 33 Q60 29 49 33 Z", INK_2),
    ],
    details: (
      <>
        <g fill={INK} opacity="0.3">
          <circle cx="42" cy="40" r="0.8" /><circle cx="45" cy="36" r="0.8" /><circle cx="40" cy="45" r="0.8" />
          <circle cx="78" cy="40" r="0.8" /><circle cx="75" cy="36" r="0.8" /><circle cx="80" cy="45" r="0.8" />
        </g>
        <path d="M30 100 Q36 96 42 98 M78 98 Q84 96 90 100" stroke={INK} strokeWidth="1.2" fill="none" opacity="0.5" />
        <path d="M44 46.4 L76 46.4" stroke={INK} strokeWidth="2" opacity="0.32" strokeLinecap="round" />
        <g transform="rotate(-18 75 68)">
          <rect x="70" y="65.5" width="10" height="4" rx="1" fill={WHITE} stroke={INK} strokeWidth="1" />
          <rect x="73" y="62.5" width="4" height="10" rx="1" fill={WHITE} stroke={INK} strokeWidth="1" />
        </g>
        <circle cx="34.6" cy="62.4" r="1.8" fill="none" stroke={SUN} strokeWidth="1.4" />
      </>
    ),
    rig: { eyeY: 57, eyeDX: 9.5, browY: 49, mouthY: 74, mouthW: 1.15, eyeScale: 0.92, browThick: 3.4, iris: CORAL_DEEP, veinAt: { x: 79, y: 39 } },
    moods: {
      idle: { eyes: "angry", brows: "angry", mouth: "grin" },
      angry: { eyes: "angry", brows: "angry", mouth: "teeth", vein: true },
      smug: { eyes: "sly", brows: "angry", mouth: "grin" },
    },
  },

  /* 萨布 — slicked-back long hair, high collar, ear stud, quiet smirk. */
  "npc-sub": {
    ground: SKY,
    bg: (
      <>
        <Dots gap={11} r={1.7} fill={SKY_DEEP} opacity={0.55} />
        <Sparkles items={[[14, 18, 5], [106, 16, 4.5], [104, 70, 3]]} fill={WHITE} />
      </>
    ),
    shapes: [
      S("M33 52 Q32 21 60 19 Q88 21 87 52 L94 100 L80 96 L80 62 Q60 50 40 62 L40 96 L26 100 Z", INK_2),
      S(BODY, NIGHT_700),
      S(NECK, "#dcae88"),
      S(EAR_L, "#f0c7a2"),
      S(EAR_R, "#f0c7a2"),
      S(HEAD_LONG, "#f0c7a2"),
      S("M39 50 Q39 25 60 24 Q81 25 81 50 Q76 33 60 32.5 Q47 33.4 39 50 Z", INK_2),
      S("M34 92 L42 70 L53 86 Z M86 92 L78 70 L67 86 Z", NIGHT_600),
    ],
    details: (
      <>
        <path d="M47 29.5 Q60 26 74 31" stroke={SKY} strokeWidth="1.6" fill="none" strokeLinecap="round" />
        <path d="M52 27.5 Q63 26 70 28.4" stroke={SKY} strokeWidth="1" fill="none" opacity="0.7" strokeLinecap="round" />
        <g fill={SUN} stroke={INK} strokeWidth="1">
          <circle cx="60" cy="100" r="2" />
          <circle cx="60" cy="110" r="2" />
        </g>
        <polygon points={star4(35.6, 64, 2.4)} fill={SUN} />
        <path d="M57.5 80.5 L60 83 L62.5 80.5" fill={INK_2} />
      </>
    ),
    rig: { eyeY: 56.5, browY: 48.5, mouthY: 73, veinAt: { x: 76, y: 42 } },
    moods: {
      idle: { eyes: "sly", brows: "flat", mouth: "smirk" },
      smug: { eyes: "closed", brows: "raise", mouth: "smirk" },
    },
  },

  /* 猎卡团首领 — flaming mane, eyepatch, scar, fur-trimmed coat, gold chain. */
  "npc-gang-boss": {
    ground: SUN,
    bg: (
      <>
        <Rays cx={60} cy={56} n={20} r={140} fill={SUN_DEEP} opacity={0.55} spin={0.1} />
        <Sparkles items={[[12, 12, 6], [108, 14, 5], [106, 62, 3.5], [12, 58, 3]]} fill={WHITE} />
      </>
    ),
    shapes: [
      S("M28 66 L23 46 L32 48 L27 28 L41 35 L42 15 L53 28 L60 9 L67 28 L78 15 L79 35 L93 28 L88 48 L97 46 L92 66 Z", CORAL_DEEP),
      S(BODY, VIOLET_DEEP),
      S(NECK, "#c4835a"),
      S(EAR_L, "#d9976a"),
      S(EAR_R, "#d9976a"),
      S(HEAD, "#d9976a"),
      S("M38.6 47 L43.6 34 L49.6 42 L55.6 31.5 L60 41 L64.4 31.5 L70.4 42 L76.4 34 L81.4 47 Q60 38 38.6 47 Z", CORAL_DEEP),
      S("M20 102 L27 88 L33 94 L39 84 L46 92 L52 83 L60 91 L68 83 L74 92 L81 84 L87 94 L93 88 L100 102 Q60 110 20 102 Z", PAPER_3),
    ],
    details: (
      <>
        <path d="M38.8 52 Q50 46 82 41.5" stroke={INK} strokeWidth="1.6" />
        <path d="M43.4 51.6 Q51 49.6 56.6 52.4 L56 60 Q51 63.6 45 60.6 Z" fill={INK} />
        <path d="M71 44 L73 50 M70 62 L72.6 69" stroke={CORAL_DEEP} strokeWidth="1.8" strokeLinecap="round" />
        <path d="M32 98 Q60 108 88 98" stroke={SUN} strokeWidth="1.8" fill="none" strokeDasharray="2.4 1.6" />
      </>
    ),
    rig: { eyeY: 57, browY: 49, mouthY: 72, mouthW: 1.1, hideEye: "l", hideBrow: "l", veinAt: { x: 79, y: 46 } },
    moods: {
      idle: { eyes: "sly", brows: "angry", mouth: "grin" },
      smug: { eyes: "happy", brows: "angry", mouth: "grin" },
    },
    prop: (
      <g className="fp-prop">
        <circle cx="60" cy="109" r="6.4" fill={SUN} stroke={INK} strokeWidth="1.5" />
        <polygon points={star4(60, 109, 4.6)} fill={CORAL_DEEP} />
      </g>
    ),
  },

  /* 绝兹绝拉 — combed blond side part, sharp suit, tie, the pro's cold stare. */
  "npc-tsezguerra": {
    ground: SEA_DEEP,
    bg: (
      <>
        <Stripes fill={SEA} opacity={0.38} w={8} gap={20} />
        <Sparkles items={[[14, 16, 5], [106, 18, 5], [102, 66, 3]]} fill={SEA_HI} />
      </>
    ),
    shapes: [
      S(BODY, INK_2),
      S("M49 86 L60 106 L71 86 Z", WHITE),
      S(NECK, "#e4b896"),
      S(EAR_L, "#f3cfae"),
      S(EAR_R, "#f3cfae"),
      S(HEAD, "#f3cfae"),
      S("M37.6 54 Q35.6 27.6 58 25.6 Q81.6 25.6 82.4 49 L82 55 Q79 41 70 37 Q60 45.5 46 45.5 Q41 48 39.4 56 Z", SUN),
    ],
    details: (
      <>
        <path d="M70 36.2 Q66 30 56.4 27.6" stroke={SUN_DEEP} strokeWidth="1.6" fill="none" strokeLinecap="round" />
        <path d="M45 42 Q55 35 66 34.6" stroke={SUN_HI} strokeWidth="1.6" fill="none" strokeLinecap="round" />
        <path d="M60 89 L57.4 93 L60 109 L62.6 93 Z" fill={CORAL} stroke={INK} strokeWidth="1.2" strokeLinejoin="round" />
        <path d="M40 89 L52 103 L46 106 M80 89 L68 103 L74 106" stroke={NIGHT_500} strokeWidth="1.6" fill="none" strokeLinejoin="round" />
        <path d="M58.4 80 Q60 81.4 61.6 80" stroke={INK} strokeWidth="1" fill="none" />
      </>
    ),
    rig: { eyeY: 57, browY: 49.5, mouthY: 72, browThick: 2.8, browColor: "#b77a12" },
    moods: {
      idle: { eyes: "open", brows: "low", mouth: "flat" },
      smug: { eyes: "sly", brows: "raise", mouth: "smirk" },
      angry: { eyes: "angry", brows: "angry", mouth: "frown", vein: true },
    },
    prop: (
      <g className="fp-prop">
        <path d="M76 98 L90 98 L89 112 L77 112 Z" fill={NIGHT_700} stroke={INK} strokeWidth="1.2" />
        <rect x="79" y="92" width="8" height="10" rx="1" fill={WHITE} stroke={INK} strokeWidth="1.1" transform="rotate(8 83 97)" />
        <polygon points={star4(83.4, 96.4, 2.6)} fill={SEA} />
      </g>
    ),
  },

  /* 根斯 — shaggy bangs, manic grin, a raised palm blooming into a blast. */
  "npc-genthru": {
    ground: CORAL_DEEP,
    bg: (
      <>
        <Burst cx={92} cy={70} r1={46} r2={26} n={12} fill={SUN_DEEP} opacity={0.9} />
        <Burst cx={92} cy={70} r1={30} r2={17} n={10} fill={SUN} />
        <Rays cx={60} cy={60} n={24} r={140} fill={CORAL} opacity={0.4} />
        <Sparkles items={[[14, 14, 5], [26, 100, 4], [8, 52, 3]]} fill={SUN_HI} />
      </>
    ),
    shapes: [
      S("M33 64 Q29 30 50 21 Q72 14 85 30 Q93 46 87 66 L82 58 Q80 41 60 39 Q44 41 38 58 Z", INK_2),
      S(BODY_SLIM, NIGHT_600),
      S(NECK, "#dcab84"),
      S(EAR_L, "#f0c09a"),
      S(EAR_R, "#f0c09a"),
      S(HEAD, "#f0c09a"),
      S("M37.6 54 L39.6 37 Q47.6 27.6 62 27.6 Q78 29.6 82.4 43 L82.4 54 L77.4 45.6 L74.4 52.6 L69.4 43.6 L64.4 51.6 L60 42.6 L55.4 51.6 L51 43.6 L46.4 52.6 L43 45.6 Z", INK_2),
      S("M84 122 L86 94 Q87 88 90 86 L97 86 Q100 88 100 94 L102 122 Z", NIGHT_600),
    ],
    details: (
      <>
        <path d="M46 31 Q56 27 66 29" stroke={NIGHT_500} strokeWidth="1.6" fill="none" strokeLinecap="round" />
        <path d="M45.6 63.6 Q50 65 54.4 63.4 M65.6 63.4 Q70 65 74.4 63.6" stroke={INK} strokeWidth="1" fill="none" opacity="0.55" />
        <path d="M42 96 L50 120 M78 96 L70 120" stroke={NIGHT_500} strokeWidth="1.6" />
      </>
    ),
    rig: { eyeY: 58.5, browY: 51.5, mouthY: 72.5, mouthW: 0.9, eyeScale: 1.06, veinAt: { x: 79, y: 47 } },
    moods: {
      idle: { eyes: "wide", brows: "raise", mouth: "manic" },
      angry: { eyes: "angry", brows: "angry", mouth: "manic", vein: true },
      smug: { eyes: "happy", brows: "raise", mouth: "manic" },
      focus: { eyes: "wide", brows: "angry", mouth: "manic" },
    },
    prop: (
      <g className="fp-prop">
        <path d="M86.6 89 L86 74 Q86 70.6 88.4 70.6 L88.6 63 Q89 60.4 91 60.4 Q93 60.4 93.2 63 L93.4 59.4 Q93.8 57 95.6 57 Q97.6 57.2 97.8 59.6 L98 62.4 Q98.6 60.4 100.4 60.6 Q102.2 61 102 63.4 L101.2 77 Q100.4 85 99 89 Z" fill="#f0c09a" stroke={INK} strokeWidth="1.5" strokeLinejoin="round" />
        <path d="M88.6 70.6 Q87 66 84.4 66.6 Q82.4 67.4 84 71 L86.2 76" fill="#f0c09a" stroke={INK} strokeWidth="1.5" strokeLinejoin="round" />
        <polygon className="fp-blast" points={starN(94.4, 74, 9.5, 4, 8)} fill={SUN} stroke={INK} strokeWidth="1.2" strokeLinejoin="round" />
        <circle cx="94.4" cy="74" r="3" fill={CORAL} />
      </g>
    ),
  },

  /* 河滩上的傲慢集卡客 — tall pompadour, popped collar, flashing a rare card. */
  "npc-collector": {
    ground: PINK,
    bg: (
      <>
        <Bubbles items={[[12, 14, 7], [108, 20, 5], [106, 104, 8], [14, 104, 6], [8, 60, 4]]} fill={WHITE} opacity={0.3} />
        <Rays cx={96} cy={84} n={18} r={80} fill={PINK_DEEP} opacity={0.28} />
        <Sparkles items={[[30, 10, 4], [86, 40, 3.5], [20, 40, 3]]} fill={SUN_HI} />
      </>
    ),
    shapes: [
      S(BODY_SLIM, WHITE),
      S("M30 96 L42 84 L52 94 Z M90 96 L78 84 L68 94 Z", SUN),
      S(NECK, "#e7bc96"),
      S(EAR_L, "#f6d2b0"),
      S(EAR_R, "#f6d2b0"),
      S(HEAD, "#f6d2b0"),
      S("M38 52 Q33 30 45 21 Q58 10 77 16 Q93 22 85 39 Q86 46 82 52 Q77 36 63 36 Q49 36 38 52 Z", VIOLET_DEEP),
    ],
    details: (
      <>
        <path d="M48 22 Q60 15 74 18" stroke={VIOLET} strokeWidth="2.4" fill="none" strokeLinecap="round" />
        <path d="M56 28 Q66 24 76 27" stroke={VIOLET} strokeWidth="1.4" fill="none" strokeLinecap="round" />
        <polygon points={star4(80, 20, 3.4)} fill={WHITE} />
        <path d="M60 92 V122" stroke={PINK} strokeWidth="1.6" strokeDasharray="2 3" />
      </>
    ),
    rig: { eyeY: 57.5, browY: 48.5, mouthY: 72, look: 1.2 },
    moods: {
      idle: { eyes: "sly", brows: "raise", mouth: "smirk" },
      smug: { eyes: "closed", brows: "raise", mouth: "grin" },
    },
    prop: (
      <g className="fp-prop">
        <g transform="rotate(-12 96 92)">
          <rect x="84" y="80" width="18" height="25" rx="2.4" fill={NIGHT_600} stroke={INK} strokeWidth="1.4" />
        </g>
        <g transform="rotate(10 98 90)">
          <rect x="88" y="76" width="18" height="25" rx="2.4" fill={WHITE} stroke={INK} strokeWidth="1.5" />
          <rect x="90.6" y="78.6" width="12.8" height="15" rx="1" fill={VIOLET} />
          <polygon points={star4(97, 86, 4.6)} fill={SUN} />
          <rect x="90.6" y="95" width="12.8" height="3.6" rx="1" fill={VIOLET_DEEP} />
        </g>
        <path d="M86 102 Q84 96 88 94 L94 97 Q97 100 94 103 Z" fill="#f6d2b0" stroke={INK} strokeWidth="1.4" strokeLinejoin="round" />
      </g>
    ),
  },

  /* 荒野巡游的集卡猎人 — wind-swept hair, goggles up, nose plaster, travel cloak. */
  "npc-wanderer": {
    ground: LEAF_DEEP,
    bg: (
      <>
        <LeafFans fill={LEAF} opacity={0.55} />
        <Sparkles items={[[30, 14, 4.5], [92, 46, 3], [14, 62, 3.5], [106, 70, 4]]} fill={LEAF_HI} />
      </>
    ),
    shapes: [
      S(BODY, PAPER_3),
      S("M18 122 L22 100 Q28 92 40 90 L60 112 L80 90 Q92 92 98 100 L102 122 Z", SUN_DEEP),
      S("M36 90 L84 90 L82 96 L60 100 L38 96 Z", BROWN_2),
      S(NECK, "#b0754b"),
      S(EAR_L, "#c58658"),
      S(EAR_R, "#c58658"),
      S(HEAD, "#c58658"),
      S("M36.6 56 L34 44 L39 45 L36.6 33 L45 38 L46 24 L54 33 L60 20 L65 31 L74 22 L74 35 L84 30 L81 42 L86 44 L83.4 56 Q80 42 60 40 Q40 42 36.6 56 Z", "#5a3418"),
      S("M39 42.6 Q60 36 81 42.6 L81 47 Q60 41 39 47 Z", INK_2, { shade: false }),
    ],
    details: (
      <>
        <circle cx="50" cy="40.6" r="5.6" fill={SKY} stroke={INK} strokeWidth="1.5" />
        <circle cx="70" cy="40.6" r="5.6" fill={SKY} stroke={INK} strokeWidth="1.5" />
        <path d="M47.4 38.6 Q49 36.8 51.6 37 M67.4 38.6 Q69 36.8 71.6 37" stroke={WHITE} strokeWidth="1.3" fill="none" strokeLinecap="round" />
        <path d="M60 100 L60 122" stroke={BROWN} strokeWidth="1.6" />
        <circle cx="60" cy="96" r="2.6" fill={SUN} stroke={INK} strokeWidth="1.1" />
      </>
    ),
    rig: { eyeY: 57.5, browY: 50, mouthY: 72 },
    moods: {
      idle: { eyes: "open", brows: "flat", mouth: "smirk" },
      smug: { eyes: "happy", brows: "raise", mouth: "grin" },
    },
    front: (
      <g transform="rotate(-14 60 63)">
        <rect x="54.6" y="61" width="10.8" height="4.4" rx="1.4" fill={WHITE} stroke={INK} strokeWidth="1" />
        <path d="M58.4 62.4 v1.6 M61.6 62.4 v1.6" stroke={INK} strokeWidth="0.8" opacity="0.5" />
      </g>
    ),
  },
};

// One 4 × 2 sheet per rival. Only the active rival needs to be downloaded.
// Explicit frame numbers keep the artwork independent of the debug gallery order.
const FRAMES = { idle: 0, angry: 1, hurt: 2, stun: 3, smug: 4, scared: 5, focus: 6, defeated: 7 };
const SHEETS = {
  "npc-collector": "/art/duel/collector.webp",
  "npc-pickpocket": "/art/duel/pickpocket.webp",
  "npc-rookie": "/art/duel/rookie.webp",
  "npc-forger": "/art/duel/forger.webp",
  "npc-bounty-hunter": "/art/duel/bounty-hunter.webp",
  "npc-gang-boss": "/art/duel/gang-boss.webp",
  "npc-wanderer": "/art/duel/wanderer.webp",
  ...FOE_PORTRAIT_SHEETS,
};

const FALLBACK_KEY = "npc-pickpocket";

export const FOE_PORTRAIT_KEYS = Object.freeze([...new Set([...Object.keys(FOES), ...Object.keys(SHEETS)])]);

function portraitKeyIsKnown(key) {
  return Object.hasOwn(FOES, key) || Boolean(foePortraitSheet(key));
}

// Bisky and Hisoka have raster sheets but no classic vector rig. If an
// imported sheet fails at runtime, keep the portrait stage usable with the
// neutral rookie rig rather than silently treating them as the pickpocket.
function vectorFoeFor(key) {
  return FOES[key] || FOES["npc-rookie"];
}

/** Portrait accent: the ground colour, exposed so the stage can tint itself. */
export function foeAccent(portraitKey) {
  const key = portraitKeyIsKnown(portraitKey) ? portraitKey : FALLBACK_KEY;
  return vectorFoeFor(key).ground;
}

function resolveMood(foe, mood) {
  const key = BASE_MOODS[mood] ? mood : "idle";
  return { ...BASE_MOODS[key], ...(foe.moods?.[key] || {}) };
}

/**
 * Illustrated opponent bust.
 * @param {{ portraitKey?: string, mood?: string, size?: number|string, className?: string, title?: string }} props
 */
export default function FoePortrait({ portraitKey, mood = "idle", size, className = "", title }) {
  const key = portraitKeyIsKnown(portraitKey) ? portraitKey : FALLBACK_KEY;
  const [failedSheet, setFailedSheet] = useState(null);
  const sheet = SHEETS[key];
  const frame = Object.hasOwn(FRAMES, mood) ? FRAMES[mood] : FRAMES.idle;
  const style = size != null ? { width: size, height: size } : undefined;

  return (
    <span
      className={`fp fp--${key.replace(/^npc-/, "")} is-mood-${BASE_MOODS[mood] ? mood : "idle"}${className ? " " + className : ""}`}
      style={style}
      role={title ? "img" : undefined}
      aria-label={title || undefined}
      aria-hidden={title ? undefined : "true"}
    >
      {sheet && failedSheet !== sheet ? (
        <span className="fp-sheet">
          <img
            key={sheet}
            src={sheet}
            alt=""
            draggable={false}
            style={{ transform: `translate(${-(frame % 4) * 25}%, ${-Math.floor(frame / 4) * 50}%)` }}
            onError={() => setFailedSheet(sheet)}
          />
        </span>
      ) : (
        <VectorPortrait foe={vectorFoeFor(key)} mood={mood} />
      )}
    </span>
  );
}

function VectorPortrait({ foe, mood }) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const face = resolveMood(foe, mood);
  const clipId = `fp-clip-${uid}`;
  const grainId = `fp-grain-${uid}`;
  const shaded = foe.shapes.filter((s) => s.shade !== false);
  return (
    <svg className="fp-svg" viewBox="0 0 120 120" preserveAspectRatio="xMidYMid slice" focusable="false">
      <defs>
        <clipPath id={clipId}>
          {shaded.map((s, i) => (
            <path key={i} d={s.d} />
          ))}
        </clipPath>
        <filter id={grainId} x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="0.95" numOctaves="2" seed="7" result="n" />
          <feColorMatrix in="n" type="matrix" values="0 0 0 0 0.09  0 0 0 0 0.07  0 0 0 0 0.18  0 0 0 0.55 -0.18" />
        </filter>
      </defs>

      <rect className="fp-ground" x="-2" y="-2" width="124" height="124" fill={foe.ground} />
      <g className="fp-bg">{foe.bg}</g>

      <g className="fp-figure">
        {foe.shapes.map((s, i) => (
          <path key={i} d={s.d} fill={s.fill} {...(s.line === false ? {} : LINE)} />
        ))}
        <path d={SHADE_SPLIT} fill={INK} opacity="0.2" clipPath={`url(#${clipId})`} />
        {foe.details}
        <Face rig={foe.rig} mood={face} />
        {foe.front}
        {foe.prop}
      </g>

      <rect x="0" y="0" width="120" height="120" filter={`url(#${grainId})`} opacity="0.55" pointerEvents="none" />
    </svg>
  );
}
