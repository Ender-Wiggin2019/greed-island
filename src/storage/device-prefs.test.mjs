import test from "node:test";
import assert from "node:assert/strict";
import { createFakeLocalStorage } from "../../shared/storage/fake-idb.helper.mjs";
import { applyDevicePrefs, captureDevicePrefs, growthGuideSeen, markGrowthGuideSeen, mirrorDevicePrefs } from "./device-prefs.js";

const PHONE = "390x844@3";
const today = () => { const d = new Date(); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };

function used() {
  const storage = createFakeLocalStorage();
  storage.setItem("gi:v2:sound:muted", "1");
  storage.setItem("gi:v2:music:muted", "0");
  storage.setItem("greed-island:opening-speed:v2", "turbo");
  storage.setItem("gi:v2:announcements:seen", JSON.stringify(["2026-11-01", "2026-12-01"]));
  storage.setItem("gi:shop:seen-packs:v1", JSON.stringify(["basic", "rare"]));
  storage.setItem(`gi:v2:egg-claimed:${today()}:022`, "1");
  storage.setItem("gi:v2:egg-claimed:2020-1-1:022", "1");
  storage.setItem("greed-island:render-quality:v2", JSON.stringify({ mode: "low" }));
  storage.setItem("gi:unrelated", "private");
  markGrowthGuideSeen("local-1", storage);
  return storage;
}

test("An emptied device gets its settings and one-time marks back, for any profile id", () => {
  const text = captureDevicePrefs(used(), PHONE);
  assert.ok(new TextEncoder().encode(text).length < 1_000);
  assert.doesNotMatch(text, /private|2020-1-1|local-1/);
  const fresh = createFakeLocalStorage();
  assert.equal(growthGuideSeen("local-2", fresh), false);
  assert.equal(applyDevicePrefs(text, fresh, PHONE), true);
  assert.equal(fresh.getItem("gi:v2:sound:muted"), "1");
  assert.equal(fresh.getItem("greed-island:opening-speed:v2"), "turbo");
  assert.deepEqual(JSON.parse(fresh.getItem("gi:v2:announcements:seen")), ["2026-11-01", "2026-12-01"]);
  assert.equal(fresh.getItem(`gi:v2:egg-claimed:${today()}:022`), "1"); // no second reward today
  assert.equal(growthGuideSeen("local-2", fresh), true);
  assert.equal(captureDevicePrefs(fresh, PHONE), text); // stable, so nothing is sent again
});

test("What this device already chose wins, and seen marks only ever add up", () => {
  const mine = createFakeLocalStorage();
  mine.setItem("gi:v2:sound:muted", "0");
  mine.setItem("gi:shop:seen-packs:v1", JSON.stringify(["dorias"]));
  applyDevicePrefs(captureDevicePrefs(used(), PHONE), mine, "412x915@2.6");
  assert.equal(mine.getItem("gi:v2:sound:muted"), "0");
  assert.deepEqual(JSON.parse(mine.getItem("gi:shop:seen-packs:v1")).sort(), ["basic", "dorias", "rare"]);
  assert.equal(mine.getItem("greed-island:render-quality:v2"), null); // another phone model decides for itself
});

test("Damaged or foreign cloud text changes nothing", () => {
  const storage = createFakeLocalStorage();
  for (const text of [null, "", "{", "[]", "7", '{"s":"loud","o":"<b>","a":["<script>"],"g":2,"e":["x","022"]}']) {
    assert.equal(applyDevicePrefs(text, storage, PHONE), false);
  }
  assert.equal(storage.length, 0);
  assert.equal(captureDevicePrefs(storage, PHONE), null);
});

test("Settings are mirrored after a tap, only when they changed, and once more on leaving", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  const flush = async (ms) => { t.mock.timers.tick(ms); for (let i = 0; i < 8; i++) await Promise.resolve(); };
  const target = new EventTarget();
  const writes = [];
  let value = "cloud";
  let hide;
  let accepts = true;
  const stop = mirrorDevicePrefs({
    readPreferences: async () => "cloud",
    writePreferences: async (text) => { if (accepts) writes.push(text); return accepts; },
  }, { onHide: (fn) => { hide = fn; return () => { hide = null; }; }, capture: () => value, target });
  await flush(0);
  await flush(5_000);
  assert.deepEqual(writes, []);
  value = "muted";
  target.dispatchEvent(new Event("click"));
  await flush(1_500);
  assert.deepEqual(writes, ["muted"]);
  value = "loud";
  target.dispatchEvent(new Event("click"));
  await flush(2_000);
  assert.deepEqual(writes, ["muted"]); // bounded rate
  hide();
  await flush(0);
  assert.deepEqual(writes, ["muted", "loud"]);
  accepts = false;
  value = "fast";
  hide();
  await flush(0);
  accepts = true;
  await flush(60_000);
  assert.deepEqual(writes, ["muted", "loud", "fast"]);
  stop();
  assert.equal(hide, null);
});
