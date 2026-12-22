import assert from "node:assert/strict";
import test from "node:test";
import { createMockToySdk } from "@gi/platform-mock/mock-toy-sdk";
import { createBilibiliPlatform } from "./index.ts";
import { createBilibiliViewportAdapter } from "./viewport.ts";

test("startup has one bounded capability budget and late support replies stay out of the snapshot", async () => {
  const { sdk } = createMockToySdk({ env: "app", loggedIn: true });
  let releaseNavigate!: (supported: boolean) => void;
  const lateNavigate = new Promise<boolean>((resolve) => {
    releaseNavigate = resolve;
  });
  sdk.isSupport = (ability) => ability === "navigate" ? lateNavigate : Promise.resolve(false);

  const platform = createBilibiliPlatform({ sdk, initTimeoutMs: 20 });
  const startedAt = Date.now();
  await platform.init();
  assert.ok(Date.now() - startedAt < 250, "init should respect the startup budget");
  const snapshot = platform.capabilities;
  assert.equal(snapshot.inAppNavigate, false);
  assert.equal(snapshot.isAppContainer, false);

  releaseNavigate(true);
  await lateNavigate;
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.strictEqual(platform.capabilities, snapshot);
  assert.equal(platform.capabilities.inAppNavigate, false);
  platform.dispose();
});

test("a stalled container read falls back, ignores its late value, and tolerates a throwing change hook", async () => {
  const { sdk } = createMockToySdk({ env: "app", loggedIn: true });
  let releaseState!: (state: Awaited<ReturnType<typeof sdk.getContainerState>>) => void;
  const lateState = new Promise<Awaited<ReturnType<typeof sdk.getContainerState>>>((resolve) => {
    releaseState = resolve;
  });
  sdk.getContainerState = () => lateState;
  sdk.onContainerChange = () => {
    throw new Error("preview bridge does not allow subscriptions");
  };

  const viewport = createBilibiliViewportAdapter({
    sdk,
    isSupported: () => true,
    timeoutMs: 10,
  });
  await viewport.init();
  const fallback = viewport.getState();
  assert.equal(fallback.safeArea.top, 0);
  assert.equal(fallback.deviceType, "desktop");

  releaseState({
    deviceType: "phone",
    viewport: { width: 390, height: 844 },
    safeArea: { top: 48, right: 0, bottom: 24, left: 0 },
    orientation: "portrait",
    immersive: true,
    changedFields: [],
  });
  await lateState;
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.deepEqual(viewport.getState(), fallback);
  viewport.dispose();
});

test("a synchronously throwing page-close hook does not reject platform init", async () => {
  const { sdk } = createMockToySdk({ env: "app", loggedIn: true });
  sdk.onPageClose = () => {
    throw new Error("page-close bridge unavailable");
  };
  const platform = createBilibiliPlatform({ sdk, initTimeoutMs: 100 });
  await platform.init();
  assert.equal(platform.capabilities.isAppContainer, true);
  platform.dispose();
});
