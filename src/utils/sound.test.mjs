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

function eventSurface() {
  const listeners = new Map();
  return {
    hidden: false,
    addEventListener(type, listener) {
      const bucket = listeners.get(type) || new Set();
      bucket.add(listener);
      listeners.set(type, bucket);
    },
    dispatchEvent(event) {
      const type = typeof event === "string" ? event : event.type;
      for (const listener of listeners.get(type) || []) listener({ type, target: this });
    },
  };
}

function audioParam(value = 0) {
  return {
    value,
    setValueAtTime(next) { this.value = next; },
    setTargetAtTime(next) { this.value = next; },
    linearRampToValueAtTime(next) { this.value = next; },
    exponentialRampToValueAtTime(next) { this.value = next; },
    cancelScheduledValues() {},
  };
}

function audioNode(extra = {}) {
  return { connect() {}, ...extra };
}

function lifecycleBrowser(t, storage) {
  const window = eventSurface();
  const document = eventSurface();
  const contexts = [];
  const makeBuffer = (sampleRate = 1000, length = 1000) => ({
    sampleRate,
    length,
    duration: length / sampleRate,
    numberOfChannels: 1,
    getChannelData: () => new Float32Array(length),
  });
  class FakeAudioContext {
    constructor() {
      this.state = "running";
      this.currentTime = 0;
      this.sampleRate = 1000;
      this.destination = audioNode();
      this.resumeCalls = 0;
      this.bgmStarts = 0;
      this.resumePending = false;
      this.resumeResolvers = [];
      contexts.push(this);
    }

    createGain() { return audioNode({ gain: audioParam(1) }); }
    createWaveShaper() { return audioNode({ curve: null, oversample: "none" }); }
    createDynamicsCompressor() {
      return audioNode({
        threshold: audioParam(-14), knee: audioParam(18), ratio: audioParam(4),
        attack: audioParam(0.006), release: audioParam(0.16),
      });
    }
    createConvolver() { return audioNode({ buffer: null }); }
    createBiquadFilter() {
      return audioNode({ type: "lowpass", frequency: audioParam(4800), Q: audioParam(0.7) });
    }
    createStereoPanner() { return audioNode({ pan: audioParam(0) }); }
    createOscillator() {
      return audioNode({
        type: "sine",
        frequency: audioParam(440),
        start() {},
        stop() {},
      });
    }
    createBufferSource() {
      const ctx = this;
      return audioNode({
        playbackRate: audioParam(1),
        start() { ctx.bgmStarts += 1; },
        stop() {},
      });
    }
    createBuffer(channels, length, sampleRate) {
      return { ...makeBuffer(sampleRate, length), numberOfChannels: channels };
    }
    decodeAudioData(_buffer, resolve) { resolve(makeBuffer()); }
    resume() {
      this.resumeCalls += 1;
      if (this.resumePending) {
        return new Promise((resolve) => this.resumeResolvers.push(() => {
          this.state = "running";
          this.onstatechange?.();
          resolve();
        }));
      }
      this.state = "running";
      this.onstatechange?.();
      return Promise.resolve();
    }
    resolveResumes() {
      const resolvers = this.resumeResolvers.splice(0);
      for (const resolve of resolvers) resolve();
    }
  }
  window.AudioContext = FakeAudioContext;

  const originalFetch = Object.getOwnPropertyDescriptor(globalThis, "fetch");
  Object.defineProperty(globalThis, "fetch", {
    configurable: true,
    value: async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(1) }),
  });
  for (const [name, value] of Object.entries({ window, document, localStorage: storage })) {
    const original = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { configurable: true, value });
    t.after(() => {
      if (original) Object.defineProperty(globalThis, name, original);
      else delete globalThis[name];
    });
  }
  t.after(() => {
    if (originalFetch) Object.defineProperty(globalThis, "fetch", originalFetch);
    else delete globalThis.fetch;
  });
  return { window, document, contexts };
}

function flushTasks() {
  return new Promise((resolve) => setImmediate(resolve));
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

test("BGM recovers after WebView foreground events without duplicating playback or undoing mute", async (t) => {
  const values = new Map([[SOUND, "0"], [MUSIC, "0"]]);
  const env = lifecycleBrowser(t, {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  });
  const sound = await reloadSound();
  sound.setSoundMuted(false);
  sound.playArrivalChime();
  await flushTasks();
  await flushTasks();

  const ctx = env.contexts[0];
  assert.equal(ctx.bgmStarts, 1);

  // Some WebViews only emit blur/focus while the page remains visible. A
  // suspended context must resume once, and one replacement loop must start.
  env.window.dispatchEvent("blur");
  ctx.state = "suspended";
  env.window.dispatchEvent("focus");
  env.window.dispatchEvent("focus");
  await flushTasks();
  assert.equal(ctx.resumeCalls, 1);
  assert.equal(ctx.bgmStarts, 2);

  // Foreground notifications never override an intentional music mute, while
  // turning music back on resumes the loop exactly once.
  sound.setMusicMuted(true);
  env.window.dispatchEvent("pageshow");
  env.document.dispatchEvent("visibilitychange");
  assert.equal(ctx.bgmStarts, 2);
  sound.setMusicMuted(false);
  assert.equal(ctx.bgmStarts, 3);
});

test("A pending resume cannot swallow the next app switch or a user gesture", async (t) => {
  const env = lifecycleBrowser(t, { getItem: () => "0" });
  const sound = await reloadSound();
  sound.ensureAudioUnlocked();
  await flushTasks();
  const ctx = env.contexts[0];
  ctx.resumePending = true;
  for (let n = 0; n < 3; n++) {
    env.document.hidden = true;
    env.document.dispatchEvent("visibilitychange");
    ctx.state = n === 2 ? "interrupted" : "suspended";
    env.document.hidden = false;
    env.document.dispatchEvent("visibilitychange");
    env.window.dispatchEvent("pageshow");
  }
  assert.equal(ctx.resumeCalls, 3);
  env.window.dispatchEvent("pointerdown");
  env.window.dispatchEvent("touchstart");
  assert.equal(ctx.resumeCalls, 4);
  ctx.resolveResumes();
  await flushTasks();
  assert.equal(ctx.bgmStarts, 2);

  sound.setSoundMuted(true);
  ctx.state = "suspended";
  env.window.dispatchEvent("focus");
  env.window.dispatchEvent("keydown");
  assert.equal(ctx.resumeCalls, 4);
});

test("Returning during a rhythm match leaves its score in control", async (t) => {
  const env = lifecycleBrowser(t, { getItem: () => "0" });
  const sound = await reloadSound();
  sound.ensureAudioUnlocked();
  await flushTasks();
  const ctx = env.contexts[0];
  const release = sound.suspendIslandMusic();
  env.window.dispatchEvent("pagehide");
  ctx.state = "suspended";
  env.window.dispatchEvent("pageshow");
  await flushTasks();
  assert.equal(ctx.bgmStarts, 1);
  release();
  assert.equal(ctx.bgmStarts, 2);
});

test("Toy resumes once after delayed host suspension and ignores callbacks after disposal", async (t) => {
  const env = lifecycleBrowser(t, { getItem: () => "0" });
  const sound = await reloadSound();
  sound.ensureAudioUnlocked();
  await flushTasks();
  const ctx = env.contexts[0];
  const callbacks = {};
  const unbind = sound.bindPlatformAudio({
    onHide: (fn) => { callbacks.hide = fn; return () => { delete callbacks.hide; }; },
    onShow: (fn) => { callbacks.show = fn; return () => { delete callbacks.show; }; },
  });
  let finishSuspend;
  ctx.suspend = () => new Promise((resolve) => {
    finishSuspend = () => {
      ctx.state = "suspended";
      ctx.onstatechange?.();
      resolve();
    };
  });
  callbacks.hide();
  callbacks.show();
  finishSuspend();
  await flushTasks();
  assert.equal(ctx.state, "running");
  assert.equal(ctx.resumeCalls, 1);
  assert.equal(ctx.bgmStarts, 2);

  callbacks.hide();
  finishSuspend();
  await flushTasks();
  assert.equal(ctx.state, "suspended");
  callbacks.show();
  env.window.dispatchEvent("focus");
  await flushTasks();
  assert.equal(ctx.state, "running");
  assert.equal(ctx.bgmStarts, 3);

  callbacks.hide();
  callbacks.show();
  unbind();
  finishSuspend();
  await flushTasks();
  assert.deepEqual(callbacks, {});
  assert.equal(ctx.state, "suspended");
});
