import assert from "node:assert/strict";
import test from "node:test";
import { createMockToySdk } from "@gi/platform-mock/mock-toy-sdk";
import { createBilibiliOffers } from "../../../apps/bilibili-toy/src/offers.ts";
import { createBilibiliNavigationAdapter } from "./identity.ts";
import { createBilibiliEntitlementService } from "./entitlements.ts";
import type { ToyChargeUnlockResp } from "./sdk-types.ts";

const triple = "bili_triple_like_pack";
const charge = "bili_charge_stereo_pack";
const promoBvid = "BV1oESwzrEkU";

function setup() {
  const { sdk, controller } = createMockToySdk({ env: "app", loggedIn: true });
  const service = createBilibiliEntitlementService({
    sdk, offers: createBilibiliOffers({ chargeEnabled: true, promoVideoBvid: promoBvid }),
    isSupported: () => true, navigate: createBilibiliNavigationAdapter({ sdk, isSupported: () => true }).openTarget,
    requestTimeoutMs: 100,
  });
  return { sdk, controller, service };
}

test("The configured video jump and three checks refer to the same release", async () => {
  const { sdk, controller } = createMockToySdk({ env: "app", loggedIn: true });
  const service = createBilibiliEntitlementService({
    sdk, offers: createBilibiliOffers(), isSupported: () => true,
    navigate: createBilibiliNavigationAdapter({ sdk, isSupported: () => true }).openTarget,
  });
  await service.prefetch([triple]);
  assert.equal(service.getState(triple)?.status, "locked");
  const jump = service.triggerAction(triple);
  assert.deepEqual(controller.state.lastNavigated, { type: "video", id: promoBvid });
  await jump;
  controller.setTripleLike(promoBvid, true);
  await service.refresh(triple);
  const state = service.getState(triple);
  assert.equal(state?.canClaim, true);
  assert.equal(state?.offer.repeatable, "once");
  assert.deepEqual(state?.offer.rewards.map(r => r.type === "platform_voucher" && [r.packId, r.count]), [["pure_slot", 3]]);
  service.dispose();
});

test("A stalled charge lookup neither blocks the video nor opens a panel without a click", async () => {
  const { sdk, controller, service } = setup();
  let resolveStale!: (result: ToyChargeUnlockResp) => void;
  const stale = new Promise<ToyChargeUnlockResp>(resolve => { resolveStale = resolve; });
  let calls = 0;
  sdk.getChargeUnlock = () => { calls++; return stale; };
  controller.setTripleLike(promoBvid, true);
  const prefetch = service.prefetch();
  const duplicate = service.prefetch([charge]);
  await new Promise<void>(resolve => setImmediate(resolve));
  assert.equal(calls, 1);
  assert.equal(service.getState(triple)?.canClaim, true);
  assert.equal(service.getState(charge)?.status, "checking");
  assert.equal(service.getState(charge)?.canTriggerCta, true);
  assert.equal(controller.state.lastChargePanelPrice, null);
  const launch = service.triggerAction(charge);
  assert.equal(controller.state.lastChargePanelPrice, 600);
  assert.equal((await launch).launched, true);
  await Promise.all([prefetch, duplicate]);
  assert.equal(service.getState(charge)?.status, "unavailable");
  assert.match(service.getState(charge)?.detail ?? "", /超时/);
  sdk.getChargeUnlock = async () => ({ status: "ok", data: { unlocked: false } });
  await service.refresh(charge);
  resolveStale({ status: "ok", data: { unlocked: true } });
  await new Promise<void>(resolve => setImmediate(resolve));
  assert.equal(service.getState(charge)?.status, "locked");
  service.dispose();
});

test("Video timeout does not block a charge callback, and opening the modal reuses the SDK baseline", async () => {
  const { sdk, controller, service } = setup();
  let calls = 0;
  const original = sdk.getChargeUnlock;
  sdk.getChargeUnlock = req => { calls++; return original(req); };
  sdk.getVideoUserActions = () => new Promise(() => {});
  const prefetch = service.prefetch();
  await new Promise<void>(resolve => setImmediate(resolve));
  assert.equal(service.getState(charge)?.status, "locked");
  await service.triggerAction(charge);
  assert.equal(service.getState(charge)?.canClaim, false);
  controller.simulateChargeCheckout(600);
  assert.equal(service.getState(charge)?.canClaim, true);
  await prefetch;
  assert.equal(service.getState(triple)?.status, "unavailable");
  await service.prefetch([charge]);
  assert.equal(calls, 1);
  service.dispose();
});

test("A rejected, timed-out or synchronously failing checkout is retryable and grants nothing", async () => {
  const { sdk, service } = setup();
  const original = sdk.openChargePanel;
  sdk.getChargeUnlock = () => { throw new Error("bridge missing"); };
  await service.prefetch();
  assert.equal(service.getState(charge)?.status, "unavailable");
  sdk.openChargePanel = () => { throw { type: "not_logged_in" }; };
  assert.match((await service.triggerAction(charge)).error ?? "", /登录/);
  sdk.openChargePanel = async () => { throw { code: 307044 }; };
  assert.match((await service.triggerAction(charge)).error ?? "", /频繁/);
  sdk.openChargePanel = () => new Promise(() => {});
  assert.match((await service.triggerAction(charge)).error ?? "", /未响应/);
  sdk.openChargePanel = original;
  assert.equal((await service.triggerAction(charge)).launched, true);
  assert.equal(service.getState(charge)?.canClaim, false);
  service.dispose();
});

test("SDK denials and unsupported previews show a specific reason without unlocking a gift", async () => {
  const { sdk, service } = setup();
  for (const [status, hint] of [["denied", "授权"], ["unsupported", "正式版"], ["unauthorized", "登录"]] as const) {
    sdk.getChargeUnlock = async () => ({ status, data: { unlocked: true } });
    await service.prefetch([charge]);
    assert.ok(service.getState(charge)?.detail?.includes(hint));
    assert.equal(service.getState(charge)?.canClaim, false);
  }
  service.dispose();
});

test("When charging is disabled, opening the gift tab never contacts charge APIs", async () => {
  const { sdk } = createMockToySdk({ env: "app", loggedIn: true });
  let calls = 0;
  sdk.getChargeUnlock = async () => { calls++; return { status: "unavailable" }; };
  sdk.onChargeUnlockChange = () => { calls++; return () => {}; };
  sdk.openChargePanel = async () => { calls++; };
  const service = createBilibiliEntitlementService({
    sdk, offers: createBilibiliOffers({ chargeEnabled: false }), isSupported: () => true,
  });
  await service.prefetch();
  await service.refresh();
  assert.equal(service.getState(charge), null);
  assert.equal((await service.triggerAction(charge)).launched, false);
  assert.equal(calls, 0);
  service.dispose();
});
