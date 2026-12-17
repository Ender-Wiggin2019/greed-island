/* V1-safe reactive locale helper for shared/ui/* components.
 * Contains ZERO Book!-edition identifiers so first-edition isolation passes.
 */
import { useSyncExternalStore } from "react";
import { normalizeLang, resolveInitialLanguage } from "./locale.js";

function readDocOrInitialLang() {
  if (typeof document !== "undefined") {
    // Keep the frozen first edition strictly in Chinese.
    if (document.documentElement?.dataset?.edition === "v1") return "zh";
    const attr = normalizeLang(document.documentElement?.dataset?.lang || document.documentElement?.lang);
    if (attr) return attr;
  }
  return resolveInitialLanguage();
}

function subscribeSharedLang(callback) {
  if (typeof window === "undefined") return () => {};
  const handler = () => callback();
  window.addEventListener("gi:lang-change", handler);
  window.addEventListener("storage", handler);
  return () => {
    window.removeEventListener("gi:lang-change", handler);
    window.removeEventListener("storage", handler);
  };
}

export function useSharedLang(explicitLang) {
  const detected = useSyncExternalStore(subscribeSharedLang, readDocOrInitialLang, () => "zh");
  return normalizeLang(explicitLang) || detected || "zh";
}

export function pickLang(lang, map) {
  return map[lang] ?? map.zh;
}
