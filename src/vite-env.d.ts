/// <reference types="vite/client" />

declare const __GI_APP_VERSION__: string;
declare const __GI_TOY_BUILD__: boolean;

declare module "*.css";
declare module "../utils/coin-fx.js" {
  export function celebrateCoins(opts?: {
    amount?: number;
    from?: Element | DOMRect | { x: number; y: number } | null;
    key?: string | null;
    requireHold?: boolean;
    balance?: number;
    addToBalance?: boolean;
    onArrive?: ((delta: number, credited: number, isFinal: boolean) => void) | null;
  }): Promise<{ amount: number; reason: string }>;
  export function holdCoins(
    amount: number,
    opts?: { key?: string | null; timeoutMs?: number; balance?: number; addToBalance?: boolean },
  ): number | null;
  export function releaseCoins(keyOrId?: string | number): void;
}
