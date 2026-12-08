/* Visual identity & thematic metadata for all 22 Greed Island story collections ("词条").
 * Pure UI presentation metadata — keeps story-collections.js canon data untouched.
 */

export const STORY_CATEGORIES = {
  canon: {
    id: "canon",
    label: "主角羁绊",
    en: "CANON ARC",
  },
  lore: {
    id: "lore",
    label: "岛屿奇闻",
    en: "ISLAND LORE",
  },
};

export const STORY_THEMES = {
  // === 6 Protagonist / Anime Canon Collections ===
  "protagonist-mainline": {
    category: "canon",
    icon: "crown",
    accent: "#ffd85c",
    accent2: "#4ee6a8",
    badge: "通关主线",
  },
  "finale-cards": {
    category: "canon",
    icon: "trophy",
    accent: "#ffe27a",
    accent2: "#ff9347",
    badge: "离岛三格",
  },
  "biscuit-wish": {
    category: "canon",
    icon: "gem",
    accent: "#66d9ff",
    accent2: "#5a86ff",
    badge: "梦幻蓝星",
  },
  "killua-final-plan": {
    category: "canon",
    icon: "zap",
    accent: "#8ee6ff",
    accent2: "#b47aff",
    badge: "奇犽妙计",
  },
  "killua-casino": {
    category: "canon",
    icon: "dices",
    accent: "#ff7be5",
    accent2: "#ffd84d",
    badge: "豪运头奖",
  },
  "anime-named-moments": {
    category: "canon",
    icon: "film",
    accent: "#ffb957",
    accent2: "#ff6e59",
    badge: "名场面志",
  },

  // === 16 Greed Island World-Building Lore Collections ===
  "dream-eggs": {
    category: "lore",
    icon: "sun",
    accent: "#ffbe6b",
    accent2: "#ff7e95",
    badge: "孵化之梦",
  },
  "palm-companions": {
    category: "lore",
    icon: "feather",
    accent: "#63f0b8",
    accent2: "#56d4ff",
    badge: "掌心生灵",
  },
  "fateful-jewels": {
    category: "lore",
    icon: "gem",
    accent: "#df7eff",
    accent2: "#5ce1ff",
    badge: "七彩命运",
  },
  "island-services": {
    category: "lore",
    icon: "store",
    accent: "#f0c46c",
    accent2: "#e08e45",
    badge: "岛屿商铺",
  },
  "medicine-families": {
    category: "lore",
    icon: "flask",
    accent: "#c87dff",
    accent2: "#4ff0c8",
    badge: "秘制药剂",
  },
  "adventurer-offense": {
    category: "lore",
    icon: "swords",
    accent: "#ff785a",
    accent2: "#ffbc5c",
    badge: "武装秘器",
  },
  "adventurer-protection": {
    category: "lore",
    icon: "shield",
    accent: "#6cc4ff",
    accent2: "#99a8ff",
    badge: "守护行装",
  },
  "fantastical-pantry": {
    category: "lore",
    icon: "utensils",
    accent: "#ffcb69",
    accent2: "#96e068",
    badge: "珍馐百味",
  },
  "pocket-traveler": {
    category: "lore",
    icon: "compass",
    accent: "#5ce0e6",
    accent2: "#6e9bff",
    badge: "异境行旅",
  },
  "tomorrows-kit": {
    category: "lore",
    icon: "hourglass",
    accent: "#9ea4ff",
    accent2: "#5ce8ff",
    badge: "预见锦囊",
  },
  "heart-collector": {
    category: "lore",
    icon: "mail",
    accent: "#ff8fb8",
    accent2: "#ffc085",
    badge: "心意信笺",
  },
  "curious-housemates": {
    category: "lore",
    icon: "home",
    accent: "#ffd275",
    accent2: "#ff9966",
    badge: "奇居伙伴",
  },
  "forest-field-notes": {
    category: "lore",
    icon: "leaf",
    accent: "#6ee38b",
    accent2: "#bfe36b",
    badge: "密林博物",
  },
  "keep-this-moment": {
    category: "lore",
    icon: "bookmark",
    accent: "#e8c284",
    accent2: "#c990ff",
    badge: "时光封存",
  },
  "pocket-odd-stones": {
    category: "lore",
    icon: "mountain",
    accent: "#7ed6df",
    accent2: "#a4b8d8",
    badge: "奇异矿石",
  },
  "healing-corner": {
    category: "lore",
    icon: "flower",
    accent: "#7bf0d8",
    accent2: "#99d6ff",
    badge: "治愈秘境",
  },
};

const FALLBACK_THEME = {
  category: "lore",
  icon: "sparkles",
  accent: "#e2c37d",
  accent2: "#6cd9b4",
  badge: "秘闻词条",
};

export function getStoryTheme(storyId) {
  const base = STORY_THEMES[storyId] || FALLBACK_THEME;
  return {
    ...base,
    categoryMeta: STORY_CATEGORIES[base.category] || STORY_CATEGORIES.lore,
  };
}
