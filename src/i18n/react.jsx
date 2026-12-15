import { useCallback, useSyncExternalStore } from "react";
import {
  getLanguage,
  localeSiteUrl,
  setLanguage,
  subscribeLanguage,
  t as translateKey,
  translateCardName,
  translateCardNameById,
  tx as translateRuntime,
} from "./index.js";

export function useLanguage() {
  return useSyncExternalStore(subscribeLanguage, getLanguage, () => "zh");
}

export function useI18n() {
  const lang = useLanguage();
  const t = useCallback((zhText, vars) => translateKey(zhText, vars, lang), [lang]);
  const tx = useCallback((text) => translateRuntime(text, lang), [lang]);
  const cardName = useCallback((name) => translateCardName(name, lang), [lang]);
  const cardNameById = useCallback((id, fallback) => translateCardNameById(id, fallback, lang), [lang]);
  const setLang = useCallback((next, opts) => setLanguage(next, opts), []);
  return {
    lang,
    setLang,
    t,
    tx,
    cardName,
    cardNameById,
    localeUrl: localeSiteUrl(lang),
  };
}
