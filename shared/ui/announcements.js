/* Announcement bookkeeping (framework free). Each edition passes its own
 * list and its own storage key, so read state never crosses editions. */

function readSeen(storageKey) {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(storageKey) || "[]");
    return new Set(Array.isArray(parsed) ? parsed.map(String) : []);
  } catch {
    return new Set();
  }
}

export function unreadAnnouncements(items, storageKey) {
  const seen = readSeen(storageKey);
  return items.filter((item) => !seen.has(item.id));
}

export function markAnnouncementsSeen(items, storageKey) {
  const seen = readSeen(storageKey);
  for (const item of items) seen.add(item.id);
  try {
    window.localStorage.setItem(storageKey, JSON.stringify([...seen].slice(-50)));
  } catch {
    /* storage blocked: the notice shows again next visit */
  }
}

/** Newest first. */
export function sortAnnouncements(items) {
  return [...items].sort((a, b) => String(b.date).localeCompare(String(a.date)));
}
