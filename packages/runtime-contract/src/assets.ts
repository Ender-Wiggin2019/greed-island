/* ============================================================================
 * GREED ISLAND · UNIFIED ASSET RESOLVER
 *
 * Decouples all art/audio URL resolution from the deployment mount path:
 *   - Standalone Web release:  /h/<hash>/<file>
 *   - Bilibili Toy static zip: ./h/<hash>/<file>  (relative to /toy/<slug>/)
 *   - Thin CDN hybrid mode:    https://cdn.example.com/h/<hash>/<file>
 *   - Local dev server:        /art/... (passthrough)
 * ============================================================================ */

export interface AssetResolver {
  resolve(inputPath: string): string;
  readonly preferCompactStereo: boolean;
  readonly hasSourceMaster: boolean;
  readonly mode: "root-hashed" | "relative-hashed" | "cdn-hybrid" | "plain-relative" | "passthrough";
}

export interface CreateAssetResolverOptions {
  mode?: AssetResolver["mode"];
  hashTable?: Record<string, string> | null;
  /** Prefix for hashed assets: "/h" for root web, "./h" for Bilibili Toy, "https://cdn.../h" for CDN */
  hashedPrefix?: string;
  /** Optional CDN origin only applied to prefixes matching `cdnPrefixes` (e.g. ["art/island-display/", "art/parallax/"]) */
  cdnBaseUrl?: string;
  cdnPrefixes?: readonly string[];
  preferCompactStereo?: boolean;
  hasSourceMaster?: boolean;
}

function normalizeRel(inputPath: string): string {
  let rel = inputPath.replace(/^\.?\//, "");
  if (rel.includes("%")) {
    try {
      rel = decodeURIComponent(rel);
    } catch {
      /* keep raw */
    }
  }
  return rel;
}

function encodeBaseName(rel: string): string {
  const file = rel.slice(rel.lastIndexOf("/") + 1);
  return encodeURIComponent(file);
}

/**
 * Resolve `./...` relative paths against `document.baseURI` when running in a
 * browser so URLs stored in CSS custom properties (e.g. `--foil-mask`,
 * `--title-mask`) never resolve relative to `assets/*.css` and 404.
 * In Node/SSR tests (`document` undefined), returns the relative string unchanged.
 */
function resolveBrowserRelative(relativeUrl: string): string {
  if (
    relativeUrl.startsWith("./") &&
    typeof document !== "undefined" &&
    typeof document.baseURI === "string" &&
    document.baseURI
  ) {
    try {
      return new URL(relativeUrl, document.baseURI).href;
    } catch {
      return relativeUrl;
    }
  }
  return relativeUrl;
}

export function createAssetResolver(options: CreateAssetResolverOptions = {}): AssetResolver {
  const mode = options.mode ?? "passthrough";
  const hashTable = options.hashTable ?? null;
  const hashedPrefix = (options.hashedPrefix ?? (mode === "relative-hashed" ? "./h" : "/h")).replace(/\/+$/, "");
  const cdnBase = options.cdnBaseUrl ? options.cdnBaseUrl.replace(/\/+$/, "") : "";
  const cdnPrefixes = options.cdnPrefixes ?? [];
  const preferCompactStereo = Boolean(options.preferCompactStereo);
  const hasSourceMaster = options.hasSourceMaster ?? true;

  return {
    mode,
    preferCompactStereo,
    hasSourceMaster,
    resolve(inputPath: string): string {
      if (typeof inputPath !== "string" || !inputPath) return inputPath;
      // Already external URL or data URL or blob URL -> untouched
      if (/^(?:https?:|data:|blob:|\/\/)/i.test(inputPath)) return inputPath;

      let rel = normalizeRel(inputPath);

      // When source masters (art/island/) are stripped in compact bundles, transparently
      // route fallback requests to art/island-display/ so zero 404s occur.
      if (!hasSourceMaster && rel.startsWith("art/island/")) {
        rel = `art/island-display/${rel.slice("art/island/".length)}`;
      }

      // In compact stereo bundles (e.g. Bilibili Toy Plan B), always serve compact planes.
      if (
        preferCompactStereo &&
        rel.startsWith("art/parallax/") &&
        !rel.startsWith("art/parallax/compact/") &&
        !rel.startsWith("art/parallax/previews/")
      ) {
        rel = `art/parallax/compact/${rel.slice("art/parallax/".length)}`;
      }

      // Hybrid CDN mode: heavy card/parallax directories load from approved CDN host,
      // while UI shell assets stay relative inside the zip.
      if (mode === "cdn-hybrid" && cdnBase && cdnPrefixes.some((p) => rel.startsWith(p))) {
        const hash = hashTable?.[rel];
        if (hash) return `${cdnBase}/h/${hash}/${encodeBaseName(rel)}`;
        return `${cdnBase}/${rel}`;
      }

      if ((mode === "root-hashed" || mode === "relative-hashed" || mode === "cdn-hybrid") && hashTable) {
        const hash = hashTable[rel];
        if (hash) return resolveBrowserRelative(`${hashedPrefix}/${hash}/${encodeBaseName(rel)}`);
      }

      if (mode === "relative-hashed" || mode === "plain-relative" || mode === "cdn-hybrid") {
        return resolveBrowserRelative(`./${rel}`);
      }

      return inputPath;
    },
  };
}

let activeResolver: AssetResolver = createAssetResolver({ mode: "passthrough" });

export function setActiveAssetResolver(resolver: AssetResolver): void {
  activeResolver = resolver;
}

export function getActiveAssetResolver(): AssetResolver {
  return activeResolver;
}

export function resolveRuntimeAsset(path: string): string {
  return activeResolver.resolve(path);
}
