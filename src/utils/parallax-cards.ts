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

export type ParallaxRarityId = "legend-parallax" | "sovereign-parallax" | "event-parallax";

export interface ParallaxRaritySpec {
  id: ParallaxRarityId;
  baseRank: "S" | "SS" | "B";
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

/** Shared print settings for the 250 × 360 drawings. The one-off originals
 * below retain their own composition, edge anchors and depth calibration. */
function layeredCard(
  cardId: string, rank: "S" | "SS", title: string, themeAccent: string,
  mechanismZh: string, mechanismEn: string, taglineZh: string,
  topPct: number, shiftPx: number,
): ParallaxCardAsset {
  const sovereign = rank === "SS";
  const edges = ["left", "right", "top", "bottom"] as const;
  return {
    cardId, rarity: sovereign ? "sovereign-parallax" : "legend-parallax",
    mechanismZh, mechanismEn, taglineZh, themeAccent,
    ambientGlow: themeAccent + "85",
    footerWash: sovereign ? "rgba(13, 19, 52, 0.92)" : "rgba(32, 13, 51, 0.92)",
    nearOverInnerFrame: true,
    sandwichedMark: { text: title, topPct, opacity: 0.18 },
    layers: layerPaths(cardId),
    tuning: {
      far: {
        scale: 1.16, shiftPx: sovereign ? -17 : -15, zPx: -20, explodeZPx: -96,
        anchoredEdges: edges,
      },
      mid: {
        scale: 1.055, shiftPx, zPx: 21, explodeZPx: 0, anchoredEdges: edges,
        dropShadow: "rgba(20, 10, 42, 0.46)",
      },
      near: {
        scale: 1.12, shiftPx: sovereign ? 23 : 20, zPx: 54, explodeZPx: 96,
        anchoredEdges: edges, dropShadow: "rgba(23, 8, 45, 0.32)",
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
      far: { scale: 1.15, shiftPx: -14, zPx: -20, explodeZPx: -96 },
      mid: { scale: 1.0, shiftPx: 6, zPx: 20, explodeZPx: 0, dropShadow: "rgba(63, 5, 35, 0.56)" },
      near: { scale: 1.09, shiftPx: 23, zPx: 52, explodeZPx: 96, anchoredEdges: ["left", "right", "top"] },
    },
  },
  layeredCard(
    "000", "SS", "RULER'S BLESSING", "#ffd34d",
    "晨曦云海 × 山城白堡 × 窗前诏书", "DAWN SKY + WHITE CITADEL + ROYAL CHARTER",
    "羽笔停在墨水瓶里。越过刚盖好火漆的诏书，山上的白城正升起第一面旗。", 13, 4,
  ),
  layeredCard(
    "001", "SS", "PATCH OF FOREST", "#72efb0",
    "雾林水潭 × 树根下的小兽 × 蕨叶与露珠", "MISTY POOL + FOREST SANCTUARY + FERN FRONDS",
    "拨开挂满露珠的蕨叶，树根下藏着一群小兽。两只已经低头喝起水来。", 13, 4,
  ),
  layeredCard(
    "002", "SS", "PLOT OF BEACH", "#58eeff",
    "潮汐深蓝 × 海岸方窗 × 礁丛与气泡", "TIDAL BLUE + BEACH PORTAL + CORAL REEF",
    "浪花绕过方窗，一弯沙滩露了出来。窗外的海星还在水底，气泡正往阳光里升。", 65, 5,
  ),
  layeredCard(
    "005", "S", "SPIRITED AWAY HOLLOW", "#ffae54",
    "星旋深处 × 探身的旅人与树洞 × 飘落的枫叶", "STARRY SPIRAL + HOLLOW TREE + MAPLE LEAVES",
    "手指再往前探一寸，洞底的星光就近了一点。枫叶先一步落了进去。", 13, 5,
  ),
  layeredCard(
    "007", "S", "PREGNANCY STONES", "#ffc847",
    "日出山路 × 睡石行囊 × 沿途麦穗", "SUNRISE HILLS + TRAVELLING SATCHEL + BARLEY",
    "两枚金色睡石依偎在柔软的衬布上，越过麦穗就能看见远山后的日出。", 13, 5,
  ),
  layeredCard(
    "008", "S", "MYSTERY POND", "#80fff2",
    "旋纹池水 × 双尾金鱼 × 水草泡沫", "WHIRLPOOL + GOLDEN FISH + REEDS AND BUBBLES",
    "一大一小两条金鱼绕过水草，尾鳍划出的波纹在池底交成一圈。", 77, 6,
  ),
  layeredCard(
    "009", "S", "TREE OF PLENTY", "#ffbf46",
    "落日河湾 × 硕果树冠 × 近枝红苹果", "SUNSET RIVER + ORCHARD CANOPY + RIPE APPLES",
    "树荫一直垂到水面。近处的红苹果晃了晃，枝叶间露出一条金色的河。", 13, 4,
  ),
  layeredCard(
    "015", "S", "FICKLE GENIE", "#ffb63c",
    "落日宫城 × 灯中魔神 × 翻飞的愿望笺", "PALACE AT DUSK + GENIE + WISH SLIPS",
    "魔神靠着金顶打盹，一缕烟还连着神灯。许愿的人早已把纸笺撒满半空。", 76, 6,
  ),
  layeredCard(
    "016", "S", "FAIRY KING'S ADVICE", "#b9f89e",
    "林间岔路 × 带翼的妖精王 × 向日葵与花瓣", "FORK IN THE ROAD + FAIRY KING + SUNFLOWERS",
    "岔路口的向日葵都朝着同一边，妖精王却把花杖指向另一边。", 72, 6,
  ),
  layeredCard(
    "031", "S", "DOUBLE POSTCARD TO THE DEAD", "#ff91cf",
    "月下墓园 × 金环双翼明信片 × 信箱与落羽", "MOONLIT CEMETERY + WINGED POSTCARD + FALLING FEATHERS",
    "金环从信箱上方升起，明信片张开一双粉色翅膀，两枚邮票各管一程。", 78, 6,
  ),
  layeredCard(
    "033", "S", "HORMONE COOKIES", "#ff8ebd",
    "奶油点心盒 × 双符号糖霜饼干 × 糖针与小圆饼", "PASTRY BOX + ICED COOKIE + SPRINKLES",
    "粉色糖霜把两个符号烤成了一整块。提起饼干，盒底还留着一模一样的影子。", 74, 6,
  ),
  layeredCard(
    "035", "S", "CHAMELEON CAT", "#ddf741",
    "斑驳树荫 × 咧嘴的变色龙猫 × 弯藤和山花", "JUNGLE LIGHT + GRINNING CAT + CURLING VINES",
    "藤蔓间跃出一只咧嘴笑的猫，地上跑过的影子却有一根长鼻子。", 74, 6,
  ),
  layeredCard(
    "036", "S", "RECYCLING ROOM", "#ffe439",
    "回收舱室 × 悬浮时针 × 啮合齿轮", "RECLAIM CHAMBER + REWIND DIAL + BRASS GEARS",
    "红色箭头绕了一圈，散开的钟面又向中心靠拢。最外侧的黄铜齿轮还在转。", 46, 6,
  ),
  layeredCard(
    "065", "S", "WITCH'S REJUVENATION POTION", "#fb9bff",
    "星纹药室 × 魔女的金瓶 × 药滴里的倒影", "ALCHEMY CHAMBER + GOLDEN VIAL + TWO REFLECTIONS",
    "金色药滴还没落下，镜中的白发已经染回了红色。", 56, 4,
  ),
  layeredCard(
    "077", "S", "BEAUTY MAGNET EMERALD", "#64ffb8",
    "碧光星盘 × 太阳纹绿宝石 × 环绕的珍珠", "CERULEAN ORRERY + SUNBURST EMERALD + PEARLS",
    "一串珍珠从金色尖角前滑过，翡翠切面里掠过一线清亮的白光。", 79, 6,
  ),
  layeredCard(
    "085", "S", "SACRIFICE ARMOR", "#ffac32",
    "焰色天幕 × 高举双臂的铠甲 × 崩飞的岩屑", "FIERY SKY + ARMOURED SENTINEL + FLYING ROCKS",
    "两只铁手套在头顶相碰，火光顺着护肩一路裂开，碎石向卡缘飞去。", 13, 5,
  ),
  layeredCard(
    "087", "S", "SHIELD OF FAITH", "#56eeff",
    "蔚蓝涡流 × 旋纹圆盾 × 四道赤光", "AZURE WHIRLPOOL + SPIRAL SHIELD + SCARLET RAYS",
    "四道红光同时涌向盾心，银蓝色的旋纹把它们挡在漩涡外。", 76, 6,
  ),
  layeredCard(
    "092", "S", "SWAP TICKET", "#76f8c9",
    "门楼朝阳 × 双生武者与交错的影子 × 两张票根", "SUNRISE GATE + TWIN SHADOWS + TICKET STUBS",
    "门前的两个人各执半张票，脚下的影子却已悄悄换了位置。", 14, 4,
  ),
  layeredCard(
    "094", "S", "BANDIT'S BLADE", "#bc88ff",
    "月下石阶 × 披紫斗篷的身影 × 悬垂的紫晶", "MOONLIT STEPS + HOODED FIGURE + AMETHYST DROPS",
    "月亮照亮了整条石阶。屋檐下的水晶刚晃了一下，紫色斗篷已经掠过转角。", 81, 6,
  ),
  layeredCard(
    "098", "S", "SILVER DOG", "#ffde82",
    "月夜长街 × 跳跃的银犬 × 食盆与金币", "MOONLIT TOWN + SILVER DOG + GOLDEN BOWL",
    "银犬沿着金色小路跃过屋脊，脖子上的铃铛和地上的金币一同闪了起来。", 70, 6,
  ),
  layeredCard(
    "099", "S", "PANDA MAID", "#f8cf78",
    "晴日花园 × 晾衣的熊猫与孩子 × 洗衣篮和庭花", "SUNNY GARDEN + PANDA AND CHILD + LAUNDRY BASKET",
    "熊猫一手挂起刚洗好的衣服，一手轻轻托住睡着的孩子。花丛后还有满满一篮。", 76, 4,
  ),
  layeredCard(
    "1007", "S", "THIEF", "#ffc154",
    "黄昏集市 × 回头的窃贼 × 滚落的金币", "MARKET AT DUSK + THIEF + SCATTERED COINS",
    "摊前的人还在回头张望，手指已经摸向柜台，一枚金币悄悄滚到了边上。", 13, 4,
  ),
  layeredCard(
    "1010", "SS", "MIMIC", "#abf161",
    "月光雨林 × 卷尾变色龙 × 露水阔叶", "MOON GROVE + CHAMELEON + BROAD LEAVES",
    "枝头的变色龙披着叶片的绿色，背上还留着一抹红，卷起的尾巴藏在露珠后。", 76, 6,
  ),
  layeredCard(
    "1011", "S", "CLONE", "#70eafa",
    "复制舱 × 双生苹果与蓝金底座 × 导管与蒸汽", "COPY CHAMBER + TWIN APPLES + STEAM PIPES",
    "蒸汽散去，两个底座上各多了一颗红苹果，连果梗弯曲的角度都一样。", 77, 6,
  ),
  layeredCard(
    "1014", "S", "LEAVE", "#86e3ff",
    "靛蓝出口 × 腾空的旅人 × 碎光环带", "INDIGO EXIT + RISING TRAVELLER + SHARDS OF LIGHT",
    "脚下的地面忽然消失，旅人仰面飞向那道亮光，蓝色碎片朝相反的方向坠去。", 78, 6,
  ),
  layeredCard(
    "1018", "S", "LEVY", "#86d8ff",
    "木纹账桌 × 高举的蓝卡 × 印章与零钱", "LEDGER DESK + BLUE CARD + STAMP AND CHANGE",
    "一张蓝卡挡住了半张脸。桌上的零钱还没数完，红印章已经摆在手边。", 76, 4,
  ),
  layeredCard(
    "1021", "S", "MUG", "#7af194",
    "暮色小径 × 紧握的绿包袱 × 飞散的零钱", "SUNSET ROAD + GREEN BUNDLE + LOOSE CHANGE",
    "红衣人已经跑到路的尽头，两双手还攥着同一个包袱，几枚零钱从结扣旁飞了出来。", 13, 5,
  ),
  layeredCard(
    "1035", "S", "FORTRESS", "#c6ff60",
    "环形念光 × 合掌静坐的人 × 尖锐的红色冲击", "LUMINOUS WARD + MEDITATING FIGURE + SCARLET IMPACTS",
    "红光从四面撞上圆形护壁。正中的人仍然合着双手，连念珠也没动一下。", 13, 5,
  ),
  layeredCard(
    "1036", "SS", "EYE OF GOD", "#ff845a",
    "星盘暗室 × 三角中的金瞳 × 紫色手印", "STAR CHAMBER + GOLDEN EYE + VIOLET HANDS",
    "双手合出一个三角，金瞳从指缝间睁开。转动卡片，瞳孔背后的星盘也随之移位。", 78, 6,
  ),
  layeredCard(
    "102", "SS", "VOUCHER", "#67fff0",
    "镶金星轨 × 薄荷色兑换券 × 绕指彩带", "GOLDEN ORBIT + MINT VOUCHER + RIBBON TRAIL",
    "指间的兑换券刚一举起，星轨便对准了票角，红金彩带从手边绕过。", 77, 6,
  ),
  layeredCard(
    "110", "SS", "RULER'S INVITATION", "#ffcc4f",
    "云上城堡 × 火漆邀请函 × 金带与羽片", "CASTLE IN THE SKY + SEALED INVITATION + GOLD RIBBONS",
    "城堡的灯亮起来时，盖着红色火漆的信越过了云海。金带还绕在信封外。", 77, 6,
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
        scale: 1.16, shiftPx: -16, zPx: -20, explodeZPx: -96,
        anchoredEdges: ["left", "right", "top", "bottom"] as const,
      },
      mid: {
        scale: 1.06, shiftPx: 6, zPx: 22, explodeZPx: 0,
        anchoredEdges: ["left", "right", "top", "bottom"] as const,
        dropShadow: "rgba(24, 10, 44, 0.52)",
      },
      near: {
        scale: 1.12, shiftPx: 22, zPx: 54, explodeZPx: 96,
        anchoredEdges: ["left", "right", "top", "bottom"] as const,
        dropShadow: "rgba(18, 12, 46, 0.36)",
      },
    },
  },
]);

export const PARALLAX_CARD_BY_ID: ReadonlyMap<string, ParallaxCardAsset> = new Map(
  PARALLAX_CARD_ASSETS.map((entry) => [entry.cardId, entry]),
);

export function getParallaxCardAsset(cardId: string): ParallaxCardAsset | null {
  return PARALLAX_CARD_BY_ID.get(cardId) || null;
}

export function getParallaxRaritySpec(rarity: ParallaxRarityId): ParallaxRaritySpec {
  return PARALLAX_RARITY_SPECS[rarity];
}
