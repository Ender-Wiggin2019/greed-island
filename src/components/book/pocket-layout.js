// A normal pocket promises a whole page. A lifted card can have a dedicated
// target even at zero pages if its actual insertion passed the pipeline.
export function countEmptyBookPockets({ occupiedCount, emptyPages, maxPockets, overCapacity, offerDrop }) {
  if (overCapacity || occupiedCount >= maxPockets) return 0;
  const wholePages = Math.floor(Math.max(0, emptyPages) + 1e-6);
  return Math.min(maxPockets - occupiedCount, Math.max(wholePages, offerDrop ? 1 : 0));
}
