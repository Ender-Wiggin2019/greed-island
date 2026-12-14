import test from "node:test";
import assert from "node:assert/strict";
import { canInvite, chooseEdition, inspectCards, invitationKey, readCards } from "./routing.js";
import { __resetStorageForTests, createMemorySnapshotStore } from "../storage/engine.js";
import { withFakeBrowserStorage } from "../storage/fake-idb.helper.mjs";
import { createLocalGameApi as classicApi } from "../../editions/v1/src/storage/local-game-api.js";
import { createLocalGameApi as bookApi } from "../../src/storage/local-game-api.js";

const post = (body = {}) => ({ method: "POST", body });
const status = { idb: "ok", mirror: "empty", tampered: [] };
const empty = { state: null, status };
const broken = { state: null, status: { ...status, tampered: ["idb-primary"] } };
const old = { state: { version: 1, profile: { id: "original" }, coins: 88, collection: { "022|normal": 1 } }, status };
const book = { state: { version: 2, activeProfileId: "p", profiles: { p: { id: "p", bookState: { bookVersion: 5 } } } }, status };

test("same root chooses by save and remembers explicit choices, including preview bookmarks", () => {
  const pick = (a,b,opts) => chooseEdition(inspectCards(a,b), opts);
  assert.equal(pick(empty, empty), "v2");
  assert.equal(pick(old, empty), "v1");
  assert.equal(pick(old, empty, { preview:true }), "v1");
  assert.equal(pick(old, book), "v1");
  assert.equal(pick(old, book, { selected:"v2" }), "v2");
  assert.equal(pick(old, book, { selected:"v1" }), "v1");
  assert.equal(pick(old, book, { preview:true }), "v2");
  assert.equal(pick(empty, book), "v2");
  assert.equal(pick(old, empty, { switchTo:"v2" }), "v2");
  assert.equal(pick(old, empty, { switchTo:"v2", savedId:"p" }), null);
  assert.equal(pick(old, book, { switchTo:"v2", savedId:"p" }), "v2");
  assert.equal(pick(old, book, { switchTo:"v1", savedId:"wrong" }), null);
  assert.equal(pick(broken, book), null);
  assert.equal(pick(broken, book, { selected:"v2" }), "v2");
  assert.equal(pick(book, empty), "v2", "pre-split beta is adopted only by the Book client");
  assert.equal(pick(book, empty, { switchTo:"v1" }), null);
  for (const failure of [broken, ...["error", "unavailable"].map(idb => ({ state:null, status:{ ...status,idb } })),
    { state: null, status: { ...status, mirror:"unavailable" } },
    { state: {version:2,profiles:{},activeProfileId:"lost"}, status }]) {
    assert.equal(pick(failure, empty), null);
    assert.equal(pick(empty, failure), null);
    assert.equal(pick(old, failure), "v1");
    assert.equal(pick(old, failure, { switchTo:"v2" }), null);
  }
  assert.equal(pick(old, empty, { selected:"v2" }), null, "missing last save isn't a new player");
});

test("a read-only launch never creates a guest or uses another local account for a gift", async () => {
  __resetStorageForTests();
  await withFakeBrowserStorage(async ({indexedDB,localStorage}) => {
    const inspect = readCards();
    assert.equal(chooseEdition(await inspect()), "v2");
    const db = indexedDB.databases.get("greed-island-browser");
    assert.equal(db.version, 2);
    const primary = db.stores.get("snapshots").rows;
    assert.equal(primary.size, 0);
    assert.equal(localStorage.length, 0);
    primary.set("local", {scope:"local", malformed:true});
    assert.equal(chooseEdition(await inspect()),null);
    primary.set("local", {scope:"local", ...old.state});
    const before = structuredClone(primary);
    const preview = await inspect();
    assert.equal(preview.v1.coins,88);
    assert.equal(preview.legacy.uniqueCards,1);
    assert.deepEqual(primary, before);
    const state = {version:2,activeProfileId:"active", profiles:{
      active:{id:"active",collection:{}}, inactive:{id:"inactive",collection:{"001|alt":3}},
    }};
    primary.set("local",state);
    assert.equal((await inspect()).legacy,null);
    assert.equal(await bookApi().peekLegacyV1(),null);
    assert.equal(localStorage.length,0);
  });
});

test("one click creates a sealed Book save and grant together, and never writes the old card", async () => {
  __resetStorageForTests();
  await withFakeBrowserStorage(async ({indexedDB,localStorage}) => {
    const v1=classicApi();
    await v1("local/resume",post());
    await v1("starter/open",post());
    const inspect=readCards();
    const first=(await inspect()).legacy;
    const expected={fingerprint:first.fingerprint,total:first.grant.total};
    const db = indexedDB.databases.get("greed-island-browser");
    const rows = db.stores.get("snapshots").rows;
    const bytes = () => JSON.stringify([rows.get("local"),db.stores.get("snapshots_backup").rows.get("local"),localStorage.getItem("greed-island:mirror:v1:local")]);
    const before=bytes();
    const v2=bookApi();
    for (const invalid of [{...expected,total:0},{...expected,fingerprint:"other"}]) {
      await assert.rejects(v2("legacy/join",post({firstArrival:invalid})),{code:"LEGACY_PREVIEW_CHANGED"});
      assert.equal(rows.has("local:v2"), false);
    }
    const results=await Promise.allSettled([1,2].map(()=>v2("legacy/join",post({firstArrival:expected}))));
    assert.equal(results.filter(r=>r.status==="fulfilled").length,1);
    assert.equal(rows.get("local:v2").v,2);
    assert.equal(rows.get("local:v2").revision,1);
    __resetStorageForTests();
    const resumed=await bookApi()("local/resume",post());
    assert.equal(resumed.session.coins,expected.total);
    assert.equal(resumed.session.legacyJoin.fingerprint,first.fingerprint);
    assert.equal(resumed.collection.count,0);
    assert.equal(resumed.history.openings.length,0);
    assert.equal((await inspect()).legacy,null);
    assert.equal((await inspect()).v2.joinedFrom, first.fingerprint);
    await classicApi()("local/resume",post());
    assert.equal(bytes(),before);
    assert.equal(db.version,2);
  });
});

for (const [edition, factory] of [["v1", classicApi], ["v2", bookApi]]) {
  test(edition+" local refresh uses one read and preserves the public session, collection and journal", async () => {
    const store=createMemorySnapshotStore();
    let reads=0,writes=0;
    const api=factory({store:{...store,get(){reads++;return store.get();},put(value){writes++;return store.put(value);}},
      legacyStore:createMemorySnapshotStore(), now:()=>15000000});
    const initial=await api("local/resume",post());
    assert.ok(initial.session.user.id);
    await api("starter/open",post());
    const expected={session:await api("auth/me"),collection:await api("collection"),history:await api("history")};
    reads=writes=0;
    const resumed=await api("local/resume",post());
    assert.deepEqual(resumed,expected);
    assert.equal(reads,1);
    assert.equal(writes,0);
  });
}

test("V1 invitations are scoped to a profile, never suppressed by mount-time legacy markers", () => {
  const cards = inspectCards(old, empty);
  assert.ok(canInvite(cards, "v1", null));
  assert.notEqual(invitationKey("original"), "gi:edition:invited");
  assert.notEqual(invitationKey("original"), invitationKey("second"));
  assert.equal(canInvite(cards, "v1", { to: "v1" }), false);
  assert.equal(canInvite(cards, "v2", null), false);
  assert.equal(canInvite(inspectCards(old, broken), "v1", null), false);
  assert.equal(canInvite(inspectCards(old, book), "v1", null), false);
});

test("visiting the old preview without playing does not hide the V1 invitation or replace the preview profile", async () => {
  __resetStorageForTests();
  await withFakeBrowserStorage(async ({ indexedDB }) => {
    const classic = classicApi();
    await classic("auth/guest", post());
    await classic("starter/open", post());
    const read = readCards();
    const v2 = bookApi();
    const { user } = await v2("auth/guest", post());
    const rows = indexedDB.databases.get("greed-island-browser").stores.get("snapshots").rows;
    const before = structuredClone(rows.get("local"));
    const cards = await read();
    assert.equal(cards.v2.unstarted, true);
    assert.equal(canInvite(cards, "v1", null), true);
    const firstArrival = { guestId: user.id, fingerprint: cards.legacy.fingerprint, total: cards.legacy.grant.total };
    await assert.rejects(v2("legacy/join", post({ firstArrival: { ...firstArrival, guestId: "other" } })),
      { code: "LEGACY_PREVIEW_CHANGED" });
    const joined = await v2("legacy/join", post({ firstArrival }));
    assert.equal(joined.session.user.id, user.id);
    assert.equal(joined.session.coins, firstArrival.total);
    assert.equal(canInvite(await read(), "v1", null), false);
    await assert.rejects(v2("legacy/join", post({ firstArrival })), { code: "LEGACY_PREVIEW_CHANGED" });
    assert.deepEqual(rows.get("local"), before);
  });
});

test("a preview guest who registered in another tab cannot receive a stale automatic grant", async () => {
  __resetStorageForTests();
  await withFakeBrowserStorage(async () => {
    const classic = classicApi();
    await classic("auth/guest", post());
    await classic("starter/open", post());
    const v2 = bookApi();
    const { user } = await v2("auth/guest", post());
    const read = readCards();
    const { legacy } = await read();
    await v2("intro/register", post({ name: "旅人", portrait: "kurapika", expectedUserId: user.id }));
    assert.equal(canInvite(await read(), "v1", null), false);
    await assert.rejects(v2("legacy/join", post({ firstArrival: {
      guestId: user.id, fingerprint: legacy.fingerprint, total: legacy.grant.total,
    } })), { code: "LEGACY_PREVIEW_CHANGED" });
    assert.equal((await v2("auth/me")).coins, 0);
  });
});
