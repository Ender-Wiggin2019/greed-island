import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_BOARD_MAP,
  createBilibiliIdentityAdapter,
  createBilibiliLeaderboardAdapter,
  createBilibiliPlatform,
  packEnvelopeToCloudItems,
  type ToyUserProfileResp,
} from "./index.ts";
import { createMockToySdk } from "@gi/platform-mock/mock-toy-sdk";
import { createBilibiliOffers } from "../../../apps/bilibili-toy/src/offers.ts";

test("Toy profile requests time out, can be retried, and ignore late results", async () => {
  const { sdk } = createMockToySdk({ env: "app", loggedIn: true });
  let deliverLate = () => {};
  const staleProfile = new Promise<ToyUserProfileResp>((resolve) => {
    deliverLate = () => resolve({ nickname: "旧资料", avatar: "" });
  });
  sdk.getUserProfile = () => staleProfile;
  const identity = createBilibiliIdentityAdapter({ sdk, isSupported: () => true, profileTimeoutMs: 10 });
  await assert.rejects(identity.requestProfile(), { type: "timeout" });
  assert.equal(identity.getCachedProfile(), null);
  sdk.getUserProfile = async () => ({ nickname: "蓝海猎人", avatar: "" });
  assert.equal((await identity.requestProfile())?.nickname, "蓝海猎人");
  deliverLate();
  await staleProfile;
  assert.equal(identity.getCachedProfile()?.nickname, "蓝海猎人");
});

test("Toy does not advertise profiles in preview or when the SDK has no profile method", async () => {
  const { sdk } = createMockToySdk({ env: "app", loggedIn: true });
  let profileCalls = 0;
  sdk.getUserProfile = async () => {
    profileCalls += 1;
    return { nickname: "蓝海猎人", avatar: "" };
  };
  const preview = createBilibiliPlatform({ sdk, profileEnabled: false });
  await preview.init();
  assert.equal(preview.capabilities.userProfile, false);
  assert.equal(await preview.identity!.requestProfile(), null);
  assert.equal(profileCalls, 0);

  const noProfile = createBilibiliPlatform({ sdk: { ...sdk, getUserProfile: undefined } as unknown as typeof sdk });
  await noProfile.init();
  assert.equal(noProfile.capabilities.userProfile, false);
  assert.equal(await noProfile.identity!.requestProfile(), null);
});

test("BilibiliCloudSync chunks a 3700-char GI2 save into 5 keys <= 1024B, cleans trailing chunks, detects corruption, and backs off on 307044", async () => {
  const { sdk, controller } = createMockToySdk({ env: "app", loggedIn: true });
  let clock = 1_766_000_000_000;
  const platform = createBilibiliPlatform({
    sdk,
    now: () => clock,
    cloudSync: { enabled: true, minPushIntervalMs: 60_000, milestonePushIntervalMs: 10_000 },
  });
  await platform.init();
  assert.equal(platform.capabilities.cloudSync, true);

  const bigCode = "GI2-" + "A".repeat(3700);
  const envelope = {
    profileId: "p1",
    revision: 7,
    updatedAt: clock,
    format: "gi2" as const,
    memoryCode: bigCode,
    sha256: "",
    summary: {
      passName: "小杰",
      revision: 7,
      coins: 888,
      luck: 50,
      uniqueCards: 120,
      altCards: 18,
      stereoCards: 5,
      totalCopies: 300,
      paidPacksCount: 90,
      totalOpenings: 95,
    },
  };

  // Validate packed item constraints strictly
  const packed = packEnvelopeToCloudItems("gi2", envelope, "dev1", () => "abcdef12");
  assert.equal(Object.keys(packed.items).length, 5); // 1 meta + 4 chunks of 960B
  for (const [k, v] of Object.entries(packed.items)) {
    assert.ok(/^[A-Za-z0-9_-]{1,128}$/.test(k) && !k.startsWith("__"));
    assert.ok(v.length <= 1024, `key ${k} exceeded 1024 bytes: ${v.length}`);
  }

  const pushRes = await platform.saveSync!.push(envelope, "manual");
  assert.equal(pushRes.status, "ok");
  assert.equal(Object.keys(controller.state.cloudStorage).length, 6); // gi_owner + gi2_m + gi2_c0..c3

  const pullRes = await platform.saveSync!.pull();
  assert.equal(pullRes.status, "ok");
  assert.equal(pullRes.envelope?.memoryCode, bigCode);
  assert.equal(pullRes.envelope?.summary.uniqueCards, 120);
  assert.equal(pullRes.lastWrittenHere, true);
  platform.saveSync!.setConflict!({ local: envelope, remote: pullRes.envelope!, detectedAt: clock, reason: "diverged" });
  clock += 120_000;
  assert.equal((await platform.saveSync!.push({ ...envelope, memoryCode: "GI2-LOCAL" }, "background")).status, "skipped");
  assert.equal((await platform.saveSync!.pull()).envelope?.memoryCode, bigCode);
  platform.saveSync!.setConflict!(null);

  // Shrinking save cleans up obsolete trailing chunks automatically
  clock += 120_000;
  const smallEnv = { ...envelope, revision: 8, updatedAt: clock, memoryCode: "GI2-SHORTCODE" };
  await platform.saveSync!.push(smallEnv, "manual");
  assert.equal(Object.keys(controller.state.cloudStorage).length, 3); // gi_owner + gi2_m + gi2_c0 only!

  // Tear / corruption detection: tampering chunk content causes checksum mismatch
  controller.state.cloudStorage.gi2_c0 = "GI2-CORRUPTED";
  const corruptPull = await platform.saveSync!.pull();
  assert.equal(corruptPull.status, "corrupt");

  // 307044 rate limit triggers exponential backoff without crashing
  controller.setRateLimit(true);
  clock += 120_000;
  const rlRes = await platform.saveSync!.push({ ...smallEnv, revision: 9, memoryCode: "GI2-NEXT" }, "manual");
  assert.equal(rlRes.status, "rate_limited");
  assert.equal(platform.saveSync!.getStatus().state, "rate_limited");
  assert.ok((rlRes.retryAfterMs ?? 0) >= 30_000);
});

const enabledBenefits = { followEnabled: false, tripleEnabled: true, chargeEnabled: true, promoVideoBvid: "BV1TestPromo", chargeMinPriceFen: 600, chargeRepeatable: "once" } as const;

test("An empty promo BV shows a preview without video checks or navigation and keeps monthly support live", async () => {
  const offers = createBilibiliOffers({ ...enabledBenefits, promoVideoBvid: "   " });
  assert.equal(offers.length, 2);
  const [preview, charge] = offers;
  assert.equal(preview.condition.kind, "pending");
  assert.equal(preview.ctaAction.type, "none");
  const { sdk, controller } = createMockToySdk({ env: "app", loggedIn: true });
  let videoQueries = 0;
  sdk.getVideoUserActions = async () => { videoQueries++; return { items: [] }; };
  const platform = createBilibiliPlatform({ sdk, offers });
  await platform.init();
  const service = platform.entitlements!;
  await service.prefetch();
  await service.refresh();
  const state = service.getState(preview.id);
  assert.equal(state?.status, "idle");
  assert.equal(state?.canClaim, false);
  assert.equal(state?.canTriggerCta, false);
  assert.equal((await service.triggerAction(preview.id)).launched, false);
  assert.equal(controller.state.lastNavigated, null);
  assert.equal(videoQueries, 0);
  assert.equal((await service.triggerAction(charge.id)).launched, true);
  assert.equal(controller.state.lastChargePanelPrice, 600);
  controller.simulateChargeCheckout(600);
  assert.equal(service.getState(charge.id)?.canClaim, true);
  assert.equal(service.getState(preview.id)?.canClaim, false);
});

test("Toy uses preset profiles and opens the configured video and monthly support panel", async () => {
  const offers = createBilibiliOffers(enabledBenefits);
  assert.deepEqual(offers.map((o) => o.id), ["bili_triple_like_pack", "bili_charge_stereo_pack"]);
  assert.ok(offers.every((offer) => offer.bannerArt?.startsWith("/art/shop-v3/")));
  const { sdk, controller } = createMockToySdk({ env: "app", loggedIn: true });
  const platform = createBilibiliPlatform({ sdk, offers });
  await platform.init();
  assert.equal(platform.capabilities.allowFreeText, false);
  assert.equal(platform.capabilities.creatorPerks, true);
  const video = offers[0].condition;
  assert.equal(video.kind, "bili_video_action");
  assert.equal((await platform.entitlements!.triggerAction(offers[0].id)).launched, true);
  assert.equal(controller.state.lastNavigated?.id, video.bvid);
  assert.equal(controller.state.lastNavigated?.type, "video");
  assert.equal((await platform.entitlements!.triggerAction(offers[1].id)).launched, true);
  assert.equal(controller.state.lastChargePanelPrice, 600);
  assert.equal(platform.capabilities.userProfile, true);
  assert.equal(platform.capabilities.leaderboard, true);
  const offline = createBilibiliPlatform({ sdk: null });
  const check = await offline.identity!.checkInputSafety!("text", "input");
  assert.equal(check.status, "unsupported");
  assert.equal(check.passed, false);
});

test("Following the author unlocks one free pack, checked on demand and only with a confirmed answer", async () => {
  const [follow, ...rest] = createBilibiliOffers();
  assert.equal(follow.id, "bili_follow_pack");
  assert.equal(rest.length, 2);
  assert.equal(follow.repeatable, "once");
  assert.deepEqual(follow.rewards.map((r) => r.type === "platform_voucher" && [r.packId, r.count]), [["rare", 1]]);
  assert.ok(!createBilibiliOffers({ followEnabled: false }).some((offer) => offer.id === follow.id));

  const { sdk, controller } = createMockToySdk({ env: "app", loggedIn: true });
  let clock = 1_766_000_000_000;
  const platform = createBilibiliPlatform({ sdk, offers: [follow], now: () => clock });
  await platform.init();
  const service = platform.entitlements!;
  const recheck = () => { clock += 3_000; return service.refresh(follow.id); };
  await service.prefetch();
  assert.equal(service.getState(follow.id)?.status, "locked");
  assert.equal(service.getState(follow.id)?.canClaim, false);
  assert.equal((await service.triggerAction(follow.id)).launched, true);
  assert.equal(controller.state.lastNavigated?.type, "space");
  assert.match(controller.state.lastNavigated?.id ?? "", /^\d+$/);
  // Opening the page is not following.
  await recheck();
  assert.equal(service.getState(follow.id)?.canClaim, false);
  controller.setFollowing(true);
  await recheck();
  assert.equal(service.getState(follow.id)?.canClaim, true);

  sdk.getAuthorRelation = async () => { throw new Error("bridge down"); };
  await recheck();
  assert.equal(service.getState(follow.id)?.canClaim, false);
  sdk.getAuthorRelation = async () => ({ status: "unauthorized" });
  await recheck();
  assert.equal(service.getState(follow.id)?.status, "unauthenticated");
  sdk.navigate = async () => { throw new Error("not available"); };
  assert.match((await service.triggerAction(follow.id)).error ?? "", /关注/);
  platform.dispose();
});

test("Each banner can be disabled independently and an unsupported panel falls back to the UP space", async () => {
  const videoOnly = createBilibiliOffers({ ...enabledBenefits, chargeEnabled: false });
  assert.deepEqual(videoOnly.map((o) => o.category), ["interaction"]);
  const offers = createBilibiliOffers({ ...enabledBenefits, tripleEnabled: false });
  assert.deepEqual(offers.map((o) => o.category), ["charge"]);
  const { sdk, controller } = createMockToySdk({ env: "web", loggedIn: true });
  const supports = sdk.isSupport.bind(sdk);
  sdk.isSupport = async (ability) => ability !== "openChargePanel" && supports(ability);
  const platform = createBilibiliPlatform({ sdk, offers });
  await platform.init();
  const action = offers[0].ctaAction;
  assert.equal(action.type, "bili_charge_panel");
  assert.equal((await platform.entitlements!.triggerAction(offers[0].id)).launched, true);
  assert.equal(controller.state.lastNavigated?.type, "space");
  assert.equal(controller.state.lastNavigated?.id, action.authorMid);
  assert.equal(controller.state.lastChargePanelPrice, null);
  assert.equal(platform.entitlements!.getState(offers[0].id)?.canClaim, false);
});

test("BilibiliEntitlements evaluates configurable Triple-Like (3 pure_slot) & Charge (1 stereo_art) with live checkout updates", async () => {
  const promoBvid = "BV1TestPromo99";
  const { sdk, controller } = createMockToySdk({ env: "app", loggedIn: true });
  const offers = createBilibiliOffers({
    ...enabledBenefits,
    promoVideoBvid: promoBvid,
    tripleLikePackId: "pure_slot",
    tripleLikePackCount: 3,
    chargeMinPriceFen: 600,
    chargePackId: "stereo_art",
    chargePackCount: 1,
  });

  let clock = 1_766_000_000_000;
  const platform = createBilibiliPlatform({ sdk, offers, now: () => clock });
  await platform.init();
  await platform.entitlements.prefetch();

  // Initially both locked
  assert.equal(platform.entitlements.getState("bili_triple_like_pack")?.status, "locked");
  assert.equal(platform.entitlements.getState("bili_charge_stereo_pack")?.status, "locked");

  // Partial interaction (liked only) stays locked with clear missing hint
  controller.state.videoActions.set(promoBvid, { liked: true, coinCount: 0, favorited: false });
  clock += 5000;
  await platform.entitlements.refresh();
  const partial = platform.entitlements.getState("bili_triple_like_pack");
  assert.equal(partial?.status, "locked");
  assert.match(partial?.detail ?? "", /投币/);

  // Complete One-Click Triple -> becomes eligible!
  controller.setTripleLike(promoBvid, true);
  clock += 5000;
  await platform.entitlements.refresh();
  assert.equal(platform.entitlements.getState("bili_triple_like_pack")?.status, "eligible");
  assert.equal(platform.entitlements.getState("bili_triple_like_pack")?.canClaim, true);

  // Trigger charge panel -> simulate checkout completion -> onChargeUnlockChange unlocks in-place!
  const launched = await platform.entitlements.triggerAction("bili_charge_stereo_pack");
  assert.equal(launched.launched, true);
  assert.equal(controller.state.lastChargePanelPrice, 600);

  controller.simulateChargeCheckout(600);
  assert.equal(platform.entitlements.getState("bili_charge_stereo_pack")?.status, "eligible");
  assert.equal(platform.entitlements.getState("bili_charge_stereo_pack")?.canClaim, true);

  // Syncing extensions after claim switches status to claimed and surfaces remaining vouchers
  platform.entitlements.syncFromExtensions({
    bilibili: {
      v: 1,
      claimedOffers: {
        bili_charge_stereo_pack: { claimedAt: clock },
      },
      vouchers: { stereo_art: 1 },
    },
  });
  const afterClaim = platform.entitlements.getState("bili_charge_stereo_pack");
  assert.equal(afterClaim?.status, "claimed");
  assert.equal(afterClaim?.canClaim, false);
  assert.deepEqual(afterClaim?.remainingVouchers, { stereo_art: 1 });
});

test("BilibiliEntitlements rejects yuan mistakes (<100 fen) and never unlocks when unauthenticated", async () => {
  const { sdk } = createMockToySdk({ env: "app", loggedIn: false });
  const badOffers = createBilibiliOffers({ ...enabledBenefits, chargeMinPriceFen: 18 }); // Mistakenly passed yuan instead of 1800 fen
  assert.throws(() => createBilibiliPlatform({ sdk, offers: badOffers }), /minPriceFen/);

  const goodOffers = createBilibiliOffers({ ...enabledBenefits, chargeMinPriceFen: 1800 });
  const pUnauth = createBilibiliPlatform({ sdk, offers: goodOffers });
  await pUnauth.init();
  await pUnauth.entitlements.prefetch();
  assert.equal(pUnauth.entitlements.getState("bili_charge_stereo_pack")?.status, "unauthenticated");
  assert.equal(pUnauth.entitlements.isUnlocked("bili_charge_stereo_pack"), false);
});

test("Bilibili leaderboard deduplicates submits, inputSafety blocks rejected/rate-limited text, and viewport tracks safeArea", async () => {
  const { sdk, controller } = createMockToySdk({ env: "app", loggedIn: true });
  const platform = createBilibiliPlatform({ sdk });
  await platform.init();

  // SafeArea updates reactively
  let latestTop = 0;
  const off = platform.viewport.subscribe((st) => {
    latestTop = st.safeArea.top;
  });
  controller.setSafeArea({ top: 64, right: 0, bottom: 34, left: 0 });
  assert.equal(latestTop, 64);
  off();

  // Leaderboard submit + rank info across the 4 boards (collection=1, hunterStar=2, bounty=4, wealth=3)
  const s0 = await platform.leaderboard!.submit("collection", 86);
  assert.equal(s0?.score, 86);
  const colBoard = await platform.leaderboard!.getBoard("collection", "all", 10);
  assert.equal(colBoard.total, 1);
  assert.equal(colBoard.list[0].score, 86);
  const s1 = await platform.leaderboard!.submit("hunterStar", 1240);
  assert.equal(s1?.score, 1240);
  const board = await platform.leaderboard!.getBoard("hunterStar", "all", 10);
  assert.equal(board.total, 1);
  assert.equal(board.list[0].score, 1240);
  const s2 = await platform.leaderboard!.submit("bounty", 550);
  assert.equal(s2?.score, 550);
  const s3 = await platform.leaderboard!.submit("wealth", 9800);
  assert.equal(s3?.score, 9800);
  const wealthBoard = await platform.leaderboard!.getBoard("wealth", "all", 10);
  assert.equal(wealthBoard.list[0].score, 9800);

  // Input safety rejects forbidden word and fails closed on rate limit
  const badText = await platform.identity!.checkInputSafety!("包含违禁词的名字", "nickname");
  assert.equal(badText.passed, false);
  assert.equal(badText.status, "rejected");

  const okText = await platform.identity!.checkInputSafety!("玛莎多拉猎人", "nickname");
  assert.equal(okText.passed, true);

  controller.setRateLimit(true);
  const rlText = await platform.identity!.checkInputSafety!("玛莎多拉猎人", "nickname");
  assert.equal(rlText.passed, false);
  assert.equal(rlText.rateLimited, true);
});

test("Bilibili platform detects same-device account switching and supports shared storage", async () => {
  const { sdk, controller } = createMockToySdk({ env: "app", loggedIn: true });
  const sharedId = "st_7f3a9c2e8b1d4g5h";
  const platform = createBilibiliPlatform({
    sdk,
    sharedStorageId: sharedId,
    cloudSync: { enabled: true, minPushIntervalMs: 0, milestonePushIntervalMs: 0 },
  });
  await platform.init();
  assert.equal(platform.capabilities.sharedCloudSync, true);
  assert.equal(platform.capabilities.aiChat, false);

  // Account A pushes save (writes gi_owner tag)
  const envA = {
    profileId: "pA",
    revision: 3,
    updatedAt: 1_766_000_000_000,
    format: "gi2" as const,
    memoryCode: "GI2-ACCOUNT-A-SAVE",
    sha256: "",
    summary: {
      passName: "账号A",
      revision: 3,
      coins: 300,
      luck: 20,
      uniqueCards: 25,
      altCards: 2,
      stereoCards: 0,
      totalCopies: 40,
      paidPacksCount: 10,
      totalOpenings: 11,
    },
  };
  await platform.saveSync!.push(envA, "manual");
  assert.ok(controller.state.cloudStorage.gi_owner);

  // Simulate switching to Account B (different empty cloud bucket)
  await platform.identity!.requestProfile();
  controller.switchAccount("账号B", "mock_open_id_002", {});
  assert.equal((await platform.identity!.requestProfile())?.nickname, "账号B");
  const pullAfterSwitch = await platform.saveSync!.pull();
  assert.equal(pullAfterSwitch.status, "empty");
  assert.equal(pullAfterSwitch.accountSwitched, true);

  // Shared storage cross-Toy badge sync
  await platform.sharedStorage!.write({ gi_unique_cards: "25", gi_stereo_cards: "1" });
  const shared = await platform.sharedStorage!.readAll();
  assert.equal(shared.gi_unique_cards, "25");
  await assert.rejects(platform.sharedStorage!.write({ gi_label: "岛".repeat(342) }), /1024 bytes/);
  await platform.sharedStorage!.remove(["__reserved", "bad key", "gi_unique_cards"]);
  assert.equal((await platform.sharedStorage!.readAll()).gi_unique_cards, undefined);

});

test("checkInputSafety distinguishes not_logged_in and unsupported from rejected and unavailable", async () => {
  const { sdk, controller } = createMockToySdk();
  const platform = createBilibiliPlatform({ sdk });
  await platform.init();

  // Guest user (not_logged_in) is surfaced cleanly without masquerading as passed
  controller.setLoggedIn(false);
  const guest = await platform.identity!.checkInputSafety!("小杰", "nickname");
  assert.equal(guest.passed, false);
  assert.equal(guest.status, "not_logged_in");

  // Logged-in user: ok / rejected / rate-limited unavailable
  controller.setLoggedIn(true);
  const ok = await platform.identity!.checkInputSafety!("小杰", "nickname");
  assert.equal(ok.passed, true);
  assert.equal(ok.status, "ok");

  const rej = await platform.identity!.checkInputSafety!("包含违禁词的名字", "nickname");
  assert.equal(rej.passed, false);
  assert.equal(rej.status, "rejected");

  controller.setRateLimit(true);
  const rl = await platform.identity!.checkInputSafety!("小杰", "nickname");
  assert.equal(rl.passed, false);
  assert.equal(rl.status, "unavailable");
  assert.equal(rl.rateLimited, true);
  controller.setRateLimit(false);

  // Preview/host handshake timeout reports unsupported
  const timeoutSdk = {
    ...sdk,
    async checkInputSafety() {
      throw new Error("[ToySDK] handshake with parent timed out");
    },
  };
  const timeoutPlatform = createBilibiliPlatform({ sdk: timeoutSdk });
  await timeoutPlatform.init();
  const previewRes = await timeoutPlatform.identity!.checkInputSafety!("小杰", "nickname");
  assert.equal(previewRes.passed, false);
  assert.equal(previewRes.status, "unsupported");
});

test("Toy leaderboard maps the 4 boards (collection=1, hunterStar=2, bounty=4, wealth=3) and persists dedup across reloads", async () => {
  assert.deepEqual(DEFAULT_BOARD_MAP, { collection: 1, hunterStar: 2, bounty: 4, wealth: 3 });

  const mem = new Map([["gi_bili_lb_submitted_v2", JSON.stringify({ 1: 4320, 2: 16_777_215 })]]);
  const origSession = (globalThis as Record<string, unknown>).sessionStorage;
  (globalThis as Record<string, unknown>).sessionStorage = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => { mem.set(k, v); },
    removeItem: (k: string) => { mem.delete(k); },
  };
  try {
    const { sdk } = createMockToySdk({ env: "app", loggedIn: true });
    let submits = 0;
    const origSubmit = sdk.submitScore.bind(sdk);
    sdk.submitScore = async (req) => {
      submits += 1;
      return origSubmit(req);
    };

    const lb1 = createBilibiliLeaderboardAdapter({ sdk, isSupported: () => true });
    await lb1.submit("hunterStar", 1500);
    await lb1.submit("hunterStar", 1400);
    assert.equal(submits, 1, "non-increasing score in same session is deduplicated");

    // Simulate page reload -> new adapter reads sessionStorage cache and skips duplicate submit
    const lb2 = createBilibiliLeaderboardAdapter({ sdk, isSupported: () => true });
    await lb2.submit("hunterStar", 1500);
    assert.equal(submits, 1, "reloaded adapter skips duplicate submit via sessionStorage cache");

    // Strictly higher score submits cleanly
    await lb2.submit("hunterStar", 1800);
    assert.equal(submits, 2);

    // clearMine clears cache so subsequent submit succeeds
    await lb2.clearMine!(["hunterStar"]);
    await lb2.submit("hunterStar", 100);
    assert.equal(submits, 3);
  } finally {
    if (origSession === undefined) delete (globalThis as Record<string, unknown>).sessionStorage;
    else (globalThis as Record<string, unknown>).sessionStorage = origSession;
  }
});
