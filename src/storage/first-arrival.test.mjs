import test from "node:test";
import assert from "node:assert/strict";
import { createLocalGameApi } from "./local-game-api.js";
import { createMemorySnapshotStore } from "./index.js";
import { CHARACTER_ISLAND_NAMES, needsArrival, PORTRAIT_IDS, PORTRAIT_NAMES, PRESET_ISLAND_NAMES } from "../island-pass.js";
import { decodeMemoryCode, encodeMemoryCode } from "./memory-code.js";
import { createEmptyBookState } from "../book-engine.js";

const post = (body = {}) => ({ method: "POST", body });
const player = { name: "夏山", portrait: "kurapika" };

test("new v2 guest: issuing a pass survives reload and never awards the starter", async () => {
  const store = createMemorySnapshotStore();
  const createdAt = Date.parse("2026-12-19T12:00:00+08:00");
  const api = createLocalGameApi({ store, now: () => createdAt });
  const s = await api("auth/guest", post());
  assert.equal(s.user.createdAt, createdAt);
  assert.equal(needsArrival(s), true);
  assert.equal(s.bookState.islandPass, null);
  const { session } = await api("intro/register", post({ ...player, name: "  夏山  ", expectedUserId: s.user.id }));
  assert.equal(session.user.username, null);
  assert.deepEqual(session.bookState.islandPass, player);
  assert.equal(session.coins, 0);
  assert.equal((await api("history")).openings.length, 0);
  const resumed = createLocalGameApi({ store, now: () => createdAt + 24 * 60 * 60_000 });
  assert.equal((await resumed("auth/me")).user.createdAt, createdAt);
  assert.deepEqual((await resumed("auth/me")).bookState.islandPass, player);
  const retry = await resumed("intro/register", post(player));
  assert.equal(retry.session.bookState.rev, session.bookState.rev);
  await assert.rejects(resumed("intro/register", post({ ...player, name:"新名字" })), { code:"PASS_ISSUED" });
  const opened = await resumed("starter/open", post());
  assert.equal(needsArrival(opened.session), false);
  assert.equal(opened.session.adventure.tutorial.step, "place");
  assert.equal((await resumed("starter/open", post())).replayed, true);
  assert.deepEqual((await resumed("auth/me")).bookState.islandPass, player);
  assert.equal((await resumed("history")).openings.length, 1);
  await assert.rejects(resumed("intro/register", post(player)), { code:"PASS_CLOSED" });
  const { archive, memoryCode } = await resumed.exportMemoryCard();
  for (const data of [JSON.stringify(archive), memoryCode]) {
    const restored = createLocalGameApi({ store: createMemorySnapshotStore() });
    await restored.importMemoryCard(data);
    const snapshot = await restored("auth/me");
    assert.equal(needsArrival(snapshot), false);
    assert.deepEqual(snapshot.bookState.islandPass, player);
    assert.equal(snapshot.user.username, null);
  }
});

test("legacy empty v2 saves without a pass marker skip registration", async () => {
  const store = createMemorySnapshotStore({
    version:2, revision:1, activeProfileId:"old",
    profiles:{ old:{ id:"old", kind:"guest", coins:0, starterClaimed:false, starterWelcomeGranted:false,
      openings:[], collection:{}, idempotency:{}, bookState:createEmptyBookState() } },
  });
  const api = createLocalGameApi({ store });
  const old = await api("auth/me");
  assert.equal(old.starterClaimed, false);
  assert.equal(old.bookState.tutorial.step, "open");
  assert.equal(needsArrival(old), false);
  assert.equal("islandPass" in old.bookState, false);
  await assert.rejects(api("intro/register", post(player)), { code:"PASS_CLOSED" });
});

test("the pass accepts seven portrait IDs only and is scoped to the active player", async () => {
  const api = createLocalGameApi({ store:createMemorySnapshotStore() });
  await api("auth/guest", post());
  await assert.rejects(api("intro/register", post({ ...player, expectedUserId:"wrong" })), { code:"SESSION_CHANGED" });
  for (const name of ["   ", "123456789", "\u200b", "冒\n险", null, 7]) {
    await assert.rejects(api("intro/register", post({ ...player, name })), { code:"INVALID_PASS" });
  }
  for (const portrait of ["constructor", "invalid", "../fake.webp", null]) {
    await assert.rejects(api("intro/register", post({ ...player, portrait })), { code:"INVALID_PASS" });
  }
  assert.equal((await api("auth/me")).bookState.islandPass, null);
  assert.equal(PORTRAIT_IDS.length, 7);
  for (const portrait of PORTRAIT_IDS) {
    const pass = { name:"初次登岛新的旅程", portrait };
    const code = encodeMemoryCode({ pass, pocketCharges:2, diceCharges:3 }, { edition:2 });
    const { progress } = decodeMemoryCode(code);
    assert.deepEqual(progress.islandPass, pass);
    assert.equal(progress.diceCharges, 3);
    assert.equal(progress.pocketCharges, 2);
  }
  assert.equal(decodeMemoryCode(encodeMemoryCode({ pass:player }, { edition:1 })).progress.islandPass, undefined);
});

test("Toy registration only accepts a preset or the nickname returned by the platform", async () => {
  const store = createMemorySnapshotStore();
  let nickname = null;
  const options = { store, getPlatformNickname: () => nickname };
  const api = createLocalGameApi(options);
  await api("auth/guest", post());
  await assert.rejects(api("intro/register", post(player)), { code: "INVALID_PASS" });
  nickname = "蓝海猎人";
  const platformPass = { name: nickname, portrait: "gon" };
  await assert.rejects(api("intro/register", post(player)), { code: "INVALID_PASS" });
  const { session } = await api("intro/register", post(platformPass));
  assert.deepEqual(session.bookState.islandPass, platformPass);
  nickname = null;
  const reloaded = createLocalGameApi(options);
  assert.deepEqual((await reloaded("auth/me")).bookState.islandPass, platformPass);
  assert.deepEqual((await reloaded("intro/register", post(platformPass))).session.bookState.islandPass, platformPass);
});

test("Toy keeps a name from its own list when a memory code brings one", async () => {
  const toyOptions = { getPlatformNickname: () => null, random: () => 0 };
  const from = createLocalGameApi({ ...toyOptions, store: createMemorySnapshotStore() });
  await from("auth/guest", post());
  const pass = { name: CHARACTER_ISLAND_NAMES.at(-1), portrait: "bisky" };
  await from("intro/register", post(pass));
  await from("starter/open", post());
  const { memoryCode } = await from.exportMemoryCard();
  const to = createLocalGameApi({ ...toyOptions, store: createMemorySnapshotStore() });
  assert.deepEqual((await to.importMemoryCard(memoryCode)).session.bookState.islandPass, pass);
});

test("Toy restores save progress without importing a custom player identity", async () => {
  const webStore = createMemorySnapshotStore();
  const web = createLocalGameApi({ store: webStore });
  await web("auth/register", post({ username: "web-player", password: "test-password" }));
  await web("intro/register", post(player));
  const opened = await web("starter/open", post());
  const { archive, memoryCode } = await web.exportMemoryCard();
  const toyOptions = { getPlatformNickname: () => null, random: () => 0 };
  for (const raw of [JSON.stringify(archive), memoryCode]) {
    const toy = createLocalGameApi({ ...toyOptions, store: createMemorySnapshotStore() });
    const { session } = await toy.importMemoryCard(raw);
    assert.equal(session.user.kind, "guest");
    assert.equal(session.user.username, null);
    assert.deepEqual(session.bookState.islandPass, { name: PORTRAIT_NAMES[PORTRAIT_IDS[0]], portrait: PORTRAIT_IDS[0] });
    assert.equal(session.coins, opened.session.coins);
    assert.equal(session.starterClaimed, true);
    assert.equal((await toy("collection")).totalCopies, (await web("collection")).totalCopies);
  }

  const legacyToy = createLocalGameApi({ ...toyOptions, store: webStore });
  assert.equal((await legacyToy("auth/me")).bookState.islandPass.name, PORTRAIT_NAMES[PORTRAIT_IDS[0]]);
  assert.equal((await legacyToy("auth/me")).user.username, null);

  const existingToy = createLocalGameApi({ ...toyOptions, store: createMemorySnapshotStore() });
  await existingToy("auth/guest", post());
  const presetPass = { name: CHARACTER_ISLAND_NAMES.at(-1), portrait: "bisky" };
  await existingToy("intro/register", post(presetPass));
  await existingToy.importMemoryCard(memoryCode);
  assert.deepEqual((await existingToy("auth/me")).bookState.islandPass, presetPass);
  assert.deepEqual((await existingToy.undoLastImport()).session.bookState.islandPass, presetPass);
  for (const portrait of PORTRAIT_IDS) {
    assert.ok(CHARACTER_ISLAND_NAMES.includes(PORTRAIT_NAMES[portrait]));
  }
  assert.ok(PRESET_ISLAND_NAMES.includes("寻宝猎人"));
});
