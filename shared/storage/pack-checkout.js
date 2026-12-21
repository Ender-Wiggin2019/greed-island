// The sealed wrapper is UI state only. In particular it must not reserve a
// voucher, start a purchase, roll a card or create a recoverable receipt.
export function previewPack(pack, expectedCost, userId, stageKey) {
  return { pack, expectedCost, userId, stageKey, preview: true, cards: [] };
}

// Only called by the completed tear gesture. Keep a request key across an
// interrupted reply, then record the receipt before removing the key.
export async function settleTornPack(draft, { api, scope, storage, confirm }) {
  const { pack, expectedCost, userId, stageKey } = draft;
  if (!draft.preview || !userId || !stageKey || !Number.isSafeInteger(expectedCost) || expectedCost < 0) {
    throw new Error("请重新选择卡包。");
  }
  const marker = `gi:purchase:${scope}:${userId}:${pack.id}`;
  const key = storage((s) => s.getItem(marker)) || stageKey;
  storage((s) => s.setItem(marker, key));
  try {
    const receipt = await api(`packs/${pack.id}/open`, {
      method: "POST",
      headers: { "Idempotency-Key": key },
      body: {
        expectedUserId: userId,
        expectedCost,
        ...(pack.id === "full_art" && pack.cardType ? { fullArtType: pack.cardType } : {}),
      },
    });
    confirm(receipt);
    storage((s) => s.removeItem(marker));
    return receipt;
  } catch (error) {
    if (error.status && error.status < 500) storage((s) => s.removeItem(marker));
    throw error;
  }
}
