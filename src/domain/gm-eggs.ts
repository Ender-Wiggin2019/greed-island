/* ============================================================================
 * GREED ISLAND v2 — Hidden GM Easter Egg Cards (-003..-000)
 *
 * Design rules:
 *  - 100% invisible to players by default (regular dex shows X / 166, ZERO blank GM slots).
 *  - Unlocking any GM card tears open the secret "GM 暗域" tab in Collection!
 *  - Each GM card carries a harmless, delightful fourth-wall toy.
 * ============================================================================ */

import type { BookAuraLink } from "./types.ts";

export interface GmEasterEggSpec {
  id: string;
  name: string;
  unlockHint: string;
  toyLabel: string;
  toyDescription: string;
}

export const GM_EASTER_EGG_SPECS: Readonly<Record<string, GmEasterEggSpec>> = Object.freeze({
  "-003": Object.freeze({
    id: "-003",
    name: "排除",
    unlockHint: "累计用「离开 / 左迁 / 挫折之弓」逐走 10 名对手，或满槽使用「断缘之剪」",
    toyLabel: "GM 逐客令",
    toyDescription: "将 1 位不喜欢的随机对手加入黑名单，今后永不再遇",
  }),
  "-002": Object.freeze({
    id: "-002",
    name: "虚无",
    unlockHint: "累计使用神隐之洞 / 黄金辞典 / 博士整形机改造卡牌满 5 次",
    toyLabel: "GM 清零橡皮",
    toyDescription: "随时免费无损重选任意卡牌的副词条装配",
  }),
  "-001": Object.freeze({
    id: "-001",
    name: "掌握",
    unlockHint: "在 Book! 触发 3 条以上从左往右光环连线，且拥有至少 1 张全幅异画",
    toyLabel: "GM 摄影定格",
    toyDescription: "解锁无水印全幅箔光鉴赏模式",
  }),
  "-000": Object.freeze({
    id: "-000",
    name: "秩序",
    unlockHint: "指定口袋收集满 80 种",
    toyLabel: "GM 奇迹开关",
    toyDescription: "随时手动立刻蓄满一次岛屿旅途事件进度条",
  }),
});

export function checkGmEasterEggUnlocks(
  bookState: {
    gmUnlocked?: string[];
    severed?: string[];
    stats?: Record<string, number>;
  },
  ctx: {
    slotOwnedCount?: number;
    altOwnedCount?: number;
    auraLinks?: BookAuraLink[];
    severCap?: number;
  } = {},
): string[] {
  if (!Array.isArray(bookState.gmUnlocked)) bookState.gmUnlocked = [];
  const unlocked = new Set(bookState.gmUnlocked);
  const newly: string[] = [];

  const grant = (id: string) => {
    if (!unlocked.has(id)) {
      unlocked.add(id);
      bookState.gmUnlocked!.push(id);
      newly.push(id);
    }
  };

  const stats = bookState.stats || {};
  const severedCount = Array.isArray(bookState.severed) ? bookState.severed.length : 0;

  if ((Number(stats.opponentsBanished) || 0) >= 10 || (severedCount >= Math.max(2, Number(ctx.severCap) || 2) && severedCount >= 4)) {
    grant("-003");
  }
  if ((Number(stats.cardReforges) || 0) >= 5) {
    grant("-002");
  }
  if ((ctx.auraLinks?.length || 0) >= 3 && (Number(ctx.altOwnedCount) || 0) >= 1) {
    grant("-001");
  }
  if ((Number(ctx.slotOwnedCount) || 0) >= 80) {
    grant("-000");
  }

  return newly;
}
