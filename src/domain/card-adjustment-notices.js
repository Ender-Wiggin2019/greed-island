import { CARD_ADJUSTMENT_RELEASES, getOwnedCardAdjustments } from "../card-adjustments.js";

const ownerReleases = CARD_ADJUSTMENT_RELEASES.filter((release) => release.kind === "card" && release.popupEligible !== false);

function adjustedCardIds(release) {
  return [...new Set(release.changes.flatMap((change) => change.cardIds ?? (change.cardId ? [change.cardId] : [])))];
}

/** Persist the cards actually held on the first load under each release. */
export function prepareCardAdjustmentNotices(previous, ownedCardIds) {
  return Object.fromEntries(ownerReleases.map((release) => {
    const stored = previous?.[release.id];
    const affected = adjustedCardIds(release);
    const held = Array.isArray(stored?.cardIds) ? new Set(stored.cardIds) : ownedCardIds;
    return [release.id, {
      cardIds: affected.filter((id) => held.has(id)),
      seen: stored?.seen === true,
    }];
  }));
}

/** Later acquisitions cannot add eligibility, and cards since spent stay quiet. */
export function pendingCardAdjustmentReleases(notices, ownedCardIds) {
  return ownerReleases.flatMap((release) => {
    const notice = notices?.[release.id];
    if (notice?.seen || !notice?.cardIds?.length) return [];
    const stillHeld = new Set(notice.cardIds.filter((id) => ownedCardIds.has(id)));
    return getOwnedCardAdjustments([release], stillHeld);
  });
}

export function acknowledgeCardAdjustmentNotices(notices, releaseIds, ownedCardIds) {
  if (!Array.isArray(releaseIds)) return false;
  const requested = new Set(releaseIds);
  let changed = false;
  for (const { id } of pendingCardAdjustmentReleases(notices, ownedCardIds)) {
    if (!requested.has(id)) continue;
    notices[id].seen = true;
    changed = true;
  }
  return changed;
}
