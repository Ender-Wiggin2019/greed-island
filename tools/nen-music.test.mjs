import test from "node:test";
import assert from "node:assert/strict";

import { createMusic } from "../experiments/nen-flow/music.js";

class FakeParam {
  constructor(value = 0) {
    this.value = value;
    this.calls = [];
  }

  setValueAtTime(value, at) {
    this.value = value;
    this.calls.push(["set", value, at]);
  }

  linearRampToValueAtTime(value, at) {
    this.value = value;
    this.calls.push(["ramp", value, at]);
  }

  setTargetAtTime(value, at, timeConstant) {
    this.value = value;
    this.calls.push(["target", value, at, timeConstant]);
  }

  cancelScheduledValues(at) {
    this.calls.push(["cancel", at]);
  }
}

class FakeNode {
  constructor(context) {
    this.context = context;
    this.connections = [];
    this.disconnected = false;
  }

  connect(node) {
    this.connections.push(node);
    return node;
  }

  disconnect() {
    this.disconnected = true;
  }
}

class FakeOscillator extends FakeNode {
  constructor(context) {
    super(context);
    this.frequency = new FakeParam();
    this.detune = new FakeParam();
    this.type = "sine";
    this.startAt = null;
    this.stopAt = null;
    this.onended = null;
  }

  start(at) {
    this.startAt = at;
    this.context.events.push({ node: this, kind: "start", at, role: this.nenMusicRole });
  }

  stop(at) {
    this.stopAt = at;
    this.context.events.push({ node: this, kind: "stop", at, role: this.nenMusicRole });
  }
}

class FakeBufferSource extends FakeNode {
  constructor(context) {
    super(context);
    this.buffer = null;
    this.startAt = null;
    this.stopAt = null;
    this.onended = null;
  }

  start(at) {
    this.startAt = at;
    this.context.events.push({ node: this, kind: "start", at, role: this.nenMusicRole });
  }

  stop(at) {
    this.stopAt = at;
    this.context.events.push({ node: this, kind: "stop", at, role: this.nenMusicRole });
  }
}

class FakeContext {
  static instances = [];

  constructor() {
    this.currentTime = 10;
    this.sampleRate = 44100;
    this.state = "running";
    this.destination = new FakeNode(this);
    this.events = [];
    this.nodes = [];
    FakeContext.instances.push(this);
  }

  createGain() {
    const node = new FakeNode(this);
    node.gain = new FakeParam();
    this.nodes.push(node);
    return node;
  }

  createOscillator() {
    const node = new FakeOscillator(this);
    this.nodes.push(node);
    return node;
  }

  createBiquadFilter() {
    const node = new FakeNode(this);
    node.frequency = new FakeParam();
    node.Q = new FakeParam();
    this.nodes.push(node);
    return node;
  }

  createBuffer(channels, length, sampleRate) {
    const data = Array.from({ length: channels }, () => new Float32Array(length));
    return {
      numberOfChannels: channels,
      length,
      sampleRate,
      getChannelData: (channel) => data[channel],
    };
  }

  createBufferSource() {
    const node = new FakeBufferSource(this);
    this.nodes.push(node);
    return node;
  }

  resume() {
    this.state = "running";
    return Promise.resolve();
  }

  close() {
    this.state = "closed";
    return Promise.resolve();
  }

  advance(seconds) {
    this.currentTime += seconds;
  }
}

const withEnvironment = async ({ audio = true, performanceNow = null }, fn) => {
  const hadAudio = Object.prototype.hasOwnProperty.call(globalThis, "AudioContext");
  const oldAudio = globalThis.AudioContext;
  const hadWebkit = Object.prototype.hasOwnProperty.call(globalThis, "webkitAudioContext");
  const oldWebkit = globalThis.webkitAudioContext;
  const oldPerformance = globalThis.performance;
  if (audio) globalThis.AudioContext = FakeContext;
  else {
    try {
      delete globalThis.AudioContext;
    } catch {
      globalThis.AudioContext = undefined;
    }
    try {
      delete globalThis.webkitAudioContext;
    } catch {
      globalThis.webkitAudioContext = undefined;
    }
  }
  if (performanceNow !== null) globalThis.performance = { now: performanceNow };
  try {
    return await fn();
  } finally {
    if (hadAudio) globalThis.AudioContext = oldAudio;
    else delete globalThis.AudioContext;
    if (hadWebkit) globalThis.webkitAudioContext = oldWebkit;
    else delete globalThis.webkitAudioContext;
    globalThis.performance = oldPerformance;
  }
};

test("music has a performance-clock fallback with a short negative lead", async () => {
  let now = 1000;
  await withEnvironment({ audio: false, performanceNow: () => now }, async () => {
    const music = createMusic();
    assert.equal(music.unlock(), false);
    assert.equal(music.start(120, 0), true);
    assert.ok(music.position() < 0);

    now += 500;
    assert.ok(Math.abs(music.position() - 0.91) < 0.04, `position ${music.position()}`);
    const held = music.position();
    assert.equal(music.pause(), true);
    now += 5000;
    assert.equal(music.position(), held);
    assert.equal(music.resume(), true);
    now += 250;
    assert.ok(Math.abs(music.position() - (held + 0.5)) < 0.04);
    music.stop();
    assert.equal(music.position(), 0);
    music.destroy();
  });
});

test("start schedules a warm four-beat arrangement on the exact audio grid", async () => {
  FakeContext.instances.length = 0;
  await withEnvironment({ audio: true }, async () => {
    const music = createMusic();
    assert.equal(music.unlock(), true);
    assert.equal(music.start(120, 0), true);
    const context = FakeContext.instances.at(-1);
    const starts = context.events.filter((event) => event.kind === "start");
    const roles = new Set(starts.map((event) => event.role));
    for (const role of ["kick", "snare", "hat", "bass", "melody", "harmony"]) assert.ok(roles.has(role), role);
    const beatZero = starts.find((event) => event.role === "kick").at;
    assert.ok(Math.abs(beatZero - (context.currentTime + 0.045)) < 0.002);
    assert.ok(music.position() < 0);
    context.advance(0.5);
    assert.ok(Math.abs(music.position() - 0.91) < 0.01);
    music.destroy();
  });
});

test("three stages change the arrangement without removing the pulse", async () => {
  await withEnvironment({ audio: true }, async () => {
    const signatures = [];
    for (const level of [0, 1, 2]) {
      FakeContext.instances.length = 0;
      const music = createMusic();
      music.start(108, level);
      const context = FakeContext.instances.at(-1);
      signatures.push(new Set(context.events.filter((event) => event.kind === "start").map((event) => event.role)));
      assert.ok(signatures.at(-1).has("kick"));
      assert.ok(signatures.at(-1).has("snare"));
      assert.ok(signatures.at(-1).has("hat"));
      music.destroy();
    }
    assert.ok(signatures[1].has("counter"));
    assert.ok(signatures[2].has("arp"));
    assert.notDeepEqual([...signatures[0]].sort(), [...signatures[1]].sort());
    assert.notDeepEqual([...signatures[1]].sort(), [...signatures[2]].sort());
  });
});

test("pause and resume preserve the same beat, while stop and restart reset it", async () => {
  await withEnvironment({ audio: true }, async () => {
    const music = createMusic();
    music.start(100, 1);
    const context = FakeContext.instances.at(-1);
    context.advance(1.23);
    const before = music.position();
    assert.equal(music.pause(), true);
    assert.ok(Math.abs(music.position() - before) < 0.001);
    context.advance(4);
    assert.ok(Math.abs(music.position() - before) < 0.001);
    assert.equal(music.resume(), true);
    assert.ok(Math.abs(music.position() - before) < 0.001);
    music.stop();
    assert.equal(music.position(), 0);
    music.start(100, 2);
    assert.ok(music.position() < 0);
    music.destroy();
  });
});

test("mute gates the bus and all requested feedback names stay restrained and safe", async () => {
  await withEnvironment({ audio: true }, async () => {
    const music = createMusic();
    music.start(112, 2);
    const context = FakeContext.instances.at(-1);
    assert.equal(music.setMuted(true), true);
    for (const kind of ["tap", "perfect", "good", "miss", "focus", "number", "win", "retry", "flip", "steal", "block"])
      assert.equal(music.fx(kind), false, kind);
    assert.equal(music.setMuted(false), false);
    for (const kind of ["tap", "perfect", "good", "miss", "focus", "number", "win", "retry", "flip", "steal", "block"])
      assert.equal(music.fx(kind), true, kind);
    assert.equal(music.fx("unknown"), false);
    assert.ok(context.events.some((event) => event.role === "fx-perfect"));
    music.destroy();
  });
});

test("14 / 15 beat exchanges never start a voice on or after the ending beat", async () => {
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  await withEnvironment({ audio: true }, async () => {
    for (const endBeat of [14, 15]) {
      FakeContext.instances.length = 0;
      const music = createMusic();
      music.start(80, 1, endBeat, 1);
      const context = FakeContext.instances.at(-1);

      // Move the fake audio clock through the exchange while allowing the
      // real look-ahead callback to run.  This keeps the test close to the
      // browser's scheduling model without waiting eleven wall-clock seconds.
      for (let step = 0; step < 12; step += 1) {
        context.advance(1.1);
        await wait(85);
      }
      const firstKick = context.events.find((event) => event.kind === "start" && event.role === "kick");
      assert.ok(firstKick, "the first downbeat should be scheduled");
      const starts = context.events.filter((event) => event.kind === "start" && !String(event.role).startsWith("fx-"));
      const latestBeat = Math.max(...starts.map((event) => (event.at - firstKick.at) / (60 / 80)));
      assert.ok(latestBeat < endBeat - 0.0001, `${endBeat} beat exchange leaked start at ${latestBeat}`);

      const count = context.events.length;
      context.advance(4);
      await wait(120);
      assert.equal(context.events.length, count, "finished exchange should have no polling or late voices");
      music.destroy();
    }
  });
});

test("round two and three rotate the motif and add only a small arrangement colour", async () => {
  await withEnvironment({ audio: true }, async () => {
    const signatures = [];
    for (const round of [1, 2, 3]) {
      FakeContext.instances.length = 0;
      const music = createMusic();
      music.start(78, 0, 15, round);
      const context = FakeContext.instances.at(-1);
      signatures.push(new Set(context.events.filter((event) => event.kind === "start").map((event) => event.role)));
      assert.ok(signatures.at(-1).has("kick"));
      assert.ok(signatures.at(-1).has("snare"));
      assert.ok(signatures.at(-1).has("hat"));
      music.destroy();
    }
    assert.ok(signatures[1].has("round-counter"));
    assert.ok(signatures[2].has("round-glint"));
    assert.notDeepEqual([...signatures[0]].sort(), [...signatures[1]].sort());
    assert.notDeepEqual([...signatures[1]].sort(), [...signatures[2]].sort());
  });
});

test("setPhase keeps the transport running, ducks only the song bus, and restores later rounds", async () => {
  await withEnvironment({ audio: true }, async () => {
    const music = createMusic();
    music.start(78, 1, Infinity, 1);
    const context = FakeContext.instances.at(-1);
    const master = context.nodes.find((node) => node.nenMusicRole === "master");
    const song = context.nodes.find((node) => node.nenMusicRole === "music-bus");
    assert.ok(master?.gain && song?.gain);
    const before = music.position();
    const startsBeforePhase = context.events.length;

    assert.equal(music.setPhase("cards", 2), true);
    context.advance(0.25);
    assert.ok(music.position() > before, "phase change must not reset the clock");
    assert.ok(song.gain.value < master.gain.value, "card choice should duck only the song bus");
    const cardStarts = context.events
      .slice(startsBeforePhase)
      .filter((event) => event.kind === "start" && !String(event.role).startsWith("fx-"));
    assert.equal(cardStarts.some((event) => /melody|counter|spark|arp|pluck|round-/.test(event.role)), false);
    const masterBeforeFx = master.gain.value;
    assert.equal(music.fx("steal"), true);
    assert.equal(master.gain.value, masterBeforeFx, "FX must stay on the unducked master bus");

    assert.equal(music.setPhase("play", 3), true);
    assert.equal(song.gain.value, 1);
    assert.ok(context.events.some((event) => event.kind === "start" && event.role === "round-glint"));
    assert.equal(music.setPhase("not-a-phase", 1), false);
    music.destroy();
  });
});

test("destroy is idempotent and leaves no scheduler work behind", async () => {
  await withEnvironment({ audio: true }, async () => {
    const music = createMusic();
    music.start(108, 0);
    assert.equal(music.destroy(), true);
    assert.equal(music.destroy(), false);
    assert.equal(music.position(), 0);
    assert.equal(music.start(108, 1), false);
    assert.equal(music.pause(), false);
    assert.equal(music.resume(), false);
    assert.equal(music.fx("tap"), false);
  });
});

test("the audible position includes device latency without rewinding on resume", async () => {
  await withEnvironment({ audio: true }, async () => {
    const music = createMusic();
    music.unlock();
    const ctx = FakeContext.instances.at(-1);
    ctx.outputLatency = 0.08;
    music.start(120, 1, 36);
    ctx.advance(0.625);
    assert.ok(Math.abs(music.position() - 1) < 1e-6);
    music.pause();
    ctx.advance(3);
    music.resume();
    ctx.advance(0.05);
    assert.ok(Math.abs(music.position() - 1) < 1e-6);
    ctx.advance(0.53);
    assert.ok(Math.abs(music.position() - 2) < 1e-6);
    music.destroy();
  });
});

test("the lookahead scheduler stops at the final bar so a new kick never leaks into the results", async () => {
  await withEnvironment({ audio: true }, async () => {
    const music = createMusic();
    music.start(120, 2, 4);
    const ctx = FakeContext.instances.at(-1);
    const count = () => ctx.events.filter((e) => e.kind === "start" && e.role === "kick").length;
    const first = count();
    assert.ok(first > 0);
    ctx.advance(1.75);
    await new Promise((resolve) => setTimeout(resolve, 110));
    assert.equal(count(), first);
    music.destroy();
  });
});
