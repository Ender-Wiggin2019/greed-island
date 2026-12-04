/* Canonical Greed Island rarity tiers, vivid color identity, and reveal drama specs.
 * Two orthogonal rarity dimensions:
 *  1. Rank Tier (E-H Ivory -> C/D Sapphire Blue -> A/B Arcane Purple -> S Legendary Orange
 *     -> SS Solar Sovereign Gold -> GM Electric Cyan).
 *  2. Variant ("normal" vs "alt" Full Art): elevates any card to Hyper-Prismatic Rainbow
 *     aura, live flowing aurora foil, and maximum 2.5-turn cosmic flip spectacle.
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
    glow: "rgba(255, 206, 46, 0.85)",
    beam: "rgba(255, 224, 96, 0.92)",
    aura: "linear-gradient(135deg, #fff9cc, #ffd83d, #ff7b24, #ffe66d)",
    burstColors: ["#fffce0", "#ffe047", "#ff9d24", "#ff5e2b", "#ffffff"],
    dramatic: true,
    autoShimmer: true,
    soundTier: 4,
    chargeMs: 2050,
    escalateMs: 520,
    flipMs: 1320,
    shakeLevel: 3,
    splash: {
      code: "SS",
      title: "神 话 曜 金",
      sub: "SOLAR SOVEREIGN",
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
    secondary: "#ffd15c",
    glow: "rgba(255, 138, 28, 0.78)",
    beam: "rgba(255, 160, 42, 0.88)",
    aura: "linear-gradient(135deg, #ffe79e, #ff9924, #ff5f1f, #ffd059)",
    burstColors: ["#fff2c4", "#ffbe3b", "#ff841a", "#ff521c", "#ffffff"],
    dramatic: true,
    autoShimmer: true,
    soundTier: 3,
    chargeMs: 1680,
    escalateMs: 480,
    flipMs: 1180,
    shakeLevel: 2,
    splash: {
      code: "S",
      title: "炽 焰 传 说",
      sub: "BLAZING LEGENDARY",
    },
  },
  holo: {
    id: "holo",
    key: "tier-holo",
    label: "秘境星紫虹箔",
    en: "ARCANE AMETHYST HOLO",
    short: "A/B 史诗",
    grade: "史诗",
    order: 4,
    accent: "#c973ff",
    secondary: "#7ec8ff",
    glow: "rgba(196, 108, 255, 0.65)",
    beam: "rgba(208, 128, 255, 0.8)",
    aura: "linear-gradient(135deg, #f0c9ff, #bf66ff, #77b8ff)",
    burstColors: ["#f7dcff", "#cf7aff", "#9e5eff", "#78d4ff", "#ffffff"],
    dramatic: false,
    autoShimmer: true,
    soundTier: 2,
    chargeMs: 960,
    escalateMs: 0,
    flipMs: 920,
    shakeLevel: 1,
  },
  satin: {
    id: "satin",
    key: "tier-satin",
    label: "冰魄蔚蓝缎箔",
    en: "FROST SAPPHIRE SATIN",
    short: "C/D 精良",
    grade: "精良",
    order: 3,
    accent: "#58c2ff",
    secondary: "#b8ecff",
    glow: "rgba(84, 190, 255, 0.5)",
    beam: "rgba(116, 212, 255, 0.68)",
    aura: "linear-gradient(135deg, #d8f4ff, #58c2ff, #2f80ed)",
    burstColors: ["#e3f8ff", "#7ad0ff", "#3ca4ff", "#ffffff"],
    dramatic: false,
    autoShimmer: false,
    soundTier: 1,
    chargeMs: 620,
    escalateMs: 0,
    flipMs: 740,
    shakeLevel: 0,
  },
  matte: {
    id: "matte",
    key: "tier-matte",
    label: "象牙珠光典藏",
    en: "IVORY PEARL ARCHIVE",
    short: "E–H 普通",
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
    chargeMs: 420,
    escalateMs: 0,
    flipMs: 620,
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
    glow: "rgba(106, 234, 255, 0.78)",
    beam: "rgba(130, 232, 255, 0.88)",
    aura: "linear-gradient(135deg, #8cf2ff, #a970ff, #ffe08a)",
    burstColors: ["#c8f8ff", "#6aeaff", "#ad74ff", "#ffffff"],
    dramatic: true,
    autoShimmer: true,
    soundTier: 4,
    chargeMs: 1850,
    escalateMs: 480,
    flipMs: 1240,
    shakeLevel: 2,
    splash: {
      code: "GM",
      title: "权 限 降 临",
      sub: "RULER ACCESS",
    },
  },
};

export const ALT_ART_SPEC = {
  id: "alt",
  label: "极光彩虹浮雕全幅",
  en: "HYPER-PRISMATIC RAINBOW ALT",
  short: "全幅异画",
  accent: "#ff6be6",
  glow: "rgba(255, 114, 228, 0.9)",
  beam: "rgba(255, 228, 128, 0.96)",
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
  chargeMs: 2300,
  escalateMs: 560,
  flipMs: 1440,
  shakeLevel: 3,
  autoShimmer: true,
  splash: {
    code: "全幅异画",
    title: "极 光 彩 虹 降 临",
    sub: "HYPER-PRISMATIC ALT ART",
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
  if (r === "A" || r === "B") return RARITY_TIERS.holo;
  if (r === "C" || r === "D") return RARITY_TIERS.satin;
  return RARITY_TIERS.matte;
}

export function getRevealSpec(card, variant = "normal") {
  const tier = getRarityTier(card);
  const isAlt = variant === "alt";
  if (isAlt) {
    return {
      kind: "alt",
      tier,
      isAlt: true,
      label: ALT_ART_SPEC.short,
      accent: ALT_ART_SPEC.accent,
      glow: ALT_ART_SPEC.glow,
      burstColors: ALT_ART_SPEC.burstColors,
      chargeMs: ALT_ART_SPEC.chargeMs,
      escalateMs: ALT_ART_SPEC.escalateMs,
      flipMs: ALT_ART_SPEC.flipMs,
      shakeLevel: ALT_ART_SPEC.shakeLevel,
      soundTier: Math.max(4, tier.soundTier),
      spotlight: true,
      flashMode: "alt",
      splash: ALT_ART_SPEC.splash,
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
      title: `✧ ${card?.rank || "A"} 级星紫史诗 · ${card?.name || ""}`,
      sub: `${card?.number || ""} · ${tier.label}`,
    },
    gm: {
      kind: "gm",
      title: `◈ GM 权限卡 · ${card?.name || ""}`,
      sub: `${card?.number || ""} · ${tier.label}`,
    },
  };

  return {
    kind: tier.id,
    tier,
    isAlt: false,
    label: tier.short,
    accent: tier.accent,
    glow: tier.glow,
    burstColors: tier.burstColors,
    chargeMs: tier.chargeMs,
    escalateMs: tier.escalateMs || 0,
    flipMs: tier.flipMs,
    shakeLevel: tier.shakeLevel,
    soundTier: tier.soundTier,
    spotlight: tier.id === "mythic" || tier.id === "cosmos" || tier.id === "gm",
    splash: tier.splash || null,
    flashMode:
      tier.id === "mythic"
        ? "mythic"
        : tier.id === "cosmos"
          ? "cosmos"
          : tier.id === "holo"
            ? "holo"
            : tier.id === "satin"
              ? "satin"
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
  return tier.id === "mythic" || tier.id === "cosmos" || tier.id === "gm";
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
