/* Greed Island print typography — shared by the pack wrappers and the brand
 * wordmark. Everything here returns plain SVG strings; bake.mjs renders them
 * in headless Chromium with the fonts embedded and saves flat images, so the
 * game never pays for live text effects.
 *
 * Type system (Book! edition, 2026-12 pack redesign — docs/art-prompts.md §0.5):
 *   Chinese set name — Noto Sans SC Black (Source Han Sans, OFL), upright: the
 *                      heavy 黑体 of Chinese-edition TCG booster titles.
 *                      Built by make-title-font.py.
 *   Logo / Latin     — Luckiest Guy (Apache 2.0), laid out per glyph with a
 *                      convex "swell" like classic trading-card-game marks.
 *   Numerals         — Lilita One (OFL).
 * Effect stack ("foil plate"), back to front, applied to the whole word so
 * all glyphs merge into one die-cut silhouette:
 *   hard 3D extrusion → cream outer ring → ink outline → banded metallic fill
 *   with a lit bevel (feSpecularLighting) → slanted gloss band.
 * Only the metallic fill is marked data-foil: it is what the game makes shimmer.
 * The compass medallion is the vector mark shared with the app icon
 * (tools/app-icon/mark.mjs).
 */
import { compass } from "../app-icon/mark.mjs";

export const LATIN = "'GI Shout', sans-serif";
export const HAN = "'GI Title', sans-serif";
export const NUM = "'GI Numeral', sans-serif";
export const INK = "#16132e";
export const CREAM = "#fff6e0";

let uid = 0;
const nid = (p) => `${p}${++uid}`;
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const f2 = (n) => Number(n).toFixed(2);

/* Per-pack metal palettes: [highlight, top, bottom, bottom-deep, extrusion]. */
export const TITLE_PALETTES = {
  gold: ["#fffbe0", "#ffe14a", "#ffb31f", "#e8740f", "#2a1438"],
  turquoise: ["#f2fffb", "#8ff5e8", "#2fd0c6", "#127f99", "#0f2440"],
  lime: ["#fbffe0", "#d6f77a", "#7fd23a", "#2f8a36", "#122a1c"],
  ember: ["#fff4c8", "#ffd36b", "#ff7a3d", "#c42a38", "#2c0f1c"],
  rose: ["#fff0fa", "#ffc4e8", "#ff6ec7", "#b02a8c", "#2a0f2c"],
  violet: ["#f7efff", "#dcc0ff", "#a46bff", "#5a32c4", "#180f38"],
  sunset: ["#fff5cc", "#ffd66a", "#ff9f3a", "#d6522a", "#2a1420"],
  candy: ["#ffffff", "#ffd6ee", "#ff8ccb", "#d0468f", "#2c1030"],
  blood: ["#ffffff", "#ffe0e0", "#ff5a5a", "#9c1824", "#1c0a12"],
  azure: ["#f2fbff", "#c4ecff", "#5cb8ff", "#2560d0", "#0c1a3c"],
  royal: ["#fffbe6", "#ffe27a", "#4f8bff", "#2340b8", "#0b1440"],
  prism: ["#ffffff", "#ffe57a", "#ff8fd8", "#7f5bf0", "#140a26"],
};

/* Accent per palette for small furniture (subtitle pill, footer plate). */
export const ACCENT = {
  gold: "#ffd23f", turquoise: "#8ff5e8", lime: "#c9f59b", ember: "#ffb36b", rose: "#ffb8e4",
  violet: "#dcc0ff", sunset: "#ffd66a", candy: "#ffd6ee", blood: "#ff9a9a",
  azure: "#a8dcff", royal: "#ffe27a", prism: "#ffe7a3",
};

/** Banded metallic gradient (top light, dark horizon line, bright reflection, deep foot). */
/* objectBoundingBox: each glyph run (incl. per-glyph transformed logo letters) gets the full band. */
function metalGradient(id, [hi, top, bot, deep]) {
  return `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="${hi}"/><stop offset=".2" stop-color="${top}"/>
    <stop offset=".47" stop-color="${bot}"/><stop offset=".5" stop-color="${deep}"/>
    <stop offset=".58" stop-color="${top}"/><stop offset=".84" stop-color="${bot}"/>
    <stop offset="1" stop-color="${deep}"/>
  </linearGradient>`;
}

/** Lit bevel: blurred alpha as a height map, specular from the upper left. */
function bevelFilter(id, size, strength = 0.7) {
  return `<filter id="${id}" x="-8%" y="-12%" width="116%" height="124%" color-interpolation-filters="sRGB">
    <feGaussianBlur in="SourceAlpha" stdDeviation="${f2(size * 0.028)}" result="h"/>
    <feSpecularLighting in="h" surfaceScale="${f2(size * 0.05)}" specularConstant="1" specularExponent="24" lighting-color="#ffffff" result="s">
      <feDistantLight azimuth="235" elevation="50"/>
    </feSpecularLighting>
    <feComposite in="s" in2="SourceAlpha" operator="in" result="si"/>
    <feComposite in="SourceGraphic" in2="si" operator="arithmetic" k1="0" k2="1" k3="${strength}" k4="0"/>
  </filter>`;
}

/**
 * Foil plate for a list of glyph runs ({attrs, content, transform?}, already
 * positioned). Every layer is drawn for every run before the next layer, so
 * outlines never cut into a neighbour's fill. Returns { svg, clipId }.
 */
function foilPlate({ runs, size, palette, extrude = 10, dx = 0.4, dy = 1, ring = 0.27, outline = 0.13, extrudeStep = 0.012, bevel = 0.7 }) {
  const ext = palette[4];
  const g = nid("g");
  const fx = nid("fx");
  const clipId = nid("c");
  const layer = (attrs, ox = 0, oy = 0) =>
    runs.map((r) => {
      const t = [ox || oy ? `translate(${f2(ox)} ${f2(oy)})` : "", r.transform || ""].filter(Boolean).join(" ");
      return `<text ${r.attrs} ${attrs}${t ? ` transform="${t}"` : ""}>${r.content}</text>`;
    }).join("");
  let out = `<defs>${metalGradient(g, palette)}${bevelFilter(fx, size, bevel)}<clipPath id="${clipId}">${layer("")}</clipPath></defs>`;
  const step = size * extrudeStep;
  for (let i = extrude; i > 0; i--) {
    const c = i > extrude * 0.5 ? INK : ext;
    out += `<g>${layer(`fill="${c}" stroke="${c}" stroke-width="${f2(size * (ring + 0.04))}" stroke-linejoin="round"`, i * step * dx * 2.4, i * step * dy)}</g>`;
  }
  out += `<g>${layer(`fill="${CREAM}" stroke="${CREAM}" stroke-width="${f2(size * ring)}" stroke-linejoin="round"`)}</g>`;
  out += `<g>${layer(`fill="${INK}" stroke="${INK}" stroke-width="${f2(size * outline)}" stroke-linejoin="round"`)}</g>`;
  out += `<g data-foil filter="url(#${fx})">${layer(`fill="url(#${g})"`)}</g>`;
  return { svg: out, clipId };
}

/** Slanted gloss band clipped to the fill. */
function gloss(clipId, x0, x1, yTop, h, opacity = 0.32) {
  const y1 = yTop + h * 0.08;
  const y2 = yTop + h * 0.26;
  const lift = h * 0.14;
  return `<g clip-path="url(#${clipId})" data-gloss><path d="M${f2(x0)} ${f2(y1)}L${f2(x1)} ${f2(y1 - lift)}L${f2(x1)} ${f2(y2 - lift)}L${f2(x0)} ${f2(y2)}Z" fill="#ffffff" opacity="${opacity}"/></g>`;
}

/** Four-point sparkle star (flat, ink outline). */
export function sparkle(x, y, r, fill = CREAM, rot = 0) {
  const k = r * 0.26;
  return `<path transform="translate(${f2(x)} ${f2(y)}) rotate(${rot})" d="M0 ${-r} L${k} ${-k} L${r} 0 L${k} ${k} L0 ${r} L${-k} ${k} L${-r} 0 L${-k} ${-k} Z"
    fill="${fill}" stroke="${INK}" stroke-width="${f2(Math.max(2, r * 0.16))}" stroke-linejoin="round"/>`;
}

/** The vector compass medallion centred on (cx, cy), arrow tips at radius r. */
export function compassMark(cx, cy, r) {
  const s = r / 162;
  return `<g transform="translate(${f2(cx)} ${f2(cy)}) scale(${f2(s)})">${compass({ id: nid("cm") })}</g>`;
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
    const mid = x + ((metrics[c] ?? 0.55) * size) / 2;
    const u = Math.max(-1, Math.min(1, (mid - cx) / half));
    const sy = 1 + swell * (1 - u * u);
    const by = baseline + arch * size * u * u;
    maxH = Math.max(maxH, size * 0.78 * sy);
    if (c !== " ") {
      runs.push({
        attrs: `x="0" y="0" font-family="${LATIN}" font-size="${size}" text-anchor="middle"`,
        transform: `translate(${f2(mid)} ${f2(by)}) rotate(${f2(u * 4.5)}) scale(1 ${f2(sy)})`,
        content: esc(c),
      });
    }
    x += adv[i];
  });
  const { svg, clipId } = foilPlate({ runs, size, palette, extrude, ring: 0.25, outline: 0.14, bevel: 0.6 });
  return {
    svg: svg + gloss(clipId, cx - half - 40, cx + half + 40, baseline - maxH, maxH, 0.28),
    width: total,
    height: maxH,
  };
}

/** Pack top lockup: swelling GREED ISLAND + 贪婪之岛 ribbon with the compass medallion. */
export function packLogo({ cx, top, width = 660, metrics }) {
  const size = 122;
  const base = top + 122;
  const word = swellWord({ text: "GREED ISLAND", cx, baseline: base, size, metrics, swell: 0.42, arch: 0.1 });
  const s = Math.min(1, width / (word.width + size * 0.4));
  const ribbonY = top + 154;
  const rw = 392, rh = 52;
  const col = "#c2304a", hi = "#ef5a6e", tail = "#7a1f35";
  const han = (x, anchor, t) =>
    `<text x="${x}" y="${ribbonY + 39}" text-anchor="${anchor}" font-family="${HAN}" font-size="35" letter-spacing="7" fill="${CREAM}" stroke="${INK}" stroke-width="8" paint-order="stroke" stroke-linejoin="round">${t}</text>`;
  const ribbon = `
    <path d="M${cx - rw / 2 - 36} ${ribbonY + 10} l36 -6 v${rh} l-36 6 l15 -${rh / 2 + 3} Z" fill="${tail}" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>
    <path d="M${cx + rw / 2 + 36} ${ribbonY + 10} l-36 -6 v${rh} l36 6 l-15 -${rh / 2 + 3} Z" fill="${tail}" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>
    <path d="M${cx - rw / 2} ${ribbonY} Q${cx} ${ribbonY + 12} ${cx + rw / 2} ${ribbonY} V${ribbonY + rh} Q${cx} ${ribbonY + rh + 12} ${cx - rw / 2} ${ribbonY + rh} Z" fill="${col}" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>
    <path d="M${cx - rw / 2 + 6} ${ribbonY + 6} Q${cx} ${ribbonY + 17} ${cx + rw / 2 - 6} ${ribbonY + 6} V${ribbonY + 15} Q${cx} ${ribbonY + 26} ${cx - rw / 2 + 6} ${ribbonY + 15} Z" fill="${hi}"/>
    ${han(cx - 62, "end", "贪婪")}${han(cx + 68, "start", "之岛")}`;
  return `<g data-logo>
    ${ribbon}
    <g transform="translate(${cx} ${base}) scale(${f2(s)}) translate(${-cx} ${-base})">${word.svg}</g>
    ${compassMark(cx, ribbonY + rh / 2 + 4, 58)}
    ${sparkle(cx - (word.width * s) / 2 - 6, top + 40, 17)}${sparkle(cx + (word.width * s) / 2 + 2, top + 30, 22, "#ffe14a", 10)}
  </g>`;
}

/**
 * Pack title: one upright Black-weight line (auto-fit by the page script) with
 * the Latin series name in a pill above it, the way TCG boosters label sets.
 * `flourish` (premium packs) adds sparkles around the title.
 */
export function packTitle({ text, subtitle, cx, cy, maxWidth, size = 160, palette, paletteName = "gold", flourish = false }) {
  const accent = ACCENT[paletteName] || "#ffd23f";
  const runs = [{ attrs: `x="${cx}" y="${cy}" text-anchor="middle" font-family="${HAN}" font-size="${size}" letter-spacing="${f2(size * 0.02)}"`, content: esc(text) }];
  const capTop = cy - size * 0.86;
  const { svg, clipId } = foilPlate({ runs, size, palette, extrude: 11, ring: 0.26, outline: 0.12 });
  const titleSvg = svg + gloss(clipId, cx - maxWidth, cx + maxWidth, capTop, size * 0.96);
  let sub = "";
  if (subtitle) {
    const subSize = 32;
    const pillY = capTop - 62;
    sub = `<g data-subtitle>
      <rect data-pill x="${cx - 150}" y="${pillY - subSize * 0.66 + 5}" width="300" height="${subSize * 1.32}" rx="${subSize * 0.66}" fill="${INK}" opacity=".6"/>
      <rect data-pill x="${cx - 150}" y="${pillY - subSize * 0.66}" width="300" height="${subSize * 1.32}" rx="${subSize * 0.66}" fill="${INK}" stroke="${accent}" stroke-width="4"/>
      <text data-subtext x="${cx}" y="${pillY + subSize * 0.38}" text-anchor="middle" font-family="${LATIN}" font-size="${subSize}" letter-spacing="4" fill="${accent}">${esc(subtitle)}</text>
    </g>`;
  }
  let stars = "";
  if (flourish) {
    const half = Math.min(maxWidth, [...text].length * size * 1.04) / 2 + size * 0.26;
    stars = `<g data-flourish>
      ${sparkle(cx - half - 30, cy - size * 0.7, size * 0.2, palette[1], -8)}
      ${sparkle(cx - half - 6, cy - size * 0.08, size * 0.1, CREAM, 12)}
      ${sparkle(cx + half + 26, cy - size * 0.32, size * 0.24, CREAM, 6)}
      ${sparkle(cx + half - 4, capTop - size * 0.1, size * 0.11, palette[2], -10)}
    </g>`;
  }
  return `<g data-title>
    ${sub}
    ${stars}
    <g data-fit="${maxWidth}" data-cx="${cx}" data-cy="${cy - size * 0.4}">${titleSvg}</g>
  </g>`;
}

/** Fanned two-card glyph for the footer plate, centred on (x, y). */
function cardsGlyph(x, y, accent) {
  const card = (rot, dx, fill) =>
    `<g transform="translate(${x + dx} ${y}) rotate(${rot})"><rect x="-13" y="-18" width="26" height="36" rx="4" fill="${fill}" stroke="${INK}" stroke-width="3.5"/><path d="M0 -8L2.6 -2.6L8 0L2.6 2.6L0 8L-2.6 2.6L-8 0L-2.6 -2.6Z" fill="${INK}" opacity=".55"/></g>`;
  return card(-14, -7, CREAM) + card(10, 7, accent);
}

/**
 * Footer plate: card count only — packs never preview their contents.
 * `promo` (gift packs) adds a 非卖品 chip. Width is fitted by FIT_SCRIPT.
 */
export function packFooter({ count, cx, cy, accent = "#ffd23f", promo = false, palette = TITLE_PALETTES.gold }) {
  const h = 66;
  const num = nid("n");
  const chip = promo
    ? `<g data-chip><rect x="0" y="${cy - 19}" width="96" height="38" rx="9" fill="#d63a4a" stroke="${CREAM}" stroke-width="3"/>
       <text x="48" y="${cy + 10}" text-anchor="middle" font-family="${HAN}" font-size="25" letter-spacing="2" fill="${CREAM}">非卖品</text></g>`
    : "";
  return `<g data-panel data-plate="${cx}">
    <defs>${metalGradient(num, palette)}</defs>
    <rect data-plate-bg x="${cx - 200}" y="${cy - h / 2 + 6}" width="400" height="${h}" rx="${h / 2}" fill="${INK}" opacity=".55"/>
    <rect data-plate-bg x="${cx - 200}" y="${cy - h / 2}" width="400" height="${h}" rx="${h / 2}" fill="${INK}" stroke="${accent}" stroke-width="4"/>
    <g data-plate-row>
      ${chip}
      <g data-glyph>${cardsGlyph(20, cy, accent)}</g>
      <text data-flow y="${cy + 11}" font-family="${HAN}" font-size="31" letter-spacing="2" fill="${CREAM}">每包含</text>
      <text data-flow data-gap="6" y="${cy + 17}" font-family="${NUM}" font-size="54" fill="url(#${num})" stroke="${INK}" stroke-width="2">${esc(count)}</text>
      <text data-flow data-gap="6" y="${cy + 11}" font-family="${HAN}" font-size="31" letter-spacing="2" fill="${CREAM}">张卡牌</text>
    </g>
  </g>`;
}

/** Horizontal header lockup: compass emblem + swelling wordmark, fits w×h. */
export function inlineLogo({ metrics, width = 800, height = 200 }) {
  const size = 124;
  const markW = 176;
  const cx = markW + (width - markW) / 2 + 2;
  const word = swellWord({ text: "GREED ISLAND", cx, baseline: height / 2 + size * 0.42, size, metrics, swell: 0.36, arch: 0.09, extrude: 7 });
  const s = Math.min(1, (width - markW - 36) / word.width);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
    <g transform="translate(${cx} ${height / 2}) scale(${f2(s)}) translate(${-cx} ${-height / 2})">${word.svg}</g>
    ${compassMark(markW / 2 + 4, height / 2 - 4, markW / 2 - 4)}
    ${sparkle(width - 26, 30, 18, "#ffe14a", 10)}${sparkle(markW + 6, 28, 12)}
  </svg>`;
}

/** In-page script: auto-fit [data-fit] groups, size subtitle pills, lay out footer plates. */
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
    const t = sub.querySelector('[data-subtext]');
    const w = t.getComputedTextLength() + 60;
    const cx = +t.getAttribute('x');
    sub.querySelectorAll('[data-pill]').forEach((r) => { r.setAttribute('x', cx - w / 2); r.setAttribute('width', w); });
  }
  for (const plate of document.querySelectorAll('[data-plate]')) {
    const cx = +plate.dataset.plate;
    const row = plate.querySelector('[data-plate-row]');
    let x = 0;
    const chip = row.querySelector('[data-chip]');
    if (chip) x += chip.getBBox().width + 16;
    const glyph = row.querySelector('[data-glyph]');
    const gb = glyph.getBBox();
    glyph.setAttribute('transform', 'translate(' + (x - gb.x) + ' 0)');
    x += gb.width + 14;
    for (const t of row.querySelectorAll('[data-flow]')) {
      x += +(t.dataset.gap || 0);
      t.setAttribute('x', x);
      x += t.getBBox().width + +(t.dataset.gap || 0);
    }
    const w = x;
    row.setAttribute('transform', 'translate(' + (cx - w / 2) + ' 0)');
    const pad = 34;
    plate.querySelectorAll('[data-plate-bg]').forEach((r) => { r.setAttribute('x', cx - w / 2 - pad); r.setAttribute('width', w + pad * 2); });
  }
  document.body.dataset.ready = '1';
})();
`;
