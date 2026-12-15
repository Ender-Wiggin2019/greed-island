import type { AppLang } from "./index.js";

export declare function useLanguage(): AppLang;
export declare function useI18n(): {
  lang: AppLang;
  setLang: (next: AppLang, opts?: { syncCard?: boolean; updateUrl?: boolean; persist?: boolean }) => AppLang;
  t: (zhText: string, vars?: Record<string, string | number | null | undefined>) => string;
  tx: (text: unknown) => string;
  cardName: (name: string) => string;
  cardNameById: (id: string | number, fallback?: string) => string;
  localeUrl: string;
};
