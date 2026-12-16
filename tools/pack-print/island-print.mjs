/* The die, seals, English mark and baseline are shared by the v2 range.
 * The registration path in each entry is relative to its painting. */
import { MILESTONE_PACKS, STARTER_PACK, TEN_DRAW_PACK } from "../../src/game-rules.js";
import { PACK_LADDER } from "../../src/pack-ladder.js";
import { PACK_FACE } from "../../src/utils/stereo-pack.js";
import { markArt, seriesName } from "./lettering.mjs";

export const ISLAND_PRINTS = {
  starter: {
    title: "登岛初遇", ribbon: "魔法都市 · 玛莎多拉", accent: "#ffda54",
    top: 220, spot: "M501 627L541 601V589L591 582Q661 542 710 582L755 589L817 625V761L764 782H547L501 757Z",
  },
  trade_ten: {
    title: "十连抽卡包", ribbon: "全卡池 · 十连抽", accent: "#7bf1dc",
    top: 152, spot: "M159 643L818 475L892 771L246 902Z",
  },
  relic: {
    ribbon: "指定卡 · 道具卡", accent: "#7bf1dc",
    top: 113, spot: "M504 461A142 131 0 1 0 788 461A142 131 0 1 0 504 461Z M130 591H250V764H130Z M776 590H899V766H776Z",
  },
  spell: {
    ribbon: "一次性咒语卡", accent: "#e1b3ff",
    top: 277, spot: "M178 397Q271 41 735 157L635 0H934V188Q781 352 531 294Q239 244 284 398Z M276 693Q301 407 683 468L794 585Q627 779 276 693Z",
  },
  dorias: {
    ribbon: "多利亚斯 · 命运宝石", accent: "#ffab72",
    top: 208, spot: "M90 675C95 382 770 125 922 305L928 411C737 208 200 481 129 714Z M344 494L451 369L503 358L576 504L461 565Z M560 716Q731 631 849 513L791 663L574 777Z",
  },
  pure_slot: {
    ribbon: "指定口袋卡", accent: "#78ddff",
    top: 222, spot: "M144 571L155 542L572 442L628 382Q602 312 703 304L727 263L768 308Q824 299 835 364L894 408L860 456Q874 519 784 586L747 563Q670 576 625 509L326 559L345 636L290 653L273 592L251 600L261 661L199 678L181 598Z",
  },
  rare: {
    ribbon: "指定卡 · A / S / SS", accent: "#ffa3bf",
    top: 206, spot: "M140 384L281 229L436 101L405 180L655 155L873 368L495 751Z", foil: .79,
  },
  slot_trio: {
    ribbon: "指定口袋卡 · 三连", accent: "#93dbff",
    top: 239, spot: "M107 303L366 213V179H664V225L929 317L806 720L649 667V711H382V667L209 732Z",
  },
  full_art: {
    ribbon: "指定卡 · 全幅异画", accent: "#ff9ed7",
    top: 257, spot: "M88 424Q244 278 385 310Q565 213 745 159L935 9V296L733 337L463 566L104 722Z", foil: .85,
  },
  stereo_art: {
    ribbon: "S / SS · 立体全幅", accent: "#75f4e4",
    // Only the crimp is fixed. The entire scene and its type move inside it.
    top: 0, spot: "M0 0Z",
  },
  "milestone-passbook": {
    title: "十包礼", ribbon: "里程碑 · 幸运存折", accent: "#ffaaca",
    top: 220, spot: "M210 501Q259 450 362 487Q344 403 433 404Q508 298 605 438Q695 294 722 335Q748 472 569 544Q506 683 384 589Q295 664 210 501Z M108 336L309 232L391 326L156 440Z",
  },
  "milestone-dice": {
    title: "二十包礼", ribbon: "里程碑 · 风险骰子", accent: "#68f2e1",
    top: 253, spot: "M195 377L377 89L669 141L826 389L620 695L351 643Z", foil: .82,
  },
  adventure: {
    ribbon: "指定卡 · 道具卡", accent: "#80ebd2",
    top: 268, spot: "M251 287Q236 45 494 42Q760 48 787 248Q765 456 502 616L350 609Z",
  },
};

// Only the retired pack has no entry in today's catalog.
const packs = new Map([STARTER_PACK, TEN_DRAW_PACK, ...PACK_LADDER, ...MILESTONE_PACKS,
  { id: "adventure", name: "冒险包", cardsPerPack: 3 },
].map(pack => [pack.id, pack]));

const ink = "#161233";

// Leave both serrations and the four pinched corners entirely unprinted.
const face = "M" + PACK_FACE.map(point => point.join(" ")).join("L") + "Z";

// A small top imprint frees the strongest contrast for the Chinese set name.
function lockup() {
  const rules = [-1, 1].map(dir => `
    <g transform="scale(${dir} 1)" fill="#ffda83">
      <path d="M235 1L323 -2L318 2H235Z M327 0L336 -6L345 0L336 6Z"/>
    </g>`).join("");
  return `<g transform="translate(512 236)">${markArt(434)}${rules}</g>`;
}

function lettering(spec, pack) {
  const title = spec.title ?? pack.name;
  // Five glyphs share the same 684-unit space between the two foil rules.
  // Condense the row horizontally, retaining the height of four-glyph titles.
  const titleWidth = title.length === 5 ? 652 : title.length === 4 ? 625 : 482;
  const titleScale = title.length === 5 ? " scale(1 1.22)" : "";
  const count = pack.cost === 0 ? `非卖品 · ${pack.cardsPerPack} 张` : `每包 ${pack.cardsPerPack} 张`;
  const rules = [-1, 1].map(dir => `
    <g transform="scale(${dir} 1)">
      <path d="M22 1202H298L342 1158V1099" fill="none" stroke="#efbe71" stroke-width="4"/>
      <path d="M68 1216H306L357 1165V1139" fill="none" stroke="#da9e50" stroke-width="2.5"/>
      <path d="M331 1084L342 1060L353 1084L342 1108Z" fill="${spec.accent}"/>
    </g>`).join("");
  return `<g transform="translate(512 0)">
    ${rules}
    <path d="M0 1187L13 1202L0 1217L-13 1202Z" fill="${spec.accent}"/>
    <g transform="translate(0 1021)${titleScale}">${seriesName(title, titleWidth)}</g>
    <g text-anchor="middle" font-family="GI Display">
      <text y="1265" font-size="45" letter-spacing="6" fill="${spec.accent}">${spec.ribbon}</text>
      <text y="1330" font-size="37" letter-spacing="6" fill="#fff7df">${count}</text>
    </g>
  </g>`;
}

// A floating cast title, with a pair of fine curved wakes instead of a plaque.
export function stereoLettering() {
  const pack = packs.get("stereo_art");
  const spec = ISLAND_PRINTS.stereo_art;
  const wakes = [-1, 1].map(dir => `
    <g transform="scale(${dir} 1)">
      <path d="M24 1177Q177 1170 334 1142Q240 1171 24 1180Z" fill="#ffda84"/>
      <path d="M210 1234L239 1231L269 1234L239 1237Z" fill="#ffeaad"/>
    </g>`).join("");
  return `
    <g transform="translate(512 235)">${markArt(431)}</g>
    <g transform="translate(512 0)">
      <g transform="translate(0 993) scale(1 1.22)">${seriesName(pack.name, 663, true, "stereo")}</g>
      ${wakes}
      <path d="M0 1159Q2 1175 16 1178Q2 1181 0 1197Q-2 1181-16 1178Q-2 1175 0 1159Z" fill="#fff5bc"/>
      <g text-anchor="middle" font-family="GI Display" paint-order="stroke" stroke="#051442" stroke-width="8" stroke-linejoin="round">
        <text y="1248" font-size="48" letter-spacing="6" fill="#a0fffa">${spec.ribbon}</text>
        <text y="1314" font-size="39" letter-spacing="6" fill="#fff2c5">每包 ${pack.cardsPerPack} 张</text>
      </g>
    </g>`;
}

export function islandPrint({ id, wrapper, illustration, stereoPlate = "", foil = false }) {
  const spec = ISLAND_PRINTS[id];
  const pack = packs.get(id);
  // The old printed pouch contains coloured bleed beyond its vertical edges.
  // Keep just the two real crimps and folds when printing the full-bleed scene.
  const paper = `<image href="${wrapper}" width="1024" height="1536"/>`;
  const base = stereoPlate ? `
    <defs><clipPath id="crimps"><path d="M0 0H1024V304H0Z M0 1268H1024V1536H0Z"/></clipPath></defs>
    <g clip-path="url(#crimps)">${paper}</g>` : paper;
  const art = stereoPlate || `<image href="${illustration}" x="88" y="${spec.top}" width="845" height="1056" preserveAspectRatio="xMidYMid slice"/>`;
  const stamp = stereoPlate ? "" : lockup() + lettering(spec, pack);

  // The foil sheet reuses the exact letter outlines and text shaping.
  // Leave a clear gap so the print layer can add a separate type glint.
  if (foil) return `<defs>
    <filter id="metal" color-interpolation-filters="sRGB">
      <feColorMatrix values="0 0 0 0 1   0 0 0 0 1   0 0 0 0 1   .75 1.35 .6 0 -1.13"/>
      <feComposite in2="SourceGraphic" operator="in"/>
    </filter>
    <clipPath id="seals"><path clip-rule="evenodd" d="M0 0H1024V1536H0Z${face}"/></clipPath>
    <clipPath id="art-window"><rect x="88" y="0" width="845" height="1000"/></clipPath>
    <clipPath id="spot"><path transform="translate(0 ${spec.top})" d="${spec.spot}"/></clipPath>
  </defs>
  <g clip-path="url(#seals)" filter="url(#metal)" opacity=".9">${base}</g>
  <g filter="url(#metal)">${stamp}</g>
  <g clip-path="url(#art-window)">
    <g clip-path="url(#spot)" filter="url(#metal)" opacity="${spec.foil ?? .46}">${art}</g>
  </g>`;

  return `<defs>
    <clipPath id="face"><path d="${face}"/></clipPath>
    <linearGradient id="blend" x1="0" y1="0" x2="0" y2="1">
      <stop stop-color="#061d32"/>
      <stop offset=".065" stop-color="#101532"/>
      <stop offset=".09" stop-color="#101532" stop-opacity=".94"/>
      <stop offset=".172" stop-color="#101532" stop-opacity="0"/>
      <stop offset=".596" stop-color="${ink}" stop-opacity="0"/>
      <stop offset=".71" stop-color="${ink}" stop-opacity=".64"/>
      <stop offset=".825" stop-color="#111331"/><stop offset="1" stop-color="#061d32"/>
    </linearGradient>
    <linearGradient id="fold">
      <stop stop-color="#09132b" stop-opacity=".8"/><stop offset=".014" stop-color="#0d112c" stop-opacity=".2"/>
      <stop offset=".032" stop-color="white" stop-opacity=".21"/><stop offset=".05" stop-color="white" stop-opacity="0"/>
      <stop offset=".94" stop-color="white" stop-opacity="0"/><stop offset=".966" stop-color="white" stop-opacity=".24"/>
      <stop offset=".987" stop-color="#0b1430" stop-opacity=".26"/><stop offset="1" stop-color="#09132b" stop-opacity=".8"/>
    </linearGradient>
  </defs>
  ${base}
  <g clip-path="url(#face)">
    <path d="${face}" fill="#111331"/>
    ${art}
    ${stereoPlate ? "" : `<path d="${face}" fill="url(#blend)"/>`}
    <path d="${face}" fill="url(#fold)"/>
  </g>
  ${stamp}`;
}
