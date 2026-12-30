// Expand each distinct card sentence once when the locale dictionaries load.
// The level table owns all numbers, including decimal chances and card IDs.
// A translation can reorder them ($1, $2, ...) without duplicating the curve.
import { CARD_GROWTH_SPECS, formatCardEffectLine, formatCardLevelValue } from "../cards/core/growth-curves.ts";
import { registerDict } from "./index.js";
import early from "./growth/early.js";
import middle from "./growth/middle.js";
import late from "./growth/late.js";
import labels from "./growth/labels.js";

export const growthTemplates = [...early, ...middle, ...late, ...labels];

function registerGrowth() {
  const lookup = new Map(growthTemplates.map(([zh, ja, en]) => [zh, { ja, en }]));
  const entries = Object.create(null);
  const numeric = /\d+(?:\.\d+)?/g;
  function add(text) {
    if (!text || entries[text]) return;
    const row = lookup.get(text.replace(numeric, "#"));
    if (!row) return;
    const numbers = text.match(numeric) || [];
    // Counted English nouns may carry an optional plural, e.g. "$1 card(s)".
    const fill = (s) => s.replace(/\$(\d+)(?:([ A-Za-z-]+)\((s|es)\))?/g, (_, i, noun, ending) => {
      const value = numbers[Number(i) - 1];
      return noun ? value + noun + (Number(value) === 1 ? "" : ending) : value;
    });
    entries[text] = { ja: fill(row.ja), en: fill(row.en) };
  }
  for (const spec of Object.values(CARD_GROWTH_SPECS)) {
    add(spec.statLabel);
    add(spec.maxLevelUnlock);
    // Include temporary levels from the ruler, mimic and height potion.
    for (let level = 1; level <= spec.maxLevel + 3; level++) {
      add(formatCardEffectLine(spec.id, level));
      add(formatCardLevelValue(spec.id, level));
    }
  }
  registerDict(entries);
}
registerGrowth();
