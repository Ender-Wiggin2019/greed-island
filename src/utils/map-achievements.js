/**
 * Normalize the two island-map achievement payloads used by the client:
 * durable saves contain earned IDs, while the adventure view contains one
 * record per achievement with an `earned` flag.
 *
 * A view record that is explicitly locked must not count as earned. Records
 * without an `earned` flag are treated like durable ID records so this helper
 * remains compatible with older/ad hoc integrations that pass `{ id }`.
 */
export function normalizeIslandMapAchievementIds(value) {
  if (!Array.isArray(value)) return new Set();

  const ids = new Set();
  for (const item of value) {
    if (typeof item === "string" || typeof item === "number") {
      ids.add(String(item));
      continue;
    }
    if (!item || typeof item !== "object") continue;

    if ("earned" in item && item.earned !== true) continue;
    const id = item.id ?? item.achievementId;
    if (typeof id === "string" || typeof id === "number") ids.add(String(id));
  }
  return ids;
}
