/* Greed Island print typography — shared by the pack wrappers and the brand
 * wordmark. Everything here returns plain SVG strings; bake.mjs renders them
 * in headless Chromium with the fonts embedded and saves flat images, so the
 * game never pays for live text effects.
 *
 * Type system (Book! edition, 2026-12 redesign — see docs/art-prompts.md §0.5):
 *   Logo / Latin shout — Luckiest Guy (Apache 2.0): chunky TCG-logo letters
 *                        laid out per glyph with a convex "swell" like classic
 *                        trading-card-game marks.
 *   Chinese display    — Smiley Sans 得意黑 (OFL): a sharp, forward-leaning
 *                        heavy grotesque; reads like modern TCG set titles.
 *   Small numerals     — Lilita One (OFL).
 * Effect stack, back to front, applied to the whole word at once so all
 * glyphs merge into one die-cut sticker silhouette:
 *   hard 3D extrusion → cream outer ring → ink outline → cream keyline →
 *   hard two-tone fill → slanted white gloss band.
 * Fonts are embedded from tools/pack-print/fonts (bake.mjs builds FONT_CSS).
 */

export const LATIN = "'GI Shout', sans-serif";
export const HAN = "'GI Display', sans-serif";
export const NUM = "'GI Numeral', sans-serif";
export const INK = "#16132e";
export const CREAM = "#fff6e0";

let uid = 0;
const nid = (p) => `${p}${++uid}`;
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const f2 = (n) => Number(n).toFixed(2);

/* Per-pack fill palettes: [highlight, top, bottom, bottom-deep, extrusion]. */
export const TITLE_PALETTES = {
  gold: ["#fffbe0", "#ffe14a", "#ffb31f", "#ff861a", "#2a1438"],
  turquoise: ["#f2fffb", "#8ff5e8", "#2fd0c6", "#1593a8", "#0f2440"],
  lime: ["#fbffe0", "#d6f77a", "#7fd23a", "#3f9e3a", "#122a1c"],
  ember: ["#fff4c8", "#ffd36b", "#ff7a3d", "#d6323f", "#2c0f1c"],
  rose: ["#fff0fa", "#ffc4e8", "#ff6ec7", "#c2309a", "#2a0f2c"],
  violet: ["#f7efff", "#dcc0ff", "#a46bff", "#6b3fd6", "#180f38"],
  sunset: ["#fff5cc", "#ffd66a", "#ff9f3a", "#e8612c", "#2a1420"],
  candy: ["#ffffff", "#ffd6ee", "#ff8ccb", "#e0559f", "#2c1030"],
  blood: ["#ffffff", "#ffe0e0", "#ff5a5a", "#b01e2a", "#1c0a12"],
};

/* Accent per palette for small furniture (subtitle pill, rules, sparkles). */
const ACCENT = {
  gold: "#ffd23f", turquoise: "#8ff5e8", lime: "#c9f59b", ember: "#ffb36b", rose: "#ffb8e4",
  violet: "#dcc0ff", sunset: "#ffd66a", candy: "#ffd6ee", blood: "#ff9a9a",
};

/**
 * Sticker stack for a list of glyph runs. `runs` are {attrs, content} pairs
 * describing <text> elements (already positioned); every layer is drawn for
 * every run before the next layer, so outlines never cut into a neighbour's
 * fill. Returns { svg, clipId } — the clip covers the fill for gloss bands.
 */
function sticker({ runs, size, palette, extrude = 9, dx = 0.32, dy = 1, ring = 0.3, outline = 0.2, keyline = 0.085, extrudeStep = 0.013 }) {
  const [hi, top, bot, deep, ext] = palette;
  const g = nid("g");
  const clipId = nid("c");
  const layer = (attrs, ox = 0, oy = 0) =>
    runs.map((r) => `<text ${r.attrs} ${attrs}${ox || oy ? ` transform="translate(${f2(ox)} ${f2(oy)})${r.transform ? " " + r.transform : ""}"` : r.transform ? ` transform="${r.transform}"` : ""}>${r.content}</text>`).join("");
  let out = `<defs>
    <linearGradient id="${g}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${hi}"/><stop offset=".2" stop-color="${top}"/>
      <stop offset=".52" stop-color="${top}"/><stop offset=".52" stop-color="${bot}"/>
      <stop offset="1" stop-color="${deep}"/>
    </linearGradient>
    <clipPath id="${clipId}">${layer("")}</clipPath>
  </defs>`;
  const step = size * extrudeStep;
  for (let i = extrude; i > 0; i--) {
    const c = i > extrude * 0.55 ? INK : ext;
    out += `<g>${layer(`fill="${c}" stroke="${c}" stroke-width="${f2(size * (ring + 0.05))}" stroke-linejoin="round"`, i * step * dx * 3, i * step * dy)}</g>`;
  }
  out += `<g>${layer(`fill="${CREAM}" stroke="${CREAM}" stroke-width="${f2(size * ring)}" stroke-linejoin="round"`)}</g>`;
  out += `<g>${layer(`fill="${INK}" stroke="${INK}" stroke-width="${f2(size * outline)}" stroke-linejoin="round"`)}</g>`;
  out += `<g data-foil>${layer(`fill="none" stroke="${CREAM}" stroke-width="${f2(size * keyline)}" stroke-linejoin="round"`)}</g>`;
  out += `<g data-foil>${layer(`fill="url(#${g})" stroke="${INK}" stroke-width="${f2(size * 0.018)}" stroke-linejoin="round"`)}</g>`;
  return { svg: out, clipId };
}

/** Slanted hard gloss band clipped to the fill (flat, no blur). */
function gloss(clipId, x0, x1, yTop, h) {
  const y1 = yTop + h * 0.16;
  const y2 = yTop + h * 0.36;
  const lift = h * 0.1;
  return `<g clip-path="url(#${clipId})" data-gloss><path d="M${f2(x0)} ${f2(y1)}L${f2(x1)} ${f2(y1 - lift)}L${f2(x1)} ${f2(y2 - lift)}L${f2(x0)} ${f2(y2)}Z" fill="#ffffff" opacity=".4"/></g>`;
}

/** Four-point sparkle star (flat, ink outline). */
export function sparkle(x, y, r, fill = CREAM, rot = 0) {
  const k = r * 0.26;
  return `<path transform="translate(${f2(x)} ${f2(y)}) rotate(${rot})" d="M0 ${-r} L${k} ${-k} L${r} 0 L${k} ${k} L0 ${r} L${-k} ${k} L${-r} 0 L${-k} ${-k} Z"
    fill="${fill}" stroke="${INK}" stroke-width="${f2(Math.max(2, r * 0.16))}" stroke-linejoin="round"/>`;
}

/**
 * Swelling TCG wordmark: glyphs placed one by one (advances from `metrics`),
 * scaled taller toward the centre with a gently arched baseline.
 * metrics: { [char]: advance at font-size 1 } for the LATIN font.
 */
export function swellWord({ text, cx, baseline, size, metrics, swell = 0.34, arch = 0.06, tracking = 0.02, palette = TITLE_PALETTES.gold, extrude = 8 }) {
  const chars = [...text];
  const adv = chars.map((c) => (metrics[c] ?? 0.55) * size + (c === " " ? -size * 0.08 : size * tracking));
  const total = adv.reduce((a, b) => a + b, 0) - size * tracking;
  let x = cx - total / 2;
  const half = total / 2;
  const runs = [];
  let maxH = 0;
  chars.forEach((c, i) => {
    const w = adv[i];
    const mid = x + (metrics[c] ?? 0.55) * size / 2;
    const u = Math.max(-1, Math.min(1, (mid - cx) / half));
    const sy = 1 + swell * (1 - u * u);
    const by = baseline - arch * size * (1 - u * u) * 0.0 + arch * size * u * u;
    const rot = u * 4.5;
    maxH = Math.max(maxH, size * 0.78 * sy);
    if (c !== " ") {
      runs.push({
        attrs: `x="0" y="0" font-family="${LATIN}" font-size="${size}" text-anchor="middle"`,
        transform: `translate(${f2(mid)} ${f2(by)}) rotate(${f2(rot)}) scale(1 ${f2(sy)})`,
        content: esc(c),
      });
    }
    x += w;
  });
  const { svg, clipId } = sticker({ runs, size, palette, extrude, ring: 0.26, outline: 0.17, keyline: 0.07 });
  return {
    svg: svg + gloss(clipId, cx - half - 40, cx + half + 40, baseline - maxH, maxH),
    width: total,
    height: maxH,
  };
}

/** Pack top lockup: swelling GREED ISLAND + 贪婪之岛 ribbon with compass medallion. */
export function packLogo({ cx, top, width = 660, markHref, metrics }) {
  const size = 122;
  const word = swellWord({ text: "GREED ISLAND", cx, baseline: top + 122, size, metrics, swell: 0.42, arch: 0.1 });
  const s = Math.min(1, width / (word.width + size * 0.4));
  const ribbonY = top + 156;
  const rw = 360, rh = 46;
  const ribbonCol = "#c2304a", ribbonHi = "#ef5a6e", ribbonTail = "#7a1f35";
  const ribbon = `
    <path d="M${cx - rw / 2 - 34} ${ribbonY + 10} l34 -6 v${rh} l-34 6 l14 -${rh / 2 + 3} Z" fill="${ribbonTail}" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>
    <path d="M${cx + rw / 2 + 34} ${ribbonY + 10} l-34 -6 v${rh} l34 6 l-14 -${rh / 2 + 3} Z" fill="${ribbonTail}" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>
    <path d="M${cx - rw / 2} ${ribbonY} Q${cx} ${ribbonY + 12} ${cx + rw / 2} ${ribbonY} V${ribbonY + rh} Q${cx} ${ribbonY + rh + 12} ${cx - rw / 2} ${ribbonY + rh} Z" fill="${ribbonCol}" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>
    <path d="M${cx - rw / 2 + 6} ${ribbonY + 6} Q${cx} ${ribbonY + 17} ${cx + rw / 2 - 6} ${ribbonY + 6} V${ribbonY + 15} Q${cx} ${ribbonY + 26} ${cx - rw / 2 + 6} ${ribbonY + 15} Z" fill="${ribbonHi}"/>
    <text x="${cx - 58}" y="${ribbonY + 36}" text-anchor="end" font-family="${HAN}" font-size="34" letter-spacing="6" fill="${CREAM}" stroke="${INK}" stroke-width="7" paint-order="stroke" stroke-linejoin="round">贪婪</text>
    <text x="${cx + 62}" y="${ribbonY + 36}" text-anchor="start" font-family="${HAN}" font-size="34" letter-spacing="6" fill="${CREAM}" stroke="${INK}" stroke-width="7" paint-order="stroke" stroke-linejoin="round">之岛</text>`;
  const medal = markHref
    ? `<circle cx="${cx}" cy="${ribbonY + rh / 2 + 4}" r="44" fill="${CREAM}" stroke="${INK}" stroke-width="5"/>
       <image href="${markHref}" x="${cx - 38}" y="${ribbonY + rh / 2 + 4 - 38}" width="76" height="76"/>`
    : "";
  return `<g data-logo>
    ${ribbon}
    <g transform="translate(${cx} ${top + 122}) scale(${f2(s)}) translate(${-cx} ${-(top + 122)})">${word.svg}</g>
    ${medal}
    ${sparkle(cx - (word.width * s) / 2 - 6, top + 40, 17)}${sparkle(cx + (word.width * s) / 2 + 2, top + 30, 22, "#ffe14a", 10)}
  </g>`;
}

/**
 * Pack title: one clean Smiley Sans line (auto-fit by the page script) with a
 * Latin set name in a pill above it — the way TCG boosters label their sets.
 */
export function packTitle({ text, subtitle, cx, cy, maxWidth, size = 140, palette, paletteName = "gold" }) {
  const accent = ACCENT[paletteName] || "#ffd23f";
  const runs = [{ attrs: `x="${cx}" y="${cy}" text-anchor="middle" font-family="${HAN}" font-size="${size}" letter-spacing="${f2(size * 0.01)}"`, content: esc(text) }];
  const { svg, clipId } = sticker({ runs, size, palette, extrude: 10, ring: 0.27, outline: 0.17, keyline: 0.065, dx: 0.4 });
  const capTop = cy - size * 0.84;
  const titleSvg = svg + gloss(clipId, cx - maxWidth, cx + maxWidth, capTop, size * 0.9);
  let sub = "";
  if (subtitle) {
    const subSize = 34;
    const pillY = capTop - 54;
    sub = `<g data-subtitle>
      <rect data-pill x="${cx - 150}" y="${pillY - subSize * 0.62}" width="300" height="${subSize * 1.24}" rx="${subSize * 0.62}" fill="${INK}" stroke="${accent}" stroke-width="4"/>
      <text data-subtext x="${cx}" y="${pillY + subSize * 0.36}" text-anchor="middle" font-family="${LATIN}" font-size="${subSize}" letter-spacing="3.5" fill="${accent}">${esc(subtitle)}</text>
    </g>`;
  }
  return `<g data-title>
    ${sub}
    <g data-fit="${maxWidth}" data-cx="${cx}" data-cy="${cy - size * 0.4}" transform="rotate(-3 ${cx} ${cy})">${titleSvg}</g>
  </g>`;
}

/** Horizontal header lockup: compass emblem + swelling wordmark, fits w×h. */
export function inlineLogo({ markHref, metrics, width = 800, height = 200 }) {
  const size = 124;
  const markW = 168;
  const cx = markW + (width - markW) / 2 + 6;
  const word = swellWord({ text: "GREED ISLAND", cx, baseline: height / 2 + size * 0.42, size, metrics, swell: 0.36, arch: 0.09, extrude: 7 });
  const s = Math.min(1, (width - markW - 40) / word.width);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
    <g transform="translate(${cx} ${height / 2}) scale(${f2(s)}) translate(${-cx} ${-height / 2})">${word.svg}</g>
    <circle cx="${markW / 2 + 6}" cy="${height / 2}" r="${markW / 2 - 4}" fill="${CREAM}" stroke="${INK}" stroke-width="7"/>
    <image href="${markHref}" x="${18}" y="${height / 2 - (markW - 24) / 2}" width="${markW - 24}" height="${markW - 24}"/>
    ${sparkle(width - 26, 30, 18, "#ffe14a", 10)}${sparkle(markW + 10, 26, 12)}
  </svg>`;
}

/** Bottom "卡池选览 / 固定收录" panel. cards: [{id, name, thumb}] */
export function poolPanel({ label, count, cards, x = 150, y = 1222, w = 724, accent = "#ffd23f" }) {
  const right = x + w;
  let out = `
    <rect x="${x}" y="${y + 18}" width="${label.length * 32 + 36}" height="46" rx="23" fill="${INK}" stroke="${accent}" stroke-width="3.5"/>
    <text x="${x + 18 + label.length * 16}" y="${y + 51}" text-anchor="middle" font-family="${HAN}" font-size="30" letter-spacing="2" fill="${accent}">${esc(label)}</text>
    <path d="M${x + label.length * 32 + 52} ${y + 41}H${right - 150}" stroke="${accent}" stroke-width="3" stroke-linecap="round" stroke-dasharray="2 10" opacity=".85"/>
    <text x="${right}" y="${y + 55}" text-anchor="end" font-family="${HAN}" font-size="30" fill="${CREAM}" stroke="${INK}" stroke-width="7" paint-order="stroke" stroke-linejoin="round">内含 <tspan font-family="${NUM}" font-size="50" fill="#ffd23f">${count}</tspan> 张</text>`;
  const colW = cards.length > 1 ? w / 2 : w;
  cards.forEach((card, i) => {
    const cx0 = x + i * colW;
    const ty = y + 84, tw = 112, th = 84;
    const tilt = i % 2 ? 3 : -3;
    const clip = nid("th");
    out += `<g transform="rotate(${tilt} ${cx0 + tw / 2} ${ty + th / 2})">
        <rect x="${cx0 + 4}" y="${ty + 6}" width="${tw}" height="${th}" rx="8" fill="${INK}"/>
        <rect x="${cx0 - 3}" y="${ty - 3}" width="${tw + 6}" height="${th + 6}" rx="9" fill="${CREAM}" stroke="${INK}" stroke-width="3.5"/>
        <clipPath id="${clip}"><rect x="${cx0 + 3}" y="${ty + 3}" width="${tw - 6}" height="${th - 6}" rx="5"/></clipPath>
        <image href="${card.thumb}" x="${cx0 + 3}" y="${ty + 3}" width="${tw - 6}" height="${th - 6}" preserveAspectRatio="xMidYMid slice" clip-path="url(#${clip})"/>
      </g>
      <text x="${cx0 + tw + 22}" y="${ty + 30}" font-family="${NUM}" font-size="30" letter-spacing="1" fill="${accent}" stroke="${INK}" stroke-width="7" paint-order="stroke">№ ${esc(card.id)}</text>
      <text x="${cx0 + tw + 20}" y="${ty + 76}" font-family="${HAN}" font-size="${card.name.length > 5 ? 34 : 40}" fill="${CREAM}" stroke="${INK}" stroke-width="8" paint-order="stroke" stroke-linejoin="round">${esc(card.name)}</text>`;
  });
  return `<g data-panel>${out}</g>`;
}

/** In-page script: auto-fit [data-fit] groups and size subtitle pills. */
export const FIT_SCRIPT = `
(async () => {
  await document.fonts.ready;
  for (const g of document.querySelectorAll('[data-fit]')) {
    const max = +g.dataset.fit, cx = +g.dataset.cx, cy = +g.dataset.cy;
    const gl = [...g.querySelectorAll('[data-gloss]')];
    gl.forEach((x) => x.style.display = 'none');
    const bb = g.getBBox();
    gl.forEach((x) => x.style.display = '');
    const s = Math.min(1, max / bb.width);
    const prev = g.getAttribute('transform') || '';
    g.setAttribute('transform', prev + ' translate(' + cx + ' ' + cy + ') scale(' + s + ') translate(' + (-cx) + ' ' + (-cy) + ')');
  }
  for (const sub of document.querySelectorAll('[data-subtitle]')) {
    const t = sub.querySelector('[data-subtext]'), r = sub.querySelector('[data-pill]');
    const w = t.getComputedTextLength() + 56;
    const cx = +t.getAttribute('x');
    r.setAttribute('x', cx - w / 2); r.setAttribute('width', w);
  }
  document.body.dataset.ready = '1';
})();
`;
