/* Procedural Web Audio tactile SFX + Master Bus + looped BGM.
 * Graceful fallback when AudioContext is unavailable.
 *
 * Audio graph:
 *   SFX/Instruments -> StereoPanner -> [Dry Bus + Algorithmic Wooden-Room Convolver]
 *                                   -> Warm Soft-Clipper -> DynamicsCompressor -> Master -> Destination
 *
 * Includes:
 *   - 120ms Audio Vacuum ducking right before dramatic impacts (SS/Alt breakthroughs, Reflect crits, Extraction).
 *   - Recorded "Lantern-Lit Card Shop" BGM loop, coloured per scene (warm in Book!, semitone pitch escalation on Risk Dice streaks).
 */

import { assetUrl } from "../../shared/pwa/assets.js";

const STORAGE_KEY = "gi:v2:sound:muted";
const MUSIC_STORAGE_KEY = "gi:v2:music:muted";
const MASTER_LEVEL = 0.95;

let audioCtx = null;
let noiseBuffer = null;
let bus = null;
let resumeAttempt = null;
let audioInBackground = false;
// Only an explicit choice (including the existing HUD switch) permits audio.
let soundChosen = false;
let muted = true;
let musicMuted = false;

function readSaved() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    soundChosen = saved === "1" || saved === "0";
    muted = saved !== "0";
    musicMuted = localStorage.getItem(MUSIC_STORAGE_KEY) === "1";
  } catch {
    // Private browsing: keep the choice in memory for this page.
  }
}
readSaved();

const listeners = new Set();
const musicListeners = new Set();

/** The saved choice was just restored from the cloud. */
export function reloadSoundSettings() {
  readSaved();
  for (const fn of listeners) fn(muted);
  for (const fn of musicListeners) fn(musicMuted);
}

export function hasSoundChoice() {
  return soundChosen;
}

export function isSoundMuted() {
  return muted;
}

export function setSoundMuted(next) {
  soundChosen = true;
  muted = Boolean(next);
  try {
    localStorage.setItem(STORAGE_KEY, muted ? "1" : "0");
  } catch {
    /* ignore */
  }
  // Silence already scheduled notes, voice and reverb tails as well as new SFX.
  if (bus) bus.masterGain.gain.setTargetAtTime(muted ? 0 : MASTER_LEVEL, bus.ctx.currentTime, 0.003);
  syncBgmState();
  for (const fn of listeners) fn(muted);
}

export function toggleSoundMuted() {
  setSoundMuted(!muted);
  if (!muted) playClick();
  return muted;
}

export function subscribeSound(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function isMusicMuted() {
  return musicMuted;
}

export function setMusicMuted(next) {
  musicMuted = Boolean(next);
  try {
    localStorage.setItem(MUSIC_STORAGE_KEY, musicMuted ? "1" : "0");
  } catch {
    /* ignore */
  }
  syncBgmState();
  for (const fn of musicListeners) fn(musicMuted);
}

export function toggleMusicMuted() {
  setMusicMuted(!musicMuted);
  if (!musicMuted && !muted) {
    ensureAudioUnlocked();
    playClick();
  }
  return musicMuted;
}

export function subscribeMusic(fn) {
  musicListeners.add(fn);
  return () => musicListeners.delete(fn);
}

function createWarmCurve() {
  const n = 512;
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    curve[i] = Math.tanh(x * 1.45) / Math.tanh(1.45);
  }
  return curve;
}

function createWoodenRoomIR(ctx) {
  const duration = 0.44;
  const length = Math.floor(ctx.sampleRate * duration);
  const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < length; i++) {
      const t = i / length;
      const decay = Math.pow(1 - t, 2.75);
      const early = i < ctx.sampleRate * 0.03 ? 0.55 : 1;
      const white = Math.random() * 2 - 1;
      // Gentle warm low-pass for cozy wooden apothecary room resonance
      lp = lp * 0.72 + white * 0.28;
      data[i] = lp * decay * early * 0.42;
    }
  }
  return impulse;
}

function initMasterBus(ctx) {
  if (bus && bus.ctx === ctx) return bus;
  const sfxIn = ctx.createGain();
  const bgmIn = ctx.createGain();
  const dryGain = ctx.createGain();
  const wetGain = ctx.createGain();
  const bgmDuck = ctx.createGain();
  const masterGain = ctx.createGain();

  dryGain.gain.value = 0.9;
  wetGain.gain.value = 0.2;
  bgmDuck.gain.value = 1;
  masterGain.gain.value = MASTER_LEVEL;

  const shaper = ctx.createWaveShaper();
  shaper.curve = createWarmCurve();
  shaper.oversample = "2x";

  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.value = -14;
  compressor.knee.value = 18;
  compressor.ratio.value = 4;
  compressor.attack.value = 0.006;
  compressor.release.value = 0.16;

  let convolver = null;
  try {
    convolver = ctx.createConvolver();
    convolver.buffer = createWoodenRoomIR(ctx);
  } catch {
    convolver = null;
  }

  // SFX routing
  sfxIn.connect(dryGain);
  dryGain.connect(shaper);
  if (convolver) {
    sfxIn.connect(convolver);
    convolver.connect(wetGain);
    wetGain.connect(shaper);
  }

  // BGM routing (slightly wetter & warm low-passed through duck bus)
  const bgmFilter = ctx.createBiquadFilter();
  bgmFilter.type = "lowpass";
  bgmFilter.frequency.value = 4800;
  bgmFilter.Q.value = 0.7;

  bgmIn.connect(bgmFilter);
  bgmFilter.connect(bgmDuck);
  bgmDuck.connect(shaper);
  if (convolver) {
    const bgmWet = ctx.createGain();
    // One shared return. Attenuate the music send without doubling the SFX tail.
    bgmWet.gain.value = 0.35;
    bgmDuck.connect(bgmWet);
    bgmWet.connect(convolver);
  }

  shaper.connect(compressor);
  compressor.connect(masterGain);
  masterGain.connect(ctx.destination);

  bus = { ctx, sfxIn, bgmIn, bgmDuck, bgmFilter, masterGain };
  return bus;
}

export function getCtx() {
  if (muted) return null;
  if (typeof window === "undefined") return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    try {
      audioCtx = new Ctx();
      audioCtx.onstatechange = syncBgmState;
    } catch {
      return null;
    }
  }
  initMasterBus(audioCtx);
  if (audioCtx.state === "suspended" || audioCtx.state === "interrupted") resumeAudioForForeground();
  return audioCtx;
}

export function ensureAudioUnlocked() {
  const ctx = getCtx();
  if (ctx) syncBgmState();
  return Boolean(ctx);
}

function getNoiseBuffer(ctx) {
  if (noiseBuffer && noiseBuffer.sampleRate === ctx.sampleRate) return noiseBuffer;
  const len = Math.floor(ctx.sampleRate * 1.4);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  noiseBuffer = buf;
  return buf;
}

export function connectToSfx(ctx, node, pan = 0) {
  const target = bus?.sfxIn || ctx.destination;
  if (pan && typeof ctx.createStereoPanner === "function") {
    const panner = ctx.createStereoPanner();
    panner.pan.value = Math.max(-0.9, Math.min(0.9, pan));
    node.connect(panner);
    panner.connect(target);
  } else {
    node.connect(target);
  }
}

/* 120ms Audio Vacuum: drops BGM instantaneously right before massive reveals/impacts */
export function triggerAudioVacuum(durationMs = 135, level = 0.02) {
  if (!audioCtx || !bus) return;
  const t0 = audioCtx.currentTime;
  const dur = Math.max(0.06, durationMs / 1000);
  try {
    bus.bgmDuck.gain.cancelScheduledValues(t0);
    bus.bgmDuck.gain.setValueAtTime(Math.max(0.05, bus.bgmDuck.gain.value), t0);
    bus.bgmDuck.gain.exponentialRampToValueAtTime(level, t0 + 0.025);
    bus.bgmDuck.gain.setValueAtTime(level, t0 + dur);
    bus.bgmDuck.gain.linearRampToValueAtTime(1.0, t0 + dur + 0.45);
  } catch {
    /* ignore */
  }
}

function playTone(ctx, {
  freq = 440,
  endFreq = null,
  type = "sine",
  start = 0,
  duration = 0.14,
  gain = 0.08,
  attack = 0.008,
  pan = 0,
  target = null,
  filterFreq = null,
}) {
  const t0 = ctx.currentTime + start;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(Math.max(20, freq), t0);
  if (endFreq != null) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + duration);
  }
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.linearRampToValueAtTime(gain, t0 + Math.min(attack, duration * 0.8));
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

  let out = osc;
  if (filterFreq) {
    const f = ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.setValueAtTime(filterFreq, t0);
    osc.connect(f);
    out = f;
  }
  out.connect(g);
  if (target) {
    g.connect(target);
  } else {
    connectToSfx(ctx, g, pan);
  }
  osc.start(t0);
  osc.stop(t0 + duration + 0.03);
  return { osc, envelope: g.gain };
}

function playFilteredNoise(ctx, {
  start = 0,
  duration = 0.12,
  gain = 0.06,
  freq = 2400,
  endFreq = null,
  q = 1.6,
  type = "bandpass",
  attack = 0.01,
  pan = 0,
  target = null,
}) {
  const t0 = ctx.currentTime + start;
  const src = ctx.createBufferSource();
  src.buffer = getNoiseBuffer(ctx);
  const filter = ctx.createBiquadFilter();
  filter.type = type;
  filter.frequency.setValueAtTime(Math.max(60, freq), t0);
  if (endFreq != null) {
    filter.frequency.exponentialRampToValueAtTime(Math.max(80, endFreq), t0 + duration);
  }
  filter.Q.setValueAtTime(q, t0);

  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.linearRampToValueAtTime(gain, t0 + Math.min(attack, duration * 0.7));
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

  src.connect(filter);
  filter.connect(g);
  if (target) {
    g.connect(target);
  } else {
    connectToSfx(ctx, g, pan);
  }
  src.start(t0, Math.random() * 0.3, duration + 0.03);
}

/* ============================================================================
 * BGM · "Lantern-Lit Card Shop" (recorded loop, /audio/lantern-lit-card-shop-loop.mp3)
 * One decoded buffer looped through the BGM bus, so the scene filter, the
 * pre-impact audio vacuum and the master compressor all still apply. Scenes
 * colour the same track instead of switching songs:
 *   shop   open and bright          book   warmer (low-passed)
 *   dice   pitch climbs a semitone per Risky Dice streak step
 * ============================================================================ */

const BGM_URL = "/audio/lantern-lit-card-shop-loop.mp3";
const BGM_LEVEL = 0.21;
const BGM_FADE_IN = 1.4;
const BGM_FADE_OUT = 0.35;

const bgmState = {
  scene: "shop", // "shop" | "book" | "expedition" | "clash" | "dice" | "bomber"
  heat: 0,
  streak: 0,
  running: false,
  lifecycleBound: false,
  buffer: null,
  loading: null,
  source: null,
  gain: null,
  loopStart: 0,
  loopEnd: 0,
  startedAt: 0,
  offset: 0,
};

/* MP3 encoder delay/padding decodes as digital silence at the ends: trim it
 * (only exact-zero runs shorter than 120 ms) so the loop has no gap. */
function findLoopPoints(buffer) {
  const limit = Math.floor(buffer.sampleRate * 0.12);
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i));
  const silent = (i) => channels.every((data) => Math.abs(data[i]) < 1e-5);
  let head = 0;
  while (head < limit && head < buffer.length && silent(head)) head += 1;
  let tail = buffer.length - 1;
  while (buffer.length - 1 - tail < limit && tail > head && silent(tail)) tail -= 1;
  if (head >= limit) head = 0;
  if (buffer.length - 1 - tail >= limit) tail = buffer.length - 1;
  return { loopStart: head / buffer.sampleRate, loopEnd: (tail + 1) / buffer.sampleRate };
}

// A WebView may finish suspending the audio hardware after the host has
// already sent onShow. Recheck that transition without waking a hidden page.
export function bindPlatformAudio(lifecycle) {
  if (!lifecycle) return;
  let inBackground = false;
  const offHide = lifecycle.onHide(() => {
    inBackground = true;
    pauseAudioForBackground();
    const ctx = audioCtx;
    if (ctx?.state !== "running") return;
    try {
      void ctx.suspend().then(() => {
        if (!inBackground && ctx === audioCtx) resumeAudioForForeground();
      }).catch(() => {});
    } catch {
      // Some hosts don't support explicit suspension.
    }
  });
  const offShow = lifecycle.onShow(() => {
    inBackground = false;
    resumeAudioForForeground();
  });
  return () => {
    inBackground = true;
    offHide();
    offShow();
  };
}

function loadBgm(ctx) {
  if (bgmState.buffer || bgmState.loading || typeof fetch !== "function") return bgmState.loading;
  bgmState.loading = fetch(assetUrl(BGM_URL))
    .then((res) => (res.ok ? res.arrayBuffer() : Promise.reject(new Error("bgm"))))
    .then((buf) => new Promise((resolve, reject) => ctx.decodeAudioData(buf, resolve, reject)))
    .then((decoded) => {
      bgmState.buffer = decoded;
      Object.assign(bgmState, findLoopPoints(decoded));
      bgmState.loading = null;
      syncBgmState();
      return decoded;
    })
    .catch(() => {
      bgmState.loading = null;
      return null;
    });
  return bgmState.loading;
}

function sceneCutoff(scene) {
  if (scene === "book") return 2400;
  if (scene === "bomber" || scene === "clash") return 7000;
  return 16000;
}

function scenePlaybackRate() {
  const streak = Math.max(0, Math.min(7, Number(bgmState.streak) || 0));
  return bgmState.scene === "dice" && streak > 0 ? Math.pow(2, streak / 12) : 1;
}

function applyBgmScene() {
  if (!audioCtx || !bus) return;
  const t = audioCtx.currentTime;
  try {
    bus.bgmFilter.frequency.setTargetAtTime(sceneCutoff(bgmState.scene), t, 0.3);
    if (bgmState.source) bgmState.source.playbackRate.setTargetAtTime(scenePlaybackRate(), t, 0.12);
  } catch {
    /* ignore */
  }
}

function startBgmLoop() {
  if (bgmState.running || !audioCtx || audioCtx.state !== "running" || !bus) return;
  if (!bgmState.buffer) {
    void loadBgm(audioCtx);
    return;
  }
  const ctx = audioCtx;
  const src = ctx.createBufferSource();
  src.buffer = bgmState.buffer;
  src.loop = true;
  src.loopStart = bgmState.loopStart;
  src.loopEnd = bgmState.loopEnd || bgmState.buffer.duration;
  src.playbackRate.value = scenePlaybackRate();
  const g = ctx.createGain();
  const t0 = ctx.currentTime;
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.linearRampToValueAtTime(BGM_LEVEL, t0 + BGM_FADE_IN);
  src.connect(g);
  g.connect(bus.bgmIn);
  // Resume where the loop left off (page hidden / music toggled).
  const span = Math.max(0.1, src.loopEnd - src.loopStart);
  const offset = src.loopStart + (((bgmState.offset - src.loopStart) % span) + span) % span;
  src.start(t0, offset);
  bgmState.source = src;
  bgmState.gain = g;
  bgmState.startedAt = t0 - (offset - src.loopStart);
  bgmState.running = true;
  src.onended = () => {
    // A loop normally never ends. If the browser tears it down during an
    // interruption, clear the guard so the next foreground event can create
    // one replacement source. Ignore an older source finishing its fade-out.
    if (bgmState.source !== src) return;
    bgmState.running = false;
    bgmState.source = null;
    bgmState.gain = null;
  };
  applyBgmScene();
}

function stopBgmLoop(immediate = false) {
  const { source, gain } = bgmState;
  bgmState.running = false;
  bgmState.source = null;
  bgmState.gain = null;
  if (!source || !audioCtx) return;
  const t = audioCtx.currentTime;
  bgmState.offset = bgmState.loopStart + Math.max(0, t - bgmState.startedAt);
  try {
    // A suspended context freezes its clock. A queued fade would play the
    // old loop on top of the replacement when the player returns.
    if (immediate) {
      source.stop(t);
      source.disconnect?.();
      return;
    }
    gain.gain.cancelScheduledValues(t);
    gain.gain.setValueAtTime(Math.max(0.0001, gain.gain.value), t);
    gain.gain.linearRampToValueAtTime(0.0001, t + BGM_FADE_OUT);
    source.stop(t + BGM_FADE_OUT + 0.05);
  } catch {
    /* ignore */
  }
}

// A rhythm battle has a separate, tempo-locked score. Keep the island
// loop at its current offset and preserve the player's audio preferences.
let scoreOwners = 0;
export function suspendIslandMusic() {
  scoreOwners += 1;
  syncBgmState();
  let released = false;
  return () => {
    if (released) return;
    released = true;
    scoreOwners -= 1;
    syncBgmState();
  };
}

function pauseAudioForBackground() {
  audioInBackground = true;
  // Rapid app switching can suspend again while the last resume is pending.
  // That old promise must not block the next real foreground transition.
  resumeAttempt = null;
  stopBgmLoop(true);
}

export function resumeAudioForForeground(event) {
  if (typeof document !== "undefined" && document.hidden) return;
  audioInBackground = false;
  if (muted || !audioCtx) return;
  if (audioCtx.state === "running") {
    syncBgmState();
    return;
  }
  // Safari and embedded WebViews can report an interrupted audio session.
  if (audioCtx.state !== "suspended" && audioCtx.state !== "interrupted") return;
  const gesture = ["pointerdown", "touchstart", "keydown"].includes(event?.type);
  // Hosts can send show, focus and pageshow together. Coalesce them, but
  // let a real gesture retry immediately if autoplay is awaiting permission.
  const now = Date.now();
  if (resumeAttempt && now - resumeAttempt.time < 2000 && !(gesture && !resumeAttempt.gesture)) return;
  const attempt = { time: now, gesture };
  resumeAttempt = attempt;
  try {
    Promise.resolve(audioCtx.resume()).catch(() => {}).finally(() => {
      if (resumeAttempt !== attempt) return;
      resumeAttempt = null;
      syncBgmState();
    });
  } catch {
    resumeAttempt = null;
  }
}

function bindAudioLifecycle() {
  if (bgmState.lifecycleBound) return;
  bgmState.lifecycleBound = true;
  if (typeof document !== "undefined") {
    document.addEventListener?.("visibilitychange", () => {
      if (document.hidden) pauseAudioForBackground();
      else resumeAudioForForeground();
    });
  }
  for (const type of ["blur", "pagehide"]) window.addEventListener?.(type, pauseAudioForBackground);
  for (const type of ["focus", "pageshow"]) window.addEventListener?.(type, resumeAudioForForeground);
  // Retry only interrupted sessions. Never start sound before a player opts in.
  const retry = (event) => {
    if (audioInBackground || (audioCtx && audioCtx.state !== "running")) resumeAudioForForeground(event);
  };
  for (const type of ["pointerdown", "touchstart", "keydown"]) {
    window.addEventListener?.(type, retry, { capture: true, passive: true });
  }
}

function syncBgmState() {
  if (typeof window === "undefined") return;
  bindAudioLifecycle();
  if (audioInBackground || scoreOwners || muted || musicMuted || (typeof document !== "undefined" && document.hidden)) {
    stopBgmLoop();
    return;
  }
  if (!audioCtx || audioCtx.state !== "running") return;
  startBgmLoop();
}

export function setMusicScene(scene = "shop", { heat = 0, streak = 0 } = {}) {
  bgmState.scene = scene || "shop";
  bgmState.heat = heat;
  bgmState.streak = streak;
  applyBgmScene();
  syncBgmState();
}

/* ============================================================================
 * EXISTING CORE UI & PACK OPENING SFX (upgraded through Master Bus + Reverb!)
 * ============================================================================ */

/** A soft two-note reply to the player's explicit sound-on gesture. */
export function playArrivalChime() {
  const ctx = getCtx();
  if (!ctx) return;
  syncBgmState();
  playTone(ctx, { freq: 587.33, duration: 0.42, gain: 0.05, attack: 0.012, pan: -0.12 });
  playTone(ctx, { freq: 880, start: 0.11, duration: 0.65, gain: 0.038, attack: 0.015, pan: 0.12 });
  playTone(ctx, { freq: 1760, start: 0.11, duration: 0.3, gain: 0.009, attack: 0.01 });
}

// The letter's unresolved fifth is answered by the D-major reveal. Fade
// outstanding notes if the player turns the card before the phrase finishes.
let endingNotes = [];
export function playEndingCue(scene) {
  const ctx = getCtx();
  if (!ctx) return;
  syncBgmState();
  const t = ctx.currentTime;
  for (const { osc, envelope } of endingNotes) {
    const level = Math.min(0.025, Math.max(0.0001, envelope.value));
    envelope.cancelScheduledValues(t);
    envelope.setValueAtTime(level, t);
    envelope.exponentialRampToValueAtTime(0.0001, t + 0.025);
    osc.stop(t + 0.04);
  }
  endingNotes = [];
  const note = options => endingNotes.push(playTone(ctx, options));

  if (scene === "departure") {
    // D -> G -> D progression under a descending, wind-chime-like goodbye.
    [146.83, 220, 293.66].forEach((freq) => note({ freq, type: "triangle", start: 0, duration: 0.38, gain: 0.016, attack: 0.025 }));
    [196, 246.94, 293.66].forEach((freq) => note({ freq, type: "triangle", start: 0.18, duration: 0.34, gain: 0.014, attack: 0.025 }));
    [146.83, 220, 293.66, 369.99].forEach((freq) => note({ freq, type: "triangle", start: 0.38, duration: 0.46, gain: 0.014, attack: 0.03 }));
    [1174.66, 987.77, 739.99, 587.33].forEach((freq, index) => {
      note({
        freq,
        type: "sine",
        start: 0.04 + index * 0.12,
        duration: 0.34 - index * 0.025,
        gain: 0.019,
        attack: 0.006,
        pan: (index % 2 ? 1 : -1) * 0.28,
      });
    });
  } else if (scene === "return") {
    // A small, warm G-major welcome: low triangle bed, then three soft notes.
    [196, 246.94, 293.66].forEach((freq) => note({ freq, type: "triangle", duration: 0.42, gain: 0.021, attack: 0.04 }));
    [392, 493.88, 587.33].forEach((freq, index) => {
      note({ freq, type: index === 1 ? "triangle" : "sine", start: index * 0.095, duration: 0.28, gain: 0.024, attack: 0.012, pan: (index - 1) * 0.2 });
    });
  } else if (scene === "letter") {
    // Open fifth and a cautious upward line; it deliberately avoids a cadence.
    note({ freq: 146.83, type: "sine", duration: 0.56, gain: 0.010, attack: 0.08 });
    note({ freq: 293.66, type: "triangle", start: 0.03, duration: 0.48, gain: 0.012, attack: 0.04, pan: -0.18 });
    note({ freq: 440, type: "sine", start: 0.03, duration: 0.48, gain: 0.012, attack: 0.04, pan: 0.18 });
    note({ freq: 493.88, type: "sine", start: 0.17, duration: 0.38, gain: 0.014, attack: 0.025 });
    note({ freq: 554.37, type: "sine", start: 0.36, duration: 0.29, gain: 0.015, attack: 0.018, pan: 0.16 });
  } else if (scene === "reveal") {
    // Luminous D-major resolution, voiced from the warm middle register upward.
    [146.83, 220, 293.66, 369.99, 440, 587.33].forEach((freq, index) => {
      note({ freq, type: index < 2 ? "triangle" : "sine", start: 0.02 + (index > 2 ? 0.025 : 0), duration: 0.62, gain: index < 2 ? 0.014 : 0.018, attack: 0.035, pan: (index - 2.5) * 0.12 });
    });
    [1174.66, 1479.98, 1760].forEach((freq, index) => {
      note({ freq, type: "sine", start: 0.08 + index * 0.06, duration: 0.62 - index * 0.04, gain: 0.021, attack: 0.012, pan: (index - 1) * 0.25 });
    });
  }
}

// The collection roll climbs a D-major carillon line and resolves into the
// same D-major colour that opens the departure cue.  Keep these notes short:
// the caller owns the timing between count updates.
const ENDING_COUNT_SCALE = [
  293.66, 329.63, 369.99, 440, 493.88, 554.37, 587.33, 659.25,
  739.99, 880, 987.77, 1108.73, 1174.66, 1318.51, 1479.98, 1760,
];

export function playEndingCount(beat) {
  if (!Number.isInteger(beat) || beat < 0 || beat > 16) return;
  const ctx = getCtx();
  if (!ctx) return;
  syncBgmState();

  if (beat === 16) {
    // A brief, warm D-major bell chord closes the roll without competing
    // with the departure phrase that follows one second later.
    playFilteredNoise(ctx, { duration: 0.035, gain: 0.012, freq: 2800, endFreq: 1500, q: 1.3, type: "bandpass", attack: 0.002 });
    [
      [293.66, 0, 0.022, 0.46, "triangle"],
      [369.99, 0.012, 0.018, 0.43, "sine"],
      [440, 0.024, 0.019, 0.45, "sine"],
      [587.33, 0.038, 0.018, 0.48, "triangle"],
      [1174.66, 0.052, 0.011, 0.34, "sine"],
    ].forEach(([freq, start, gain, duration, type]) => {
      playTone(ctx, { freq, type, start, duration, gain, attack: 0.008, pan: (freq < 500 ? -0.08 : 0.08) });
    });
    return;
  }

  const freq = ENDING_COUNT_SCALE[beat];
  const pan = ((beat % 4) - 1.5) * 0.08;
  playFilteredNoise(ctx, {
    duration: 0.035,
    gain: 0.011,
    freq: 2300 + beat * 120,
    endFreq: 1200 + beat * 60,
    q: 1.35,
    type: "bandpass",
    attack: 0.002,
    pan,
  });
  playTone(ctx, {
    freq,
    type: beat % 4 === 0 ? "triangle" : "sine",
    duration: beat >= 13 ? 0.15 : 0.11,
    gain: beat >= 13 ? 0.019 : 0.016,
    attack: 0.003,
    pan,
  });
  playTone(ctx, {
    freq: freq * 2,
    type: "sine",
    start: 0.012,
    duration: beat >= 13 ? 0.17 : 0.13,
    gain: 0.006,
    attack: 0.002,
    pan: -pan,
  });
}

export function playClick() {
  const ctx = getCtx();
  if (!ctx) return;
  syncBgmState();
  playTone(ctx, { freq: 470, endFreq: 305, duration: 0.068, gain: 0.045, attack: 0.002 });
  playFilteredNoise(ctx, { freq: 2100, endFreq: 900, duration: 0.042, gain: 0.032, attack: 0.002, q: 0.8 });
}

export function playHoverTick() {
  const ctx = getCtx();
  if (!ctx) return;
  playTone(ctx, { freq: 980, endFreq: 1220, type: "sine", duration: 0.032, gain: 0.018, attack: 0.002 });
}

export function playCoinSpend() {
  const ctx = getCtx();
  if (!ctx) return;
  syncBgmState();
  playTone(ctx, { freq: 1175, type: "sine", start: 0, duration: 0.14, gain: 0.065 });
  playTone(ctx, { freq: 1568, type: "sine", start: 0.055, duration: 0.22, gain: 0.07 });
  playTone(ctx, { freq: 2349, type: "triangle", start: 0.09, duration: 0.24, gain: 0.035 });
}

export function playCoinClaim() {
  const ctx = getCtx();
  if (!ctx) return;
  syncBgmState();
  const notes = [880, 1174.66, 1396.91, 1760, 2349.32];
  notes.forEach((freq, idx) => {
    playTone(ctx, {
      freq,
      type: idx % 2 === 0 ? "sine" : "triangle",
      start: idx * 0.052,
      duration: 0.24,
      gain: 0.065 - idx * 0.006,
      attack: 0.005,
      pan: (idx - 2) * 0.14,
    });
  });
}

export function playCoinScatter() {
  const ctx = getCtx();
  if (!ctx) return;
  const notes = [1046.5, 1318.5, 1567.98, 1760, 2093, 2349.32];
  notes.forEach((freq, idx) => {
    playTone(ctx, {
      freq,
      endFreq: freq * 1.04,
      type: idx % 2 === 0 ? "triangle" : "sine",
      start: idx * 0.036,
      duration: 0.14,
      gain: 0.042,
      attack: 0.004,
      pan: (Math.random() - 0.5) * 0.7,
    });
  });
}

export function playCoinCollectTick(progress = 0.5) {
  const ctx = getCtx();
  if (!ctx) return;
  const clamped = Math.max(0, Math.min(1, progress));
  const base = 1120 + clamped * 860;
  playTone(ctx, {
    freq: base,
    endFreq: base * 1.18,
    type: "sine",
    start: 0,
    duration: 0.095,
    gain: 0.036 + clamped * 0.014,
    attack: 0.003,
    pan: (clamped - 0.5) * 0.4,
  });
  playTone(ctx, {
    freq: base * 1.5,
    type: "triangle",
    start: 0.012,
    duration: 0.075,
    gain: 0.018,
    attack: 0.003,
  });
}

let lastCrackle = 0;
export function playTearCrackle(progress = 0.5) {
  const now = performance.now();
  if (now - lastCrackle < 45) return;
  lastCrackle = now;
  const ctx = getCtx();
  if (!ctx) return;
  const freq = 1800 + progress * 3400 + Math.random() * 450;
  const pan = (progress - 0.5) * 0.9;
  playFilteredNoise(ctx, {
    duration: 0.055,
    gain: 0.038 + progress * 0.042,
    freq,
    q: 2.2,
    type: "bandpass",
    pan,
  });
  playTone(ctx, {
    freq: 320 + progress * 540,
    endFreq: 380 + progress * 660,
    type: "sine",
    duration: 0.05,
    gain: 0.014 + progress * 0.018,
    pan,
  });
}

export function playPackChargeSwell() {
  const ctx = getCtx();
  if (!ctx) return;
  playTone(ctx, { freq: 110, endFreq: 240, type: "triangle", start: 0, duration: 0.72, gain: 0.06, attack: 0.16 });
  playTone(ctx, { freq: 220, endFreq: 523.25, type: "sine", start: 0.08, duration: 0.64, gain: 0.038, attack: 0.18 });
  playFilteredNoise(ctx, {
    start: 0.02,
    duration: 0.72,
    gain: 0.055,
    freq: 460,
    endFreq: 2600,
    q: 2.0,
    type: "bandpass",
    attack: 0.25,
  });
  playTone(ctx, { freq: 520, endFreq: 680, type: "sine", start: 0.24, duration: 0.09, gain: 0.024, attack: 0.005 });
  playTone(ctx, { freq: 660, endFreq: 880, type: "sine", start: 0.5, duration: 0.11, gain: 0.03, attack: 0.005 });
}

export function playCardDeal(index = 0) {
  const ctx = getCtx();
  if (!ctx) return;
  const pitch = 1 + index * 0.07;
  const pan = Math.max(-0.5, Math.min(0.5, (index - 1) * 0.3));
  playFilteredNoise(ctx, {
    start: 0,
    duration: 0.12,
    gain: 0.044,
    freq: 1500 * pitch,
    endFreq: 850,
    q: 1.2,
    type: "bandpass",
    attack: 0.01,
    pan,
  });
  playTone(ctx, {
    freq: 195 * pitch,
    endFreq: 135 * pitch,
    type: "sine",
    start: 0.05,
    duration: 0.09,
    gain: 0.028,
    attack: 0.005,
    pan,
  });
}

export function playPackRipOpen() {
  const ctx = getCtx();
  if (!ctx) return;
  triggerAudioVacuum(110);
  playFilteredNoise(ctx, { start: 0, duration: 0.28, gain: 0.12, freq: 3200, q: 1.05, type: "highpass" });
  playFilteredNoise(ctx, { start: 0.04, duration: 0.22, gain: 0.095, freq: 1400, q: 1.3, type: "bandpass" });
  playTone(ctx, { freq: 170, endFreq: 48, type: "sine", start: 0.02, duration: 0.34, gain: 0.14, attack: 0.005 });
  const chord = [440, 554.37, 659.25, 880, 1108.73, 1318.51];
  chord.forEach((f, idx) => {
    playTone(ctx, {
      freq: f,
      type: idx % 2 === 0 ? "triangle" : "sine",
      start: 0.06 + idx * 0.05,
      duration: 0.68,
      gain: 0.036,
      attack: 0.025,
      pan: (idx - 2.5) * 0.16,
    });
  });
}

/* Suspenseful Breath-Hold / Eclipse Implosion cue right before S, SS, and Full-Art breakthroughs! */
export function playImplosionHold(holdLevel = 1) {
  const ctx = getCtx();
  if (!ctx) return;
  const level = Math.max(1, Math.min(3, Number(holdLevel) || 1));
  triggerAudioVacuum(level >= 3 ? 320 : level === 2 ? 250 : 175);

  // Reverse-suction energy inhale sweep
  playFilteredNoise(ctx, {
    start: 0,
    duration: level >= 3 ? 0.42 : level === 2 ? 0.38 : 0.32,
    gain: 0.048 + level * 0.014,
    freq: 2800,
    endFreq: 240,
    q: 2.6,
    type: "bandpass",
    attack: 0.06,
  });

  // Visceral heartbeat sub-bass pulse(s)
  const pulses = level >= 3 ? [0.02, 0.14, 0.27] : level === 2 ? [0.02, 0.19] : [0.03];
  pulses.forEach((t, idx) => {
    playTone(ctx, {
      freq: 86 + idx * 14,
      endFreq: 34,
      type: "sine",
      start: t,
      duration: 0.17,
      gain: 0.11 + level * 0.015,
      attack: 0.004,
    });
  });

  // High crystalline singularity tension whine
  if (level >= 2) {
    playTone(ctx, {
      freq: level >= 3 ? 660 : 523.25,
      endFreq: level >= 3 ? 1760 : 1174.66,
      type: "sine",
      start: 0.04,
      duration: level >= 3 ? 0.38 : 0.34,
      gain: 0.034,
      attack: 0.16,
    });
  }
}

export function playRarityBreakthrough(kind = "cosmos", soundStage = "") {
  const ctx = getCtx();
  if (!ctx) return;

  const stage = soundStage || kind;
  if (stage === "epic" || kind === "holo") {
    triggerAudioVacuum(95);
    // Crisp amethyst crystal shatter + arcane chord
    playTone(ctx, { freq: 185, endFreq: 72, type: "sine", start: 0, duration: 0.24, gain: 0.095, attack: 0.005 });
    playFilteredNoise(ctx, { start: 0, duration: 0.2, gain: 0.068, freq: 3400, endFreq: 1600, q: 1.5, type: "highpass" });
    [440, 554.37, 659.25, 880, 1108.73].forEach((f, i) => {
      playTone(ctx, {
        freq: f,
        endFreq: f * 1.02,
        type: i === 0 ? "triangle" : "sine",
        start: 0.025 + i * 0.065,
        duration: 0.56,
        gain: 0.036 + i * 0.003,
        attack: 0.014,
        pan: (i - 2) * 0.18,
      });
    });
    return;
  }

  if (stage === "supreme") {
    triggerAudioVacuum(220);
    // Cataclysmic Supernova Detonation + Celestial Double-Octave Prism Symphony!
    playTone(ctx, { freq: 136, endFreq: 32, type: "sine", start: 0, duration: 0.58, gain: 0.175, attack: 0.005 });
    playTone(ctx, { freq: 272, endFreq: 68, type: "sawtooth", start: 0.01, duration: 0.42, gain: 0.055, attack: 0.008, filterFreq: 980 });
    playFilteredNoise(ctx, { start: 0, duration: 0.46, gain: 0.115, freq: 4800, endFreq: 1200, q: 1.0, type: "highpass" });
    const supremeNotes = [
      392, 523.25, 659.25, 783.99, 987.77, 1046.5,
      1318.51, 1567.98, 1975.53, 2093, 2637.02, 3135.96,
    ];
    supremeNotes.forEach((f, i) => {
      playTone(ctx, {
        freq: f,
        endFreq: f * 1.025,
        type: i < 3 ? "sawtooth" : i < 6 ? "triangle" : "sine",
        start: 0.03 + i * 0.075,
        duration: 1.05,
        gain: i < 3 ? 0.034 : 0.044 + (i % 3) * 0.005,
        attack: 0.018,
        filterFreq: i < 3 ? 2200 : null,
        pan: ((i % 2) * 2 - 1) * Math.min(0.55, 0.15 + i * 0.035),
      });
    });
    // Warm cathedral major-9th choir pad
    [261.63, 392, 493.88, 587.33].forEach((f, idx) => {
      playTone(ctx, { freq: f, type: "triangle", start: 0.14, duration: 1.4, gain: 0.036, attack: 0.12, pan: (idx - 1.5) * 0.24 });
    });
    return;
  }

  const isRainbow = stage === "alt" || kind === "alt";
  const isMythic = stage === "mythic" || stage === "fake-mythic" || kind === "mythic" || kind === "gm";
  triggerAudioVacuum(isRainbow || isMythic ? 175 : 135);

  playTone(ctx, {
    freq: isMythic ? 142 : 162,
    endFreq: isMythic ? 36 : 48,
    type: "sine",
    start: 0,
    duration: isMythic || isRainbow ? 0.48 : 0.36,
    gain: isMythic || isRainbow ? 0.155 : 0.13,
    attack: 0.005,
  });
  playFilteredNoise(ctx, {
    start: 0,
    duration: 0.38,
    gain: isRainbow ? 0.105 : 0.09,
    freq: isRainbow ? 4400 : isMythic ? 3400 : 2800,
    endFreq: 1300,
    q: 1.15,
    type: "highpass",
    attack: 0.01,
  });

  const notes = isRainbow
    ? [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98, 1975.53, 2093, 2637.02]
    : isMythic
      ? [293.66, 392, 493.88, 587.33, 783.99, 987.77, 1174.66, 1567.98, 1975.53]
      : [329.63, 440, 523.25, 659.25, 880, 1046.5, 1318.51];

  notes.forEach((f, i) => {
    playTone(ctx, {
      freq: f,
      endFreq: f * 1.03,
      type: i < 2 ? (isMythic ? "sawtooth" : "triangle") : "sine",
      start: 0.03 + i * (isRainbow ? 0.095 : 0.09),
      duration: isMythic || isRainbow ? 0.92 : 0.72,
      gain: i < 2 && isMythic ? 0.036 : 0.038 + i * 0.004,
      attack: 0.018,
      filterFreq: i < 2 && isMythic ? 2100 : null,
      pan: (i % 2 === 0 ? -1 : 1) * 0.28,
    });
  });

  if (isMythic || isRainbow) {
    // Rich sovereign/celestial harmonic bed
    playTone(ctx, { freq: isRainbow ? 261.63 : 196, type: "triangle", start: 0.08, duration: 1.15, gain: 0.055, attack: 0.06 });
    playTone(ctx, { freq: isRainbow ? 392 : 293.66, type: "sine", start: 0.12, duration: 1.1, gain: 0.042, attack: 0.08 });
  }
}

export function playCardCharge(soundTier = 0, isAlt = false) {
  const ctx = getCtx();
  if (!ctx) return;

  playTone(ctx, { freq: 360, endFreq: 540, type: "triangle", start: 0, duration: 0.07, gain: 0.042, attack: 0.003 });

  if (isAlt || soundTier >= 3) {
    playTone(ctx, { freq: 105, endFreq: 215, type: "triangle", start: 0.02, duration: 0.65, gain: 0.074, attack: 0.16 });
    playTone(ctx, { freq: 210, endFreq: 392, type: "sine", start: 0.06, duration: 0.58, gain: 0.05, attack: 0.16 });
    playFilteredNoise(ctx, { start: 0.04, duration: 0.6, gain: 0.058, freq: 520, endFreq: 2600, q: 1.9, type: "bandpass", attack: 0.24 });
    return;
  }

  if (soundTier === 2) {
    // Starts like an icy sapphire charge right before shattering into A Epic!
    playTone(ctx, { freq: 280, endFreq: 520, type: "triangle", start: 0.02, duration: 0.44, gain: 0.048, attack: 0.1 });
    playTone(ctx, { freq: 440, endFreq: 740, type: "sine", start: 0.06, duration: 0.4, gain: 0.036, attack: 0.1 });
    playFilteredNoise(ctx, { start: 0.03, duration: 0.42, gain: 0.038, freq: 780, endFreq: 2200, q: 2.0, type: "bandpass", attack: 0.15 });
  } else if (soundTier === 1) {
    playTone(ctx, { freq: 392, endFreq: 740, type: "sine", start: 0.02, duration: 0.52, gain: 0.04, attack: 0.12 });
    playTone(ctx, { freq: 587.33, endFreq: 987.77, type: "sine", start: 0.1, duration: 0.44, gain: 0.03, attack: 0.12 });
  } else {
    playTone(ctx, { freq: 440, endFreq: 659.25, type: "sine", start: 0.02, duration: 0.26, gain: 0.026, attack: 0.04 });
  }
}

export function playCardFlip(soundTier = 0, isAlt = false, altPrestige = null) {
  const ctx = getCtx();
  if (!ctx) return;

  playFilteredNoise(ctx, { start: 0, duration: 0.12, gain: 0.07, freq: 2400, endFreq: 1100, q: 1.4, type: "bandpass" });
  playTone(ctx, { freq: 290, endFreq: 520, type: "triangle", start: 0, duration: 0.09, gain: 0.048 });

  if (isAlt) {
    const isSupreme = altPrestige === "supreme" || altPrestige === "legendary" || soundTier >= 6;
    triggerAudioVacuum(isSupreme ? 185 : 140);
    playTone(ctx, { freq: isSupreme ? 132 : 145, endFreq: isSupreme ? 36 : 44, type: "sine", start: 0.02, duration: isSupreme ? 0.54 : 0.44, gain: isSupreme ? 0.17 : 0.15, attack: 0.006 });
    playFilteredNoise(ctx, { start: 0.02, duration: 0.4, gain: 0.105, freq: 4200, endFreq: 1400, q: 1.1, type: "highpass" });
    const notes = isSupreme
      ? [392, 523.25, 659.25, 783.99, 987.77, 1046.5, 1318.51, 1567.98, 1975.53, 2093, 2637.02, 3135.96]
      : [523.25, 659.25, 783.99, 987.77, 1046.5, 1318.51, 1567.98, 1975.53, 2093, 2637.02];
    notes.forEach((f, i) => {
      playTone(ctx, {
        freq: f,
        type: i < 3 ? "triangle" : "sine",
        start: 0.03 + i * (isSupreme ? 0.042 : 0.046),
        duration: (isSupreme ? 0.96 : 0.8) - i * 0.022,
        gain: isSupreme ? 0.058 : 0.054,
        attack: 0.01,
        pan: ((i % 2) * 2 - 1) * 0.34,
      });
    });
    playTone(ctx, { freq: 261.63, type: "triangle", start: 0.05, duration: isSupreme ? 1.25 : 0.95, gain: 0.08, attack: 0.03 });
    playTone(ctx, { freq: 392.0, type: "sine", start: 0.07, duration: isSupreme ? 1.2 : 0.9, gain: 0.06, attack: 0.04 });
    if (isSupreme) {
      playTone(ctx, { freq: 523.25, type: "sine", start: 0.1, duration: 1.15, gain: 0.05, attack: 0.05 });
    }
    return;
  }

  if (soundTier >= 4) {
    triggerAudioVacuum(150);
    playTone(ctx, { freq: 136, endFreq: 38, type: "sine", start: 0.02, duration: 0.48, gain: 0.16, attack: 0.006 });
    playFilteredNoise(ctx, { start: 0.02, duration: 0.32, gain: 0.095, freq: 3400, q: 1.15, type: "highpass" });
    const notes = [293.66, 392, 493.88, 587.33, 783.99, 987.77, 1174.66, 1567.98, 1975.53];
    notes.forEach((f, i) => {
      playTone(ctx, {
        freq: f,
        type: i < 2 ? "sawtooth" : i < 5 ? "triangle" : "sine",
        start: 0.03 + i * 0.046,
        duration: 0.88,
        gain: i < 2 ? 0.038 : 0.055,
        attack: 0.014,
        filterFreq: i < 2 ? 2200 : null,
        pan: ((i % 2) * 2 - 1) * 0.28,
      });
    });
    playTone(ctx, { freq: 196, type: "triangle", start: 0.06, duration: 1.05, gain: 0.07, attack: 0.03 });
  } else if (soundTier === 3) {
    triggerAudioVacuum(115);
    playTone(ctx, { freq: 152, endFreq: 46, type: "sine", start: 0.02, duration: 0.36, gain: 0.135, attack: 0.006 });
    playFilteredNoise(ctx, { start: 0.02, duration: 0.24, gain: 0.078, freq: 2900, q: 1.2, type: "highpass" });
    const notes = [392, 523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98];
    notes.forEach((f, i) => {
      playTone(ctx, {
        freq: f,
        type: i < 2 ? "triangle" : "sine",
        start: 0.03 + i * 0.046,
        duration: 0.68,
        gain: 0.054,
        attack: 0.012,
        pan: (i - 3) * 0.12,
      });
    });
  } else if (soundTier === 2) {
    playTone(ctx, { freq: 184, endFreq: 72, type: "sine", start: 0.02, duration: 0.24, gain: 0.095, attack: 0.005 });
    playFilteredNoise(ctx, { start: 0.02, duration: 0.16, gain: 0.056, freq: 2600, q: 1.4, type: "highpass" });
    [440, 554.37, 659.25, 880, 1108.73].forEach((f, i) => {
      playTone(ctx, {
        freq: f,
        type: i < 2 ? "triangle" : "sine",
        start: 0.03 + i * 0.042,
        duration: 0.46,
        gain: 0.046,
        pan: (i - 2) * 0.16,
      });
    });
  } else if (soundTier === 1) {
    playTone(ctx, { freq: 659.25, type: "sine", start: 0.03, duration: 0.24, gain: 0.036 });
    playTone(ctx, { freq: 987.77, type: "sine", start: 0.08, duration: 0.26, gain: 0.03 });
  } else {
    playTone(ctx, { freq: 587.33, type: "sine", start: 0.02, duration: 0.12, gain: 0.02 });
  }
}

export function playPageTurn(direction = 1) {
  const ctx = getCtx();
  if (!ctx) return;
  const pan = direction * 0.32;
  playFilteredNoise(ctx, { duration: 0.12, gain: 0.066, freq: 1250, endFreq: 3600, q: 0.8, pan });
  playFilteredNoise(ctx, { start: 0.03, duration: 0.26, attack: 0.065, gain: 0.105, freq: 3050, endFreq: 650, q: 0.7, pan: -pan });
  playTone(ctx, { freq: 220, endFreq: 136, start: 0.17, duration: 0.09, gain: 0.035, attack: 0.003, pan: -pan });
}

export function playAffixSelect(isComplete = false) {
  const ctx = getCtx();
  if (!ctx) return;
  if (isComplete) {
    playTone(ctx, { freq: 880, type: "sine", start: 0, duration: 0.14, gain: 0.032, attack: 0.005 });
    playTone(ctx, { freq: 1318.5, type: "triangle", start: 0.03, duration: 0.2, gain: 0.026, attack: 0.006 });
    playTone(ctx, { freq: 1760, type: "sine", start: 0.06, duration: 0.24, gain: 0.02, attack: 0.008 });
  } else {
    playTone(ctx, { freq: 720, endFreq: 960, type: "sine", start: 0, duration: 0.09, gain: 0.026, attack: 0.004 });
    playTone(ctx, { freq: 1174.66, type: "sine", start: 0.025, duration: 0.13, gain: 0.018, attack: 0.005 });
  }
}

/* ============================================================================
 * NEW 100x GREED ISLAND RITUAL & EXPEDITION EXTRACTION HEIST SFX
 * ============================================================================ */

/* Iconic "GAIN!" 5-note Nen crystal materialization signature */
export function playGainMaterialize() {
  const ctx = getCtx();
  if (!ctx) return;
  syncBgmState();
  const sig = [587.33, 739.99, 880, 1174.66, 1479.98];
  sig.forEach((f, i) => {
    playTone(ctx, {
      freq: f,
      type: i < 2 ? "triangle" : "sine",
      start: i * 0.042,
      duration: 0.32,
      gain: 0.045,
      attack: 0.006,
      pan: (i - 2) * 0.2,
    });
  });
  playTone(ctx, { freq: 240, endFreq: 95, type: "sine", start: 0.22, duration: 0.14, gain: 0.08 });
}

/* Hunter Radar Alert (1002 Peek / 1005 Magnetic Force incoming!) */
export function playRadarAlert(heat = 2) {
  const ctx = getCtx();
  if (!ctx) return;
  const base = 540 + Math.min(5, heat) * 85;
  for (let i = 0; i < 2; i++) {
    playTone(ctx, {
      freq: base,
      endFreq: base * 1.12,
      type: "sawtooth",
      start: i * 0.14,
      duration: 0.11,
      gain: 0.038,
      attack: 0.006,
      filterFreq: 1800,
    });
  }
}

/* Spell Clash dramatic cast sound */
export function playSpellCast(kind = "steal", pan = 0) {
  const ctx = getCtx();
  if (!ctx) return;
  syncBgmState();
  if (kind === "reflect") {
    playTone(ctx, { freq: 620, endFreq: 1480, type: "triangle", duration: 0.22, gain: 0.065, pan });
    playFilteredNoise(ctx, { duration: 0.18, gain: 0.06, freq: 2600, endFreq: 5200, q: 2.0, type: "bandpass", pan });
    return;
  }
  if (kind === "block") {
    playTone(ctx, { freq: 220, endFreq: 180, type: "triangle", duration: 0.24, gain: 0.085, pan });
    playTone(ctx, { freq: 523.25, type: "sine", start: 0.02, duration: 0.22, gain: 0.048, pan });
    return;
  }
  if (kind === "scan" || kind === "dispel") {
    [880, 1174.66, 1567.98].forEach((f, i) => {
      playTone(ctx, { freq: f, type: "sine", start: i * 0.04, duration: 0.24, gain: 0.042, pan });
    });
    return;
  }
  if (kind === "warp") {
    playTone(ctx, { freq: 320, endFreq: 1760, type: "sine", duration: 0.42, gain: 0.065, attack: 0.04, pan });
    playFilteredNoise(ctx, { duration: 0.36, gain: 0.06, freq: 800, endFreq: 4800, q: 1.6, type: "bandpass", pan });
    return;
  }
  if (kind === "break") {
    playTone(ctx, { freq: 185, endFreq: 56, type: "sawtooth", duration: 0.22, gain: 0.08, filterFreq: 950, pan });
    playFilteredNoise(ctx, { duration: 0.16, gain: 0.075, freq: 1300, endFreq: 420, q: 1.2, type: "bandpass", pan });
    return;
  }
  // Steal / Attack default
  playFilteredNoise(ctx, { duration: 0.18, gain: 0.065, freq: 2800, endFreq: 900, q: 1.4, type: "bandpass", pan });
  playTone(ctx, { freq: 480, endFreq: 260, type: "triangle", duration: 0.16, gain: 0.055, pan });
}

/* Huge UNO-Reverse Reflect / Decoy Backfire explosion with 130ms Audio Vacuum! */
export function playReflectExplosion() {
  const ctx = getCtx();
  if (!ctx) return;
  triggerAudioVacuum(130);
  playTone(ctx, { freq: 150, endFreq: 44, type: "sine", start: 0.05, duration: 0.38, gain: 0.145, attack: 0.006 });
  playFilteredNoise(ctx, { start: 0.05, duration: 0.28, gain: 0.095, freq: 3600, endFreq: 1200, q: 1.1, type: "highpass" });
  const chord = [587.33, 880, 1174.66, 1479.98, 1760];
  chord.forEach((f, idx) => {
    playTone(ctx, {
      freq: f,
      type: idx < 2 ? "triangle" : "sine",
      start: 0.07 + idx * 0.042,
      duration: 0.56,
      gain: 0.052,
      pan: (idx - 2) * 0.22,
    });
  });
}

/* Bubble Horse: crisp water pop (red physical) vs crystalline Nen chime pop (white Nen) */
export function playBubblePop(bubbleKind = "red", combo = 0, pan = 0) {
  const ctx = getCtx();
  if (!ctx) return;
  const climb = Math.pow(2, Math.min(combo, 10) / 12);
  if (bubbleKind === "white") {
    playTone(ctx, { freq: 660 * climb, endFreq: 1320 * climb, type: "sine", duration: 0.14, gain: 0.06, attack: 0.004, pan });
    playTone(ctx, { freq: 990 * climb, type: "triangle", start: 0.02, duration: 0.18, gain: 0.032, pan });
  } else {
    playTone(ctx, { freq: 260 * climb, endFreq: 680 * climb, type: "sine", duration: 0.085, gain: 0.075, attack: 0.003, pan });
    playFilteredNoise(ctx, { duration: 0.05, gain: 0.045, freq: 2200, q: 1.8, type: "bandpass", pan });
  }
}

export function playBubbleMistake(pan = 0) {
  const ctx = getCtx();
  if (!ctx) return;
  playTone(ctx, { freq: 190, endFreq: 115, type: "triangle", duration: 0.12, gain: 0.055, pan });
}

/* 025 Risk Dice wooden/bone polyhedral roll bounce */
export function playDiceRollTick(step = 0, total = 8) {
  const ctx = getCtx();
  if (!ctx) return;
  const progress = total > 0 ? step / total : 0;
  const freq = 520 + (1 - progress) * 320 + (Math.random() - 0.5) * 90;
  playTone(ctx, { freq, endFreq: freq * 0.62, type: "triangle", duration: 0.045, gain: 0.048 - progress * 0.014, attack: 0.002, pan: (Math.random() - 0.5) * 0.5 });
  playFilteredNoise(ctx, { duration: 0.035, gain: 0.035, freq: 1900 + Math.random() * 600, q: 2.0, type: "bandpass" });
}

/* Immersive 3D Risky Dice physics Foley: airborne whoosh, felt impact bounce, and final click settle */
export function playDiceToss() {
  const ctx = getCtx();
  if (!ctx) return;
  syncBgmState();
  playFilteredNoise(ctx, { start: 0, duration: 0.22, gain: 0.055, freq: 720, endFreq: 2100, q: 1.5, type: "bandpass", attack: 0.02 });
  playTone(ctx, { freq: 240, endFreq: 420, type: "sine", start: 0, duration: 0.14, gain: 0.028, attack: 0.015 });
}

export function playDiceBounce(intensity = 1.0, pan = 0) {
  const ctx = getCtx();
  if (!ctx) return;
  const k = Math.max(0.15, Math.min(1.2, intensity));
  // Heavy obsidian-resin body thud on velvet-lined wooden dice tray
  playTone(ctx, {
    freq: 148 + k * 42 + (Math.random() - 0.5) * 18,
    endFreq: 52 + k * 14,
    type: "sine",
    duration: 0.08 + k * 0.05,
    gain: 0.11 * k,
    attack: 0.002,
    pan,
  });
  // Hard faceted edge clack transient
  playTone(ctx, {
    freq: 920 + k * 340 + (Math.random() - 0.5) * 140,
    endFreq: 460,
    type: "triangle",
    duration: 0.036,
    gain: 0.052 * k,
    attack: 0.001,
    pan,
  });
  // Felt brush / micro-skid noise
  playFilteredNoise(ctx, {
    duration: 0.055 * k + 0.02,
    gain: 0.058 * k,
    freq: 1400 + k * 700,
    endFreq: 680,
    q: 1.8,
    type: "bandpass",
    attack: 0.003,
    pan,
  });
}

export function playDiceSettle(pan = 0) {
  const ctx = getCtx();
  if (!ctx) return;
  // Crisp micro-rock & flat settle onto the final triangular face
  playTone(ctx, { freq: 740, endFreq: 480, type: "triangle", start: 0, duration: 0.028, gain: 0.028, attack: 0.001, pan });
  playTone(ctx, { freq: 132, endFreq: 72, type: "sine", start: 0.01, duration: 0.055, gain: 0.05, attack: 0.002, pan });
  playFilteredNoise(ctx, { start: 0, duration: 0.038, gain: 0.026, freq: 1200, q: 2.0, type: "bandpass", pan });
}

/* Tactile obsidian rattle + rising Nen anticipation while holding to toss Risky Dice */
export function playDiceChargeTick(step = 0) {
  const ctx = getCtx();
  if (!ctx) return;
  const k = Math.min(1, step * 0.14);
  playTone(ctx, {
    freq: 520 + k * 280 + (Math.random() - 0.5) * 70,
    endFreq: 310 + k * 140,
    type: "triangle",
    duration: 0.028,
    gain: 0.022 + k * 0.016,
    attack: 0.002,
    pan: (Math.random() - 0.5) * 0.28,
  });
  playTone(ctx, {
    freq: 110 + k * 55,
    type: "sine",
    duration: 0.09,
    gain: 0.018 + k * 0.018,
    attack: 0.01,
  });
}

/* 025 Risk Dice LUCKY (大吉): Balatro-style semitone pitch escalation per streak! */
export function playDiceLucky(streak = 1) {
  const ctx = getCtx();
  if (!ctx) return;
  triggerAudioVacuum(95);
  const shift = Math.pow(2, Math.min(Math.max(0, streak - 1), 8) / 12);
  const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51];
  notes.forEach((f, idx) => {
    playTone(ctx, {
      freq: f * shift,
      type: idx < 2 ? "triangle" : "sine",
      start: 0.03 + idx * 0.046,
      duration: 0.52,
      gain: 0.052,
      attack: 0.006,
      pan: (idx - 2) * 0.2,
    });
  });
}

/* 025 Risk Dice UNLUCKY (大凶): dramatic tape-stop plummet + tritone dread */
export function playDiceUnlucky() {
  const ctx = getCtx();
  if (!ctx) return;
  triggerAudioVacuum(200);
  playTone(ctx, { freq: 440, endFreq: 82, type: "sawtooth", start: 0.02, duration: 0.58, gain: 0.075, filterFreq: 1400 });
  playTone(ctx, { freq: 311.13, endFreq: 68, type: "triangle", start: 0.06, duration: 0.65, gain: 0.07 });
  playFilteredNoise(ctx, { start: 0.02, duration: 0.28, gain: 0.085, freq: 920, endFreq: 240, q: 1.2, type: "bandpass" });
}

/* Bomber Countdown urgent tick */
export function playBomberTick(stepsLeft = 3) {
  const ctx = getCtx();
  if (!ctx) return;
  const urgency = Math.max(0, 4 - stepsLeft);
  const f = 880 + urgency * 240;
  playTone(ctx, { freq: f, endFreq: f * 0.88, type: "square", duration: 0.055, gain: 0.042, filterFreq: 2600 });
  playTone(ctx, { freq: 95, endFreq: 48, type: "sine", start: 0.04, duration: 0.12, gain: 0.085 });
}

export function playBomberDefuse() {
  const ctx = getCtx();
  if (!ctx) return;
  triggerAudioVacuum(110);
  const notes = [440, 587.33, 880, 1174.66, 1760];
  notes.forEach((f, idx) => {
    playTone(ctx, { freq: f, type: "sine", start: 0.03 + idx * 0.05, duration: 0.48, gain: 0.05, pan: (idx - 2) * 0.22 });
  });
}

/* Extraction Victory Ceremony fanfare! */
export function playExtractFanfare(cardCount = 1) {
  const ctx = getCtx();
  if (!ctx) return;
  triggerAudioVacuum(140);
  playTone(ctx, { freq: 146.83, endFreq: 73.42, type: "sine", start: 0.04, duration: 0.45, gain: 0.13 });
  const fanfare = [293.66, 440, 587.33, 739.99, 880, 1174.66, 1479.98];
  fanfare.forEach((f, idx) => {
    playTone(ctx, {
      freq: f,
      type: idx < 3 ? "triangle" : "sine",
      start: 0.06 + idx * 0.058,
      duration: 0.78,
      gain: 0.052,
      attack: 0.012,
      pan: (idx - 3) * 0.18,
    });
  });
  const pings = Math.min(6, Math.max(1, cardCount));
  for (let i = 0; i < pings; i++) {
    playTone(ctx, {
      freq: 1046.5 * Math.pow(2, (i * 2) / 12),
      type: "sine",
      start: 0.52 + i * 0.095,
      duration: 0.24,
      gain: 0.036,
      pan: (i - pings / 2) * 0.2,
    });
  }
}

/* Bespoke Star-Card Easter Egg Micro-Sounds */
export function playWatchTick(calm = false) {
  const ctx = getCtx();
  if (!ctx) return;
  playTone(ctx, { freq: 1420, endFreq: 980, type: "triangle", duration: 0.04, gain: 0.045, attack: 0.002 });
  if (calm) {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      playTone(ctx, { freq: f, type: "sine", start: 0.05 + i * 0.07, duration: 0.55, gain: 0.032, attack: 0.02 });
    });
  }
}

export function playMermaidSong() {
  const ctx = getCtx();
  if (!ctx) return;
  const melody = [659.25, 783.99, 987.77, 1174.66, 987.77, 1318.51];
  melody.forEach((f, i) => {
    playTone(ctx, {
      freq: f,
      type: "sine",
      start: i * 0.14,
      duration: 0.48,
      gain: 0.038,
      attack: 0.03,
      pan: Math.sin(i * 0.9) * 0.4,
    });
  });
}

export function playWaterPour() {
  const ctx = getCtx();
  if (!ctx) return;
  playFilteredNoise(ctx, { start: 0, duration: 0.42, gain: 0.06, freq: 920, endFreq: 2100, q: 2.2, type: "bandpass", attack: 0.04 });
  [520, 680, 840, 760].forEach((f, i) => {
    playTone(ctx, { freq: f, endFreq: f * 1.18, type: "sine", start: i * 0.085, duration: 0.11, gain: 0.032, pan: (i - 1.5) * 0.18 });
  });
}

export function playAngelBreath() {
  const ctx = getCtx();
  if (!ctx) return;
  triggerAudioVacuum(120);
  playFilteredNoise(ctx, { start: 0.04, duration: 0.72, gain: 0.05, freq: 1800, endFreq: 680, q: 1.4, type: "bandpass", attack: 0.16 });
  [392, 493.88, 587.33, 783.99, 987.77, 1174.66].forEach((f, i) => {
    playTone(ctx, { freq: f, type: "sine", start: 0.08 + i * 0.06, duration: 0.95, gain: 0.036, attack: 0.08, pan: (i - 2.5) * 0.16 });
  });
}

export function playPassbookStamp() {
  const ctx = getCtx();
  if (!ctx) return;
  for (let i = 0; i < 4; i++) {
    playFilteredNoise(ctx, { start: i * 0.06, duration: 0.04, gain: 0.045, freq: 2400 + i * 220, q: 2.4, type: "bandpass" });
  }
  [783.99, 1046.5, 1318.51].forEach((f, i) => {
    playTone(ctx, { freq: f, type: "triangle", start: 0.25 + i * 0.05, duration: 0.28, gain: 0.042 });
  });
}

/* Tactile ascending crystal bounce chime as each owned Lucky Relic hops up after a luck reset! */
export function playRelicBounce(stepIndex = 0) {
  const ctx = getCtx();
  if (!ctx) return;
  const scale = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66];
  const base = scale[Math.max(0, Math.min(scale.length - 1, Math.floor(stepIndex)))];
  // Soft upward spring pop + crystalline shimmer overtone
  playTone(ctx, { freq: base * 0.72, endFreq: base, type: "triangle", start: 0, duration: 0.14, gain: 0.058, attack: 0.008 });
  playTone(ctx, { freq: base, type: "sine", start: 0.04, duration: 0.36, gain: 0.052, attack: 0.01 });
  playTone(ctx, { freq: base * 1.5, type: "sine", start: 0.07, duration: 0.32, gain: 0.032, attack: 0.015 });
}

/* ============================================================================
 * BOOK! SUMMON · DECK BUILDING · AFFIX & SCORING SFX
 * The only recorded asset is the "ブック！" call (/audio/book-call.mp3); it
 * routes through the same master bus so it sits inside the room reverb.
 * ============================================================================ */

const BOOK_VOICE_URL = "/audio/book-call.mp3";
let bookVoiceBuffer = null;
let bookVoicePromise = null;

export function preloadBookVoice() {
  if (bookVoiceBuffer || bookVoicePromise || typeof fetch !== "function") return bookVoicePromise;
  const ctx = getCtx();
  if (!ctx) return null;
  bookVoicePromise = fetch(assetUrl(BOOK_VOICE_URL))
    .then((res) => (res.ok ? res.arrayBuffer() : Promise.reject(new Error("voice"))))
    .then((buf) => new Promise((resolve, reject) => ctx.decodeAudioData(buf, resolve, reject)))
    .then((decoded) => {
      bookVoiceBuffer = decoded;
      return decoded;
    })
    .catch(() => {
      bookVoicePromise = null;
      return null;
    });
  return bookVoicePromise;
}

/** Play the ring immediately. Skip late recordings and keep all audio on the master bus. */
export function playBookSummon() {
  const ctx = getCtx();
  if (!ctx) return;
  syncBgmState();
  triggerAudioVacuum(420, 0.36);
  playTone(ctx, { freq: 587.33, duration: 0.36, gain: 0.037, attack: 0.004, pan: -0.17 });
  playTone(ctx, { freq: 1174.66, start: 0.036, duration: 0.4, gain: 0.021, pan: 0.17 });
  playFilteredNoise(ctx, { duration: 0.42, gain: 0.046, freq: 380, endFreq: 2200, q: 0.9, attack: 0.26 });

  const started = performance.now();
  const voice = ctx.createGain();
  voice.gain.value = 0.5;
  connectToSfx(ctx, voice);
  let cancelled = false;
  const speak = (clip) => {
    if (!clip || cancelled || muted || document.hidden || performance.now() - started > 150) return;
    const source = ctx.createBufferSource();
    source.buffer = clip;
    source.connect(voice);
    source.start(ctx.currentTime + 0.01);
  };
  if (bookVoiceBuffer) speak(bookVoiceBuffer);
  else preloadBookVoice()?.then(speak);
  return () => {
    cancelled = true;
    voice.gain.setTargetAtTime(0, ctx.currentTime, 0.006);
  };
}

/* Start with the flash. The cover reaches full size on the first overshoot. */
export function playBookMaterialize() {
  const ctx = getCtx();
  if (!ctx) return;
  playFilteredNoise(ctx, { duration: 0.32, gain: 0.075, freq: 3300, endFreq: 420, q: 0.85, attack: 0.045 });
  [587.33, 880, 1174.66].forEach((freq, i) => {
    playTone(ctx, { freq, start: i * 0.065, duration: 0.62, gain: 0.038 - i * 0.007, pan: (i - 1) * 0.24 });
  });
  playTone(ctx, { freq: 156, endFreq: 72, start: 0.23, duration: 0.28, gain: 0.115, attack: 0.005 });
  playFilteredNoise(ctx, { start: 0.23, duration: 0.14, gain: 0.1, freq: 1050, endFreq: 340, q: 0.65, attack: 0.003 });
}

/* The cover swings left. Thin sheets lift in a rush, then settle separately. */
export function playBookOpen() {
  const ctx = getCtx();
  if (!ctx) return;
  playFilteredNoise(ctx, { duration: 0.34, gain: 0.12, freq: 480, endFreq: 1750, q: 0.7, attack: 0.055 });
  playTone(ctx, { freq: 176, endFreq: 105, type: "triangle", duration: 0.21, gain: 0.061, filterFreq: 800 });
  [0.055, 0.088, 0.133, 0.195, 0.28, 0.395].forEach((start, i) => {
    playFilteredNoise(ctx, { start, duration: 0.125, gain: 0.097 - i * 0.006,
      freq: 2400 + (i % 3) * 480, endFreq: 900, q: 0.85, pan: 0.3 - i * 0.13 });
  });
  playTone(ctx, { freq: 138, endFreq: 84, start: 0.46, duration: 0.19, gain: 0.085, attack: 0.004, pan: -0.25 });
  playFilteredNoise(ctx, { start: 0.46, duration: 0.105, gain: 0.085, freq: 1150, endFreq: 500, q: 0.7, pan: -0.25 });
}

/* Paper sweep, padded cover impact, then the clasp clicks home. */
export function playBookClose() {
  const ctx = getCtx();
  if (!ctx) return;
  playFilteredNoise(ctx, { duration: 0.28, gain: 0.085, freq: 2200, endFreq: 600, q: 0.7, attack: 0.12, pan: -0.2 });
  playTone(ctx, { freq: 162, endFreq: 68, start: 0.21, duration: 0.23, gain: 0.105, attack: 0.003 });
  playFilteredNoise(ctx, { start: 0.21, duration: 0.135, gain: 0.12, freq: 1500, endFreq: 380, q: 0.6, attack: 0.002 });
  playTone(ctx, { freq: 880, start: 0.265, duration: 0.19, gain: 0.023, attack: 0.002, pan: 0.2 });
  playTone(ctx, { freq: 587.33, start: 0.32, duration: 0.3, gain: 0.025, attack: 0.004, pan: 0.22 });
}

export function playCardPickup() {
  const ctx = getCtx();
  if (!ctx) return;
  playFilteredNoise(ctx, { start: 0, duration: 0.09, gain: 0.045, freq: 2400, endFreq: 3600, q: 1.4, type: "bandpass" });
  playTone(ctx, { freq: 520, endFreq: 700, type: "sine", start: 0, duration: 0.08, gain: 0.02 });
}

export function playCardHoverSlot() {
  const ctx = getCtx();
  if (!ctx) return;
  playTone(ctx, { freq: 980, type: "sine", start: 0, duration: 0.05, gain: 0.012 });
}

/* Card slides into a sleeve: soft paper + leather thock, pitched by slot */
export function playCardDrop(slotIndex = 0) {
  const ctx = getCtx();
  if (!ctx) return;
  const scale = [392, 440, 493.88, 523.25, 587.33, 659.25, 698.46, 783.99, 880];
  const f = scale[Math.max(0, Math.min(scale.length - 1, slotIndex))];
  playFilteredNoise(ctx, { start: 0, duration: 0.08, gain: 0.05, freq: 1500, endFreq: 700, q: 0.9, type: "bandpass" });
  playTone(ctx, { freq: 150, endFreq: 90, type: "sine", start: 0.02, duration: 0.11, gain: 0.1, attack: 0.002 });
  playTone(ctx, { freq: f, type: "triangle", start: 0.05, duration: 0.2, gain: 0.03 });
  playTone(ctx, { freq: f * 1.5, type: "sine", start: 0.08, duration: 0.24, gain: 0.018 });
}

export function playCardRemove() {
  const ctx = getCtx();
  if (!ctx) return;
  playFilteredNoise(ctx, { start: 0, duration: 0.16, gain: 0.04, freq: 3000, endFreq: 900, q: 1.2, type: "bandpass" });
  playTone(ctx, { freq: 520, endFreq: 300, type: "sine", start: 0.02, duration: 0.14, gain: 0.025 });
}

export function playCardReject() {
  const ctx = getCtx();
  if (!ctx) return;
  playTone(ctx, { freq: 196, type: "square", start: 0, duration: 0.09, gain: 0.02, filterFreq: 700 });
  playTone(ctx, { freq: 164.81, type: "square", start: 0.1, duration: 0.14, gain: 0.02, filterFreq: 600 });
}

export function playLockedTap() {
  const ctx = getCtx();
  if (!ctx) return;
  playTone(ctx, { freq: 660, type: "triangle", start: 0, duration: 0.05, gain: 0.03 });
  playFilteredNoise(ctx, { start: 0.01, duration: 0.05, gain: 0.04, freq: 4200, q: 3, type: "bandpass" });
  playTone(ctx, { freq: 330, type: "sine", start: 0.04, duration: 0.12, gain: 0.03 });
}

const RANK_PITCH = { D: 0, B: 2, A: 4, S: 7, SS: 9 };

/* Suspense swell before an S / SS affix line lands */
export function playAffixOmen(rank = "S") {
  const ctx = getCtx();
  if (!ctx) return;
  const ss = rank === "SS";
  playFilteredNoise(ctx, { start: 0, duration: ss ? 0.7 : 0.45, gain: ss ? 0.05 : 0.035, freq: 400, endFreq: ss ? 4800 : 3000, q: 2, type: "bandpass", attack: ss ? 0.55 : 0.35 });
  playTone(ctx, { freq: 220, endFreq: ss ? 440 : 330, type: "sine", start: 0, duration: ss ? 0.7 : 0.45, gain: 0.03, attack: 0.3 });
}

/* One affix line inks in. Exclusive lines get a warmer seal "stamp". */
export function playAffixLine(rank = "D", { exclusive = false, index = 0 } = {}) {
  const ctx = getCtx();
  if (!ctx) return;
  const semis = (RANK_PITCH[rank] ?? 0) + index;
  const base = 523.25 * Math.pow(2, semis / 12);
  if (exclusive) {
    playTone(ctx, { freq: 140, endFreq: 95, type: "sine", start: 0, duration: 0.1, gain: 0.07, attack: 0.002 });
    playFilteredNoise(ctx, { start: 0, duration: 0.05, gain: 0.03, freq: 1200, q: 1, type: "bandpass" });
  } else {
    playFilteredNoise(ctx, { start: 0, duration: 0.12, gain: 0.025, freq: 3200, endFreq: 5200, q: 1.6, type: "bandpass" });
  }
  playTone(ctx, { freq: base, type: "triangle", start: 0.02, duration: 0.22, gain: 0.034 });
  playTone(ctx, { freq: base * 2, type: "sine", start: 0.05, duration: 0.28, gain: 0.016 });
  if (rank === "S" || rank === "SS") {
    triggerAudioVacuum(110);
    [1, 1.25, 1.5, 2].forEach((m, i) => {
      playTone(ctx, { freq: base * m, type: "sine", start: 0.06 + i * 0.04, duration: 0.5, gain: rank === "SS" ? 0.03 : 0.022, pan: (i - 1.5) * 0.3 });
    });
    playTone(ctx, { freq: 98, endFreq: 60, type: "sine", start: 0.02, duration: 0.3, gain: 0.09 });
  }
}

/* Balatro-style scoring ticks: base (gold) vs mult (crimson), rising pitch per step */
export function playScoreTick(kind = "base", step = 0) {
  const ctx = getCtx();
  if (!ctx) return;
  const semis = Math.min(14, step);
  if (kind === "base") {
    const f = 659.25 * Math.pow(2, semis / 12);
    playTone(ctx, { freq: f, type: "triangle", start: 0, duration: 0.1, gain: 0.035 });
    playFilteredNoise(ctx, { start: 0, duration: 0.04, gain: 0.03, freq: 5200, q: 3, type: "bandpass" });
  } else {
    const f = 293.66 * Math.pow(2, semis / 12);
    playTone(ctx, { freq: f, type: "sawtooth", start: 0, duration: 0.12, gain: 0.02, filterFreq: 1800 });
    playTone(ctx, { freq: f * 2, type: "sine", start: 0.01, duration: 0.16, gain: 0.03 });
    if (kind === "xmult") playTone(ctx, { freq: 110, endFreq: 70, type: "sine", start: 0, duration: 0.16, gain: 0.08 });
  }
}

export function playScoreTotal(ratio = 0.5) {
  const ctx = getCtx();
  if (!ctx) return;
  const good = ratio >= 1;
  const chord = good ? [523.25, 659.25, 783.99, 1046.5] : [440, 554.37, 659.25];
  chord.forEach((f, i) => {
    playTone(ctx, { freq: f, type: "triangle", start: i * 0.05, duration: 0.5, gain: 0.03, pan: (i - 1) * 0.25 });
  });
  playTone(ctx, { freq: 130, endFreq: 70, type: "sine", start: 0, duration: 0.3, gain: 0.09 });
}

export function playGlassShatter() {
  const ctx = getCtx();
  if (!ctx) return;
  for (let i = 0; i < 7; i++) {
    playFilteredNoise(ctx, { start: i * 0.022, duration: 0.06, gain: 0.05, freq: 3800 + Math.random() * 3000, q: 6, type: "bandpass", pan: Math.random() - 0.5 });
  }
  playTone(ctx, { freq: 2093, endFreq: 1400, type: "sine", start: 0, duration: 0.2, gain: 0.02 });
}

/* Affix codex popup: a paper card slides up, pitched by rank */
export function playAffixPeek(rank = "D") {
  const ctx = getCtx();
  if (!ctx) return;
  const semis = RANK_PITCH[rank] ?? 0;
  const base = 783.99 * Math.pow(2, semis / 12);
  playFilteredNoise(ctx, { start: 0, duration: 0.09, gain: 0.03, freq: 2400, endFreq: 5200, q: 1.2, type: "bandpass" });
  playTone(ctx, { freq: base, type: "triangle", start: 0.03, duration: 0.14, gain: 0.026 });
  playTone(ctx, { freq: base * 1.5, type: "sine", start: 0.07, duration: 0.2, gain: 0.014 });
}

/* Two affixes lock into resonance: twin chimes converge (strong = wider, brighter) */
export function playResonance(strong = false) {
  const ctx = getCtx();
  if (!ctx) return;
  const root = strong ? 587.33 : 523.25;
  playTone(ctx, { freq: root * 0.98, endFreq: root, type: "sine", start: 0, duration: 0.5, gain: 0.03, pan: -0.5 });
  playTone(ctx, { freq: root * 1.02, endFreq: root, type: "sine", start: 0, duration: 0.5, gain: 0.03, pan: 0.5 });
  playTone(ctx, { freq: root * 1.5, type: "triangle", start: 0.14, duration: 0.42, gain: 0.022 });
  if (strong) playTone(ctx, { freq: root * 2, type: "sine", start: 0.22, duration: 0.6, gain: 0.02 });
}

/* ---------- V5 Workbench Toy & Mechanism SFX ---------- */

/* Rubber stamp / voucher seal thud */
export function playStampThud() {
  const ctx = getCtx();
  if (!ctx) return;
  playTone(ctx, { freq: 185, endFreq: 72, type: "sine", start: 0, duration: 0.11, gain: 0.14, attack: 0.002 });
  playFilteredNoise(ctx, { start: 0, duration: 0.06, gain: 0.08, freq: 1100, endFreq: 420, q: 1.1, type: "bandpass" });
  playTone(ctx, { freq: 520, endFreq: 340, type: "triangle", start: 0.025, duration: 0.06, gain: 0.03 });
}

/* Crisp shears snip (014 断缘之剪) */
export function playShearsSnip() {
  const ctx = getCtx();
  if (!ctx) return;
  playFilteredNoise(ctx, { start: 0, duration: 0.055, gain: 0.09, freq: 4400, endFreq: 2100, q: 2.2, type: "bandpass" });
  playFilteredNoise(ctx, { start: 0.045, duration: 0.06, gain: 0.11, freq: 5600, endFreq: 1800, q: 2.8, type: "bandpass" });
  playTone(ctx, { freq: 1480, endFreq: 860, type: "triangle", start: 0.04, duration: 0.08, gain: 0.035 });
}

/* Cork pop + liquid splash (006 产酒之泉 / 003 涌水之壶) */
export function playCorkPop() {
  const ctx = getCtx();
  if (!ctx) return;
  playTone(ctx, { freq: 240, endFreq: 760, type: "sine", start: 0, duration: 0.075, gain: 0.13, attack: 0.002 });
  playFilteredNoise(ctx, { start: 0.055, duration: 0.12, gain: 0.06, freq: 2200, endFreq: 900, q: 1.4, type: "bandpass" });
  playTone(ctx, { freq: 587.33, type: "triangle", start: 0.09, duration: 0.16, gain: 0.03 });
}

/* Eggshell crack & hatch shimmer (037-045 / 007) */
export function playEggCrack(hatched = false) {
  const ctx = getCtx();
  if (!ctx) return;
  playFilteredNoise(ctx, { start: 0, duration: 0.045, gain: 0.09, freq: 3400, q: 3.5, type: "bandpass" });
  playFilteredNoise(ctx, { start: 0.06, duration: 0.055, gain: 0.1, freq: 4200, q: 4, type: "bandpass" });
  playTone(ctx, { freq: 620, endFreq: 420, type: "triangle", start: 0.01, duration: 0.09, gain: 0.04 });
  if (hatched) {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      playTone(ctx, { freq: f, type: "triangle", start: 0.12 + i * 0.045, duration: 0.38, gain: 0.038, pan: (i - 1.5) * 0.2 });
    });
  }
}

/* Mechanical dial / watch ratchet click (020 心度计 / 024 如果电视 / stance switch) */
export function playDialClick() {
  const ctx = getCtx();
  if (!ctx) return;
  playTone(ctx, { freq: 1120, endFreq: 640, type: "square", start: 0, duration: 0.035, gain: 0.035, filterFreq: 2600 });
  playFilteredNoise(ctx, { start: 0, duration: 0.03, gain: 0.05, freq: 3800, q: 3, type: "bandpass" });
}

/* Enamel buff badge activation chord */
export function playBuffActivate() {
  const ctx = getCtx();
  if (!ctx) return;
  [587.33, 739.99, 880, 1174.66].forEach((f, i) => {
    playTone(ctx, { freq: f, type: "triangle", start: i * 0.035, duration: 0.28, gain: 0.032, pan: (i - 1.5) * 0.18 });
  });
}

/* Heavy power switch lever throw (072 疯狂博士整形机 / 061 体检舱) */
export function playSwitchLever() {
  const ctx = getCtx();
  if (!ctx) return;
  playTone(ctx, { freq: 130, endFreq: 210, type: "sawtooth", start: 0, duration: 0.09, gain: 0.05, filterFreq: 900 });
  playFilteredNoise(ctx, { start: 0.05, duration: 0.07, gain: 0.08, freq: 2000, q: 2, type: "bandpass" });
  playTone(ctx, { freq: 440, endFreq: 880, type: "sine", start: 0.08, duration: 0.18, gain: 0.04 });
}

/* Dispatch a named widget SFX cue safely */
export function playWidgetCue(cue) {
  switch (cue) {
    case "stamp": playStampThud(); break;
    case "shears": playShearsSnip(); break;
    case "cork": playCorkPop(); break;
    case "egg": playEggCrack(false); break;
    case "egg_hatch": playEggCrack(true); break;
    case "dial": playDialClick(); break;
    case "buff": playBuffActivate(); break;
    case "lever": playSwitchLever(); break;
    case "bubble": playBubblePop(); break;
    case "coin": playCoinClaim(); break;
    default: playClick(); break;
  }
}
