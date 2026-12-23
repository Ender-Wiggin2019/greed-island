import assert from "node:assert/strict";
import test from "node:test";
import { createMockToySdk } from "@gi/platform-mock/mock-toy-sdk";
import { createBilibiliPlatform } from "./index.ts";
import { createBilibiliViewportAdapter } from "./viewport.ts";

const tick = () => new Promise<void>((resolve) => setImmediate(resolve));
const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

test("startup waits within one budget, and late answers upgrade the whole snapshot at once", async () => {
  const { sdk } = createMockToySdk({ env: "app", loggedIn: true });
  let releaseNavigate!: (supported: boolean) => void;
  const lateNavigate = new Promise<boolean>((resolve) => {
    releaseNavigate = resolve;
  });
  sdk.isSupport = (ability) => ability === "navigate" ? lateNavigate : Promise.resolve(ability === "getUserProfile");

  const platform = createBilibiliPlatform({ sdk, initTimeoutMs: 20 });
  let changes = 0;
  platform.subscribeCapabilities!(() => { changes += 1; });
  const startedAt = Date.now();
  await platform.init();
  assert.ok(Date.now() - startedAt < 250, "init should respect the startup budget");
  assert.equal(platform.capabilities.pending, true);
  assert.equal(platform.capabilities.userProfile, true);
  assert.equal(platform.capabilities.inAppNavigate, false);
  const before = changes;

  releaseNavigate(true);
  await wait(5);
  assert.equal(changes, before + 1);
  assert.equal(platform.capabilities.pending, false);
  assert.equal(platform.capabilities.inAppNavigate, true);
  platform.dispose();
});

test("a slow App keeps its buttons clear, then gets cloud saves, real insets and events without a reload", async () => {
  const { sdk, controller } = createMockToySdk({ env: "app", loggedIn: true, bridgeDelayMs: 60, safeArea: { top: 103, right: 0, bottom: 34, left: 0 } });
  const platform = createBilibiliPlatform({ sdk, inApp: true, initTimeoutMs: 10, autoImmersive: true, cloudSync: { enabled: true } });
  await platform.init();
  assert.equal(platform.capabilities.isAppContainer, true);
  assert.equal(platform.capabilities.cloudSync, false);
  assert.equal(platform.viewport.getState().safeArea.top, 92); // the App already draws over the page
  const { saveSync, entitlements } = platform;
  let closes = 0;
  platform.lifecycle.onClose!(() => { closes += 1; });

  await wait(90);
  assert.equal(platform.capabilities.cloudSync, true);
  assert.equal(platform.viewport.getState().safeArea.top, 103);
  assert.strictEqual(platform.saveSync, saveSync);
  assert.strictEqual(platform.entitlements, entitlements);
  // The SDK loses subscriptions made before the App answered.
  controller.setSafeArea({ top: 88, right: 0, bottom: 0, left: 0 });
  assert.equal(platform.viewport.getState().safeArea.top, 88);
  await sdk.closeBrowser();
  assert.equal(closes, 1);
  platform.dispose();
});

test("an App that first answers without its container is asked again, a website is not", async () => {
  for (const inApp of [true, false]) {
    const { sdk } = createMockToySdk({ env: "app", loggedIn: true });
    const supports = sdk.isSupport.bind(sdk);
    let probes = 0;
    sdk.isSupport = async (ability) => {
      if (ability === "getContainerState") probes += 1;
      const app = /Container|onPageClose|saveImage|saveMedia/.test(ability);
      return app && probes < 2 ? false : supports(ability);
    };
    const platform = createBilibiliPlatform({ sdk, inApp, reconnectDelaysMs: [10, 20] });
    await platform.init();
    assert.equal(platform.viewport.getState().safeArea.top, inApp ? 92 : 0);
    await wait(40);
    assert.equal(probes, inApp ? 2 : 1);
    assert.equal(platform.capabilities.containerSafeArea, inApp);
    assert.equal(platform.viewport.getState().safeArea.top, inApp ? 92 : 0);
    platform.dispose();
  }
});

test("an App preview without any container ability gives the space back once the App has settled", async () => {
  const { sdk } = createMockToySdk({ env: "app", loggedIn: true });
  const supports = sdk.isSupport.bind(sdk);
  sdk.isSupport = async (ability) => !/Container/.test(ability) && supports(ability);
  const platform = createBilibiliPlatform({ sdk, inApp: true, reconnectDelaysMs: [5] });
  await platform.init();
  await wait(20);
  assert.equal(platform.viewport.getState().safeArea.top, 0);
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
  await tick();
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
