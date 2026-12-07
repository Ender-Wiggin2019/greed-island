/* Canonical Greed Island rarity tiers, vivid color identity, and multi-stage reveal choreography.
 * Two orthogonal rarity dimensions:
 *  1. Rank Tier:
 *     - D–H / — -> matte  (普通 · Ivory Pearl)
 *     - B / C   -> satin  (精良 · Frost Sapphire)
 *     - A       -> holo   (史诗 · Arcane Amethyst)  [Exclusive to A-rank!]
 *     - S       -> cosmos (传说 · Blazing Legendary Orange)
 *     - SS      -> mythic (神话 · Solar Sovereign Gold)
 *     - GM      -> gm     (专用 · Obsidian Electric Cyan)
 *  2. Variant ("normal" vs "alt" Full Art):
 *     Elevates any card to Hyper-Prismatic Rainbow Aurora, and combines with S/SS/GM
 *     for a multi-stage Prismatic Sovereign Supernova climax!
 */

export const RARITY_TIERS = {
  mythic: {
    id: "mythic",
    key: "tier-mythic",
    label: "耀世神金箔",
    en: "SOLAR SOVEREIGN GOLD",
    short: "SS 神话",
    grade: "神话",
    order: 6,
    accent: "#ffd83d",
    secondary: "#ff6e26",
    glow: "rgba(255, 206, 46, 0.9)",
    beam: "rgba(255, 232, 118, 0.96)",
    aura: "linear-gradient(135deg, #fff9cc, #ffd83d, #ff7b24, #ffe66d)",
    burstColors: ["#fffdf0", "#ffe454", "#ffaa24", "#ff5e2b", "#ffffff"],
    dramatic: true,
    autoShimmer: true,
    soundTier: 4,
    chargeMs: 4860,
    escalateMs: 2060,
    flipMs: 1620,
    shakeLevel: 4,
    splash: {
      style: "sovereign",
      code: "SS",
      title: "神 话 曜 金 降 临",
      sub: "SOLAR SOVEREIGN · MYTHIC",
      seal: "octagram",
      flare: "dual",
    },
  },
  cosmos: {
    id: "cosmos",
    key: "tier-cosmos",
    label: "炽焰传说橙箔",
    en: "BLAZING LEGENDARY ORANGE",
    short: "S 传说",
    grade: "传说",
    order: 5,
    accent: "#ff9124",
    secondary: "#ffd86b",
    glow: "rgba(255, 138, 28, 0.86)",
    beam: "rgba(255, 174, 56, 0.94)",
    aura: "linear-gradient(135deg, #ffe79e, #ff9924, #ff5f1f, #ffd059)",
    burstColors: ["#fff5cf", "#ffc444", "#ff841a", "#ff4a1c", "#ffffff"],
    dramatic: true,
    autoShimmer: true,
    soundTier: 3,
    chargeMs: 3180,
    escalateMs: 980,
    flipMs: 1380,
    shakeLevel: 3,
    splash: {
      style: "pillar",
      code: "S",
      title: "炽 焰 传 说",
      sub: "BLAZING LEGENDARY",
      seal: "sunburst",
      flare: "single",
    },
  },
  holo: {
    id: "holo",
    key: "tier-holo",
    label: "秘境星紫虹箔",
    en: "ARCANE AMETHYST HOLO",
    short: "A 史诗",
    grade: "史诗",
    order: 4,
    accent: "#c973ff",
    secondary: "#7ec8ff",
    glow: "rgba(196, 108, 255, 0.78)",
    beam: "rgba(216, 146, 255, 0.9)",
    aura: "linear-gradient(135deg, #f3d4ff, #c56bff, #6ec4ff)",
    burstColors: ["#f8e2ff", "#d47eff", "#9e5eff", "#6ed8ff", "#ffffff"],
    dramatic: true,
    autoShimmer: true,
    soundTier: 2,
    chargeMs: 1820,
    escalateMs: 420,
    flipMs: 1020,
    shakeLevel: 2,
    splash: {
      style: "crest",
      code: "A",
      title: "秘 境 史 诗",
      sub: "ARCANE AMETHYST EPIC",
      seal: "arcane",
      flare: "subtle",
    },
  },
  satin: {
    id: "satin",
    key: "tier-satin",
    label: "冰魄蔚蓝缎箔",
    en: "FROST SAPPHIRE SATIN",
    short: "B/C 精良",
    grade: "精良",
    order: 3,
    accent: "#58c2ff",
    secondary: "#b8ecff",
    glow: "rgba(84, 190, 255, 0.56)",
    beam: "rgba(124, 218, 255, 0.76)",
    aura: "linear-gradient(135deg, #d8f4ff, #58c2ff, #2f80ed)",
    burstColors: ["#e3f8ff", "#7ad0ff", "#3ca4ff", "#ffffff"],
    dramatic: false,
    autoShimmer: false,
    soundTier: 1,
    chargeMs: 600,
    escalateMs: 0,
    flipMs: 740,
    shakeLevel: 1,
  },
  matte: {
    id: "matte",
    key: "tier-matte",
    label: "象牙珠光典藏",
    en: "IVORY PEARL ARCHIVE",
    short: "D–H 普通",
    grade: "普通",
    order: 2,
    accent: "#e2d7bc",
    secondary: "#ffffff",
    glow: "rgba(232, 222, 196, 0.34)",
    beam: "rgba(248, 240, 218, 0.48)",
    aura: "linear-gradient(135deg, #f6efe0, #c8ba9b)",
    burstColors: ["#fff8e6", "#e4d8bc", "#ffffff"],
    dramatic: false,
    autoShimmer: false,
    soundTier: 0,
    chargeMs: 300,
    escalateMs: 0,
    flipMs: 540,
    shakeLevel: 0,
  },
  gm: {
    id: "gm",
    key: "tier-gm",
    label: "虚空电青权限箔",
    en: "OBSIDIAN MASTER PRISM",
    short: "GM 专用",
    grade: "专用",
    order: 7,
    accent: "#6aeaff",
    secondary: "#ad74ff",
    glow: "rgba(106, 234, 255, 0.86)",
    beam: "rgba(146, 240, 255, 0.94)",
    aura: "linear-gradient(135deg, #8cf2ff, #a970ff, #ffe08a)",
    burstColors: ["#d4fbff", "#6aeaff", "#b67eff", "#ffe28a", "#ffffff"],
    dramatic: true,
    autoShimmer: true,
    soundTier: 4,
    chargeMs: 4650,
    escalateMs: 2000,
    flipMs: 1560,
    shakeLevel: 4,
    splash: {
      style: "sovereign",
      code: "GM",
      title: "权 限 降 临",
      sub: "RULER ACCESS · MASTER",
      seal: "octagram",
      flare: "dual",
    },
  },
};

export const ALT_ART_SPEC = {
  id: "alt",
  label: "极光彩虹浮雕全幅",
  en: "HYPER-PRISMATIC RAINBOW ALT",
  short: "全幅异画",
  accent: "#ff6be6",
  secondary: "#4ce8ff",
  glow: "rgba(255, 114, 228, 0.94)",
  beam: "rgba(255, 234, 138, 0.98)",
  aura: "conic-gradient(from 0deg, #ff4fd8, #ff9a2e, #ffee42, #3dff9e, #2ce6ff, #9b62ff, #ff4fd8)",
  burstColors: [
    "#ff52d9",
    "#ff9f2e",
    "#fff04d",
    "#47ff9c",
    "#3be8ff",
    "#a86eff",
    "#ffffff",
  ],
  supremeBurstColors: [
    "#fffbe0",
    "#ffe047",
    "#ff52d9",
    "#ff9f2e",
    "#47ff9c",
    "#3be8ff",
    "#b874ff",
    "#ffffff",
  ],
  chargeMs: 4750,
  escalateMs: 2000,
  flipMs: 1580,
  shakeLevel: 4,
  autoShimmer: true,
  splash: {
    style: "prismatic",
    code: "全幅异画",
    title: "极 光 彩 虹 降 临",
    sub: "HYPER-PRISMATIC ALT ART",
    seal: "prism",
    flare: "rainbow",
  },
};

export const RANK_WEIGHT = {
  SS: 100,
  S: 90,
  A: 80,
  B: 70,
  C: 60,
  D: 50,
  E: 40,
  F: 30,
  G: 20,
  H: 10,
  "—": 5,
};

export function getRarityTier(card) {
  if (!card) return RARITY_TIERS.matte;
  if (card.type === "gm") return RARITY_TIERS.gm;
  const r = String(card.rank || "").toUpperCase();
  if (r === "SS") return RARITY_TIERS.mythic;
  if (r === "S") return RARITY_TIERS.cosmos;
  if (r === "A") return RARITY_TIERS.holo;
  if (r === "B" || r === "C") return RARITY_TIERS.satin;
  return RARITY_TIERS.matte;
}

export function getRevealSpec(card, variant = "normal") {
  const tier = getRarityTier(card);
  const isAlt = variant === "alt";
  const isSupremeAlt = isAlt && (tier.id === "mythic" || tier.id === "cosmos" || tier.id === "gm");
  const isMythicAlt = isAlt && (tier.id === "mythic" || tier.id === "gm");

  if (isAlt) {
    if (isSupremeAlt) {
      const code = tier.id === "mythic" ? "SS · 全幅" : tier.id === "gm" ? "GM · 全幅" : "S · 全幅";
      const title = tier.id === "mythic"
        ? "至 高 虹 耀 神 话"
        : tier.id === "gm"
          ? "至 高 权 限 全 幅"
          : "传 说 虹 耀 全 幅";
      const sub = tier.id === "mythic"
        ? "SUPREME PRISMATIC SOVEREIGN"
        : tier.id === "gm"
          ? "SUPREME PRISMATIC MASTER"
          : "LEGENDARY PRISMATIC ALT ART";
      const splash = {
        style: "supreme",
        code,
        title,
        sub,
        seal: "supreme",
        flare: "supreme",
      };
      return {
        kind: "alt",
        tier,
        isAlt: true,
        altPrestige: isMythicAlt ? "supreme" : "legendary",
        initialKind: "holo",
        label: `${tier.short} · ${ALT_ART_SPEC.short}`,
        accent: ALT_ART_SPEC.accent,
        secondary: "#ffe052",
        glow: ALT_ART_SPEC.glow,
        burstColors: ALT_ART_SPEC.supremeBurstColors,
        chargeMs: 6060,
        escalateMs: 2960,
        flipMs: 1760,
        shakeLevel: 4,
        soundTier: isMythicAlt ? 6 : 5,
        spotlight: true,
        postRevealRays: true,
        flashMode: "alt-supreme",
        splash,
        steps: [
          {
            atMs: 480,
            type: "breakthrough",
            kind: "cosmos",
            soundStage: "fake-legend",
            shake: 2,
            burstCount: 54,
            banner: { code: "S", label: "炽焰破境 · 传说升格！" },
          },
          {
            atMs: 1400,
            type: "breakthrough",
            kind: "mythic",
            soundStage: "fake-mythic",
            shake: 3,
            burstCount: 78,
            banner: {
              code: tier.id === "mythic" ? "SS" : "S+",
              label: tier.id === "mythic" ? "二重破境 · 神话曜金！" : "炽焰升华 · 金辉裂变！",
            },
          },
          {
            atMs: 2340,
            type: "implode",
            kind: "mythic",
            holdLevel: 3,
            eclipse: true,
          },
          {
            atMs: 2960,
            type: "breakthrough",
            kind: "alt",
            soundStage: "supreme",
            shake: 4,
            burstCount: 148,
            splash,
          },
        ],
        callout: {
          kind: "alt-supreme",
          title: `★ ${code} · ${card?.name || ""}`,
          sub: `${card?.number || ""} · ${tier.short} · ${ALT_ART_SPEC.label}`,
        },
      };
    }

    const splash = ALT_ART_SPEC.splash;
    return {
      kind: "alt",
      tier,
      isAlt: true,
      altPrestige: "prismatic",
      initialKind: tier.id === "holo" ? "holo" : "satin",
      label: ALT_ART_SPEC.short,
      accent: ALT_ART_SPEC.accent,
      secondary: ALT_ART_SPEC.secondary,
      glow: ALT_ART_SPEC.glow,
      burstColors: ALT_ART_SPEC.burstColors,
      chargeMs: ALT_ART_SPEC.chargeMs,
      escalateMs: ALT_ART_SPEC.escalateMs,
      flipMs: ALT_ART_SPEC.flipMs,
      shakeLevel: ALT_ART_SPEC.shakeLevel,
      soundTier: 5,
      spotlight: true,
      postRevealRays: true,
      flashMode: "alt",
      splash,
      steps: [
        {
          atMs: 500,
          type: "breakthrough",
          kind: "cosmos",
          soundStage: "fake-legend",
          shake: 2,
          burstCount: 52,
          banner: { code: "✦", label: "念光溢流 · 虹彩征兆！" },
        },
        {
          atMs: 1460,
          type: "implode",
          kind: "cosmos",
          holdLevel: 2,
          eclipse: true,
        },
        {
          atMs: 2000,
          type: "breakthrough",
          kind: "alt",
          soundStage: "alt",
          shake: 3,
          burstCount: 118,
          splash,
        },
      ],
      callout: {
        kind: "alt",
        title: `✦ 彩虹全幅异画 · ${card?.name || ""}`,
        sub: `${card?.number || ""} · ${tier.short} · ${ALT_ART_SPEC.label}`,
      },
    };
  }

  const calloutByTier = {
    mythic: {
      kind: "mythic",
      title: `★ SS 神话曜金 · ${card?.name || ""}`,
      sub: `${card?.number || ""} · ${tier.label}`,
    },
    cosmos: {
      kind: "cosmos",
      title: `✦ S 级炽焰传说 · ${card?.name || ""}`,
      sub: `${card?.number || ""} · ${tier.label}`,
    },
    holo: {
      kind: "holo",
      title: `✦ A 级星紫史诗 · ${card?.name || ""}`,
      sub: `${card?.number || ""} · ${tier.label}`,
    },
    gm: {
      kind: "gm",
      title: `★ GM 权限卡 · ${card?.name || ""}`,
      sub: `${card?.number || ""} · ${tier.label}`,
    },
  };

  let initialKind = tier.id;
  let steps = [];

  if (tier.id === "holo") {
    initialKind = "satin";
    steps = [
      {
        atMs: 420,
        type: "breakthrough",
        kind: "holo",
        soundStage: "epic",
        shake: 1,
        burstCount: 38,
        splash: tier.splash,
      },
    ];
  } else if (tier.id === "cosmos") {
    initialKind = "holo";
    steps = [
      {
        atMs: 560,
        type: "implode",
        kind: "holo",
        holdLevel: 1,
        eclipse: false,
      },
      {
        atMs: 980,
        type: "breakthrough",
        kind: "cosmos",
        soundStage: "legendary",
        shake: 2,
        burstCount: 70,
        splash: tier.splash,
      },
    ];
  } else if (tier.id === "mythic") {
    initialKind = "holo";
    steps = [
      {
        atMs: 500,
        type: "breakthrough",
        kind: "cosmos",
        soundStage: "fake-legend",
        shake: 2,
        burstCount: 54,
        banner: { code: "S", label: "炽焰破境 · 传说降临！" },
      },
      {
        atMs: 1500,
        type: "implode",
        kind: "cosmos",
        holdLevel: 2,
        eclipse: true,
      },
      {
        atMs: 2060,
        type: "breakthrough",
        kind: "mythic",
        soundStage: "mythic",
        shake: 3,
        burstCount: 108,
        splash: tier.splash,
      },
    ];
  } else if (tier.id === "gm") {
    initialKind = "holo";
    steps = [
      {
        atMs: 500,
        type: "breakthrough",
        kind: "cosmos",
        soundStage: "fake-legend",
        shake: 2,
        burstCount: 50,
        banner: { code: "S", label: "高能念压 · 封锁突破！" },
      },
      {
        atMs: 1460,
        type: "implode",
        kind: "cosmos",
        holdLevel: 2,
        eclipse: true,
      },
      {
        atMs: 2000,
        type: "breakthrough",
        kind: "gm",
        soundStage: "gm",
        shake: 3,
        burstCount: 96,
        splash: tier.splash,
      },
    ];
  }

  return {
    kind: tier.id,
    tier,
    isAlt: false,
    altPrestige: null,
    initialKind,
    label: tier.short,
    accent: tier.accent,
    secondary: tier.secondary || tier.accent,
    glow: tier.glow,
    burstColors: tier.burstColors,
    chargeMs: tier.chargeMs,
    escalateMs: tier.escalateMs || 0,
    flipMs: tier.flipMs,
    shakeLevel: tier.shakeLevel,
    soundTier: tier.soundTier,
    spotlight: tier.id === "mythic" || tier.id === "cosmos" || tier.id === "holo" || tier.id === "gm",
    postRevealRays: tier.id === "mythic" || tier.id === "cosmos" || tier.id === "holo" || tier.id === "gm",
    splash: tier.splash || null,
    steps,
    flashMode:
      tier.id === "mythic"
        ? "mythic"
        : tier.id === "cosmos"
          ? "cosmos"
          : tier.id === "holo"
            ? "holo"
            : tier.id === "satin"
              ? "satin"
              : tier.id === "gm"
                ? "gm"
                : "",
    callout: calloutByTier[tier.id] || null,
  };
}

export function getFinishLabel(card, variant = "normal") {
  const tier = getRarityTier(card);
  if (variant === "alt") {
    return `${tier.label} · 极光彩虹全幅`;
  }
  return tier.label;
}

export function getRankScore(card, variant = "normal") {
  const base = card?.type === "gm" ? 120 : RANK_WEIGHT[card?.rank] ?? 15;
  return base + (variant === "alt" ? 55 : 0);
}

export function isHighDramaPull(card, variant = "normal") {
  if (variant === "alt") return true;
  const tier = getRarityTier(card);
  return tier.id === "mythic" || tier.id === "cosmos" || tier.id === "holo" || tier.id === "gm";
}

export function hasAutoShimmer(card, variant = "normal") {
  if (variant === "alt") return true;
  return Boolean(getRarityTier(card).autoShimmer);
}

export function formatRankLimit(card) {
  if (!card) return "";
  const rank = card.rank && card.rank !== "—" ? card.rank : card.type === "gm" ? "GM" : "—";
  if (card.limit != null) return `${rank}-${card.limit}`;
  if (card.limitText === "∞") return `${rank}-∞`;
  return rank;
}
