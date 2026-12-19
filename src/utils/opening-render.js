// Resource choices follow the device and the layout, never the browser brand.
export function prefersLightRendering(view = globalThis.window, nav = globalThis.navigator) {
  if (!view) return false;
  const memory = nav?.deviceMemory;
  const cores = nav?.hardwareConcurrency;
  return Boolean((memory > 0 && memory <= 4) || (cores > 0 && cores <= 4) ||
    nav?.connection?.saveData || view.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches);
}

// The small phone fan uses three columns, except for the 2 × 2 layout.
// Budget for the largest flip keyframe (1.36), not just the resting width.
// Two-column and single-card reveals also need more than 480px for export.
export function chooseOpeningArtSize(opening, width, dpr) {
  const cards = opening?.cards;
  if (!(width > 0 && width <= 760 && dpr > 0) || !Array.isArray(cards) ||
      cards.length < 3 || opening.pack?.id === "stereo_art" ||
      cards.some(card => card?.extra || card?.bonusFrom) ||
      Number(opening.extraDraws?.length ?? opening.extraDraws) > 0 ||
      (cards.length === 4 && width <= 560)) return "display";
  const tenDraw = opening.pack?.id === "trade_ten" && cards.length >= 10;
  const cardWidth = tenDraw
    ? (width * 0.95 - 24) / 4
    : (Math.min(460, width * 0.95) - 16) / 3;
  return cardWidth * dpr * 1.36 <= 480 ? "thumb" : "display";
}

// Confirming a purchase copies the receipt but preserves its cards array.
// A viewport change must not switch URLs between preloading and the flip.
const artSizes = new WeakMap();
export function getOpeningArtSize(opening) {
  const cards = opening?.cards;
  if (!Array.isArray(cards) || !cards.length) return "display";
  if (!artSizes.has(cards)) {
    const view = globalThis.window;
    artSizes.set(cards, chooseOpeningArtSize(opening, view?.innerWidth, view?.devicePixelRatio));
  }
  return artSizes.get(cards);
}
