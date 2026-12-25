// Upgrades have already landed. Details are opt-in, never a queue of pages.
export function growthReportView(entries, guide, selectedId = null) {
  if (!entries?.length) return null;
  if (guide) return { kind: "guide" };
  const index = entries.length === 1 ? 0 : entries.findIndex((e) => e.cardId === selectedId);
  if (index < 0) return { kind: "summary" };
  return {
    kind: "spot",
    entry: entries[index],
    position: entries.length > 1 ? `${index + 1}/${entries.length}` : "",
  };
}

export function dismissGrowthBatch(page, { onGuideSeen, onClose } = {}) {
  if (page?.kind === "guide") onGuideSeen?.();
  onClose?.();
}
