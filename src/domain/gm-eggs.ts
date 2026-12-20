/* ============================================================================
 * GREED ISLAND v2 — Hidden GM Cards (-003..-000)
 *
 * Design rules:
 *  - 100% invisible to players by default (regular dex shows X / 166, ZERO blank GM slots).
 *  - GM cards are NEVER earned through everyday gameplay — they can ONLY be
 *    stolen from the hidden Lighthouse Boss (Razor) after collecting all 166
 *    regular cards (4 victories guarantee all 4 unique GM cards).
 *  - Unlocking any GM card tears open the secret "GM 暗域" tab in Collection!
 * ============================================================================ */

import type { BookAuraLink } from "./types.ts";

export interface GmEasterEggSpec {
  id: string;
  name: string;
  unlockHint: string;
  toyLabel: string;
  toyDescription: string;
}

const HEIST_HINT = "集齐 166 张常规卡后，在灯塔向磊扎窃取";

export const GM_EASTER_EGG_SPECS: Readonly<Record<string, GmEasterEggSpec>> = Object.freeze({
  "-003": Object.freeze({
    id: "-003",
    name: "排除",
    unlockHint: HEIST_HINT,
    toyLabel: "GM 逐客令",
    toyDescription: "将 1 位不喜欢的随机对手加入黑名单，今后永不再遇",
  }),
  "-002": Object.freeze({
    id: "-002",
    name: "虚无",
    unlockHint: HEIST_HINT,
    toyLabel: "GM 清零橡皮",
    toyDescription: "随时免费无损重选任意卡牌的副词条装配",
  }),
  "-001": Object.freeze({
    id: "-001",
    name: "掌握",
    unlockHint: HEIST_HINT,
    toyLabel: "GM 摄影定格",
    toyDescription: "解锁无水印全幅箔光鉴赏模式",
  }),
  "-000": Object.freeze({
    id: "-000",
    name: "秩序",
    unlockHint: HEIST_HINT,
    toyLabel: "GM 奇迹开关",
    toyDescription: "随时手动立刻蓄满一次岛屿旅途事件进度条",
  }),
});

/**
 * Everyday gameplay never grants GM cards anymore; GM cards are strictly
 * obtained by stealing them from Razor after collecting all 166 regular cards.
 * Preserve any previously unlocked GM cards on legacy saves.
 */
export function checkGmEasterEggUnlocks(
  bookState: {
    gmUnlocked?: string[];
    severed?: string[];
    stats?: Record<string, number>;
  },
  _ctx: {
    slotOwnedCount?: number;
    altOwnedCount?: number;
    auraLinks?: BookAuraLink[];
    severCap?: number;
  } = {},
): string[] {
  if (!Array.isArray(bookState.gmUnlocked)) bookState.gmUnlocked = [];
  return [];
}
