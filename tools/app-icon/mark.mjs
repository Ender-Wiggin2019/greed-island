/* Greed Island brand mark primitives — shared by the app icon
 * (tools/app-icon/build.mjs) and the pack / wordmark typesetting
 * (tools/pack-print/). Plain SVG strings, Island Pop colours resolved. */

/* Island Pop tokens (src/styles/tokens.css), resolved — a standalone SVG has no var(). */
export const C = {
  ink: "#16132e",
  night950: "#120c33",
  night900: "#1a1247",
  night800: "#22185c",
  night700: "#2d2075",
  night600: "#3b2a92",
  night500: "#4d38b3",
  night400: "#6a52d6",
  cream: "#fff6e0",
  paper: "#fffaf0",
  paper2: "#f8ecd0",
  paper3: "#efdcb2",
  sun: "#ffd23f",
  sunHi: "#ffe98a",
  sunDeep: "#ffab1f",
  coral: "#ff5d5d",
  coralHi: "#ff8f8a",
  coralDeep: "#d63a4a",
  sea: "#24c8c0",
  seaHi: "#8ff5e8",
  seaDeep: "#128f9e",
  leaf: "#6bd35a",
  leafHi: "#c9f59b",
  leafDeep: "#2f9a4a",
  pinkDeep: "#c2309a",
};

export const f = (n) => Number(n.toFixed(2));

/** Four-point sparkle centred on (x, y). */
export function spark(x, y, r, waist = 0.26) {
  const w = r * waist;
  return `M${f(x)} ${f(y - r)}L${f(x + w)} ${f(y - w)}L${f(x + r)} ${f(y)}L${f(x + w)} ${f(y + w)}L${f(x)} ${f(y + r)}L${f(x - w)} ${f(y + w)}L${f(x - r)} ${f(y)}L${f(x - w)} ${f(y - w)}Z`;
}

/** Alternating ray wedges around (cx, cy). */
export function rays(cx, cy, radius, count, offset = 0) {
  const step = (Math.PI * 2) / count;
  let d = "";
  for (let i = 0; i < count; i += 2) {
    const a0 = offset + i * step;
    const a1 = a0 + step;
    d += `M${cx} ${cy}L${f(cx + Math.cos(a0) * radius)} ${f(cy + Math.sin(a0) * radius)}L${f(cx + Math.cos(a1) * radius)} ${f(cy + Math.sin(a1) * radius)}Z`;
  }
  return d;
}

/** Compass arrow: a long diamond pointing up from the centre, split light/dark. */
function arrowHalves(len, half) {
  return {
    light: `M0 ${-len}L${-half} ${-half * 1.05}L0 0Z`,
    dark: `M0 ${-len}L${half} ${-half * 1.05}L0 0Z`,
    outline: `M0 ${-len}L${half} ${-half * 1.05}L0 0L${-half} ${-half * 1.05}Z`,
  };
}

/* ---------------------------------------------------------------------------
 * Island compass — redraw of the old island-mark (four arrows through a
 * ringed disc, green rings round a cream eye) in Island Pop colours.
 * Centred at 0,0; arrows reach r 150, the disc is r 112.
 * ------------------------------------------------------------------------- */
export function compass({ id, simple = false }) {
  const sw = simple ? 11 : 7;
  const ticks = [];
  if (!simple) {
    for (let i = 0; i < 24; i += 1) {
      if (i % 6 === 0) continue; // the arrows sit there
      const a = (i / 24) * Math.PI * 2;
      const r0 = i % 3 === 0 ? 86 : 90;
      ticks.push(`M${f(Math.cos(a) * r0)} ${f(Math.sin(a) * r0)}L${f(Math.cos(a) * 97)} ${f(Math.sin(a) * 97)}`);
    }
  }
  const main = arrowHalves(162, 40);
  const diag = arrowHalves(96, 20);
  const arrow = (rot, a, light, dark) =>
    `<g transform="rotate(${rot})"><path d="${a.light}" fill="${light}"/><path d="${a.dark}" fill="${dark}"/><path d="${a.outline}" fill="none" stroke="${C.ink}" stroke-width="${sw}" stroke-linejoin="round"/></g>`;
  return `
    <g>
      <circle r="114" fill="${C.ink}" transform="translate(0 10)"/>
      <circle r="114" fill="${C.night700}" stroke="${C.ink}" stroke-width="${sw}"/>
      <circle r="99" fill="none" stroke="${C.sun}" stroke-width="${simple ? 20 : 16}"/>
      ${simple ? "" : `<circle r="99" fill="none" stroke="${C.ink}" stroke-width="2.6" stroke-dasharray="3 13"/>`}
      ${simple ? "" : `<circle r="84" fill="${C.night500}" stroke="${C.ink}" stroke-width="5"/>`}
      ${simple ? "" : `<clipPath id="${id}-eye"><circle r="82"/></clipPath>
      <path d="${rays(0, 0, 90, 24, 0)}" fill="${C.night400}" opacity="0.7" clip-path="url(#${id}-eye)"/>
      <path d="${ticks.join("")}" stroke="${C.ink}" stroke-width="4" stroke-linecap="round"/>`}
      ${simple ? "" : [45, 135, 225, 315].map((r) => arrow(r, diag, C.cream, C.paper3)).join("")}
      ${[0, 90, 180, 270].map((r) => arrow(r, main, C.sunHi, C.sunDeep)).join("")}
      <circle r="40" fill="${C.leaf}" stroke="${C.ink}" stroke-width="${sw}"/>
      <circle r="27" fill="${C.leafDeep}"/>
      <circle r="21" fill="${C.cream}" stroke="${C.ink}" stroke-width="${simple ? 7 : 5}"/>
      ${simple ? "" : `<circle cx="-12" cy="-14" r="6" fill="${C.leafHi}"/><circle cx="-5" cy="-6" r="5" fill="#fff"/>`}
    </g>`;
}

/** Standalone compass medallion SVG (viewBox fits the arrows). */
export function compassSvg({ id = "gim", simple = false, size = 256 } = {}) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="-170 -170 340 350">${compass({ id, simple })}</svg>`;
}
