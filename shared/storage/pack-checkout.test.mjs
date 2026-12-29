import assert from "node:assert/strict";
import test from "node:test";
import { previewPack, settleTornPack } from "./pack-checkout.js";
import { createMemorySnapshotStore } from "./engine.js";
import { createFakeLocalStorage } from "./fake-idb.helper.mjs";
import { createLocalGameApi as classicApi } from "../../editions/v1/src/storage/local-game-api.js";
import { createLocalGameApi as bookApi } from "../../src/storage/local-game-api.js";

const post = { method: "POST" };
// Use a draw with no instant coin reward for exact price assertions.
async function setup(factory, random = () => 0.25) {
  const store = createMemorySnapshotStore();
  const api = factory({ store, legacyStore: createMemorySnapshotStore(), random });
  const { user } = await api("auth/guest", post);
  await api("starter/open", post);
  if (factory === bookApi) {
    // V2 newcomers start at 0 coins with scripted Pack #1 (607 +15g); seed 100 coins
    // and mark onboarding done so checkout pricing assertions use unscripted draws.
    const snap = await store.get();
    snap.profiles[user.id].coins = 100;
    snap.profiles[user.id].bookState.tutorial = { step: "done" };
    await store.put(snap);
  }
  const tab = createFakeLocalStorage();
  const env = { api, scope: factory === classicApi ? "local" : "local:v2", storage: (fn) => fn(tab), confirm: () => {} };
  const pack = (await api("packs")).packs.find((p) => p.id === "relic");
  return { api, env, pack, store, tab, user };
}

for (const [edition, factory] of [["V1", classicApi], ["V2", bookApi]]) {
  test(edition + " sealed previews are free, repeat tear and receipt replay settle only once", async () => {
    const { api, env, pack, store, tab, user } = await setup(factory);
    const before = await store.get();
    previewPack(pack, pack.cost, user.id, "cancel");
    const draft = previewPack(pack, pack.cost, user.id, "torn");
    assert.equal(tab.length, 0);
    assert.deepEqual(await store.get(), before);
    const [first, again] = await Promise.all([settleTornPack(draft, env), settleTornPack(draft, env)]);
    assert.equal(first.openingId, again.openingId);
    assert.equal((await api("auth/me")).coins, 100 - pack.cost);
    assert.equal((await api("history")).openings.length, 2);
    assert.equal(tab.length, 0);
  });

  test(edition + " changed price or player cancels the purchase without saving a draw", async () => {
    const { env, pack, store, tab, user } = await setup(factory);
    const before = await store.get();
    for (const [who, price, code] of [[user.id, 0, "PACK_PRICE_CHANGED"], ["other", pack.cost, "SESSION_CHANGED"]]) {
      await assert.rejects(settleTornPack(previewPack(pack, price, who, "no-sale"), env), { code });
      assert.deepEqual(await store.get(), before);
      assert.equal(tab.length, 0);
    }
  });

  test(edition + " interrupted acknowledgement keeps the request key, retry confirms the same draw", async () => {
    const { api, env, pack, tab, user } = await setup(factory);
    let id;
    await assert.rejects(settleTornPack(previewPack(pack, pack.cost, user.id, "first"), {
      ...env, api: async (...args) => {
        id = (await api(...args)).openingId;
        throw new Error("response interrupted");
      },
    }), /interrupted/);
    assert.equal(tab.length, 1);
    const replay = await settleTornPack(previewPack(pack, pack.cost, user.id, "second"), env);
    assert.equal(replay.openingId, id);
    assert.equal(replay.replayed, true);
    assert.equal(tab.length, 0);
    assert.equal((await api("history")).openings.length, 2);
    assert.equal((await api("auth/me")).coins, 100 - pack.cost);
  });
}

test("V2's last voucher is only consumed on tear and an outdated free quote cannot spend coins", async () => {
  const { api, env, pack, store, user } = await setup(bookApi);
  const profile = await store.get();
  profile.profiles[user.id].bookState.freePacks = { relic: 1 };
  await store.put(profile);
  const voucher = previewPack(pack, 0, user.id, "gift");
  const stale = previewPack(pack, 0, user.id, "other-tab");
  assert.deepEqual(await store.get(), profile);
  const opened = await settleTornPack(voucher, env);
  assert.equal(opened.freePackUsed, true);
  assert.equal(opened.pack.cost, 0);
  assert.equal(opened.coins, 100);
  const after = await store.get();
  await assert.rejects(settleTornPack(stale, env), { code: "PACK_PRICE_CHANGED" });
  assert.deepEqual(await store.get(), after);
  assert.equal((await api("history")).openings.length, 2);
});

test("V2 voucher draws grant the instant coins from card 607 exactly once on replay", async () => {
  const { api, env, pack, store, user } = await setup(bookApi, () => 0.5);
  const profile = await store.get();
  profile.profiles[user.id].bookState.freePacks = { relic: 1 };
  await store.put(profile);
  const draft = previewPack(pack, 0, user.id, "gift-607");
  const opened = await settleTornPack(draft, env);
  assert.equal(opened.cards[0].id, "607");
  assert.equal(opened.freePackUsed, true);
  assert.equal(opened.pack.cost, 0);
  assert.equal(opened.instantCoins, 15);
  assert.equal(opened.coins, 115);
  const replay = await settleTornPack(draft, env);
  assert.equal(replay.openingId, opened.openingId);
  assert.equal(replay.replayed, true);
  assert.equal((await api("auth/me")).coins, 115);
});

test("a reserved V2 discount applies to the torn pack only and cannot silently expire into a larger charge", async () => {
  const { env, pack, store, user } = await setup(bookApi);
  const state = await store.get();
  state.profiles[user.id].bookState.activeTempBuffs = [
    { kind: "reserved_discount", packId: pack.id, value: 50, chargesLeft: 1 },
  ];
  await store.put(state);
  const first = previewPack(pack, 5, user.id, "discount");
  assert.deepEqual(await store.get(), state);
  const opened = await settleTornPack(first, env);
  assert.equal(opened.pack.cost, 5);
  assert.equal(opened.coins, 95);
  const after = await store.get();
  await assert.rejects(settleTornPack(previewPack(pack, 5, user.id, "expired"), env), { code: "PACK_PRICE_CHANGED" });
  assert.deepEqual(await store.get(), after);
});

test("V2 full art checkout keeps the chosen category through tear and replay", async () => {
  const { api, env, store, user } = await setup(bookApi);
  const state = await store.get();
  const profile = state.profiles[user.id];
  profile.bookState.unlockedPacks.push("full_art");
  profile.bookState.freePacks = { full_art: 3 };
  await store.put(state);
  const fullArt = (await api("packs")).packs.find((pack) => pack.id === "full_art");
  for (const cardType of ["spell", "item", "slot"]) {
    const draft = previewPack({ ...fullArt, cardType }, 0, user.id, "art-" + cardType);
    const first = await settleTornPack(draft, env);
    const replay = await settleTornPack(draft, env);
    assert.equal(first.cards[0].type, cardType);
    assert.equal(first.cards[0].variant, "alt");
    assert.equal(replay.openingId, first.openingId);
    assert.equal(replay.replayed, true);
    assert.equal(first.freePackUsed, true);
  }
  assert.equal((await api("auth/me")).bookState.freePacks.full_art, undefined);
});
