/* Reactive trilingual i18n runtime (zh / ja / en) for Greed Island Book! edition.
 *
 * Works seamlessly in both browser and Node test environments (defaults to "zh"
 * in Node so all canonical Chinese unit tests remain deterministic).
 */

import cardLocales from "../../data/card-locales.json" with { type: "json" };
import {
  HTML_LANG,
  LANG_META,
  SUPPORTED_LANGS,
  buildLocaleUrl,
  detectPathLanguage,
  normalizeLang,
  readSavedLanguage,
  resolveInitialLanguage,
  saveLanguage,
} from "../../shared/i18n/locale.js";
import { SITE_URLS } from "./community-links.js";
import { getActiveRuntime } from "@gi/runtime-contract/state";

export { HTML_LANG, LANG_META, SUPPORTED_LANGS, SITE_URLS };
export const fixedLanguage = (typeof __GI_TOY_BUILD__ !== "undefined" && __GI_TOY_BUILD__) ? "zh" : null;

const PAGE_TITLES = {
  zh: "魔法商店 · 贪婪之岛",
  ja: "魔法都市マサドラ · グリードアイランド",
  en: "Masadora Magic Shop · Greed Island",
};

const dictJa = new Map();
const dictEn = new Map();
const patternsJa = [];
const patternsEn = [];

let cardNameIndexCache = null;

function getCardNameIndex() {
  if (cardNameIndexCache) return cardNameIndexCache;
  const zhToJa = new Map();
  const zhToEn = new Map();
  for (const entry of Object.values(cardLocales || {})) {
    const zh = entry?.zh?.name;
    if (!zh) continue;
    if (entry?.ja?.name) zhToJa.set(zh, entry.ja.name);
    if (entry?.en?.name) zhToEn.set(zh, entry.en.name);
  }
  // Longer names first to prevent partial prefix replacements.
  const sortedZh = [...zhToJa.keys()].sort((a, b) => b.length - a.length);
  cardNameIndexCache = { zhToJa, zhToEn, sortedZh };
  return cardNameIndexCache;
}

export function translateCardName(name, lang = currentLang) {
  if (!name || lang === "zh") return name;
  const { zhToJa, zhToEn } = getCardNameIndex();
  const map = lang === "ja" ? zhToJa : zhToEn;
  return map.get(name) || name;
}

export function translateCardNameById(cardId, fallback = "", lang = currentLang) {
  const entry = cardLocales?.[String(cardId)];
  return entry?.[lang]?.name || entry?.zh?.name || fallback;
}

export function replaceEmbeddedCardNames(text, lang = currentLang) {
  if (!text || typeof text !== "string" || lang === "zh") return text;
  const { zhToJa, zhToEn, sortedZh } = getCardNameIndex();
  const map = lang === "ja" ? zhToJa : zhToEn;
  let out = text;
  // First replace bracketed card names like 「风险骰子」 or 【大天使的呼吸】
  out = out.replace(/([「【])([^」】]+)([」】])/g, (full, open, inner, close) => {
    const mapped = map.get(inner);
    if (!mapped) return full;
    return lang === "en" ? `"${mapped}"` : `「${mapped}」`;
  });
  // Replace bare known card names if remaining Chinese characters exist,
  // avoiding double-expansion when a Japanese card name starts with the zh name
  // (e.g. 防壁 -> 防壁（ディフェンシブウォール）).
  if (/[\u4e00-\u9fff]/.test(out)) {
    for (const zh of sortedZh) {
      if (zh.length < 2 || !out.includes(zh)) continue;
      const mapped = map.get(zh);
      if (!mapped || mapped === zh) continue;
      const suffix = mapped.startsWith(zh) ? mapped.slice(zh.length) : "";
      if (suffix) {
        let idx = 0;
        let rebuilt = "";
        while (idx < out.length) {
          const hit = out.indexOf(zh, idx);
          if (hit === -1) {
            rebuilt += out.slice(idx);
            break;
          }
          rebuilt += out.slice(idx, hit);
          if (out.startsWith(mapped, hit)) {
            rebuilt += mapped;
            idx = hit + mapped.length;
          } else {
            rebuilt += mapped;
            idx = hit + zh.length;
          }
        }
        out = rebuilt;
      } else {
        out = out.split(zh).join(mapped);
      }
    }
  }
  return out;
}

/** Register exact zh -> { ja, en } entries. */
export function registerDict(entries) {
  for (const [zh, pair] of Object.entries(entries)) {
    if (!pair) continue;
    if (typeof pair.ja === "string") dictJa.set(zh, pair.ja);
    if (typeof pair.en === "string") dictEn.set(zh, pair.en);
  }
}

/** Register ordered regex pattern translators for dynamic engine strings. */
export function registerPatterns(jaList = [], enList = []) {
  for (const rule of jaList) patternsJa.push(rule);
  for (const rule of enList) patternsEn.push(rule);
}

export function getRegisteredDicts() {
  return { ja: dictJa, en: dictEn };
}

function interpolate(template, vars) {
  if (!vars || typeof template !== "string") return template;
  return template.replace(/\{([A-Za-z0-9_]+)\}/g, (full, key) =>
    Object.prototype.hasOwnProperty.call(vars, key) && vars[key] != null ? String(vars[key]) : full,
  );
}

let currentLang = (() => {
  if (fixedLanguage) return fixedLanguage;
  if (typeof window === "undefined") return "zh";
  const pathLang = detectPathLanguage(window.location.pathname);
  if (pathLang) {
    saveLanguage(pathLang);
    return pathLang;
  }
  const saved = readSavedLanguage();
  if (saved) return saved;
  // Preserve Chinese (or previously chosen card language) for existing online players
  // whose browser/OS happens to be set to English.
  try {
    const legacyCard = normalizeLang(localStorage.getItem("greed-island:v2:card-language"));
    if (legacyCard) return legacyCard;
    if (
      localStorage.getItem("gi:v2:sound:muted") !== null ||
      localStorage.getItem("gi:edition:current") !== null ||
      localStorage.getItem("gi:shop:seen-packs:v1") !== null
    ) {
      return "zh";
    }
  } catch {
    /* ignore */
  }
  return resolveInitialLanguage();
})();

const listeners = new Set();

function applyDocumentLocale(lang) {
  if (typeof document === "undefined") return;
  document.documentElement.lang = HTML_LANG[lang] || "zh-CN";
  document.documentElement.dataset.lang = lang;
  if (!fixedLanguage) document.title = PAGE_TITLES[lang] || PAGE_TITLES.zh;
}

if (typeof document !== "undefined") {
  applyDocumentLocale(currentLang);
}

export function getLanguage() {
  return currentLang;
}

export function subscribeLanguage(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function setLanguage(next, options = {}) {
  if (fixedLanguage) return fixedLanguage;
  const normalized = normalizeLang(next);
  if (!normalized) return currentLang;
  const { syncCard = true, updateUrl = true, persist = true } = options;
  const changed = normalized !== currentLang;
  currentLang = normalized;
  if (persist) saveLanguage(normalized);
  if (syncCard && typeof localStorage !== "undefined") {
    try {
      localStorage.setItem("greed-island:v2:card-language", normalized);
    } catch {
      /* ignore */
    }
  }
  applyDocumentLocale(normalized);
  const allowPathRewrite = getActiveRuntime()?.platform?.capabilities?.allowLocalePathRewrite !== false;
  if (updateUrl && allowPathRewrite && typeof window !== "undefined" && typeof history !== "undefined") {
    try {
      const target = buildLocaleUrl(normalized, window.location);
      const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
      if (target !== current) {
        history.replaceState(history.state, "", target);
      }
    } catch {
      /* ignore history errors in sandboxed iframes */
    }
  }
  if (changed) {
    if (typeof window !== "undefined" && typeof CustomEvent !== "undefined") {
      try {
        window.dispatchEvent(new CustomEvent("gi:lang-change", { detail: currentLang }));
      } catch {
        /* ignore */
      }
    }
    for (const listener of listeners) {
      try { listener(currentLang); } catch { /* ignore */ }
    }
  }
  return currentLang;
}

/** Lookup canonical Chinese UI key with optional {var} interpolation. */
export function t(zhText, vars, lang = currentLang) {
  if (typeof zhText !== "string") return "";
  if (lang === "zh") return interpolate(zhText, vars);
  const map = lang === "ja" ? dictJa : dictEn;
  const hit = map.get(zhText);
  if (hit !== undefined) return interpolate(hit, vars);
  return interpolate(tx(zhText, lang), vars);
}

/** Translate arbitrary runtime / engine / server string cleanly. */
export function tx(text, lang = currentLang) {
  if (text == null) return "";
  if (typeof text !== "string") return String(text);
  if (lang === "zh" || !text) return text;
  const map = lang === "ja" ? dictJa : dictEn;
  const exact = map.get(text);
  if (exact !== undefined) return exact;
  const trimmed = text.trim();
  if (trimmed !== text) {
    const trimHit = map.get(trimmed);
    if (trimHit !== undefined) return text.replace(trimmed, trimHit);
  }
  // If string contains no CJK characters at all, leave as-is.
  if (!/[\u4e00-\u9fff]/.test(text)) return text;

  const patterns = lang === "ja" ? patternsJa : patternsEn;
  let out = text;
  let patternMatched = false;
  for (const [regex, replacement] of patterns) {
    if (regex.test(out)) {
      const next = out.replace(regex, typeof replacement === "function"
        ? (...args) => replacement(...args, { lang, tx: (s) => tx(s, lang), cardName: (n) => translateCardName(n, lang) })
        : replacement);
      if (next !== out) {
        out = next;
        patternMatched = true;
      }
    }
  }
  if (patternMatched && (lang === "ja" || !/[\u4e00-\u9fff]/.test(out))) {
    return out;
  }
  if (/[\u4e00-\u9fff]/.test(out)) {
    out = replaceEmbeddedCardNames(out, lang);
  }
  // Handle multi-line / clause-delimited strings where individual parts exist in dict
  if (!patternMatched && /[\u4e00-\u9fff]/.test(out)) {
    out = out.replace(/[^，。；：\n·|/+()（）「」【】、!?！？]+/g, (seg) => {
      const s = seg.trim();
      if (!s || !/[\u4e00-\u9fff]/.test(s)) return seg;
      const found = map.get(s);
      return found !== undefined ? seg.replace(s, found) : seg;
    });
  }
  return out;
}

export function localeSiteUrl(lang = currentLang) {
  return SITE_URLS[lang] || SITE_URLS.zh;
}
