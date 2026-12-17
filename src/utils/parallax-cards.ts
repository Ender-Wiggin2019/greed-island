/* ============================================================================
 * GREED ISLAND · 立体全幅 (STEREO FULL-ART · DEDICATED PACK)
 *
 * 立体全幅 is a dedicated-pack finish, not a random upgrade inside the
 * standard Full-Art Alt (全幅异画) pool:
 *   - Only the 立体全幅包 (stereo_art) can award these finishes
 *   - S★  立体全幅 · 炽焰具现 (legend-parallax)
 *   - SS★ 立体全幅 · 神域具现 (sovereign-parallax)
 *
 * Built with 3 independent depth planes per card:
 *   z-far  (opaque recessed world backdrop with overscan)
 *   z-mid  (native RGBA hero plane with live cast shadow onto z-far)
 *   z-near (native RGBA edge-anchored foreground aperture/framing plane)
 * ============================================================================ */

/** Source pack for all 立体全幅 finishes. There is no Full-Art upgrade roll. */
export const STEREO_FULL_ART_PACK_ID = "stereo_art";
export const STEREO_FULL_ART_ACCESS_LABEL = "仅限立体全幅包";
export const STEREO_MAP_EXCLUSIVE_ACCESS_LABEL = "地图限定 · 无法从卡包抽取";
export const STEREO_FULL_ART_CATEGORY_ZH = "立体全幅";

export type ParallaxRarityId =
  | "legend-parallax"
  | "sovereign-parallax"
  | "epic-parallax"
  | "rare-parallax"
  | "archive-parallax"
  | "event-parallax";

export interface ParallaxRaritySpec {
  id: ParallaxRarityId;
  baseRank: "S" | "SS" | "A" | "B" | "D";
  code: string;
  badgeText: string;
  titleZh: string;
  titleEn: string;
  tierLine: string;
  accent: string;
  secondary: string;
  glow: string;
  rimGradient: string;
  slabEdgeGradient: string;
  defaultDepthScale: number;
}

export interface ParallaxLayerTuning {
  /** Base overscan scale so tilted parallax travel never exposes cut seams */
  scale: number;
  /** X/Y screen-space parallax travel in px at full tilt (negative = recedes, positive = pops forward) */
  shiftPx: number;
  /** Physical translateZ separation in px during normal 3D tilt */
  zPx: number;
  /** Physical translateZ separation in px during 3D X-Ray Explode inspection */
  explodeZPx: number;
  /** Optional anchored edges that clamp inward motion to prevent border leaks */
  anchoredEdges?: readonly ("left" | "right" | "top" | "bottom")[];
  /** Optional shadow cast onto layers behind */
  dropShadow?: string;
}

export interface ParallaxCardAsset {
  cardId: string;
  rarity: ParallaxRarityId;
  /** True when awarded solely via permanent Island Map minigames (never in booster packs). */
  mapExclusive?: boolean;
  mechanismZh: string;
  mechanismEn: string;
  taglineZh: string;
  themeAccent: string;
  ambientGlow: string;
  /** Subtle title wash tone tailored to the card's bottom atmosphere */
  footerWash: string;
  /** Whether the near-lens layer sits in front of the inner watermark & frame line */
  nearOverInnerFrame: boolean;
  /** Watermark English subtitle sandwiched between z-mid and z-near */
  sandwichedMark?: {
    text: string;
    topPct: number;
    opacity: number;
  };
  layers: {
    far: string;
    mid: string;
    near: string;
  };
  tuning: {
    far: ParallaxLayerTuning;
    mid: ParallaxLayerTuning;
    near: ParallaxLayerTuning;
  };
}

export const PARALLAX_RARITY_SPECS: Readonly<Record<ParallaxRarityId, ParallaxRaritySpec>> = Object.freeze({
  "sovereign-parallax": {
    id: "sovereign-parallax",
    baseRank: "SS",
    code: "SS★",
    badgeText: "SS★ 立体全幅",
    titleZh: "神域立体全幅 · 至高具现",
    titleEn: "SS STEREO FULL ART",
    tierLine: "仅限立体全幅包 · 高于全幅异画 · 三层实景景深 + 曜金欧泊全息镀膜",
    accent: "#ffd83d",
    secondary: "#5ef2ff",
    glow: "rgba(255, 214, 64, 0.72)",
    rimGradient:
      "conic-gradient(from var(--rim-angle), #fff8c4, #ff56da, #ffd942, #4effb2, #3ae8ff, #fff4b0, #b16eff, #fff8c4)",
    slabEdgeGradient: "linear-gradient(135deg, #fff6c2 0%, #f5b924 38%, #ff68d4 70%, #58eaff 100%)",
    defaultDepthScale: 1.0,
  },
  "legend-parallax": {
    id: "legend-parallax",
    baseRank: "S",
    code: "S★",
    badgeText: "S★ 立体全幅",
    titleZh: "炽焰立体全幅 · 传说具现",
    titleEn: "S STEREO FULL ART",
    tierLine: "仅限立体全幅包 · 高于全幅异画 · 三层实景景深 + 熔金绯光全息镀膜",
    accent: "#ff9124",
    secondary: "#ff6699",
    glow: "rgba(255, 138, 36, 0.72)",
    rimGradient:
      "conic-gradient(from var(--rim-angle), #ffe69a, #ff7a1f, #ff4f86, #fff2bf, #ff9c24, #ffe69a)",
    slabEdgeGradient: "linear-gradient(135deg, #ffe9a8 0%, #ff851b 45%, #ff4f7e 80%, #ffd257 100%)",
    defaultDepthScale: 0.92,
  },
  "epic-parallax": {
    id: "epic-parallax",
    baseRank: "A",
    code: "A★",
    badgeText: "A★ 立体全幅",
    titleZh: "秘境立体全幅 · 史诗具现",
    titleEn: "A STEREO FULL ART",
    tierLine: "仅限立体全幅包 · 高于全幅异画 · 三层实景景深 + 秘境星紫全息镀膜",
    accent: "#c973ff",
    secondary: "#7ec8ff",
    glow: "rgba(196, 108, 255, 0.72)",
    rimGradient:
      "conic-gradient(from var(--rim-angle), #f3d4ff, #c973ff, #7ec8ff, #ff8ae2, #b870ff, #f3d4ff)",
    slabEdgeGradient: "linear-gradient(135deg, #f3d4ff 0%, #c973ff 45%, #6ec4ff 80%, #f2b8ff 100%)",
    defaultDepthScale: 0.92,
  },
  "rare-parallax": {
    id: "rare-parallax",
    baseRank: "B",
    code: "B★",
    badgeText: "B★ 立体全幅",
    titleZh: "冰魄立体全幅 · 精良具现",
    titleEn: "B STEREO FULL ART",
    tierLine: "仅限立体全幅包 · 高于全幅异画 · 三层实景景深 + 冰魄蔚蓝全息镀膜",
    accent: "#58c2ff",
    secondary: "#b8ecff",
    glow: "rgba(88, 194, 255, 0.68)",
    rimGradient:
      "conic-gradient(from var(--rim-angle), #e0f6ff, #58c2ff, #3e8aff, #b8ecff, #6ad8ff, #e0f6ff)",
    slabEdgeGradient: "linear-gradient(135deg, #d8f4ff 0%, #58c2ff 45%, #3c8cff 80%, #b8ecff 100%)",
    defaultDepthScale: 0.9,
  },
  "archive-parallax": {
    id: "archive-parallax",
    baseRank: "D",
    code: "D★",
    badgeText: "D★ 立体全幅",
    titleZh: "圣银立体全幅 · 典藏具现",
    titleEn: "D STEREO FULL ART",
    tierLine: "仅限立体全幅包 · 高于全幅异画 · 三层实景景深 + 圣银翠光全息镀膜",
    accent: "#7effc4",
    secondary: "#f2e8cf",
    glow: "rgba(126, 255, 196, 0.68)",
    rimGradient:
      "conic-gradient(from var(--rim-angle), #fff8e6, #7effc4, #e2d7bc, #88f6ff, #fff2cc, #fff8e6)",
    slabEdgeGradient: "linear-gradient(135deg, #fff8e6 0%, #7effc4 46%, #d9ceb4 80%, #f6efe0 100%)",
    defaultDepthScale: 0.9,
  },
  "event-parallax": {
    id: "event-parallax",
    baseRank: "B",
    code: "限定★",
    badgeText: "限定★ 立体全幅",
    titleZh: "地图限定立体全幅 · 唯一收藏",
    titleEn: "EXCLUSIVE STEREO FULL ART",
    tierLine: "地图限定 · 无法从卡包抽取 · 三层实景景深 + 专属交互动效",
    accent: "#56e0ff",
    secondary: "#ffd84d",
    glow: "rgba(86, 224, 255, 0.72)",
    rimGradient:
      "conic-gradient(from var(--rim-angle), #fff5b8, #4be3ff, #ff625c, #8ef7c0, #5b8cff, #fff5b8)",
    slabEdgeGradient: "linear-gradient(135deg, #fff3b0 0%, #42d4ff 42%, #ff6359 76%, #7df5c4 100%)",
    defaultDepthScale: 0.96,
  },
});

// Build every plane path the same way, including the five original prints.
// Literal image paths would be added to the general PWA prefetch list.
function layerPaths(cardId: string) {
  const base = `/art/parallax/${cardId}`;
  return { far: base + "-far.webp", mid: base + "-mid.webp", near: base + "-near.webp" };
}

/** Shared print settings for S/SS stereo cards (supports edge-aware Nano Banana depth calibration). */
function layeredCard(
  cardId: string, rank: "S" | "SS", title: string, themeAccent: string,
  mechanismZh: string, mechanismEn: string, taglineZh: string,
  topPct: number, shiftPx: number,
  midEdges?: readonly ("left" | "right" | "top" | "bottom")[],
  nearEdges?: readonly ("left" | "right" | "top" | "bottom")[],
): ParallaxCardAsset {
  const sovereign = rank === "SS";
  const allEdges = ["left", "right", "top", "bottom"] as const;
  const isRemade = midEdges !== undefined;
  return {
    cardId, rarity: sovereign ? "sovereign-parallax" : "legend-parallax",
    mechanismZh, mechanismEn, taglineZh, themeAccent,
    ambientGlow: themeAccent + "85",
    footerWash: sovereign ? "rgba(13, 19, 52, 0.92)" : "rgba(32, 13, 51, 0.92)",
    nearOverInnerFrame: true,
    sandwichedMark: { text: title, topPct, opacity: isRemade ? 0.21 : 0.18 },
    layers: layerPaths(cardId),
    tuning: {
      far: {
        scale: isRemade ? 1.18 : 1.16,
        shiftPx: sovereign ? -18 : -16,
        zPx: -20,
        explodeZPx: -96,
        ...(isRemade ? {} : { anchoredEdges: allEdges }),
      },
      mid: {
        scale: isRemade ? 1.07 : 1.055,
        shiftPx: isRemade ? Math.max(6, shiftPx) : shiftPx,
        zPx: 22,
        explodeZPx: 0,
        ...(isRemade
          ? (midEdges.length ? { anchoredEdges: midEdges } : {})
          : { anchoredEdges: allEdges }),
        dropShadow: isRemade ? "rgba(16, 8, 42, 0.56)" : "rgba(20, 10, 42, 0.46)",
      },
      near: {
        scale: isRemade ? 1.13 : 1.12,
        shiftPx: sovereign ? 23 : 21,
        zPx: 54,
        explodeZPx: 96,
        anchoredEdges: isRemade ? (nearEdges?.length ? nearEdges : allEdges) : allEdges,
        dropShadow: isRemade ? "rgba(12, 8, 36, 0.44)" : "rgba(23, 8, 45, 0.32)",
      },
    },
  };
}

/** Nano Banana 3-plane native-RGBA designated slot cards (A★ / B★ / D★). */
const RANK_TO_RARITY: Record<"A" | "B" | "D", ParallaxRarityId> = {
  A: "epic-parallax",
  B: "rare-parallax",
  D: "archive-parallax",
};

function nanoBananaCard(
  cardId: string,
  rank: "A" | "B" | "D",
  title: string,
  themeAccent: string,
  footerWash: string,
  mechanismZh: string,
  mechanismEn: string,
  taglineZh: string,
  topPct: number,
  shiftPx: number,
  midEdges: readonly ("left" | "right" | "top" | "bottom")[],
  nearEdges: readonly ("left" | "right" | "top" | "bottom")[],
): ParallaxCardAsset {
  return {
    cardId,
    rarity: RANK_TO_RARITY[rank],
    mechanismZh,
    mechanismEn,
    taglineZh,
    themeAccent,
    ambientGlow: themeAccent + "88",
    footerWash,
    nearOverInnerFrame: true,
    sandwichedMark: { text: title, topPct, opacity: 0.2 },
    layers: layerPaths(cardId),
    tuning: {
      far: {
        scale: 1.18,
        shiftPx: -16,
        zPx: -20,
        explodeZPx: -96,
      },
      mid: {
        scale: 1.07,
        shiftPx,
        zPx: 22,
        explodeZPx: 0,
        ...(midEdges.length ? { anchoredEdges: midEdges } : {}),
        dropShadow: "rgba(18, 10, 44, 0.52)",
      },
      near: {
        scale: 1.13,
        shiftPx: 21,
        zPx: 54,
        explodeZPx: 94,
        anchoredEdges: nearEdges.length ? nearEdges : (["left", "right", "top", "bottom"] as const),
        dropShadow: "rgba(12, 8, 36, 0.42)",
      },
    },
  };
}

export const PARALLAX_CARD_ASSETS: readonly ParallaxCardAsset[] = Object.freeze([
  {
    cardId: "017",
    rarity: "sovereign-parallax",
    mechanismZh: "圣光背幕 × 大天使浮雕 × 愈息花簇前景",
    mechanismEn: "CELESTIAL HALO + ANGEL RELIEF + MIST & ROSES",
    taglineZh: "倾角间圣光在冠冕后流转，愈息雾带与绽放蔷薇跃于画前。",
    themeAccent: "#5ef2c8",
    ambientGlow: "rgba(94, 242, 200, 0.52)",
    footerWash: "rgba(10, 26, 56, 0.86)",
    nearOverInnerFrame: true,
    sandwichedMark: {
      text: "ANGEL'S BREATH",
      topPct: 12.5,
      opacity: 0.24,
    },
    layers: layerPaths("017"),
    tuning: {
      far: { scale: 1.18, shiftPx: -16, zPx: -18, explodeZPx: -95 },
      mid: {
        scale: 1.08,
        shiftPx: 6,
        zPx: 22,
        explodeZPx: 0,
        anchoredEdges: ["left", "right", "top"],
        dropShadow: "rgba(8, 18, 48, 0.56)",
      },
      near: {
        scale: 1.12,
        shiftPx: 20,
        zPx: 52,
        explodeZPx: 92,
        anchoredEdges: ["left", "right", "bottom"],
        dropShadow: "rgba(6, 22, 42, 0.44)",
      },
    },
  },
  {
    cardId: "081",
    rarity: "sovereign-parallax",
    mechanismZh: "晶洞窥窗 × 悬空行星核 × 深空星弧",
    mechanismEn: "CRYSTAL APERTURE WINDOW + FLOATING PLANET CORE",
    taglineZh: "透过锋利晶簇洞口窥望深空，蓝星随视角在窗内悬浮游移。",
    themeAccent: "#44c8ff",
    ambientGlow: "rgba(68, 200, 255, 0.58)",
    footerWash: "rgba(14, 24, 42, 0.88)",
    nearOverInnerFrame: true,
    sandwichedMark: {
      text: "BLUE PLANET",
      topPct: 50,
      opacity: 0.30,
    },
    layers: layerPaths("081"),
    tuning: {
      far: { scale: 1.2, shiftPx: -18, zPx: -24, explodeZPx: -102 },
      mid: {
        scale: 1.06,
        shiftPx: 4,
        zPx: 18,
        explodeZPx: 0,
        dropShadow: "rgba(12, 168, 255, 0.48)",
      },
      near: {
        scale: 1.14,
        shiftPx: 22,
        zPx: 58,
        explodeZPx: 98,
        anchoredEdges: ["left", "right", "top", "bottom"],
        dropShadow: "rgba(6, 12, 26, 0.62)",
      },
    },
  },
  {
    cardId: "051",
    rarity: "legend-parallax",
    mechanismZh: "火山秘宝远景 × 巨掌飞龙中景 × 炽云火星前景",
    mechanismEn: "VOLCANIC TREASURE VISTA + DRAGON PALM + EMBER CLOUDS",
    taglineZh: "巨掌自卡缘探出，幼龙吐息火星掠过近景卷云与熔岩宝藏。",
    themeAccent: "#ff8c2e",
    ambientGlow: "rgba(255, 140, 46, 0.56)",
    footerWash: "rgba(32, 16, 58, 0.88)",
    nearOverInnerFrame: true,
    sandwichedMark: {
      text: "MINIATURE DRAGON",
      topPct: 12,
      opacity: 0.22,
    },
    layers: layerPaths("051"),
    tuning: {
      far: { scale: 1.18, shiftPx: -15, zPx: -18, explodeZPx: -92 },
      mid: {
        scale: 1.09,
        shiftPx: 7,
        zPx: 24,
        explodeZPx: 0,
        anchoredEdges: ["left"],
        dropShadow: "rgba(24, 12, 54, 0.58)",
      },
      near: {
        scale: 1.13,
        shiftPx: 20,
        zPx: 52,
        explodeZPx: 90,
        anchoredEdges: ["top", "right", "bottom"],
        dropShadow: "rgba(34, 14, 30, 0.42)",
      },
    },
  },
  {
    cardId: "080",
    rarity: "legend-parallax",
    mechanismZh: "金月引力轨 × 悬空浮游晶柱 × 近景峡岩碎砾",
    mechanismEn: "LUNAR GRAVITY RIBS + EMERALD CRYSTAL + ORBITING ROCKS",
    taglineZh: "翡翠晶柱悬于金月引力涡流中央，近景峡岩与失重浮石随视角环绕错位。",
    themeAccent: "#5ef2c0",
    ambientGlow: "rgba(94, 242, 192, 0.54)",
    footerWash: "rgba(18, 30, 74, 0.88)",
    nearOverInnerFrame: true,
    sandwichedMark: {
      text: "LEVITATION STONE",
      topPct: 12.5,
      opacity: 0.22,
    },
    layers: layerPaths("080"),
    tuning: {
      far: { scale: 1.18, shiftPx: -16, zPx: -20, explodeZPx: -94 },
      mid: {
        scale: 1.07,
        shiftPx: 5,
        zPx: 20,
        explodeZPx: 0,
        dropShadow: "rgba(72, 240, 186, 0.44)",
      },
      near: {
        scale: 1.14,
        shiftPx: 22,
        zPx: 56,
        explodeZPx: 94,
        anchoredEdges: ["left", "right", "bottom"],
        dropShadow: "rgba(10, 16, 46, 0.56)",
      },
    },
  },
  {
    cardId: "012",
    rarity: "legend-parallax",
    mechanismZh: "星盘书库 × 浮空金页 × 掠过镜前的散页与书签",
    mechanismEn: "ASTROLABE LIBRARY + GILDED CODEX + FLYING LEAVES",
    taglineZh: "金页从书脊间卷起，星盘背光照亮了书页上的密语。",
    themeAccent: "#ffce3f",
    ambientGlow: "rgba(255, 133, 42, 0.54)",
    footerWash: "rgba(55, 7, 39, 0.88)",
    nearOverInnerFrame: true,
    sandwichedMark: { text: "GOLDEN LEXICON", topPct: 78, opacity: 0.20 },
    layers: layerPaths("012"),
    tuning: {
      far: { scale: 1.18, shiftPx: -16, zPx: -20, explodeZPx: -96 },
      mid: { scale: 1.07, shiftPx: 7, zPx: 22, explodeZPx: 0, dropShadow: "rgba(42, 8, 32, 0.56)" },
      near: {
        scale: 1.13, shiftPx: 23, zPx: 54, explodeZPx: 96,
        anchoredEdges: ["left", "right", "top", "bottom"] as const,
        dropShadow: "rgba(22, 6, 30, 0.44)",
      },
    },
  },
  layeredCard(
    "000", "SS", "RULER'S BLESSING", "#ffd34d",
    "晨曦云海 × 山城白堡 × 窗前诏书", "DAWN SKY + WHITE CITADEL + ROYAL CHARTER",
    "羽笔停在墨水瓶里。越过刚盖好火漆的诏书，山上的白城正升起第一面旗。", 13, 6, [], ["left", "right", "top", "bottom"],
  ),
  layeredCard(
    "001", "SS", "PATCH OF FOREST", "#72efb0",
    "雾林水潭 × 树根下的小兽 × 蕨叶与露珠", "MISTY POOL + FOREST SANCTUARY + FERN FRONDS",
    "拨开挂满露珠的蕨叶，树根下藏着一群小兽。两只已经低头喝起水来。", 13, 6, [], ["left", "right", "top", "bottom"],
  ),
  layeredCard(
    "002", "SS", "PLOT OF BEACH", "#58eeff",
    "潮汐深蓝 × 海岸方窗 × 礁丛与气泡", "TIDAL BLUE + BEACH PORTAL + CORAL REEF",
    "浪花绕过方窗，一弯沙滩露了出来。窗外的海星还在水底，气泡正往阳光里升。", 65, 7, [], ["left", "right", "bottom"],
  ),
  layeredCard(
    "005", "S", "SPIRITED AWAY HOLLOW", "#ffae54",
    "星旋深处 × 探身的旅人与树洞 × 飘落的枫叶", "STARRY SPIRAL + HOLLOW TREE + MAPLE LEAVES",
    "手指再往前探一寸，洞底的星光就近了一点。枫叶先一步落了进去。", 13, 6, ["left", "right", "top", "bottom"], ["left", "right", "top", "bottom"],
  ),
  layeredCard(
    "007", "S", "PREGNANCY STONES", "#ffc847",
    "日出山路 × 睡石行囊 × 沿途麦穗", "SUNRISE HILLS + TRAVELLING SATCHEL + BARLEY",
    "两枚金色睡石依偎在柔软的衬布上，越过麦穗就能看见远山后的日出。", 13, 6, ["bottom"], ["left", "right", "bottom"],
  ),
  layeredCard(
    "008", "S", "MYSTERY POND", "#80fff2",
    "旋纹池水 × 双尾金鱼 × 水草泡沫", "WHIRLPOOL + GOLDEN FISH + REEDS AND BUBBLES",
    "一大一小两条金鱼绕过水草，尾鳍划出的波纹在池底交成一圈。", 77, 7, [], ["left", "right", "bottom"],
  ),
  layeredCard(
    "009", "S", "TREE OF PLENTY", "#ffbf46",
    "落日河湾 × 硕果树冠 × 近枝红苹果", "SUNSET RIVER + ORCHARD CANOPY + RIPE APPLES",
    "树荫一直垂到水面。近处的红苹果晃了晃，枝叶间露出一条金色的河。", 13, 6, ["left", "right", "top", "bottom"], ["left", "right", "top", "bottom"],
  ),
  layeredCard(
    "015", "S", "FICKLE GENIE", "#ffb63c",
    "落日宫城 × 灯中魔神 × 翻飞的愿望笺", "PALACE AT DUSK + GENIE + WISH SLIPS",
    "魔神靠着金顶打盹，一缕烟还连着神灯。许愿的人早已把纸笺撒满半空。", 76, 7, [], ["left", "right", "top", "bottom"],
  ),
  layeredCard(
    "016", "S", "FAIRY KING'S ADVICE", "#b9f89e",
    "林间岔路 × 带翼的妖精王 × 向日葵与花瓣", "FORK IN THE ROAD + FAIRY KING + SUNFLOWERS",
    "岔路口的向日葵都朝着同一边，妖精王却把花杖指向另一边。", 72, 7, ["right"], ["left", "right", "bottom"],
  ),
  layeredCard(
    "031", "S", "DOUBLE POSTCARD TO THE DEAD", "#ff91cf",
    "月下墓园 × 金环双翼明信片 × 信箱与落羽", "MOONLIT CEMETERY + WINGED POSTCARD + FALLING FEATHERS",
    "金环从信箱上方升起，明信片张开一双粉色翅膀，两枚邮票各管一程。", 78, 7, [], ["left", "right", "bottom"],
  ),
  layeredCard(
    "033", "S", "HORMONE COOKIES", "#ff8ebd",
    "奶油点心盒 × 双符号糖霜饼干 × 糖针与小圆饼", "PASTRY BOX + ICED COOKIE + SPRINKLES",
    "粉色糖霜把两个符号烤成了一整块。提起饼干，盒底还留着一模一样的影子。", 74, 7, [], ["left", "right", "top", "bottom"],
  ),
  layeredCard(
    "035", "S", "CHAMELEON CAT", "#ddf741",
    "斑驳树荫 × 咧嘴的变色龙猫 × 弯藤和山花", "JUNGLE LIGHT + GRINNING CAT + CURLING VINES",
    "藤蔓间跃出一只咧嘴笑的猫，地上跑过的影子却有一根长鼻子。", 74, 7, [], ["left", "right", "top", "bottom"],
  ),
  layeredCard(
    "036", "S", "RECYCLING ROOM", "#ffe439",
    "回收舱室 × 悬浮时针 × 啮合齿轮", "RECLAIM CHAMBER + REWIND DIAL + BRASS GEARS",
    "红色箭头绕了一圈，散开的钟面又向中心靠拢。最外侧的黄铜齿轮还在转。", 46, 7, [], ["left", "right", "top", "bottom"],
  ),
  layeredCard(
    "065", "S", "WITCH'S REJUVENATION POTION", "#fb9bff",
    "星纹药室 × 魔女的金瓶 × 药滴里的倒影", "ALCHEMY CHAMBER + GOLDEN VIAL + TWO REFLECTIONS",
    "金色药滴还没落下，镜中的白发已经染回了红色。", 56, 6, ["left", "right", "top"], ["bottom"],
  ),
  layeredCard(
    "077", "S", "BEAUTY MAGNET EMERALD", "#64ffb8",
    "碧光星盘 × 太阳纹绿宝石 × 环绕的珍珠", "CERULEAN ORRERY + SUNBURST EMERALD + PEARLS",
    "一串珍珠从金色尖角前滑过，翡翠切面里掠过一线清亮的白光。", 79, 7, [], ["left", "right", "top", "bottom"],
  ),
  layeredCard(
    "085", "S", "SACRIFICE ARMOR", "#ffac32",
    "焰色天幕 × 高举双臂的铠甲 × 崩飞的岩屑", "FIERY SKY + ARMOURED SENTINEL + FLYING ROCKS",
    "两只铁手套在头顶相碰，火光顺着护肩一路裂开，碎石向卡缘飞去。", 13, 6, ["bottom"], ["left", "right", "top", "bottom"],
  ),
  layeredCard(
    "087", "S", "SHIELD OF FAITH", "#56eeff",
    "蔚蓝涡流 × 旋纹圆盾 × 四道赤光", "AZURE WHIRLPOOL + SPIRAL SHIELD + SCARLET RAYS",
    "四道红光同时涌向盾心，银蓝色的旋纹把它们挡在漩涡外。", 76, 7, [], ["left", "right", "top", "bottom"],
  ),
  layeredCard(
    "092", "S", "SWAP TICKET", "#76f8c9",
    "门楼朝阳 × 双生武者与交错的影子 × 两张票根", "SUNRISE GATE + TWIN SHADOWS + TICKET STUBS",
    "门前的两个人各执半张票，脚下的影子却已悄悄换了位置。", 14, 6, ["left", "right"], ["left", "right", "bottom"],
  ),
  layeredCard(
    "094", "S", "BANDIT'S BLADE", "#bc88ff",
    "月下石阶 × 披紫斗篷的身影 × 悬垂的紫晶", "MOONLIT STEPS + HOODED FIGURE + AMETHYST DROPS",
    "月亮照亮了整条石阶。屋檐下的水晶刚晃了一下，紫色斗篷已经掠过转角。", 81, 6, ["left", "bottom"], ["left", "right", "top", "bottom"],
  ),
  layeredCard(
    "098", "S", "SILVER DOG", "#ffde82",
    "月夜长街 × 跳跃的银犬 × 食盆与金币", "MOONLIT TOWN + SILVER DOG + GOLDEN BOWL",
    "银犬沿着金色小路跃过屋脊，脖子上的铃铛和地上的金币一同闪了起来。", 70, 7, [], ["bottom"],
  ),
  layeredCard(
    "099", "S", "PANDA MAID", "#f8cf78",
    "晴日花园 × 晾衣的熊猫与孩子 × 洗衣篮和庭花", "SUNNY GARDEN + PANDA AND CHILD + LAUNDRY BASKET",
    "熊猫一手挂起刚洗好的衣服，一手轻轻托住睡着的孩子。花丛后还有满满一篮。", 76, 6, ["left", "top", "bottom"], ["left", "right", "top", "bottom"],
  ),
  layeredCard(
    "1007", "S", "THIEF", "#ffc154",
    "黄昏集市 × 回头的窃贼 × 滚落的金币", "MARKET AT DUSK + THIEF + SCATTERED COINS",
    "摊前的人还在回头张望，手指已经摸向柜台，一枚金币悄悄滚到了边上。", 13, 6, ["left"], ["left", "right", "bottom"],
  ),
  layeredCard(
    "1010", "SS", "MIMIC", "#abf161",
    "月光雨林 × 卷尾变色龙 × 露水阔叶", "MOON GROVE + CHAMELEON + BROAD LEAVES",
    "枝头的变色龙披着叶片的绿色，背上还留着一抹红，卷起的尾巴藏在露珠后。", 76, 6, ["left", "right"], ["left", "right", "top", "bottom"],
  ),
  layeredCard(
    "1011", "S", "CLONE", "#70eafa",
    "复制舱 × 双生苹果与蓝金底座 × 导管与蒸汽", "COPY CHAMBER + TWIN APPLES + STEAM PIPES",
    "蒸汽散去，两个底座上各多了一颗红苹果，连果梗弯曲的角度都一样。", 77, 6, ["left", "right", "top", "bottom"], ["left", "right", "top", "bottom"],
  ),
  layeredCard(
    "1014", "S", "LEAVE", "#86e3ff",
    "靛蓝出口 × 腾空的旅人 × 碎光环带", "INDIGO EXIT + RISING TRAVELLER + SHARDS OF LIGHT",
    "脚下的地面忽然消失，旅人仰面飞向那道亮光，蓝色碎片朝相反的方向坠去。", 78, 7, [], ["left", "right", "top", "bottom"],
  ),
  layeredCard(
    "1018", "S", "LEVY", "#86d8ff",
    "木纹账桌 × 高举的蓝卡 × 印章与零钱", "LEDGER DESK + BLUE CARD + STAMP AND CHANGE",
    "一张蓝卡挡住了半张脸。桌上的零钱还没数完，红印章已经摆在手边。", 76, 6, ["left", "top", "bottom"], ["left", "right", "bottom"],
  ),
  layeredCard(
    "1021", "S", "MUG", "#7af194",
    "暮色小径 × 紧握的绿包袱 × 飞散的零钱", "SUNSET ROAD + GREEN BUNDLE + LOOSE CHANGE",
    "红衣人已经跑到路的尽头，两双手还攥着同一个包袱，几枚零钱从结扣旁飞了出来。", 13, 6, ["left", "right", "top", "bottom"], ["left", "right", "top", "bottom"],
  ),
  layeredCard(
    "1035", "S", "FORTRESS", "#c6ff60",
    "环形念光 × 合掌静坐的人 × 尖锐的红色冲击", "LUMINOUS WARD + MEDITATING FIGURE + SCARLET IMPACTS",
    "红光从四面撞上圆形护壁。正中的人仍然合着双手，连念珠也没动一下。", 13, 7, [], ["left", "right", "top", "bottom"],
  ),
  layeredCard(
    "1036", "SS", "EYE OF GOD", "#ff845a",
    "星盘暗室 × 三角中的金瞳 × 紫色手印", "STAR CHAMBER + GOLDEN EYE + VIOLET HANDS",
    "双手合出一个三角，金瞳从指缝间睁开。转动卡片，瞳孔背后的星盘也随之移位。", 78, 7, [], ["left", "right", "bottom"],
  ),
  layeredCard(
    "102", "SS", "VOUCHER", "#67fff0",
    "镶金星轨 × 薄荷色兑换券 × 绕指彩带", "GOLDEN ORBIT + MINT VOUCHER + RIBBON TRAIL",
    "指间的兑换券刚一举起，星轨便对准了票角，红金彩带从手边绕过。", 77, 6, ["bottom"], ["left", "right", "top", "bottom"],
  ),
  layeredCard(
    "110", "SS", "RULER'S INVITATION", "#ffcc4f",
    "云上城堡 × 火漆邀请函 × 金带与羽片", "CASTLE IN THE SKY + SEALED INVITATION + GOLD RIBBONS",
    "城堡的灯亮起来时，盖着红色火漆的信越过了云海。金带还绕在信封外。", 77, 7, [], ["left", "right", "bottom"],
  ),
  {
    cardId: "083",
    rarity: "event-parallax",
    mapExclusive: true,
    mechanismZh: "绯红裂纹背幕 × 真实之剑浮雕 × 碎裂幻镜前景",
    mechanismEn: "CRIMSON SEAL + SWORD OF TRUTH + SHATTERED ILLUSION SHARDS",
    taglineZh: "一剑斩碎虚假幻影，蓝金符文与碎裂的镜片在倾角间错落飞溅。",
    themeAccent: "#56e0ff",
    ambientGlow: "rgba(86, 224, 255, 0.56)",
    footerWash: "rgba(22, 16, 52, 0.92)",
    nearOverInnerFrame: true,
    sandwichedMark: {
      text: "SWORD OF TRUTH",
      topPct: 13.5,
      opacity: 0.2,
    },
    layers: layerPaths("083"),
    tuning: {
      far: {
        scale: 1.18, shiftPx: -16, zPx: -20, explodeZPx: -96,
      },
      mid: {
        scale: 1.07, shiftPx: 7, zPx: 22, explodeZPx: 0,
        dropShadow: "rgba(24, 10, 44, 0.56)",
      },
      near: {
        scale: 1.13, shiftPx: 22, zPx: 54, explodeZPx: 96,
        anchoredEdges: ["left", "right", "bottom"] as const,
        dropShadow: "rgba(18, 12, 46, 0.44)",
      },
    },
  },
  // BEGIN_NANO_BANANA_SLOTS
  nanoBananaCard(
    "003", "A", "PITCHER OF ETERNAL WATER", "#46d8ff", "rgba(16, 22, 52, 0.90)",
    "金穹石井 × 涌泉红壶 × 飞溅浪冠", "SUNLIT WELL + ETERNAL PITCHER + SPLASH CROWN",
    "红陶壶口倾斜不息，清泉越过阶梯井壁直落碧潭，水花在画前四溅。", 13, 6, ["bottom"], ["left", "right", "bottom"],
  ),
  nanoBananaCard(
    "004", "A", "SKIN CARE HOT SPRINGS", "#ffc94d", "rgba(38, 18, 42, 0.90)",
    "夜色汤屋 × 碧玉狮首泉 × 金雾汤池", "BATHHOUSE SKY + JADE LION SPOUT + GOLDEN STEAM",
    "碧绿石雕狮首倾注温热金泉，暖白雾气漫过红砖浴池，水面微光浮动。", 12, 5, ["top"], ["left", "right", "bottom"],
  ),
  nanoBananaCard(
    "006", "A", "LIQUOR SPRING", "#5ce8ff", "rgba(10, 24, 54, 0.90)",
    "暗夜月影 × 湛蓝酒泉盘 × 水幕金露", "MOONLIT SANCTUARY + AZURE BASIN + GOLDEN NECTAR",
    "月色映在深蓝石台，清冽泉水沿盘缘垂落成幕，一滴琥珀美酒在中央凝成。", 13, 5, ["bottom"], ["left", "right", "bottom"],
  ),
  nanoBananaCard(
    "010", "A", "GOLDEN GUIDEBOOK", "#ffbe44", "rgba(24, 22, 54, 0.90)",
    "海湾飞艇图 × 黄金指南册 × 旅人双影", "COASTAL VISTA + GOLDEN GUIDEBOOK + TRAVELLER SILHOUETTES",
    "翻开镶金指南册，海岸城堡与飞艇在地图间展开，远处的邂逅已在途中。", 12, 6, [], ["left", "right", "bottom"],
  ),
  nanoBananaCard(
    "011", "B", "GOLDEN SCALES", "#ffd447", "rgba(38, 16, 26, 0.90)",
    "命运岔云 × 黄金守望天秤 × 闪耀星尘", "DESTINY CLOUDS + GOLDEN SCALES + FATE SPARKS",
    "金色守望者托起双盘，云海下的光路微微倾斜，指向更有利的未来。", 76, 6, [], ["left", "right", "bottom"],
  ),
  nanoBananaCard(
    "013", "A", "LUCK BANKBOOK", "#5ef29e", "rgba(22, 34, 48, 0.90)",
    "日光流金桌 × 飞翼青绿存折 × 四叶草金币", "GOLDEN STREAM + WINGED BANKBOOK + CLOVERS & COINS",
    "翼心徽章在青绿封面上闪动，平日攒下的小幸运汇成金币长河倾泻而出。", 12, 6, [], ["left", "right", "top", "bottom"],
  ),
  nanoBananaCard(
    "014", "B", "CONNECTION SEVERING SCISSORS", "#58a8ff", "rgba(38, 12, 22, 0.90)",
    "深绯绒幕 × 蓝柄金刃剪 × 断落丝带", "CRIMSON VELVET + ORNATE SHEARS + SEVERED RIBBON",
    "湛蓝镂空剪柄轻轻一合，粉红丝带应声而断，昔日牵绊从此各奔东西。", 13, 6, [], ["left", "right", "bottom"],
  ),
  nanoBananaCard(
    "018", "A", "IMP'S WINK", "#c86dff", "rgba(42, 10, 32, 0.90)",
    "暗绯魔纹幕 × 眨眼小恶魔 × 荆棘红蔷薇", "CRIMSON VEIL + WINKING IMP + THORNY ROSES",
    "紫发小恶魔执着薄荷三叉戟俏皮眨眼，绯红蔷薇在画前缠绕盛开。", 12, 6, [], ["left", "right", "bottom"],
  ),
  nanoBananaCard(
    "019", "A", "POLTERGEIST PILLOW", "#66ecff", "rgba(12, 22, 64, 0.90)",
    "午夜星蓝被 × 游魂双影枕 × 金穗与流光", "MIDNIGHT QUILT + ASTRAL PILLOW + GOLD TASSELS",
    "头枕四角金穗白枕安然入梦，淡青半透明灵魂已悄然浮上夜空。", 78, 6, ["bottom"], ["left", "right", "top", "bottom"],
  ),
  nanoBananaCard(
    "020", "B", "MOOD CLOCK", "#ff5fa8", "rgba(42, 16, 48, 0.90)",
    "晴雨心境路 × 怀表心度计 × 情绪光晕", "EMOTION HORIZON + MOOD POCKET WATCH + AURA RINGS",
    "金色与玫红表盖翻开，四色情绪刻度随指尖偏转，脚下心路瞬息切换晴雨。", 74, 6, ["top", "right"], ["left", "right", "bottom"],
  ),
  nanoBananaCard(
    "021", "B", "X-RAY GOGGLES", "#56ff9a", "rgba(14, 24, 38, 0.90)",
    "石砌暗廊 × 透视骷髅镜 × 绿光扫影", "STONE CORRIDOR + X-RAY GOGGLES + FLUORO SCAN",
    "厚重蓝金镜框贴近石墙，幽绿透视光圈立刻照出墙后清晰的骨骼轮廓。", 12, 6, ["left"], ["left", "right", "bottom"],
  ),
  nanoBananaCard(
    "022", "A", "TORAEMON", "#ff9e36", "rgba(16, 36, 28, 0.90)",
    "翡翠丛林 × 藏宝脱拉A梦 × 藤蔓与飞宝", "JUNGLE CANOPY + TORAEMON + VINES & TREASURE",
    "圆滚滚的橘纹小虎晃着铃铛，四次元白腹袋正往外冒出金币与棱彩宝石。", 12, 6, [], ["left", "right", "top", "bottom"],
  ),
  nanoBananaCard(
    "023", "B", "TOME OF A THOUSAND TALES", "#52c8ff", "rgba(18, 22, 62, 0.90)",
    "幻想涡流 × 群书幻境 × 书签与彩带", "STORY VORTEX + POP-UP TOMES + RIBBON BOOKMARKS",
    "每一页都跃出全新的城堡、帆船与紫龙，夹进书签就能留住此刻奇谭。", 12, 6, ["bottom"], ["left", "right", "top", "bottom"],
  ),
  nanoBananaCard(
    "024", "A", "HYPOTHETICAL T.V.", "#4eeeff", "rgba(20, 18, 52, 0.90)",
    "暖黄客厅 × 如果电视与光幕 × 遥控器前景", "COZY LIVING ROOM + BRANCHING SCREENS + REMOTE",
    "按下遥控器输入假设，三道平行未来从彩色荧幕中投射展开，清晰如纪录片。", 12, 6, ["left", "right"], ["left", "right", "bottom"],
  ),
  {
    cardId: "025",
    rarity: "event-parallax",
    mapExclusive: true,
    mechanismZh: "疾风裂空 × 曜黑二十面骰 × 电青星芒",
    mechanismEn: "SPEEDLINE BURST + OBSIDIAN D20 + FATE FLASH",
    taglineZh: "十九面闪耀星芒与唯一一面骷髅在半空翻滚，落定瞬间决定大吉或大凶。",
    themeAccent: "#3de2ff",
    ambientGlow: "rgba(61, 226, 255, 0.56)",
    footerWash: "rgba(10, 22, 54, 0.90)",
    nearOverInnerFrame: true,
    sandwichedMark: {
      text: "RISKY DICE",
      topPct: 13,
      opacity: 0.2,
    },
    layers: layerPaths("025"),
    tuning: {
      far: { scale: 1.18, shiftPx: -16, zPx: -20, explodeZPx: -96 },
      mid: { scale: 1.07, shiftPx: 7, zPx: 22, explodeZPx: 0, dropShadow: "rgba(18, 10, 44, 0.54)" },
      near: {
        scale: 1.13, shiftPx: 22, zPx: 54, explodeZPx: 94,
        anchoredEdges: ["left", "right", "top", "bottom"] as const,
        dropShadow: "rgba(12, 8, 36, 0.42)",
      },
    },
  },
  nanoBananaCard(
    "026", "A", "NIGHT SHIFT DWARVES", "#ffe054", "rgba(14, 18, 52, 0.90)",
    "月夜工坊 × 七个夜班小矮人 × 齿轮与提灯", "MOONLIT WORKSHOP + SEVEN DWARVES + GEARS & LANTERNS",
    "圆月升上阁楼窗外，戴着彩帽的七个小矮人点起提灯，趁主人熟睡全力赶工。", 13, 5, ["bottom"], ["left", "right", "bottom"],
  ),
  nanoBananaCard(
    "027", "B", "BOOK OF V.I.P. PASSES", "#ffb84d", "rgba(22, 18, 44, 0.90)",
    "鎏金铁门 × 优雅持券人 × 飘散VIP券", "GILDED GATES + VIP HOLDER + FLOATING PASSES",
    "亮出印有面容的红边通行券，森严鎏金大门随即敞开，一切禁区皆畅行无阻。", 12, 6, ["bottom"], ["left", "right", "bottom"],
  ),
  nanoBananaCard(
    "028", "B", "CAPRICIOUS REMOTE", "#66f0df", "rgba(28, 16, 56, 0.90)",
    "绯紫电波幕 × 双盘薄荷遥控器 × 信号弧光", "HYPNOTIC WAVES + DUAL-DIAL REMOTE + SIGNAL ARCS",
    "两枚指针表盘与橙色滑钮同时亮起，波浪状念波从双天线扩散，牵动十种心绪。", 13, 6, ["bottom"], ["left", "right", "top", "bottom"],
  ),
  nanoBananaCard(
    "029", "A", "PRE-ORDER VOUCHERS", "#ffd966", "rgba(44, 22, 16, 0.90)",
    "暖褐典藏幕 × 扇展预约券册 × 金色星点", "ESPRESSO VELVET + VOUCHER FAN + GOLDEN SPARKS",
    "厚厚一册千张米黄预约券如扇面展开，落笔写下商品名便锁定必得席位。", 13, 6, [], ["left", "right", "top", "bottom"],
  ),
  nanoBananaCard(
    "030", "B", "FAVOR CUSHION", "#7de4ff", "rgba(14, 34, 62, 0.90)",
    "晴空云带 × 浮空荷叶边软垫 × 柔光绒星", "SKY DRIFT + TUFTED CUSHION + SOFT GLOW",
    "浅蓝荷叶边软垫在木凳上方轻盈悬浮，只要落座其上，心愿便会得到应允。", 13, 6, ["bottom"], ["left", "right", "top", "bottom"],
  ),
  nanoBananaCard(
    "032", "B", "PARROT CANDY", "#ffd633", "rgba(22, 22, 68, 0.90)",
    "深蓝声浪幕 × 靶心黄莺糖 × 环绕音环", "SONIC FIELD + BULLSEYE CANDY + VOCAL RINGS",
    "金白红三色糖片在声波旋涡中轻转，含入口中便能自由拟出世间百籁之音。", 13, 6, [], ["left", "right", "top", "bottom"],
  ),
  nanoBananaCard(
    "034", "B", "UNIVERSAL SURVEY", "#ff78c4", "rgba(38, 16, 56, 0.90)",
    "绯紫星点幕 × 粉框问卷夹与金笔 × 勾选光迹", "VIOLET STUDIO + SURVEY CLIPBOARD + CHECK SPARKS",
    "蓝夹固定着洁白问卷，金色铅笔正逐格落笔，再难启齿的问题也会如实作答。", 13, 6, ["bottom"], ["left", "right", "top", "bottom"],
  ),
  nanoBananaCard(
    "037", "B", "FLEDGLING ATHLETE", "#52b8ff", "rgba(18, 34, 68, 0.90)",
    "晴空球场 × 挥棒击球手 × 飞球速度线", "STADIUM SKY + PRO BATTER + BASEBALL STREAK",
    "蓝色头盔下的目光锁定来球，橙色球棒蓄势挥出，白球划过万里晴空。", 12, 6, ["bottom"], ["left", "right", "top", "bottom"],
  ),
  nanoBananaCard(
    "038", "B", "FLEDGLING ARTIST", "#5ce88a", "rgba(38, 22, 26, 0.90)",
    "暖木画廊 × 绿衣青发画家 × 鎏金画框角", "GALLERY WALL + BLUE-HAIRED ARTIST + GILT FRAMES",
    "青发画家张开双臂展示新作，暖棕展墙与鎏金画框间满溢跃动的灵感色彩。", 12, 6, ["bottom"], ["left", "right", "bottom"],
  ),
  nanoBananaCard(
    "039", "B", "FLEDGLING POLITICIAN", "#ff625c", "rgba(26, 18, 52, 0.90)",
    "议会地图厅 × 演说政治家 × 讲台与麦克风", "ASSEMBLY HALL + CHARISMATIC ORATOR + PODIUM MICS",
    "深色西装与鲜红领带在聚光灯下熠熠生辉，讲台前自信竖起的大拇指引来满堂喝彩。", 12, 6, ["bottom"], ["left", "right", "bottom"],
  ),
  nanoBananaCard(
    "040", "B", "FLEDGLING MUSICIAN", "#d96bff", "rgba(24, 14, 56, 0.90)",
    "霓虹聚光舞台 × 双人乐队主唱 × 音浪彩带", "SPOTLIGHT STAGE + STAGE DUO + NEON BEAMS",
    "紫发主唱紧握复古麦克风放声高歌，身后吉他手拨响和弦，整座舞台随节拍震动。", 12, 6, ["bottom"], ["left", "right", "bottom"],
  ),
  nanoBananaCard(
    "041", "B", "FLEDGLING PILOT", "#ffae38", "rgba(14, 30, 66, 0.90)",
    "碧海蓝天 × 敬礼飞艇机长 × 云层与甲板栏", "AZURE SKIES + AIRSHIP PILOT + DECK RAIL & CLOUDS",
    "深蓝制服机长举手致敬，身后金橙色巨型飞艇掠过蔚蓝海面与翻滚云海。", 12, 6, ["bottom"], ["left", "right", "bottom"],
  ),
  nanoBananaCard(
    "042", "B", "FLEDGLING NOVELIST", "#ff7854", "rgba(42, 16, 28, 0.90)",
    "绯红书架库 × 伏案绿发作家 × 翻飞原稿纸", "CRIMSON LIBRARY + NOVELIST AT DESK + FLYING MANUSCRIPTS",
    "绯红书架高耸环绕，绿发作家落笔如飞，写满灵感的稿纸在书桌四周轻舞飞扬。", 12, 6, ["bottom"], ["left", "right", "top", "bottom"],
  ),
  nanoBananaCard(
    "043", "B", "FLEDGLING GAMBLER", "#ff5468", "rgba(18, 34, 32, 0.90)",
    "午夜赌桌灯 × 亮牌赌徒 × 筹码堆与飞牌", "CASINO SPOTLIGHT + MASTER GAMBLER + CHIPS & CARDS",
    "一束金光照落翡翠绒桌，红蓝筹码垒成高塔，最后一张红方王牌应手亮出。", 12, 6, ["bottom"], ["left", "right", "bottom"],
  ),
  nanoBananaCard(
    "044", "B", "FLEDGLING ACTOR", "#5ce0ff", "rgba(16, 26, 48, 0.90)",
    "片场绿幕灯 × 翩跹双人主役 × 场记板与光束", "STUDIO RIGS + LEADING DUO + SPOTLIGHT GLARE",
    "剧组灯架与长杆话筒在片场亮起，蓝衣男主托起红发舞伴，瞬间定格银幕名场面。", 12, 6, ["bottom"], ["left", "right", "top", "bottom"],
  ),
  nanoBananaCard(
    "045", "B", "FLEDGLING CEO", "#ff5a4f", "rgba(16, 28, 44, 0.90)",
    "高塔窗景 × 红装大社长 × 沙盘城市前景", "SKYLINE SUITE + RED-SUIT CEO + MODEL METROPOLIS",
    "三位黑衣随从肃立身后，红装社长俯瞰整座微缩商业沙盘，一举手便定下版图。", 12, 6, ["left"], ["left", "right", "bottom"],
  ),
  nanoBananaCard(
    "046", "A", "GOLD DUST GIRL", "#ffd94a", "rgba(38, 20, 18, 0.90)",
    "暗木静室 × 浴池金粉少女 × 旋舞金尘带", "TIMBER SANCTUARY + GOLD DUST GIRL + SWIRLING GOLD DUST",
    "少女蜷坐于暖黄木浴中，周身细密金粉随微光缓缓旋起，映亮整间暗木静室。", 12, 6, [], ["left", "right", "top", "bottom"],
  ),
  nanoBananaCard(
    "047", "A", "SLEEPING GIRL", "#b58cff", "rgba(20, 18, 56, 0.90)",
    "星夜时钟幕 × 紫发安眠少女 × 垂帘与梦星", "STARRY CLOCKS + SLEEPING GIRL + VELVET DRAPES",
    "星夜帷幔下时钟静静流转，紫发少女代你沉入甜梦，让你昼夜皆保持充沛神采。", 12, 5, ["bottom"], ["left", "right", "top"],
  ),
  nanoBananaCard(
    "048", "A", "AROMATHERAPY GIRL", "#ff6e8c", "rgba(18, 38, 34, 0.90)",
    "蔷薇花廊 × 香气少女 × 薄荷香风与红花", "ROSE ARBOR + AROMATHERAPY GIRL + SCENT RIBBONS",
    "穿行于鲜红蔷薇拱门之间，一缕清透薄荷香风环绕少女轻舞，抚平所有疲惫。", 12, 6, ["bottom"], ["left", "right", "top", "bottom"],
  ),
  nanoBananaCard(
    "049", "A", "MINIATURE MERMAID", "#c078ff", "rgba(18, 28, 56, 0.90)",
    "碧波掌心池 × 紫尾掌上人鱼 × 水珠与星音", "TIDAL PALM + MINIATURE MERMAID + PEARLS & NOTES",
    "掌心捧着盛满清水的紫贝壳，拇指大小的橙发人鱼轻甩尾鳍，随时唱出清越歌声。", 12, 6, ["bottom"], ["left", "right", "top", "bottom"],
  ),
  nanoBananaCard(
    "050", "A", "MINIATURE DINO", "#94e842", "rgba(22, 34, 24, 0.90)",
    "远古蕨林 × 掌上三角龙 × 近景阔蕨叶", "PREHISTORIC FERNS + PALM TRICERATOPS + FROND FRAME",
    "袖珍碧绿三角龙迈着小短腿站在掌心，耳畔远古蕨叶婆娑，每一代都在悄然进化。", 12, 6, ["bottom", "left"], ["left", "right", "top", "bottom"],
  ),
  nanoBananaCard(
    "052", "B", "PEARL LOCUSTS", "#8af056", "rgba(48, 14, 18, 0.90)",
    "绯红麦野 × 碧绿珍珠蝗 × 摇曳金穗", "CRIMSON MEADOW + PEARL LOCUST + GOLDEN REEDS",
    "绯红晴空下金黄芦苇轻晃，碧绿蝗虫紧握茎叶，腹中隐隐透出温润珍珠微光。", 12, 6, [], ["left", "right", "bottom"],
  ),
  nanoBananaCard(
    "053", "A", "KING WHITE STAG BEETLE", "#e8f6ff", "rgba(38, 14, 24, 0.90)",
    "暮色林冠 × 王者白大甲 × 树皮与臣蚁", "DUSK CANOPY + WHITE STAG KING + BARK & RETAINERS",
    "傍晚微风拂过深红树干，雪白甲虫高举赤红巨颚巡行，群蚁沿枝干紧随其后。", 12, 6, [], ["left", "right", "top", "bottom"],
  ),
  nanoBananaCard(
    "054", "A", "MILLENNIUM BUTTERFLY", "#d05cff", "rgba(18, 36, 36, 0.90)",
    "晴空林隙 × 蓝绯千年凤蝶 × 翠绿阔叶框", "SUNLIT CANOPY + MILLENNIUM BUTTERFLY + EMERALD LEAVES",
    "蓝紫与绯红交织的几何蝶翼在林隙舒展，洒落细碎鳞粉，象征世代绵延的繁荣。", 76, 7, [], ["left", "right", "bottom"],
  ),
  nanoBananaCard(
    "055", "A", "REVENGE SHOP", "#ff4d42", "rgba(38, 12, 18, 0.90)",
    "赤铁暗铺 × 墨镜复仇店主 × 柜台与木札", "CRIMSON SHOP + VENGEANCE KEEPER + COUNTER EDGE",
    "墨镜店主扛起鲜红钉棒咧嘴而笑，墙上兵器森然，报复分量全凭柜台筹码。", 12, 6, ["bottom"], ["left", "right", "bottom"],
  ),
  nanoBananaCard(
    "056", "B", "PERFECT MEMORY STUDIO", "#ffcf66", "rgba(12, 30, 38, 0.90)",
    "青黛画墙 × 记忆投影相片 × 复古相机前景", "TEAL GALLERY + MEMORY PORTRAIT + BOX CAMERA",
    "红布盖着的复古木相机闪光一亮，往昔时光便在画墙正中凝成鲜活相片。", 12, 5, [], ["left", "right", "bottom"],
  ),
  nanoBananaCard(
    "057", "A", "HIDEOUT REALTOR", "#ffd447", "rgba(16, 30, 42, 0.90)",
    "管道秘室门 × 举钥经纪人 × 密室钢框", "HIDDEN VAULT + KEY-BEARING REALTOR + PIPES & FRAME",
    "暗墙后的鹅黄秘门悄然推开，白面经纪人高举金钥匙，为你筑起无人知晓的藏身处。", 12, 6, ["bottom"], ["left", "right", "top", "bottom"],
  ),
  nanoBananaCard(
    "058", "A", "SECRETS VIDEO RENTAL", "#52b4ff", "rgba(28, 18, 42, 0.90)",
    "录像带暗架 × 嘘声店员与蓝带 × 金光封口", "CASSETTE SHELVES + HUSHED CLERK & VHS + SECRET GLOW",
    "店员竖指抵唇轻声示意保密，柜台上的蓝壳录像带正散发着不可言说的微光。", 12, 6, ["left", "bottom"], ["left", "right", "bottom"],
  ),
  nanoBananaCard(
    "059", "A", "INSTANT FOREIGN LANGUAGE SCHOOL", "#b870ff", "rgba(24, 18, 56, 0.90)",
    "黑板符号墙 × 紫衣外语导师 × 漂浮对话泡", "CHALKBOARD CLASS + LANGUAGE TEACHER + SPEECH BUBBLES",
    "紫衣导师轻点黑板，几何语符与电光气泡在教室中连成流线，学习时间尽数存入计时器。", 12, 6, ["bottom"], ["left", "right", "top", "bottom"],
  ),
  nanoBananaCard(
    "060", "B", "LONG LOST DELIVERY", "#ffd43b", "rgba(18, 30, 58, 0.90)",
    "晴空公路 × 疾跑蓝衣速递员 × 速度线与尘烟", "SUNLIT HIGHWAY + BLUE COURIER + SPEED STREAKS",
    "拨通专线次日即达，蓝衣快递员怀抱盖着红印的黄包裹沿晴空大道全速奔来。", 12, 6, ["bottom"], ["left", "right", "bottom"],
  ),
  nanoBananaCard(
    "061", "A", "VENDING CHECK-UP", "#4eff96", "rgba(12, 34, 34, 0.90)",
    "诊室玻璃窗 × 翠绿体检扫描门 × 激光扫描线", "CLINIC BAY + GREEN BODY SCANNER + LASER SWEEP",
    "投入金币踏入翠绿弧形扫描门，青红双色光束瞬间扫过全身，立刻给出体检判定。", 12, 6, ["bottom"], ["left", "right", "top", "bottom"],
  ),
  nanoBananaCard(
    "062", "B", "CLUB \"YOU RULE\"", "#ffd84d", "rgba(44, 12, 24, 0.90)",
    "曜金光冠幕 × 白金王座与红毯 × 欢呼金众", "RADIANT CROWN HALL + GOLDEN THRONE + CHEERING CROWD",
    "绯红长毯直通光辉王座，两侧金衣侍从齐声恭候，踏入其中便是一言九鼎的国王。", 12, 6, ["bottom"], ["left", "right", "bottom"],
  ),
  nanoBananaCard(
    "063", "B", "VIRTUAL RESTAURANT", "#46f0ff", "rgba(12, 26, 52, 0.90)",
    "全息霓虹堂 × 浮空珍馐餐桌 × 网格光框", "CYBER BISTRO + HOLOGRAM FEAST + DIGITAL GRID",
    "青蓝全息餐桌点亮虚空，烤乳猪、蛋糕与佳酿凌空浮现，饱腹之后不添半分热量。", 12, 6, ["bottom"], ["left", "right", "bottom"],
  ),
  nanoBananaCard(
    "064", "B", "WITCH'S LOVE POTION", "#ff62a8", "rgba(44, 12, 42, 0.90)",
    "紫纱暗室 × 魔女与心形药瓶 × 桃红心雾", "VIOLET SANCTUM + WITCH & HEART FLASK + PINK MIST",
    "紫袍魔女倾倒翠绿心形药瓶，桃红药液化作旋转爱心雾气，轻轻一吻便倾心相许。", 12, 6, ["right"], ["left", "right", "bottom"],
  ),
  nanoBananaCard(
    "066", "B", "WITCH'S DIET PILLS", "#ff5468", "rgba(38, 12, 40, 0.90)",
    "暗紫药坊 × 魔女与绯红药瓶 × 黄金天秤前景", "PLUM APOTHECARY + DIET PILL BOTTLE + WEIGHT SCALE",
    "一粒减重一公斤，绯红药瓶倾洒出红白药丸，魔女注视着画前缓缓抬升的黄金天秤。", 12, 6, ["right"], ["left", "right", "bottom"],
  ),
  nanoBananaCard(
    "067", "B", "DOYEN'S GROWTH PILLS", "#ffaa2e", "rgba(14, 24, 64, 0.90)",
    "深蓝刻度图 × 拾药巨手与翠碗 × 跃升橙光", "GROWTH CHART + HAND & GREEN BOWL + RISING SPARKS",
    "长老之手自碧绿药碗拈起金橙圆丸，背后身高剪影逐阶拔高，一粒便增一公分。", 12, 6, ["top", "bottom"], ["left", "right", "bottom"],
  ),
  nanoBananaCard(
    "068", "A", "DOYEN'S VIRILITY PILLS", "#c866ff", "rgba(24, 16, 62, 0.90)",
    "炽彩电光幕 × 紫丸与绿药碗 × 澎湃能量弧", "ELECTRIC BURST + VIOLET PILLS & BOWL + POWER ARCS",
    "赤青紫三色电光在背后炸开，指尖拈起饱满紫丸，碗中源源不断的精力呼之欲出。", 12, 6, ["top", "bottom"], ["left", "right", "top", "bottom"],
  ),
  nanoBananaCard(
    "069", "B", "DOYEN'S HAIR RESTORER", "#4eff78", "rgba(12, 26, 62, 0.90)",
    "深蓝静幕 × 翠绿生发原液 × 怒放发丝光", "COBALT GROUND + GREEN ELIXIR + SPROUTING BURST",
    "手指蘸起浓稠翠绿生发液轻点发顶，浓密橙发瞬间如焰火般蓬勃竖起，切记戴好手套。", 12, 6, ["top", "bottom"], ["left", "right", "bottom"],
  ),
  nanoBananaCard(
    "070", "A", "MAD SCIENTIST'S STEROIDS", "#ff4f6e", "rgba(38, 16, 36, 0.90)",
    "实验格室 × 博士与绯红量杯 × 巨肌投影", "LAB CHAMBER + CRIMSON BEAKER + HERCULEAN SHADOW",
    "狂气博士高举装满浓稠深红试剂的玻璃量杯，脚下投出的却是如山般伟岸的肌肉剪影。", 12, 6, ["left", "bottom"], ["left", "right", "bottom"],
  ),
  nanoBananaCard(
    "071", "A", "MAD SCIENTIST'S PHEROMONES", "#ff6ec4", "rgba(26, 20, 48, 0.90)",
    "花街人群 × 博士与粉雾烧瓶 × 魅惑粉烟带", "CROWDED STREET + PHEROMONE FLASK + PINK VAPOR",
    "博士摇动玻璃烧瓶喷出浓烈桃红烟雾，整条街道的行人瞬间化作蜂拥而至的追随者。", 12, 6, ["bottom"], ["left", "right", "top", "bottom"],
  ),
  nanoBananaCard(
    "072", "A", "MAD SCIENTIST'S PLASTIC SURGERY", "#52ff98", "rgba(18, 30, 32, 0.90)",
    "手术灯舱 × 博士与翡翠面具 × 精密仪表台", "SURGERY BAY + EMERALD MASK + CONTROL CONSOLE",
    "手术无影灯亮起幽绿光芒，博士操纵布满线缆的绿色假面，只须一张照片便能重塑容颜。", 12, 6, ["left", "bottom"], ["left", "right", "bottom"],
  ),
  nanoBananaCard(
    "073", "A", "NIGHT JADE", "#46c8ff", "rgba(10, 18, 42, 0.90)",
    "幽蓝魔焰城 × 漆黑勾玉与暗影客 × 厄运蓝烟", "PHANTOM CITADEL + NIGHT MAGATAMA + CURSE MIST",
    "漆黑如夜的勾玉悬于暗影斗篷掌上，幽蓝魔焰在城墙后燃起，悄然转嫁逼近的灾祸。", 12, 6, ["bottom"], ["left", "right", "top", "bottom"],
  ),
  nanoBananaCard(
    "074", "A", "SAGE'S AQUAMARINE", "#66e8ff", "rgba(22, 20, 56, 0.90)",
    "书院拱穹 × 悬空海蓝宝石 × 智友群像", "SCHOLAR ARCHES + AQUAMARINE DROP + KINDRED FRIENDS",
    "圆润透亮的海蓝宝石悬于书院拱顶之下，温和碧光映照着一群志同道合的终身益友。", 12, 6, [], ["left", "right", "bottom"],
  ),
  nanoBananaCard(
    "075", "A", "WILD LUCK ALEXANDRITE", "#ff4d6a", "rgba(42, 14, 34, 0.90)",
    "红金漩涡幕 × 绯红蓝叉巨戒 × 飞旋纸牌骰", "FORTUNE VORTEX + ALEXANDRITE RING + CARDS & DICE",
    "湛蓝交叉戒托牢牢镶嵌着绯红变色巨钻，纸牌与骰子在红金漩涡中翻飞，吉凶难料。", 12, 7, [], ["left", "right", "top", "bottom"],
  ),
  nanoBananaCard(
    "076", "B", "ROAMING RUBY", "#c85cff", "rgba(26, 22, 54, 0.90)",
    "千里山途 × 紫红流浪宝石 × 分岔旅路", "WANDERING PEAKS + ROAMING RUBY + WINDING ROADS",
    "紫红刻面红宝石高悬于纵横交错的山峦旅路之上，纵使坐拥万贯，也注定漂泊四方。", 12, 6, [], ["left", "right", "bottom"],
  ),
  nanoBananaCard(
    "078", "B", "LONELY SAPPHIRE", "#3e96ff", "rgba(18, 18, 52, 0.90)",
    "烛光空席厅 × 泪滴蓝宝石 × 白瓷托盘", "EMPTY BANQUET + TEARDROP SAPPHIRE + PORCELAIN PLATE",
    "长桌尽头孤烛微明、双椅空置，洁白瓷盘上的深蓝泪滴宝石折射着清冷孤寂的光芒。", 12, 6, ["bottom"], ["left", "right", "top", "bottom"],
  ),
  nanoBananaCard(
    "079", "A", "RAINBOW DIAMOND", "#ff78e8", "rgba(16, 26, 56, 0.90)",
    "极光射线天 × 五彩刻面巨钻 × 伸向虹光之手", "PRISM SKY + RAINBOW DIAMOND + REACHING HANDS",
    "赤橙黄绿青蓝紫切面在天光中同时绽放，相爱之人伸手相触，誓约便永不分离。", 12, 7, [], ["left", "right", "top", "bottom"],
  ),
  nanoBananaCard(
    "082", "A", "STAFF OF JUDGMENT", "#b86eff", "rgba(32, 16, 52, 0.90)",
    "雷云石柱庭 × 紫袍天罚之杖 × 审判紫电", "STORM COURT + JUDGMENT STAFF + VIOLET LIGHTNING",
    "紫袍裁决者高举骷髅长杖直指雷云，善恶天平在电光间落判，作恶更深者难逃天罚。", 12, 6, ["bottom", "left"], ["left", "right", "top"],
  ),
  nanoBananaCard(
    "084", "D", "PALADIN'S NECKLACE", "#7effc4", "rgba(18, 34, 46, 0.90)",
    "圣光破暗天 × 十字圣骑士链 × 驱散黑雾", "HOLY DAWN + PALADIN MEDALLION + BANISHED CURSE",
    "四向银刃环护着翡翠十字徽章，圣光从金链间扩散，将一切缠绕卡面的黑雾诅咒反弹净化。", 12, 6, ["bottom"], ["left", "right", "top", "bottom"],
  ),
  nanoBananaCard(
    "086", "A", "QUIVER OF FRUSTRATION", "#ff5c72", "rgba(28, 16, 56, 0.90)",
    "漩涡夜云天 × 扇形红弓十箭 × 离岛光矢", "WARP CLOUDS + FAN QUIVER BOW + LEAVING ARROW",
    "暗红弧弓如折扇展开十支蓝羽细箭，离弦一箭化作白光漩涡，将目标送离岛屿。", 12, 6, ["bottom"], ["left", "right", "top", "bottom"],
  ),
  nanoBananaCard(
    "088", "A", "ETERNAL HAMMER", "#ff9e2c", "rgba(16, 28, 52, 0.90)",
    "裂空秘岛 × 炽金十字巨槌 × 震波碎云", "SHATTERED SKY + ETERNAL HAMMER + SHOCKWAVE ARCS",
    "双头炽金巨槌裹挟着青白裂空漩涡轰然砸落，任何防御咒语在冲击面前都将黯然失色。", 12, 7, [], ["left", "right", "top", "bottom"],
  ),
  nanoBananaCard(
    "089", "A", "TAX COLLECTOR'S GAUNTLET", "#66e88a", "rgba(20, 26, 40, 0.90)",
    "暗金账厅 × 绿藤护手税务官 × 飞舞征税卡", "TREASURY HALL + EMERALD GAUNTLET + LEVIED CARDS",
    "精雕翠藤护手套在腕间，税务官眯眼审视指尖金币，四周无数卡牌正被强行征收浮空。", 12, 6, ["bottom", "right"], ["left", "right", "top", "bottom"],
  ),
  nanoBananaCard(
    "090", "A", "MEMORY HELMET", "#46c4ff", "rgba(32, 18, 44, 0.90)",
    "无尽卷宗山 × 巨型蓝金记忆盔 × 散落笔记", "TOWER OF SCROLLS + MEMORY HELMET + ARCHIVE PAPERS",
    "戴上沉重无比的蓝金犄角巨盔，纵然被如山卷宗包围，过目的一切皆能铭记不忘。", 12, 5, ["bottom"], ["left", "right", "bottom"],
  ),
  nanoBananaCard(
    "091", "A", "PLASTIC KING", "#ff5a4f", "rgba(44, 16, 28, 0.90)",
    "赤红工作台 × 跃出蓝车与零件架 × 模型礼盒角", "HOBBY MAT + POP-OUT CAR & RUNNERS + KIT BOX",
    "鲜红模型盒盖弹开，塑料流道架与零件在半空飞速拼合，转眼组装出完整一比一蓝车。", 12, 6, ["bottom"], ["left", "right", "bottom"],
  ),
  nanoBananaCard(
    "093", "B", "BOOK OF LIFE", "#52e09b", "rgba(18, 34, 34, 0.90)",
    "红日绿野天 × 螺旋黑皮图鉴塔 × 绯红书签页", "CRIMSON HORIZON + SPIRALING VOLUMES + RED TABS",
    "漆黑封面配着空白名贴，数十万页夹满红签的人生图鉴螺旋直上云霄，记尽平生过客。", 12, 6, ["bottom"], ["left", "right", "bottom"],
  ),
  nanoBananaCard(
    "095", "A", "SECRET CAPE", "#4ee878", "rgba(14, 24, 32, 0.90)",
    "窥视红瞳涡 × 翠绿秘密斗篷 × 暗幕隐影", "WATCHING EYES + EMERALD CAPE + STEALTH VEIL",
    "深林般宽大的翠绿斗篷轻轻一卷，背后无数窥视的红瞳顿时失去目标，行踪隐入暗幕。", 12, 6, ["bottom"], ["left", "right", "top", "bottom"],
  ),
  nanoBananaCard(
    "096", "A", "CLAIRVOYANT SNAKE", "#52c4ff", "rgba(22, 34, 26, 0.90)",
    "暖阳林枝 × 蓝白斑千里蛇 × 绿叶与念视卡", "OCHRE BOUGHS + SPOTTED SERPENT + LEAVES & SIGHT CARD",
    "蓝底白斑的温顺小蛇盘绕于暖黄树干，吐出一张微光闪烁的「念视」卡牌落向林间。", 12, 6, ["top", "bottom"], ["left", "right", "bottom"],
  ),
  nanoBananaCard(
    "097", "A", "3-D CAMERA", "#ff5e78", "rgba(38, 22, 16, 0.90)",
    "暖金摄影幕 × 红蓝双镜3D相机 × 立体百合花", "GOLDEN BACKDROP + STEREO CAMERA + 3D LILY BLOOM",
    "红蓝双镜头快门齐落，光束中竞相盛开洁白立体的百合花，连纹理触感都如真似幻。", 12, 6, [], ["left", "right", "bottom"],
  ),
  // END_NANO_BANANA_SLOTS
]);

export const PARALLAX_CARD_BY_ID: ReadonlyMap<string, ParallaxCardAsset> = new Map(
  PARALLAX_CARD_ASSETS.map((entry) => [entry.cardId, entry]),
);

export const MAP_EXCLUSIVE_STEREO_IDS: ReadonlySet<string> = new Set(
  PARALLAX_CARD_ASSETS.filter((entry) => Boolean(entry.mapExclusive)).map((entry) => entry.cardId),
);

export function getParallaxCardAsset(cardId: string): ParallaxCardAsset | null {
  return PARALLAX_CARD_BY_ID.get(cardId) || null;
}

export function getParallaxRaritySpec(rarity: ParallaxRarityId): ParallaxRaritySpec {
  return PARALLAX_RARITY_SPECS[rarity];
}
