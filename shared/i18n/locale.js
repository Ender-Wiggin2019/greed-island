/* Shared locale detection and path-suffix helpers.
 * Safe for both the unified launcher and the frozen classic edition:
 * contains zero next-edition identifiers or storage keys.
 */

export const SUPPORTED_LANGS = ["zh", "ja", "en"];
export const LANG_STORAGE_KEY = "gi:lang";

export const HTML_LANG = {
  zh: "zh-CN",
  ja: "ja",
  en: "en",
};

export const LANG_META = [
  { id: "zh", label: "中文", nativeLabel: "简体中文", shortLabel: "中文" },
  { id: "ja", label: "日本語", nativeLabel: "日本語", shortLabel: "日本語" },
  { id: "en", label: "English", nativeLabel: "English", shortLabel: "EN" },
];

export function normalizeLang(value) {
  if (!value || typeof value !== "string") return null;
  const lower = value.trim().toLowerCase();
  if (lower === "zh" || lower.startsWith("zh-") || lower.startsWith("zh_")) return "zh";
  if (lower === "ja" || lower.startsWith("ja-") || lower.startsWith("ja_") || lower === "jp") return "ja";
  if (lower === "en" || lower.startsWith("en-") || lower.startsWith("en_")) return "en";
  return null;
}

/** Match /zh, /ja, /en (with optional trailing slash, or under /v2/<lang>). */
export function detectPathLanguage(pathname) {
  if (typeof pathname !== "string") return null;
  const clean = pathname.replace(/\/+$/, "");
  const direct = clean.match(/^\/(zh|ja|en)$/i);
  if (direct) return direct[1].toLowerCase();
  const prefixed = clean.match(/^\/v2\/(zh|ja|en)$/i);
  if (prefixed) return prefixed[1].toLowerCase();
  return null;
}

export function detectQueryLanguage(search) {
  if (typeof search !== "string" || !search) return null;
  try {
    const params = new URLSearchParams(search);
    return normalizeLang(params.get("lang"));
  } catch {
    return null;
  }
}

export function detectBrowserLanguage(languages) {
  let candidates = null;
  if (Array.isArray(languages)) {
    candidates = languages;
  } else if (typeof navigator !== "undefined") {
    candidates = Array.isArray(navigator.languages) && navigator.languages.length
      ? navigator.languages
      : [navigator.language];
  } else {
    return "zh";
  }
  for (const candidate of candidates) {
    const lang = normalizeLang(candidate);
    if (lang) return lang;
  }
  return "zh";
}

function hasExistingLocalFootprint() {
  if (typeof document !== "undefined" && document.documentElement?.dataset?.hasSaved === "1") {
    return true;
  }
  if (typeof localStorage === "undefined") return false;
  try {
    if (localStorage.getItem("gi:edition:current")) return true;
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && (k.startsWith("greed-island:game-config:") || k.startsWith("greed-island:snapshot:"))) {
        return true;
      }
    }
  } catch {
    /* ignore */
  }
  return false;
}

export function readSavedLanguage() {
  if (typeof localStorage === "undefined") return null;
  try {
    const saved = normalizeLang(localStorage.getItem(LANG_STORAGE_KEY));
    if (saved) return saved;
  } catch {
    /* ignore storage errors */
  }
  return null;
}

export function saveLanguage(lang) {
  const normalized = normalizeLang(lang);
  if (!normalized || typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(LANG_STORAGE_KEY, normalized);
  } catch {
    /* ignore storage errors */
  }
}

export function resolveInitialLanguage(options = {}) {
  const hasWindow = typeof window !== "undefined";
  const pathname = options.pathname ?? (hasWindow ? window.location.pathname : "");
  const search = options.search ?? (hasWindow ? window.location.search : "");
  const fromPath = detectPathLanguage(pathname);
  if (fromPath) return fromPath;
  const fromQuery = detectQueryLanguage(search);
  if (fromQuery) return fromQuery;
  const fromSaved = options.saved !== undefined ? normalizeLang(options.saved) : readSavedLanguage();
  if (fromSaved) return fromSaved;
  if (options.hasExistingSave ?? hasExistingLocalFootprint()) return "zh";
  if (options.fallbackToBrowser === false || (!hasWindow && !Array.isArray(options.browserLanguages))) return "zh";
  return detectBrowserLanguage(options.browserLanguages);
}

/** Build a clean path-suffix URL for the chosen language while preserving hash. */
export function buildLocaleUrl(lang, loc = typeof window !== "undefined" ? window.location : null) {
  const normalized = normalizeLang(lang) || "zh";
  if (!loc) return `/${normalized}/`;
  const pathname = String(loc.pathname || "/");
  const hash = String(loc.hash || "");
  const params = new URLSearchParams(loc.search || "");
  params.delete("lang");
  const searchStr = params.toString() ? `?${params.toString()}` : "";
  if (/^\/v2(?:\/(?:zh|ja|en))?\/?$/i.test(pathname)) {
    return `/v2/${normalized}/${searchStr}${hash}`;
  }
  if (/^\/(?:(?:zh|ja|en)\/?)?$/i.test(pathname)) {
    return `/${normalized}/${searchStr}${hash}`;
  }
  return `${pathname}${searchStr}${hash}`;
}

export const BOOT_COPY = {
  zh: {
    loading: "正在读取记忆卡…",
    cannotEnter: "暂时无法进入游戏",
    reload: "重新读取",
    continueSave: (id) => `继续 ${id.toUpperCase()} 存档`,
    switchStorageError: "浏览器无法记录切换请求，请检查站点存储权限或可用空间。",
    readCardError: "浏览器未能读取本机记忆卡。已暂停新建存档，请检查站点存储权限后重试。",
    confirmSaveError: "未能确认原存档，已暂停新建。请检查浏览器的站点数据权限，或关闭其他游戏页面后重试。",
    targetUnreadable: "暂时无法读取目标记忆卡，已暂停切换。请稍后重试。",
    saveChanged: "存档刚刚发生了变化，请核对最新进度后再切换。",
    loadAssetsError: "游戏资源加载失败，请检查网络后重试。你的记忆卡依然保留。",
  },
  ja: {
    loading: "メモリーカードを読み込み中…",
    cannotEnter: "ゲームを起動できませんでした",
    reload: "再読み込み",
    continueSave: (id) => `${id.toUpperCase()} セーブで続ける`,
    switchStorageError: "切り替え要求を保存できませんでした。ブラウザのストレージ権限や空き容量をご確認ください。",
    readCardError: "本体のメモリーカードを読み込めませんでした。新規作成を一時停止しています。ストレージ権限をご確認のうえ再試行してください。",
    confirmSaveError: "元のセーブデータを確認できなかったため、新規作成を一時停止しました。サイトデータ権限を確認するか、他のタブを閉じて再試行してください。",
    targetUnreadable: "切り替え先のメモリーカードを読み込めないため、切り替えを一時停止しました。しばらくしてからお試しください。",
    saveChanged: "セーブデータが直前に更新されました。最新の進行状況を確認してから切り替えてください。",
    loadAssetsError: "ゲームデータの読み込みに失敗しました。通信環境を確認して再試行してください。メモリーカードは保護されています。",
  },
  en: {
    loading: "Reading Memory Card...",
    cannotEnter: "Unable to Start Game",
    reload: "Reload",
    continueSave: (id) => `Continue ${id.toUpperCase()} Save`,
    switchStorageError: "Could not record the edition switch request. Check browser storage permissions or available space.",
    readCardError: "Unable to read the local Memory Card. Creating a new save was paused—check site storage permissions and try again.",
    confirmSaveError: "Could not verify your existing save, so starting a new one was paused. Check browser site data permissions or close other game tabs and retry.",
    targetUnreadable: "Target Memory Card is temporarily unreadable. Switching has been paused—please try again shortly.",
    saveChanged: "Your save data changed just now. Please review the latest progress before switching.",
    loadAssetsError: "Failed to load game assets. Check your connection and retry—your Memory Card is safe.",
  },
};
