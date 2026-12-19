/* ============================================================================
 * BILIBILI TOY CONFIGURABLE ENTITLEMENTS & CHARGE ENGINE
 *
 * Evaluates declarative OfferDefinitions against Bilibili Toy SDK signals:
 *   - One-Click Triple (一键三连: liked + coinCount > 0 + favorited) -> getVideoUserActions
 *   - Monthly Charge Tier (充电档位: minPrice in fen) -> getChargeUnlock + openChargePanel + onChargeUnlockChange
 *   - Author Follow / Fan Medal -> getAuthorRelation
 *   - Tribee Membership -> getTribeeMembership
 *   - Account Level -> getUserProfile().level
 *
 * Strict SDK compliance:
 *   - Deduplicates and batches queries (1 getVideoUserActions for all bvids, 1 getChargeUnlock per distinct minPriceFen)
 *   - Enforces integer fen units (minPriceFen >= 100) so yuan is never passed by mistake
 *   - Never polls; relies on onChargeUnlockChange + visibility resume for pending checkout
 *   - Non-'ok' statuses (unavailable / unauthorized / denied) NEVER unlock paid perks
 * ============================================================================ */

import {
  createStandardPlatformExtensionInterpreter,
  type EntitlementService,
  type EntitlementStatus,
  type MemoryExtensionsMap,
  type OfferDefinition,
  type OfferLiveState,
  type OfferUnlockCondition,
  type PlatformNavTarget,
} from "@gi/runtime-contract";
import {
  isToyRateLimitError,
  isToyUnauthenticatedError,
  type ToyAuthorRelationResp,
  type ToyChargeUnlockResp,
  type ToySdk,
  type ToyTribeeMembershipResp,
  type ToyVideoUserActionsItem,
} from "./sdk-types.ts";

export interface BilibiliEntitlementsOptions {
  readonly sdk: ToySdk | null;
  readonly offers: readonly OfferDefinition[];
  readonly namespace?: string;
  readonly isSupported: (ability: string) => boolean;
  readonly navigate?: (target: PlatformNavTarget) => Promise<void>;
  readonly getCachedUserLevel?: () => number | undefined;
  readonly now?: () => number;
}

type EvalResult = { status: "eligible" | "locked" | "unauthenticated" | "unavailable"; detail?: string };

function collectConditions(cond: OfferUnlockCondition, out: OfferUnlockCondition[] = []): OfferUnlockCondition[] {
  if (cond.kind === "any" || cond.kind === "all") {
    for (const c of cond.conditions) collectConditions(c, out);
  } else {
    out.push(cond);
  }
  return out;
}

function assertValidMinPriceFen(minPriceFen: number): number {
  if (!Number.isInteger(minPriceFen) || minPriceFen < 100 || minPriceFen > 1_000_000) {
    throw new RangeError(
      `Invalid minPriceFen (${minPriceFen}): Bilibili charge minPrice MUST be an integer in fen (e.g. 600 for 6 yuan, 1800 for 18 yuan).`,
    );
  }
  return minPriceFen;
}

export function createBilibiliEntitlementService(options: BilibiliEntitlementsOptions): EntitlementService & { dispose(): void } {
  const sdk = options.sdk;
  const namespace = options.namespace ?? "bilibili";
  const activeOffers = options.offers.filter((o) => o.enabled !== false);
  const interpreter = createStandardPlatformExtensionInterpreter(namespace);
  const now = options.now ?? (() => Date.now());
  const listeners = new Set<() => void>();

  // Signal caches (reused across UI renders to avoid 307044 rate limits)
  let authorRelation: ToyAuthorRelationResp | null = null;
  const videoActions = new Map<string, ToyVideoUserActionsItem>();
  const tribeeStatuses = new Map<number, ToyTribeeMembershipResp>();
  const chargeResults = new Map<number, ToyChargeUnlockResp>();
  let lastChargeBaselinePrice: number | null = null;
  let pendingCheckoutPrice: number | null = null;
  let pendingVideo: OfferDefinition | null = null;
  let lastRefreshAt = 0;
  let videoActionAuthError: "unauthenticated" | "unavailable" | null = null;

  // Claim & voucher state synced from profile.extensions[namespace]
  let claimedOffers: Record<string, { claimedAt: number }> = {};
  let vouchers: Record<string, number> = {};
  let checking = false;
  let states: OfferLiveState[] = [];

  function periodKeyNow(): string {
    return new Date(now()).toISOString().slice(0, 7);
  }

  function claimKeyFor(offer: OfferDefinition): string {
    return offer.repeatable === "monthly" ? `${offer.id}@${periodKeyNow()}` : offer.id;
  }

  function evaluateLeaf(cond: OfferUnlockCondition): EvalResult {
    if (cond.kind === "free") return { status: "eligible" };

    if (cond.kind === "bili_follow") {
      if (!authorRelation) return { status: "unavailable", detail: "待检测关注状态" };
      if (authorRelation.status === "ok") {
        return authorRelation.data?.isFollowing
          ? { status: "eligible", detail: "已关注 UP 主" }
          : { status: "locked", detail: "尚未关注 UP 主" };
      }
      return authorRelation.status === "unauthorized"
        ? { status: "unauthenticated", detail: "登录后检测关注状态" }
        : { status: "unavailable", detail: "暂无法读取关注状态，请稍后重试" };
    }

    if (cond.kind === "bili_fan_medal") {
      if (!authorRelation) return { status: "unavailable" };
      if (authorRelation.status === "ok") {
        const has = Boolean(authorRelation.data?.hasFanMedal);
        const lv = Number(authorRelation.data?.fanMedalLevel || 0);
        const minLv = cond.minLevel ?? 1;
        return has && lv >= minLv
          ? { status: "eligible", detail: "已拥有粉丝勋章" }
          : { status: "locked", detail: "需佩戴粉丝勋章" };
      }
      return { status: "unavailable" };
    }

    if (cond.kind === "bili_video_action") {
      if (videoActionAuthError === "unauthenticated") {
        return { status: "unauthenticated", detail: "请先登录 B站账号后检测一键三连" };
      }
      if (videoActionAuthError === "unavailable") {
        return { status: "unavailable", detail: "互动数据暂不可用，请稍后再试" };
      }
      const item = videoActions.get(cond.bvid);
      if (!item || item.status !== "ok") {
        return { status: "unavailable", detail: "尚未同步该视频的互动状态" };
      }
      const required = cond.require ?? ["liked", "coined", "favorited"];
      const missing: string[] = [];
      for (const req of required) {
        if (req === "liked" && !item.liked) missing.push("点赞");
        if (req === "coined" && !(Number(item.coinCount) > 0)) missing.push("投币");
        if (req === "favorited" && !item.favorited) missing.push("收藏");
      }
      if (missing.length === 0) {
        return { status: "eligible", detail: "已完成一键三连" };
      }
      return { status: "locked", detail: `还差：${missing.join("、")}` };
    }

    if (cond.kind === "bili_tribee_member") {
      const res = tribeeStatuses.get(cond.tribeeId);
      if (!res) return { status: "unavailable", detail: "暂未查询小站站友状态" };
      if (res.status === "member") return { status: "eligible", detail: "已加入小站" };
      if (res.status === "not_member") return { status: "locked", detail: "加入小站即可解锁" };
      if (res.status === "anonymous") return { status: "unauthenticated", detail: "请先登录 B站账号" };
      return { status: "unavailable", detail: "小站暂不可用" };
    }

    if (cond.kind === "bili_charge") {
      const price = assertValidMinPriceFen(cond.minPriceFen);
      // Monotonic check: if ANY higher or equal tier is already confirmed unlocked, lower tiers are unlocked too!
      for (const [checkedPrice, res] of chargeResults.entries()) {
        if (checkedPrice >= price && res.status === "ok" && res.data?.unlocked === true) {
          return { status: "eligible", detail: "已达成充电档位" };
        }
      }
      const direct = chargeResults.get(price);
      if (!direct) {
        return { status: "unavailable", detail: "充电状态暂未获取（预览态不可用）" };
      }
      if (direct.status === "ok") {
        return direct.data?.unlocked
          ? { status: "eligible", detail: "已达成充电档位" }
          : { status: "locked", detail: `需达到 ${(price / 100).toFixed(price % 100 === 0 ? 0 : 2)} 元包月充电档位` };
      }
      if (direct.status === "unauthorized") {
        return { status: "unauthenticated", detail: "请先登录 B站账号" };
      }
      // unavailable / denied / anything else MUST NEVER unlock paid perks
      return { status: "unavailable", detail: "暂无法确认充电状态，请稍后再试" };
    }

    if (cond.kind === "bili_user_level") {
      const lv = options.getCachedUserLevel?.();
      if (lv === undefined) return { status: "unavailable", detail: "未能获取账号等级" };
      return lv >= cond.minLevel
        ? { status: "eligible" }
        : { status: "locked", detail: `需要 B站 LV${cond.minLevel} 及以上` };
    }

    return { status: "unavailable" };
  }

  function evaluateCondition(cond: OfferUnlockCondition): EvalResult {
    if (cond.kind === "any") {
      const results = cond.conditions.map(evaluateCondition);
      const hit = results.find((r) => r.status === "eligible");
      if (hit) return hit;
      const locked = results.find((r) => r.status === "locked");
      if (locked) return locked;
      const unauth = results.find((r) => r.status === "unauthenticated");
      if (unauth) return unauth;
      return results[0] ?? { status: "unavailable" };
    }
    if (cond.kind === "all") {
      const results = cond.conditions.map(evaluateCondition);
      const unauth = results.find((r) => r.status === "unauthenticated");
      if (unauth) return unauth;
      const unavail = results.find((r) => r.status === "unavailable");
      if (unavail) return unavail;
      const locked = results.find((r) => r.status === "locked");
      if (locked) return locked;
      return { status: "eligible" };
    }
    return evaluateLeaf(cond);
  }

  function rebuild(): void {
    states = activeOffers.map((offer) => {
      const claim = offer.repeatable === "unlimited" ? null : (claimedOffers[claimKeyFor(offer)] ?? null);
      const remainingVouchers: Record<string, number> = {};
      for (const r of offer.rewards) {
        if (r.type === "platform_voucher") {
          const left = vouchers[r.packId] || 0;
          if (left > 0) remainingVouchers[r.packId] = left;
        }
      }

      let status: EntitlementStatus;
      let detail: string | undefined;
      if (claim) {
        status = "claimed";
        detail = "已领取";
      } else if (offer.condition.kind === "pending") {
        // A preview has no SDK target. Refreshing other offers must not change it.
        status = "idle";
        detail = offer.condition.detail;
      } else if (checking) {
        status = "checking";
        detail = "正在校验资格…";
      } else {
        const res = evaluateCondition(offer.condition);
        status = res.status;
        detail = res.detail;
      }

      const canTriggerCta = !claim && status !== "eligible" && offer.ctaAction.type !== "none";
      const canClaim = !claim && status === "eligible";

      return {
        offer,
        status,
        detail,
        claimedAt: claim?.claimedAt ?? null,
        canTriggerCta,
        canClaim,
        ...(Object.keys(remainingVouchers).length > 0 ? { remainingVouchers } : {}),
      };
    });
  }

  function emit(): void {
    rebuild();
    for (const fn of listeners) {
      try {
        fn();
      } catch {
        /* ignore */
      }
    }
  }

  async function querySignals(targetOffers: readonly OfferDefinition[]): Promise<void> {
    if (!sdk) {
      emit();
      return;
    }
    const leaves = targetOffers.flatMap((o) => collectConditions(o.condition));
    let needAuthor = false;
    const bvids = new Set<string>();
    const tribeeIds = new Set<number>();
    const chargePrices = new Set<number>();

    for (const leaf of leaves) {
      if (leaf.kind === "bili_follow" || leaf.kind === "bili_fan_medal") needAuthor = true;
      else if (leaf.kind === "bili_video_action" && leaf.bvid) bvids.add(leaf.bvid);
      else if (leaf.kind === "bili_tribee_member" && Number.isInteger(leaf.tribeeId) && leaf.tribeeId > 0) {
        tribeeIds.add(leaf.tribeeId);
      } else if (leaf.kind === "bili_charge") {
        chargePrices.add(assertValidMinPriceFen(leaf.minPriceFen));
      }
    }

    checking = true;
    emit();

    const tasks: Array<Promise<void>> = [];

    if (needAuthor && options.isSupported("getAuthorRelation")) {
      tasks.push(
        sdk.getAuthorRelation()
          .then((res) => {
            authorRelation = res;
          })
          .catch((err) => {
            authorRelation = { status: isToyUnauthenticatedError(err) ? "unauthorized" : "unavailable" };
          }),
      );
    }

    if (bvids.size > 0 && options.isSupported("getVideoUserActions")) {
      videoActionAuthError = null;
      for (const bvid of bvids) videoActions.delete(bvid);
      tasks.push(
        sdk.getVideoUserActions({ videos: [...bvids].map((bvid) => ({ bvid })) })
          .then((res) => {
            for (const item of res?.items ?? []) {
              const key = item.bvid || item.ref?.bvid;
              if (key) videoActions.set(key, item);
            }
          })
          .catch((err) => {
            videoActionAuthError = isToyUnauthenticatedError(err) ? "unauthenticated" : "unavailable";
          }),
      );
    }

    if (tribeeIds.size > 0 && options.isSupported("getTribeeMembership")) {
      for (const tribeeId of tribeeIds) {
        tasks.push(
          sdk.getTribeeMembership({ tribeeId })
            .then((res) => {
              tribeeStatuses.set(tribeeId, res);
            })
            .catch(() => {
              /* Do NOT treat reject/http_error as not_member per SDK spec */
            }),
        );
      }
    }

    if (chargePrices.size > 0 && options.isSupported("getChargeUnlock")) {
      // Query sorted ascending so baseline ends on highest or target tier cleanly
      const sorted = [...chargePrices].sort((a, b) => a - b);
      for (const minPrice of sorted) {
        tasks.push(
          sdk.getChargeUnlock({ minPrice })
            .then((res) => {
              chargeResults.set(minPrice, res);
              lastChargeBaselinePrice = minPrice;
            })
            .catch((err) => {
              if (isToyRateLimitError(err)) {
                chargeResults.set(minPrice, { status: "unavailable" });
              } else {
                chargeResults.set(minPrice, {
                  status: isToyUnauthenticatedError(err) ? "unauthorized" : "unavailable",
                });
              }
            }),
        );
      }
    }

    await Promise.all(tasks);
    checking = false;
    emit();
  }

  // Subscribe once to SDK's built-in onChargeUnlockChange (fires on visibility resume after checkout)
  let offChargeChange: (() => void) | null = null;
  if (sdk && typeof sdk.onChargeUnlockChange === "function" && options.isSupported("getChargeUnlock")) {
    offChargeChange = sdk.onChargeUnlockChange((result) => {
      const targetPrice = pendingCheckoutPrice ?? lastChargeBaselinePrice;
      if (targetPrice != null && result?.status === "ok") {
        chargeResults.set(targetPrice, result);
        pendingCheckoutPrice = null;
        emit();
      }
    });
  }

  // Returning from a video or charge panel refreshes only the clicked offer.
  // A native charge callback clears the pending price before this fallback.
  let onVisResume: (() => void) | null = null;
  if (typeof document !== "undefined" && sdk) {
    onVisResume = () => {
      if (document.visibilityState !== "visible") return;
      if (pendingVideo) {
        const offer = pendingVideo;
        pendingVideo = null;
        void querySignals([offer]);
      }
      const pending = pendingCheckoutPrice;
      if (pending == null) return;
      if (!options.isSupported("getChargeUnlock")) return;
      pendingCheckoutPrice = null;
      sdk.getChargeUnlock({ minPrice: pending })
        .then((res) => {
          if (res?.status === "ok") {
            chargeResults.set(pending, res);
            lastChargeBaselinePrice = pending;
            emit();
          }
        })
        .catch(() => {
          /* ignore transient error */
        });
    };
    document.addEventListener("visibilitychange", onVisResume);
    window.addEventListener("focus", onVisResume);
  }

  rebuild();

  return {
    offers: activeOffers,
    async prefetch(offerIds) {
      const list = offerIds?.length
        ? activeOffers.filter((o) => offerIds.includes(o.id))
        : activeOffers;
      await querySignals(list);
    },
    syncFromExtensions(extensions: MemoryExtensionsMap | null | undefined) {
      const raw = extensions?.[namespace] ?? null;
      const decoded = interpreter.decode(raw);
      claimedOffers = decoded.claimedOffers;
      vouchers = decoded.vouchers;
      emit();
    },
    getAllStates() {
      return states;
    },
    getState(offerId) {
      return states.find((s) => s.offer.id === offerId) ?? null;
    },
    isUnlocked(offerId) {
      const st = states.find((s) => s.offer.id === offerId);
      return Boolean(st && (st.status === "eligible" || st.status === "claimed"));
    },
    // Synchronous gesture path: invokes openChargePanel / navigate immediately without prior awaits!
    triggerAction(offerId) {
      const offer = activeOffers.find((o) => o.id === offerId);
      if (!offer) return Promise.resolve({ launched: false, error: "未找到对应活动" });
      const action = offer.ctaAction;
      if (action.type === "bili_charge_panel") {
        if (!sdk || !options.isSupported("openChargePanel")) {
          if (action.authorMid && options.navigate && options.isSupported("navigate")) {
            pendingCheckoutPrice = action.minPriceFen;
            return options.navigate({ type: "space", id: action.authorMid })
              .then(() => ({ launched: true }))
              .catch(() => {
                pendingCheckoutPrice = null;
                return { launched: false, error: "当前环境无法打开 UP 主主页" };
              });
          }
          return Promise.resolve({ launched: false, error: "当前环境（如预览态）暂不支持拉起充电面板" });
        }
        const minPrice = assertValidMinPriceFen(action.minPriceFen);
        pendingCheckoutPrice = minPrice;
        return sdk.openChargePanel({ minPrice })
          .then(() => ({ launched: true }))
          .catch(() => {
            pendingCheckoutPrice = null;
            return { launched: false, error: "暂时无法打开充电面板，请在哔哩哔哩 App 内重试。" };
          });
      }
      if (action.type === "navigate") {
        if (!options.navigate) {
          return Promise.resolve({ launched: false, error: "当前环境暂不支持跳转" });
        }
        if (action.target.type === "video") pendingVideo = offer;
        return options.navigate(action.target)
          .then(() => ({ launched: true }))
          .catch(() => {
            pendingVideo = null;
            return { launched: false, error: "请在哔哩哔哩内打开视频，完成后回来刷新资格。" };
          });
      }
      if (action.type === "refresh") {
        return this.refresh(offerId).then(() => ({ launched: true }));
      }
      return Promise.resolve({ launched: false });
    },
    async refresh(offerId) {
      const t = now();
      if (t - lastRefreshAt < 2500) return; // Anti-spam debounce for 307044 protection
      lastRefreshAt = t;
      const list = offerId ? activeOffers.filter((o) => o.id === offerId) : activeOffers;
      await querySignals(list);
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    dispose() {
      offChargeChange?.();
      offChargeChange = null;
      if (typeof document !== "undefined" && onVisResume) {
        document.removeEventListener("visibilitychange", onVisResume);
        window.removeEventListener("focus", onVisResume);
        onVisResume = null;
      }
    },
  };
}
