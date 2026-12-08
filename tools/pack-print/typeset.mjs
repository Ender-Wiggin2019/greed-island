/* Greed Island print typography — shared by the pack wrappers and the brand
 * wordmark. Everything here returns plain SVG strings; bake.mjs renders them
 * in headless Chromium with the web fonts loaded and saves flat images, so the
 * game never pays for live text effects.
 *
 * Type system (see docs/art-prompts.md §0.5):
 *   Latin display  — Lilita One  (OFL)  heavy, round, legible at thumbnail size
 *   Chinese display — ZCOOL KuaiLe (站酷快乐体, OFL)  chunky cartoon strokes
 * Effect stack, back to front: stepped 3D extrusion → thick ink outline →
 * cream inner keyline → hard two-tone fill → hard white gloss band → sparkles.
 */

export const FONT_CSS =
  "https://fonts.googleapis.com/css2?family=Lilita+One&family=ZCOOL+KuaiLe&display=block";
export const LATIN = "'Lilita One', sans-serif";
export const HAN = "'ZCOOL KuaiLe', sans-serif";
export const INK = "#16132e";
export const CREAM = "#fff6e0";

let uid = 0;
const nid = (p) => `${p}${++uid}`;
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/* Per-pack fill palettes: [top-light, top, bottom, bottom-dark, extrusion]. */
export const TITLE_PALETTES = {
  gold: ["#fffbe0", "#ffe14a", "#ffb31f", "#ff861a", "#2a1438"],
  turquoise: ["#f2fffb", "#8ff5e8", "#2fd0c6", "#1593a8", "#0f2440"],
  lime: ["#fbffe0", "#cdf56e", "#7fd23a", "#3f9e3a", "#122a1c"],
  ember: ["#fff4c8", "#ffd36b", "#ff7a3d", "#d6323f", "#2c0f1c"],
  rose: ["#fff0fa", "#ffb8e4", "#ff6ec7", "#c2309a", "#2a0f2c"],
  violet: ["#f7efff", "#d9b8ff", "#a46bff", "#6b3fd6", "#180f38"],
  sunset: ["#fff5cc", "#ffd66a", "#ff9f3a", "#e8612c", "#2a1420"],
  candy: ["#ffffff", "#ffd6ee", "#ff8ccb", "#e0559f", "#2c1030"],
  blood: ["#ffffff", "#ffdede", "#ff5252", "#b01e2a", "#1c0a12"],
};

function stacked({ textAttrs, content, size, palette, extrude = 9, dx = 0.35, dy = 1, gloss = true, outline = 0.2, keyline = 0.1 }) {
  const [hi, top, bot, deep, ext] = palette;
  const g = nid("g"), c = nid("c");
  const text = (attrs, ox = 0, oy = 0) =>
    `<text ${textAttrs} ${attrs} transform="translate(${ox.toFixed(2)} ${oy.toFixed(2)})">${content}</text>`;
  let out = `<defs>
    <linearGradient id="${g}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${hi}"/><stop offset=".22" stop-color="${top}"/>
      <stop offset=".5" stop-color="${top}"/><stop offset=".5" stop-color="${bot}"/>
      <stop offset="1" stop-color="${deep}"/>
    </linearGradient>
    <clipPath id="${c}">${text("")}</clipPath>
  </defs>`;
  const step = size * 0.013;
  const halo = outline + 0.1;
  // sticker cut: ink extrusion → cream outer ring → ink outline → cream keyline → fill
  for (let i = extrude; i > 0; i--) {
    out += text(`fill="${INK}" stroke="${i > extrude * 0.5 ? INK : ext}" stroke-width="${size * (halo + 0.06)}" stroke-linejoin="round"`, i * step * dx * 3, i * step * dy);
  }
  out += text(`fill="none" stroke="${CREAM}" stroke-width="${size * halo}" stroke-linejoin="round"`);
  out += text(`fill="none" stroke="${INK}" stroke-width="${size * outline}" stroke-linejoin="round"`);
  out += text(`data-foil fill="none" stroke="${CREAM}" stroke-width="${size * keyline}" stroke-linejoin="round"`);
  out += text(`data-foil fill="url(#${g})" stroke="${INK}" stroke-width="${size * 0.022}" stroke-linejoin="round"`);
  if (gloss) {
    // hard-edged flat gloss: a slanted white band clipped to the glyphs
    out += `<g clip-path="url(#${c})"><path data-gloss d="" fill="#ffffff" opacity=".42"/></g>`;
  }
  return out;
}

/** Four-point sparkle star (flat, ink outline). */
export function sparkle(x, y, r, fill = CREAM, rot = 0) {
  const k = r * 0.28;
  return `<path transform="translate(${x} ${y}) rotate(${rot})" d="M0 ${-r} L${k} ${-k} L${r} 0 L${k} ${k} L0 ${r} L${-k} ${k} L${-r} 0 L${-k} ${-k} Z"
    fill="${fill}" stroke="${INK}" stroke-width="${Math.max(2, r * 0.16)}" stroke-linejoin="round"/>`;
}

/** Chinese pack title with per-glyph bounce, auto-fit by the page script. */
export function packTitle({ text, cx, cy, maxWidth, size = 128, palette, tilt = -3 }) {
  const chars = [...text];
  const rot = chars.map((_, i) => [-5, 3, -2, 4, -3, 2, -4, 3][i % 8]).join(" ");
  // relative dy keeps one text chunk, so text-anchor centres the whole title
  const bounce = [0, -7, 4, -5, 6, -4, 3, -6];
  const dys = chars.map((_, i) => (i === 0 ? 0 : bounce[i % 8] - bounce[(i - 1) % 8])).join(" ");
  const textAttrs = `x="${cx}" y="${cy}" dy="${dys}" rotate="${rot}" text-anchor="middle" font-family="${HAN}" font-size="${size}" letter-spacing="${size * 0.02}"`;
  return `<g data-fit="${maxWidth}" data-cx="${cx}" data-cy="${cy - size * 0.35}" transform="rotate(${tilt} ${cx} ${cy})">
    ${stacked({ textAttrs, content: esc(text), size, palette })}
  </g>`;
}

/** Arched GREED ISLAND wordmark + 贪婪之岛 ribbon (pack top lockup). */
export function packLogo({ cx, top, width = 640, markHref }) {
  const size = 104;
  const arcId = nid("arc");
  const y0 = top + 112, sag = 34;
  const x0 = cx - width / 2, x1 = cx + width / 2;
  const textAttrs = `font-family="${LATIN}" font-size="${size}" text-anchor="middle" letter-spacing="2"`;
  const content = `<textPath href="#${arcId}" startOffset="50%">GREED ISLAND</textPath>`;
  const ribbonY = top + 150;
  const rw = 330, rh = 40;
  const ribbon = `
    <path d="M${cx - rw / 2 - 26} ${ribbonY + 6} l26 -6 v${rh} l-26 6 l12 -${rh / 2 + 3} Z" fill="#7a1f35" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>
    <path d="M${cx + rw / 2 + 26} ${ribbonY + 6} l-26 -6 v${rh} l26 6 l-12 -${rh / 2 + 3} Z" fill="#7a1f35" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>
    <rect x="${cx - rw / 2}" y="${ribbonY}" width="${rw}" height="${rh}" rx="4" fill="#c2304a" stroke="${INK}" stroke-width="4"/>
    <rect x="${cx - rw / 2 + 4}" y="${ribbonY + 4}" width="${rw - 8}" height="9" fill="#e55a6c"/>
    <text x="${cx - 46}" y="${ribbonY + 31}" text-anchor="end" font-family="${HAN}" font-size="30" letter-spacing="10" fill="${CREAM}" stroke="${INK}" stroke-width="5" paint-order="stroke" stroke-linejoin="round">贪婪</text>
    <text x="${cx + 54}" y="${ribbonY + 31}" text-anchor="start" font-family="${HAN}" font-size="30" letter-spacing="10" fill="${CREAM}" stroke="${INK}" stroke-width="5" paint-order="stroke" stroke-linejoin="round">之岛</text>`;
  // compass emblem as the ribbon's centre medallion
  const mark = markHref
    ? `<circle cx="${cx}" cy="${ribbonY + rh / 2}" r="40" fill="${INK}"/>
       <image href="${markHref}" x="${cx - 38}" y="${ribbonY + rh / 2 - 38}" width="76" height="76"/>`
    : "";
  return `<g data-logo>
    <defs><path id="${arcId}" d="M ${x0} ${y0} Q ${cx} ${y0 - sag * 2} ${x1} ${y0}" fill="none"/></defs>
    ${ribbon}
    ${stacked({ textAttrs, content, size, palette: TITLE_PALETTES.gold, extrude: 8 })}
    ${mark}
    ${sparkle(x0 + 8, y0 - 58, 15)}${sparkle(x1 - 4, y0 - 64, 19, "#ffe14a", 8)}
  </g>`;
}

/** Horizontal header lockup: emblem + straight wordmark, fits 768×175. */
export function inlineLogo({ markHref, width = 768, height = 175 }) {
  const size = 118;
  const textAttrs = `x="${178 + (width - 196) / 2}" y="${height / 2 + size * 0.36}" text-anchor="middle" font-family="${LATIN}" font-size="${size}" letter-spacing="3"`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
    <g data-fit="${width - 200}" data-cx="${178 + (width - 196) / 2}" data-cy="${height / 2}">
      ${stacked({ textAttrs, content: "GREED ISLAND", size, palette: TITLE_PALETTES.gold, extrude: 7 })}
    </g>
    <image href="${markHref}" x="6" y="${(height - 160) / 2 - 4}" width="160" height="160"/>
    ${sparkle(width - 22, 26, 16, "#ffe14a", 8)}
  </svg>`;
}

/** Bottom "卡池选览 / 固定收录" panel. cards: [{id, name, thumb}] */
export function poolPanel({ label, count, cards, x = 150, y = 1206, w = 724 }) {
  const right = x + w;
  let out = `
    <path d="M${x} ${y + 6}H${right}" stroke="#ffcc76" stroke-width="3" stroke-linecap="round" opacity=".9"/>
    ${sparkle(x + w / 2, y + 6, 10, "#ffcc76")}
    <rect x="${x}" y="${y + 22}" width="${label.length * 30 + 30}" height="40" rx="20" fill="${INK}" stroke="#ffcc76" stroke-width="2.5"/>
    <text x="${x + 15 + label.length * 15}" y="${y + 52}" text-anchor="middle" font-family="${HAN}" font-size="27" letter-spacing="3" fill="#ffd98a">${esc(label)}</text>
    <text x="${right}" y="${y + 56}" text-anchor="end" font-family="${HAN}" font-size="28" fill="${CREAM}" stroke="${INK}" stroke-width="6" paint-order="stroke">内含 <tspan font-family="${LATIN}" font-size="46" fill="#ffd23f">${count}</tspan> 张</text>`;
  const colW = cards.length > 1 ? w / 2 : w;
  cards.forEach((card, i) => {
    const cx0 = x + i * colW;
    const ty = y + 78, tw = 112, th = 84;
    const tilt = i % 2 ? 3 : -3;
    out += `<g transform="rotate(${tilt} ${cx0 + tw / 2} ${ty + th / 2})">
        <rect x="${cx0 + 4}" y="${ty + 5}" width="${tw}" height="${th}" rx="6" fill="${INK}"/>
        <rect x="${cx0 - 3}" y="${ty - 3}" width="${tw + 6}" height="${th + 6}" rx="7" fill="${CREAM}" stroke="${INK}" stroke-width="3"/>
        <clipPath id="th${i}${card.id}"><rect x="${cx0 + 3}" y="${ty + 3}" width="${tw - 6}" height="${th - 6}" rx="4"/></clipPath>
        <image href="${card.thumb}" x="${cx0 + 3}" y="${ty + 3}" width="${tw - 6}" height="${th - 6}" preserveAspectRatio="xMidYMid slice" clip-path="url(#th${i}${card.id})"/>
      </g>
      <text x="${cx0 + tw + 20}" y="${ty + 30}" font-family="${LATIN}" font-size="28" letter-spacing="1.5" fill="#ffcc76" stroke="${INK}" stroke-width="6" paint-order="stroke">№ ${esc(card.id)}</text>
      <text x="${cx0 + tw + 20}" y="${ty + 74}" font-family="${HAN}" font-size="${card.name.length > 5 ? 32 : 37}" fill="${CREAM}" stroke="${INK}" stroke-width="7" paint-order="stroke" stroke-linejoin="round">${esc(card.name)}</text>`;
  });
  return `<g data-panel>${out}</g>`;
}

/** In-page script: auto-fit [data-fit] groups, then place gloss bands. */
export const FIT_SCRIPT = `
(async () => {
  await document.fonts.ready;
  for (const g of document.querySelectorAll('[data-fit]')) {
    const max = +g.dataset.fit, cx = +g.dataset.cx, cy = +g.dataset.cy;
    const bb = g.getBBox();
    const s = Math.min(1, max / bb.width);
    const prev = g.getAttribute('transform') || '';
    g.setAttribute('transform', prev + ' translate(' + cx + ' ' + cy + ') scale(' + s + ') translate(' + (-cx) + ' ' + (-cy) + ')');
  }
  for (const p of document.querySelectorAll('[data-gloss]')) {
    const clip = p.closest('g[clip-path]');
    const id = clip.getAttribute('clip-path').match(/#([^)]+)/)[1];
    const t = document.getElementById(id).querySelector('text');
    const bb = t.getBBox();
    const y1 = bb.y + bb.height * 0.2, y2 = bb.y + bb.height * 0.44;
    p.setAttribute('d', 'M' + (bb.x - 50) + ' ' + y1 + 'L' + (bb.x + bb.width + 50) + ' ' + (y1 - bb.height * 0.12) + 'L' + (bb.x + bb.width + 50) + ' ' + (y2 - bb.height * 0.12) + 'L' + (bb.x - 50) + ' ' + y2 + 'Z');
  }
  document.body.dataset.ready = '1';
})();
`;
