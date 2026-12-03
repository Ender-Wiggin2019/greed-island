/* Canonical Greed Island rarity tiers & tactile material specifications.
 * Two orthogonal rarity dimensions:
 *  1. Rank Tier (SS / S / A-B / C-D / E-H / GM): drives cardstock frame, foil pattern, and reveal drama.
 *  2. Variant ("normal" vs "alt" Full Art): adds edge-to-edge full-bleed art, etched micro-ridge foil,
 *     prismatic sunpillar refraction, and 3D floating typography parallax.
 */

export const RARITY_TIERS = {
  mythic: {
    id: "mythic",
    key: "tier-mythic",
    label: "秘宝曜金箔",
    en: "SOVEREIGN GOLD PRISM",
    short: "SS 秘宝",
    order: 6,
    accent: "#ffd875",
    glow: "rgba(255, 212, 92, 0.72)",
    aura: "linear-gradient(135deg, #fff4be, #f2b741, #ff7de9, #6ff2ff, #ffd875)",
    dramatic: true,
    soundTier: 4,
  },
  cosmos: {
    id: "cosmos",
    key: "tier-cosmos",
    label: "星穹幻彩箔",
    en: "COSMOS NEN HOLO",
    short: "S 珍稀",
    order: 5,
    accent: "#f2c66d",
    glow: "rgba(242, 198, 109, 0.58)",
    aura: "linear-gradient(135deg, #ffe7a1, #d6983c, #7cf5c7, #b794ff)",
    dramatic: true,
    soundTier: 3,
  },
  holo: {
    id: "holo",
    key: "tier-holo",
    label: "虹光折射箔",
    en: "PRISM BEAM HOLO",
    short: "A/B 闪卡",
    order: 4,
    accent: "#88e6cf",
    glow: "rgba(124, 232, 200, 0.42)",
    aura: "linear-gradient(135deg, #9ff5dc, #6bb8ff, #e7c873)",
    dramatic: false,
    soundTier: 2,
  },
  satin: {
    id: "satin",
    key: "tier-satin",
    label: "银缎拉丝箔",
    en: "BRUSHED SATIN FOIL",
    short: "C/D 银箔",
    order: 3,
    accent: "#c5d2dc",
    glow: "rgba(197, 210, 220, 0.28)",
    aura: "linear-gradient(135deg, #e7eff5, #9eb0be)",
    dramatic: false,
    soundTier: 1,
  },
  matte: {
    id: "matte",
    key: "tier-matte",
    label: "典藏亚麻纹",
    en: "LINEN ARCHIVE STOCK",
    short: "E–H 典藏",
    order: 2,
    accent: "#b5aa94",
    glow: "rgba(181, 170, 148, 0.16)",
    aura: "linear-gradient(135deg, #d7ccb4, #9c9078)",
    dramatic: false,
    soundTier: 0,
  },
  gm: {
    id: "gm",
    key: "tier-gm",
    label: "黑曜权限箔",
    en: "OBSIDIAN MASTER FOIL",
    short: "GM 专用",
    order: 7,
    accent: "#98e6ff",
    glow: "rgba(130, 220, 255, 0.62)",
    aura: "linear-gradient(135deg, #7be3ff, #b380ff, #f5d07a)",
    dramatic: true,
    soundTier: 4,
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

export function getFinishLabel(card, variant = "normal") {
  const tier = getRarityTier(card);
  if (variant === "alt") {
    return `${tier.label} · 异画浮雕全幅`;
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

export function formatRankLimit(card) {
  if (!card) return "";
  const rank = card.rank && card.rank !== "—" ? card.rank : card.type === "gm" ? "GM" : "—";
  if (card.limit != null) return `${rank}-${card.limit}`;
  if (card.limitText === "∞") return `${rank}-∞`;
  return rank;
}
