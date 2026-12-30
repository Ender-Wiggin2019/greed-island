/* ============================================================================
 * BILIBILI TOY CONTENT-REVIEW COPY SANITIZER (CONSERVATIVE PASS)
 *
 * Scoped strictly to the Bilibili Toy build (applied via apps/bilibili-toy/vite.config.mjs
 * during both `dev:toy` and `build:toy`). Standalone Web keeps canonical Hunter x Hunter
 * text untouched.
 *
 * Conservative scope: targets only unmistakable "色情低俗" triggers and literal
 * cross-word substring collisions in `card-text-*.js` (and synced UI labels),
 * keeping iconic canon cards like 007 / 010 / 033 / 053 intact.
 * ============================================================================ */

export const TOY_CARD_OVERRIDES = Object.freeze({
  "018": Object.freeze({
    name: "小恶魔的眨眼",
    en: "Imp's Blink",
    description:
      "小恶魔俏皮眨眼时会带来难忘的振奋感。它可以再三现身，令人念念不忘。",
  }),
  "046": Object.freeze({
    description:
      "害羞的少女足不出户，周身常年析出细密金粉。每天为她拂拭整理一次，可收集约五百克黄金。",
  }),
  "064": Object.freeze({
    name: "魔女的倾心药",
    en: "Witch's Charm Potion",
    description:
      "将心愿封入药片赠予目标对象，对方会对你心生好感；一粒持续 1 周，一瓶 500 粒。",
  }),
  "065": Object.freeze({
    name: "魔女的回春丸",
  }),
  "068": Object.freeze({
    name: "长老的活力增强药",
    en: "Doyen's Vitality Pills",
    description:
      "令周身活力极度充沛，节奏与耐力都大幅增强；一瓶 500 粒。",
  }),
  "071": Object.freeze({
    description:
      "喷在身上会极受周围人群欢迎；强度无法调节，可能招来大批热情追随者。",
  }),
});

/**
 * Exact per-file literal replacements applied only during Bilibili Toy transforms.
 * Every `[from, to]` pair is verified to match at least once so refactors never
 * silently leave an unsanitized string behind.
 */
export const TOY_FILE_REPLACEMENTS = Object.freeze({
  "src/utils/island-collections.js": [
    [
      "一粒藏着吻的药片，能换来整整一周的爱意。",
      "一粒封着心愿的药片，能换来整整一周的好感与青睐。",
    ],
    [
      "这瓶药装着长老的精力秘方，光是名字就够让人脸红。",
      "这瓶药装着长老珍藏的活力秘方，服下一粒便干劲满满。",
    ],
    [
      "一眨眼就让人上瘾，想停下来并不容易。",
      "一眨眼就让人念念不忘，想移开目光可不容易。",
    ],
    [
      "每天给她洗一次澡，身上落下的金粉就能收集；一天约五百克。",
      "每天为她拂拭收集落下的金粉，一天可得约五百克黄金。",
    ],
  ],
  "src/utils/story-collections.js": [
    ["向名单上的 Nigg 出发", "向名单上的「尼格」出发"],
  ],
  "src/utils/parallax-cards.ts": [
    ["\"IMP'S WINK\"", "\"IMP'S BLINK\""],
    // Avoid literal cross-word substring "色情" inside "四色情绪刻度"
    ["四色情绪刻度", "四色心境刻度"],
    ["暗木静室 × 浴池金粉少女 × 旋舞金尘带", "暗木静室 × 静坐金粉少女 × 旋舞金尘带"],
    [
      "少女蜷坐于暖黄木浴中，周身细密金粉随微光缓缓旋起，映亮整间暗木静室。",
      "少女静坐于暖黄暗木静室中，周身细密金粉随微光缓缓旋起，映亮整间静室。",
    ],
    ["\"WITCH'S LOVE POTION\"", "\"WITCH'S CHARM POTION\""],
    [
      "紫袍魔女倾倒翠绿心形药瓶，桃红药液化作旋转爱心雾气，轻轻一吻便倾心相许。",
      "紫袍魔女倾倒翠绿心形药瓶，桃红药液化作旋转星彩雾气，念出心愿便结下奇缘。",
    ],
    ["\"DOYEN'S VIRILITY PILLS\"", "\"DOYEN'S VITALITY PILLS\""],
    ["碗中源源不断的精力呼之欲出。", "碗中源源不断的充沛活力呼之欲出。"],
    ["花街人群 × 博士与粉雾烧瓶 × 魅惑粉烟带", "热闹街巷 × 博士与粉雾烧瓶 × 旋舞粉烟带"],
  ],
  "src/utils/stereo-motion.js": [
    ["滴下回春药", "滴下回春丸"],
    ["抛来魅惑媚眼", "抛来俏皮眨眼"],
    ["倾倒桃红媚药", "倾倒桃红药露"],
    ["迸发满格精力", "迸发满格活力"],
  ],
  "src/book-engine.js": [
    ["\"018\": { name: \"媚眼\"", "\"018\": { name: \"眨眼\""],
    ["\"064\": { name: \"媚药\"", "\"064\": { name: \"倾心药\""],
    ["\"068\": { name: \"精力\"", "\"068\": { name: \"活力\""],
  ],
  "src/domain/consumables.ts": [
    ["魔女的媚药", "魔女的倾心药"],
    ["魔女的回春药", "魔女的回春丸"],
    ["亲吻药片", "启封药片"],
    ["媚药心愿", "倾心许愿"],
    ["亲吻魔女的倾心药", "启封魔女的倾心药"],
    ["长老的精力增强药", "长老的活力增强药"],
    ["精力增强药", "活力增强药"],
    ["精力爆发", "活力爆发"],
  ],
  "src/domain/island-map.ts": [
    ["魔女的回春药", "魔女的回春丸"],
    ["精力增强药", "活力增强药"],
  ],
  "src/domain/widgets-engine.ts": [
    ["精力双倍", "活力双倍"],
  ],
  "src/domain/journey-story-events.ts": [
    ["精力爆发", "活力爆发"],
    ["魔女的回春药", "魔女的回春丸"],
    ["消耗回春药 1 粒", "消耗回春丸 1 粒"],
  ],
  "src/card-adjustments.js": [
    ["魔女的回春药", "魔女的回春丸"],
    ["回春药和套票", "回春丸和套票"],
    ["魔女的媚药", "魔女的倾心药"],
    ["可用媚药", "可用倾心药"],
  ],
  "src/components/FieldGuide.jsx": [
    ["魔女的回春药", "魔女的回春丸"],
  ],
  "src/components/CardEasterEgg.jsx": [
    ["目的地——Nigg。", "目的地——尼格。"],
  ],
  "src/widgets/WidgetDrawerModal.tsx": [
    ["精力双倍", "活力双倍"],
  ],
  "src/spell-engine.js": [
    [
      "少女隔着门缝看你。她说，每天都要有人帮她烧好洗澡水。",
      "少女隔着门缝看你。她说，每天都要有人帮她备好清水来拂拭金粉。",
    ],
    [
      "热水烧好了。少女红着脸，决定跟你走。",
      "清水备齐了。少女轻轻点头，决定跟你走。",
    ],
  ],
});

/**
 * Terms that must never appear in any emitted JS/HTML/CSS asset of Bilibili Toy.
 * Checked by apps/bilibili-toy/tools/verify.mjs (Gate 5 content audit).
 */
export const TOY_SENSITIVE_AUDIT_TERMS = Object.freeze([
  "色情",
  "春药",
  "身体某部位",
  "极度活跃",
  "次数和持久力",
  "长老的精力增强药",
  "精力增强药",
  "光是名字就够让人脸红",
  "魔女的媚药",
  "媚药",
  "亲吻药片",
  "藏着吻",
  "轻轻一吻",
  "对方会爱上你",
  "小恶魔的媚眼",
  "极强的快感",
  "令人上瘾",
  "让人上瘾",
  "魅惑媚眼",
  "大量跟踪者",
  "极受异性欢迎",
  "花街人群",
  "魅惑粉烟",
  "每天给她洗一次澡",
  "浴池金粉少女",
  "暖黄木浴",
  "烧好洗澡水",
  "Nigg",
  "VIRILITY",
  "Virility",
  "LOVE POTION",
  "Love Potion",
  "魔女の媚薬",
]);

export function sanitizeToyCardsArray(cards) {
  if (!Array.isArray(cards)) return cards;
  return cards.map((card) => {
    if (!card || typeof card !== "object") return card;
    const copy = { ...card };
    delete copy.source;
    const override = TOY_CARD_OVERRIDES[String(copy.id)];
    if (override) {
      if (override.name) copy.name = override.name;
      if (override.en) copy.en = override.en;
      if (override.description) {
        copy.description = override.description;
        copy.gameDescription = override.description;
        copy.officialDescription = override.description;
      }
    }
    return copy;
  });
}

export function sanitizeToyCardLocales(locales) {
  if (!locales || typeof locales !== "object") return locales;
  const out = {};
  for (const [id, entry] of Object.entries(locales)) {
    const zh = entry?.zh ? { ...entry.zh } : {};
    const override = TOY_CARD_OVERRIDES[String(id)];
    if (override) {
      if (override.name) zh.name = override.name;
      if (override.description) {
        zh.description = override.description;
        zh.gameDescription = override.description;
        zh.officialDescription = override.description;
      }
    }
    // Bilibili Toy locks fixedLanguage === "zh"; omit dead ja/en tables from card-text chunk.
    out[id] = { zh };
  }
  return out;
}

export function sanitizeToySourceFile(relPosixPath, code) {
  const rules = TOY_FILE_REPLACEMENTS[relPosixPath];
  if (!rules || !rules.length) return null;
  let next = code;
  for (const [from, to] of rules) {
    if (!next.includes(from)) {
      throw new Error(
        `[toy-copy-sanitize] Expected target string not found in ${relPosixPath}: ${JSON.stringify(from)}`,
      );
    }
    next = next.split(from).join(to);
  }
  return next;
}
