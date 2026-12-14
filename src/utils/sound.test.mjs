import test from "node:test";
import assert from "node:assert/strict";

const SOUND = "gi:v2:sound:muted";
const MUSIC = "gi:v2:music:muted";
let loadId = 0;

// Re-import to simulate a new tab reading the same device settings.
function reloadSound() {
  return import("./sound.js?tab=" + ++loadId);
}

function browser(t, storage) {
  let contexts = 0;
  const window = {
    AudioContext: class {
      constructor() {
        contexts++;
        throw new Error("Audio unavailable");
      }
    },
  };
  for (const [name, value] of Object.entries({ window, localStorage: storage })) {
    const original = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { configurable: true, value });
    t.after(() => {
      if (original) Object.defineProperty(globalThis, name, original);
      else delete globalThis[name];
    });
  }
  return () => contexts;
}

test("V2 stays silent before a valid choice, including Book! deep links and hover preloads", async (t) => {
  const values = new Map([["gi:sound:muted", "0"]]);
  const contexts = browser(t, { getItem: key => values.get(key) ?? null });
  for (const invalid of [null, "unexpected"]) {
    values.set(SOUND, invalid);
    const sound = await reloadSound();
    assert.equal(sound.hasSoundChoice(), false);
    assert.equal(sound.isSoundMuted(), true);
    sound.setMusicScene("book");
    sound.preloadBookVoice();
    sound.playBookSummon();
    sound.playBookMaterialize();
    sound.playBookOpen();
    sound.playClick();
    assert.equal(sound.ensureAudioUnlocked(), false);
    assert.equal(contexts(), 0);
  }
});

test("silent entry counts as a choice and the HUD switch updates it without changing music or v1", async (t) => {
  const values = new Map([[MUSIC, "1"], ["gi:sound:muted", "1"]]);
  const contexts = browser(t, { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) });
  const sound = await reloadSound();
  const choices = [];
  sound.subscribeSound(() => choices.push(sound.hasSoundChoice()));
  sound.setSoundMuted(true);
  assert.deepEqual(choices, [true]);
  const quiet = await reloadSound();
  assert.equal(quiet.hasSoundChoice(), true);
  assert.equal(quiet.isSoundMuted(), true);
  quiet.preloadBookVoice();
  quiet.playPageTurn();
  assert.equal(contexts(), 0);
  quiet.toggleSoundMuted();
  assert.equal(contexts(), 1);
  const enabled = await reloadSound();
  assert.equal(enabled.hasSoundChoice(), true);
  assert.equal(enabled.isSoundMuted(), false);
  assert.equal(enabled.isMusicMuted(), true);
  assert.equal(values.get("gi:sound:muted"), "1");
});

test("blocked storage allows an in-memory choice and defaults to silence again on reload", async (t) => {
  const blocked = () => { throw new Error("Storage blocked"); };
  const contexts = browser(t, { getItem: blocked, setItem: blocked });
  const sound = await reloadSound();
  assert.equal(sound.hasSoundChoice(), false);
  sound.setSoundMuted(false);
  assert.equal(sound.hasSoundChoice(), true);
  sound.playArrivalChime();
  assert.equal(contexts(), 1);
  const next = await reloadSound();
  assert.equal(next.hasSoundChoice(), false);
  assert.equal(next.isSoundMuted(), true);
});
