/* ============================================================================
 * BILIBILI TOY CONFIGURABLE OFFERS & MONETIZATION CATALOG
 *
 * Maps benefits.config.json to the common game contract. Environment variables
 * can override the video and charge threshold for a specific build.
 * ============================================================================ */

import type { OfferDefinition } from "@gi/runtime-contract";
import benefits from "../benefits.config.json" with { type: "json" };

export interface BilibiliOfferConfigOverrides {
  readonly followEnabled?: boolean;
  readonly tripleEnabled?: boolean;
  readonly chargeEnabled?: boolean;
  /** 空字符串仅展示预告，填入新视频的 BV 号后启用三连检测和跳转。 */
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

const { follow, triple, charge } = benefits;
export const DEFAULT_PROMO_BVID = readEnvString("VITE_BILI_PROMO_BVID", triple.bvid).trim();
export const DEFAULT_CHARGE_MIN_PRICE_FEN = Number(readEnvString("VITE_BILI_CHARGE_MIN_PRICE_FEN", String(charge.minPriceFen)));

export function createBilibiliOffers(overrides: BilibiliOfferConfigOverrides = {}): readonly OfferDefinition[] {
  const promoBvid = (overrides.promoVideoBvid ?? DEFAULT_PROMO_BVID).trim();
  const triplePackId = overrides.tripleLikePackId ?? triple.packId;
  const tripleCount = overrides.tripleLikePackCount ?? triple.count;
  const chargeMinPriceFen = overrides.chargeMinPriceFen ?? DEFAULT_CHARGE_MIN_PRICE_FEN;
  const chargePackId = overrides.chargePackId ?? charge.packId;
  const chargeCount = overrides.chargePackCount ?? charge.count;
  const chargeRepeatable = overrides.chargeRepeatable ?? (charge.repeatable === "monthly" ? "monthly" : "once");
  const chargeYuanLabel = (chargeMinPriceFen / 100).toFixed(chargeMinPriceFen % 100 === 0 ? 0 : 2);

  const offers: OfferDefinition[] = [
    {
      id: "bili_follow_pack",
      namespace: "bilibili",
      category: "interaction",
      title: follow.title,
      subtitle: follow.subtitle,
      bannerArt: follow.art,
      condition: { kind: "bili_follow" },
      rewards: [
        {
          type: "platform_voucher",
          packId: follow.packId,
          count: follow.count,
          label: `${follow.packName} × ${follow.count}`,
        },
      ],
      repeatable: "once",
      ctaLabel: follow.actionLabel,
      claimLabel: "领取关注赠包",
      ctaAction: {
        type: "navigate",
        target: { type: "space", id: follow.authorMid },
      },
      // The SDK always reports the relation with this Toy's own author, so the
      // configured page must be that author's. Without it there is nowhere to go.
      enabled: (overrides.followEnabled ?? follow.enabled) && Boolean(follow.authorMid),
    },
    {
      id: "bili_triple_like_pack",
      namespace: "bilibili",
      category: "interaction",
      title: triple.title,
      subtitle: triple.subtitle,
      bannerArt: triple.art,
      condition: promoBvid ? {
        kind: "bili_video_action",
        bvid: promoBvid,
        require: ["liked", "coined", "favorited"],
      } : { kind: "pending", detail: triple.pendingStatus },
      rewards: [
        {
          type: "platform_voucher",
          packId: triplePackId,
          count: tripleCount,
          label: `${triple.packName} × ${tripleCount}`,
        },
      ],
      repeatable: "once",
      ctaLabel: promoBvid ? triple.actionLabel : triple.pendingLabel,
      claimLabel: "领取三连赠包",
      ctaAction: promoBvid ? {
        type: "navigate",
        target: { type: "video", id: promoBvid },
      } : { type: "none" },
      enabled: overrides.tripleEnabled ?? triple.enabled,
    },
    {
      id: "bili_charge_stereo_pack",
      namespace: "bilibili",
      category: "charge",
      title: charge.title,
      subtitle: charge.subtitle.replace("{yuan}", chargeYuanLabel),
      bannerArt: charge.art,
      condition: {
        kind: "bili_charge",
        minPriceFen: chargeMinPriceFen,
      },
      rewards: [
        {
          type: "platform_voucher",
          packId: chargePackId,
          count: chargeCount,
          label: `${charge.packName} × ${chargeCount}`,
        },
      ],
      repeatable: chargeRepeatable,
      ctaLabel: charge.actionLabel,
      claimLabel: "领取全幅动画包",
      ctaAction: {
        type: "bili_charge_panel",
        minPriceFen: chargeMinPriceFen,
        authorMid: charge.authorMid,
      },
      enabled: (overrides.chargeEnabled ?? charge.enabled) && Boolean(chargeMinPriceFen),
    },
  ];
  return Object.freeze(offers.filter((offer) => offer.enabled));
}
