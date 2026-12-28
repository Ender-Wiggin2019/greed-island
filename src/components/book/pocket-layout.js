// A normal pocket promises a whole page. A lifted card can have a dedicated
// target even at zero pages if its actual insertion passed the pipeline.
// Cap rendered empty placeholder pockets at 8 so large capacities (e.g. 24+ pages)
// stay visually snappy while the header meter still reports the exact uncapped total.
const MAX_RENDERED_EMPTY_POCKETS = 8;

export function countEmptyBookPockets({ occupiedCount, emptyPages, maxPockets, overCapacity, offerDrop }) {
  if (overCapacity || occupiedCount >= maxPockets) return 0;
  const wholePages = Math.floor(Math.max(0, emptyPages) + 1e-6);
  const raw = Math.min(maxPockets - occupiedCount, Math.max(wholePages, offerDrop ? 1 : 0));
  return Math.min(MAX_RENDERED_EMPTY_POCKETS, raw);
}

// A binder sleeve can start inside the scroll band. Allow the initial hold
// and a small amount of pointer drift without moving the target under it.
export function bookEdgeScroll({ source, startY, y }, top, bottom) {
  if (y < top && (source !== "binder" || y < startY - 12)) {
    return -Math.min(22, Math.ceil((top - y) / 4) + 2);
  }
  if (y > bottom && (source !== "binder" || y > startY + 12)) {
    return Math.min(22, Math.ceil((y - bottom) / 4) + 2);
  }
  return 0;
}
