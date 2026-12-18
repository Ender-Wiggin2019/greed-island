/* ============================================================================
 * BILIBILI TOY CONFIGURABLE OFFERS & MONETIZATION CATALOG
 *
 * All rewards, video BV ids, charge tiers (in fen!), and repeatability live
 * here as pure declarative configuration — adjust anytime without touching UI
 * or rule-engine code.
 * ============================================================================ */

import type { OfferDefinition } from "@gi/runtime-contract";

export interface BilibiliOfferConfigOverrides {
  /** 宣传视频 BV 号（用于检测一键三连） */
  readonly promoVideoBvid?: string;
  /** 一键三连赠送的指定包数量（默认 3） */
  readonly tripleLikePackCount?: number;
  /** 一键三连赠送的卡包 ID（默认 pure_slot 指定包） */
  readonly tripleLikePackId?: string;
  /** 充电解锁档位（单位：分！6 元 = 600，18 元 = 1800） */
  readonly chargeMinPriceFen?: number;
  /** 充电赠送的全幅动画包 ID（默认 stereo_art 立体全幅包） */
  readonly chargePackId?: string;
  /** 充电赠送数量（默认 1） */
  readonly chargePackCount?: number;
  /** 充电福利领取频次："once"（一次性）或 "monthly"（按自然月） */
  readonly chargeRepeatable?: "once" | "monthly";
}

function readEnvString(key: string, fallback: string): string {
  const v = (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.[key];
  return typeof v === "string" && v.trim() ? v.trim() : fallback;
}

function readEnvInt(key: string, fallback: number): number {
  const raw = readEnvString(key, "");
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : fallback;
}

export const DEFAULT_PROMO_BVID = readEnvString("VITE_BILI_PROMO_BVID", "BV1xx411c7mD");
export const DEFAULT_CHARGE_MIN_PRICE_FEN = readEnvInt("VITE_BILI_CHARGE_MIN_PRICE_FEN", 600);

export function createBilibiliOffers(overrides: BilibiliOfferConfigOverrides = {}): readonly OfferDefinition[] {
  const promoBvid = overrides.promoVideoBvid ?? DEFAULT_PROMO_BVID;
  const triplePackId = overrides.tripleLikePackId ?? "pure_slot";
  const tripleCount = overrides.tripleLikePackCount ?? 3;
  const chargeMinPriceFen = overrides.chargeMinPriceFen ?? DEFAULT_CHARGE_MIN_PRICE_FEN;
  const chargePackId = overrides.chargePackId ?? "stereo_art";
  const chargeCount = overrides.chargePackCount ?? 1;
  const chargeRepeatable = overrides.chargeRepeatable ?? "once";
  const chargeYuanLabel = (chargeMinPriceFen / 100).toFixed(chargeMinPriceFen % 100 === 0 ? 0 : 2);

  return Object.freeze([
    {
      id: "bili_triple_like_pack",
      namespace: "bilibili",
      category: "interaction",
      badge: "免费福利",
      title: "一键三连见面礼",
      subtitle: "给贪婪之岛宣传视频点赞、投币并收藏，即可免费领取指定口袋包。",
      condition: {
        kind: "bili_video_action",
        bvid: promoBvid,
        require: ["liked", "coined", "favorited"],
      },
      rewards: [
        {
          type: "platform_voucher",
          packId: triplePackId,
          count: tripleCount,
          label: `指定包 × ${tripleCount}`,
        },
      ],
      repeatable: "once",
      ctaLabel: "前往视频一键三连",
      claimLabel: "领取三连赠包",
      ctaAction: {
        type: "navigate",
        target: { type: "video", id: promoBvid, extra: { from: "toy_triple_perk" } },
      },
      enabled: true,
    },
    {
      id: "bili_charge_stereo_pack",
      namespace: "bilibili",
      category: "charge",
      badge: `${chargeYuanLabel}元充电档`,
      title: "充电支援 · 全幅动画礼",
      subtitle: `为 UP 主开启 ${chargeYuanLabel} 元及以上包月充电，解锁立体全幅动画包赠券，无需肝前期门槛即可立刻手撕拆封。`,
      condition: {
        kind: "bili_charge",
        minPriceFen: chargeMinPriceFen,
      },
      rewards: [
        {
          type: "platform_voucher",
          packId: chargePackId,
          count: chargeCount,
          label: `立体全幅动画包 × ${chargeCount}`,
        },
      ],
      repeatable: chargeRepeatable,
      ctaLabel: `开启 ${chargeYuanLabel} 元包月充电`,
      claimLabel: "领取全幅动画包",
      ctaAction: {
        type: "bili_charge_panel",
        minPriceFen: chargeMinPriceFen,
      },
      enabled: true,
    },
  ]);
}
