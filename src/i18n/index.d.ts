export type AppLang = "zh" | "ja" | "en";
export declare const fixedLanguage: "zh" | null;
export declare const SUPPORTED_LANGS: readonly AppLang[];
export declare const HTML_LANG: Record<AppLang, string>;
export declare const LANG_META: ReadonlyArray<{ id: AppLang; label: string; nativeLabel: string; shortLabel: string }>;
export declare const SITE_URLS: { root: string; zh: string; ja: string; en: string };
export declare function getLanguage(): AppLang;
export declare function subscribeLanguage(listener: (lang: AppLang) => void): () => void;
export declare function setLanguage(next: string, options?: { syncCard?: boolean; updateUrl?: boolean; persist?: boolean }): AppLang;
export declare function t(zhText: string, vars?: Record<string, string | number | null | undefined>, lang?: AppLang): string;
export declare function tx(text: unknown, lang?: AppLang): string;
export declare function translateCardName(name: string, lang?: AppLang): string;
export declare function translateCardNameById(cardId: string | number, fallback?: string, lang?: AppLang): string;
export declare function replaceEmbeddedCardNames(text: string, lang?: AppLang): string;
export declare function registerDict(entries: Record<string, { ja: string; en: string }>): void;
export declare function registerPatterns(
  jaList?: Array<[RegExp, string | ((...args: any[]) => string)]>,
  enList?: Array<[RegExp, string | ((...args: any[]) => string)]>,
): void;
export declare function localeSiteUrl(lang?: AppLang): string;
