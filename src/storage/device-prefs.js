/* ============================================================================
 * Settings and "already seen" marks, carried beside the save.
 *
 * They normally live in this browser only. Inside a Bilibili Toy the page is a
 * cross-site iframe, and iOS throws its storage away when the App is closed:
 * without a copy, every visit would ask about sound again and repeat the
 * one-time explanations.
 *
 * The copy is one short JSON string (the host allows 1024 bytes per value).
 * What is already set on this device always wins over the copy.
 * ========================================================================== */

const GROWTH_GUIDE = "gi:v2:growth-guide-seen:";
const RESTORED_GUIDE = GROWTH_GUIDE + "restored";
const EGG_CLAIMED = "gi:v2:egg-claimed:";
const RENDER_QUALITY = "greed-island:render-quality:v2";
const MAX_BYTES = 1000;

/** Single values, with what counts as valid. */
const VALUES = {
  s: ["gi:v2:sound:muted", /^[01]$/],
  m: ["gi:v2:music:muted", /^[01]$/],
  o: ["greed-island:opening-speed:v2", /^(?:normal|fast|turbo)$/],
  f: ["greed-island:v2:card-frame", /^(?:illustrated|ui)$/],
};
/** JSON lists of ids. Seeing something on either side means it was seen. */
const LISTS = {
  a: ["gi:v2:announcements:seen", 12],
  p: ["gi:shop:seen-packs:v1", 24],
};
const ID = /^[\w.-]{1,40}$/;

function browserStorage() {
  try {
    return globalThis.localStorage;
  } catch {
    return null;
  }
}

/** Rendering tiers belong to one phone model, not to the player. */
function deviceSignature(view = globalThis.window) {
  const { width = 0, height = 0 } = view?.screen ?? {};
  return `${Math.min(width, height)}x${Math.max(width, height)}@${view?.devicePixelRatio ?? 1}`;
}

const parse = (raw) => {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
};
const idList = (raw) => {
  const list = typeof raw === "string" ? parse(raw) : raw;
  return Array.isArray(list) ? list.map(String).filter((id) => ID.test(id)) : null;
};
const keysOf = (storage) => Array.from({ length: storage.length }, (_, i) => storage.key(i)).filter(Boolean);

export function captureDevicePrefs(storage = browserStorage(), signature = deviceSignature()) {
  if (!storage) return null;
  try {
    const out = {};
    for (const [short, [key, valid]] of Object.entries(VALUES)) {
      const value = storage.getItem(key);
      if (value !== null && valid.test(value)) out[short] = value;
    }
    for (const [short, [key, max]] of Object.entries(LISTS)) {
      const list = idList(storage.getItem(key));
      if (list?.length) out[short] = list.slice(-max);
    }
    const keys = keysOf(storage);
    if (keys.some((key) => key.startsWith(GROWTH_GUIDE) && storage.getItem(key) === "1")) out.g = 1;
    // One reward a day per card: only today's claims still matter.
    const now = new Date();
    const day = `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;
    const eggs = keys.filter((key) => key.startsWith(`${EGG_CLAIMED}${day}:`));
    if (eggs.length) out.e = [day, ...eggs.slice(0, 16).map((key) => key.slice(EGG_CLAIMED.length + day.length + 1))];
    const quality = storage.getItem(RENDER_QUALITY);
    if (quality && quality.length <= 160) out.q = [signature, quality];
    // The oldest notes go first when an unusual device overflows the limit.
    let text = JSON.stringify(out);
    for (const short of ["p", "a", "e", "q"]) {
      if (new TextEncoder().encode(text).length <= MAX_BYTES) break;
      delete out[short];
      text = JSON.stringify(out);
    }
    return text === "{}" ? null : text;
  } catch {
    return null;
  }
}

/** Returns true when something was written, so live settings can reload. */
export function applyDevicePrefs(text, storage = browserStorage(), signature = deviceSignature()) {
  const saved = parse(text);
  if (!storage || !saved || typeof saved !== "object" || Array.isArray(saved)) return false;
  let changed = false;
  const fill = (key, value) => {
    if (storage.getItem(key) !== null) return;
    storage.setItem(key, value);
    changed = true;
  };
  try {
    for (const [short, [key, valid]] of Object.entries(VALUES)) {
      if (typeof saved[short] === "string" && valid.test(saved[short])) fill(key, saved[short]);
    }
    for (const [short, [key]] of Object.entries(LISTS)) {
      const theirs = idList(saved[short]);
      if (!theirs?.length) continue;
      const mine = idList(storage.getItem(key)) ?? [];
      const merged = [...new Set([...theirs, ...mine])];
      if (merged.length === mine.length) continue;
      storage.setItem(key, JSON.stringify(merged));
      changed = true;
    }
    if (saved.g === 1) fill(RESTORED_GUIDE, "1");
    if (Array.isArray(saved.e) && /^\d{4}-\d{1,2}-\d{1,2}$/.test(saved.e[0])) {
      for (const id of idList(saved.e.slice(1)) ?? []) fill(`${EGG_CLAIMED}${saved.e[0]}:${id}`, "1");
    }
    if (Array.isArray(saved.q) && saved.q[0] === signature && parse(saved.q[1])) fill(RENDER_QUALITY, String(saved.q[1]));
  } catch {
    /* a blocked preference never affects the save */
  }
  return changed;
}

export function growthGuideSeen(userId, storage = browserStorage()) {
  try {
    return [GROWTH_GUIDE + userId, RESTORED_GUIDE].some((key) => storage?.getItem(key) === "1");
  } catch {
    return false;
  }
}

export function markGrowthGuideSeen(userId, storage = browserStorage()) {
  try {
    storage?.setItem(GROWTH_GUIDE + userId, "1");
  } catch {
    /* private mode: the guide may show again, harmless */
  }
}

const SETTLE_MS = 1_500;
const MIN_INTERVAL_MS = 12_000;

/**
 * Mirror changes to the host. Settings change through a tap, so a tap is the
 * only thing that starts a comparison; equal strings are never sent again.
 */
export function mirrorDevicePrefs(sync, { onHide, onRead, capture = captureDevicePrefs, target = globalThis.window, now = Date.now } = {}) {
  let sent = null;
  let lastWrite = -Infinity;
  let timer;
  let stopped = false;
  let busy = false;

  async function write() {
    clearTimeout(timer);
    timer = undefined;
    const value = capture();
    if (stopped || busy || !value || value === sent) return;
    busy = true;
    lastWrite = now();
    const ok = await sync.writePreferences(value).catch(() => false);
    busy = false;
    if (ok) sent = value;
    else if (!stopped) timer = setTimeout(write, 60_000);
  }
  const note = () => {
    if (timer || stopped) return;
    timer = setTimeout(write, Math.max(SETTLE_MS, lastWrite + MIN_INTERVAL_MS - now()));
  };
  // Start from what the cloud already holds, so an unchanged device stays quiet.
  void sync.readPreferences().then((value) => {
    sent = value;
    onRead?.(value);
    note();
  }, note);
  target.addEventListener("click", note, true);
  const offHide = onHide(() => void write());
  return () => {
    stopped = true;
    clearTimeout(timer);
    target.removeEventListener("click", note, true);
    offHide();
  };
}
