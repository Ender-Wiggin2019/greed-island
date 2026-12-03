/* Procedural Web Audio tactile SFX engine — zero external assets, graceful fallback. */

const STORAGE_KEY = "gi:sound:muted";

let audioCtx = null;
let noiseBuffer = null;
let muted = false;

try {
  muted = localStorage.getItem(STORAGE_KEY) === "1";
} catch {
  muted = false;
}

const listeners = new Set();

export function isSoundMuted() {
  return muted;
}

export function setSoundMuted(next) {
  muted = Boolean(next);
  try {
    localStorage.setItem(STORAGE_KEY, muted ? "1" : "0");
  } catch {
    /* ignore */
  }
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

function getCtx() {
  if (muted) return null;
  if (typeof window === "undefined") return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    try {
      audioCtx = new Ctx();
    } catch {
      return null;
    }
  }
  if (audioCtx.state === "suspended") {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function getNoiseBuffer(ctx) {
  if (noiseBuffer && noiseBuffer.sampleRate === ctx.sampleRate) return noiseBuffer;
  const len = Math.floor(ctx.sampleRate * 1.2);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  noiseBuffer = buf;
  return buf;
}

function playTone(ctx, {
  freq = 440,
  endFreq = null,
  type = "sine",
  start = 0,
  duration = 0.14,
  gain = 0.08,
  attack = 0.008,
}) {
  const t0 = ctx.currentTime + start;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (endFreq != null) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + duration);
  }
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.linearRampToValueAtTime(gain, t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
  osc.connect(g);
  g.connect(ctx.destination);
  osc.start(t0);
  osc.stop(t0 + duration + 0.02);
}

function playFilteredNoise(ctx, {
  start = 0,
  duration = 0.12,
  gain = 0.06,
  freq = 2400,
  q = 1.6,
  type = "bandpass",
}) {
  const t0 = ctx.currentTime + start;
  const src = ctx.createBufferSource();
  src.buffer = getNoiseBuffer(ctx);
  const filter = ctx.createBiquadFilter();
  filter.type = type;
  filter.frequency.setValueAtTime(freq, t0);
  filter.Q.setValueAtTime(q, t0);

  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.linearRampToValueAtTime(gain, t0 + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

  src.connect(filter);
  filter.connect(g);
  g.connect(ctx.destination);
  src.start(t0, Math.random() * 0.4, duration + 0.02);
}

export function playClick() {
  const ctx = getCtx();
  if (!ctx) return;
  playTone(ctx, { freq: 620, endFreq: 420, type: "triangle", duration: 0.045, gain: 0.045, attack: 0.003 });
}

export function playHoverTick() {
  const ctx = getCtx();
  if (!ctx) return;
  playTone(ctx, { freq: 980, endFreq: 1220, type: "sine", duration: 0.032, gain: 0.018, attack: 0.002 });
}

export function playCoinSpend() {
  const ctx = getCtx();
  if (!ctx) return;
  playTone(ctx, { freq: 1175, type: "sine", start: 0, duration: 0.14, gain: 0.065 });
  playTone(ctx, { freq: 1568, type: "sine", start: 0.055, duration: 0.22, gain: 0.07 });
  playTone(ctx, { freq: 2349, type: "triangle", start: 0.09, duration: 0.24, gain: 0.035 });
}

export function playCoinClaim() {
  const ctx = getCtx();
  if (!ctx) return;
  const notes = [880, 1174.66, 1396.91, 1760, 2349.32];
  notes.forEach((freq, idx) => {
    playTone(ctx, {
      freq,
      type: idx % 2 === 0 ? "sine" : "triangle",
      start: idx * 0.052,
      duration: 0.24,
      gain: 0.065 - idx * 0.006,
      attack: 0.005,
    });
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
  playFilteredNoise(ctx, {
    duration: 0.055,
    gain: 0.035 + progress * 0.04,
    freq,
    q: 2.2,
    type: "bandpass",
  });
  playTone(ctx, {
    freq: 320 + progress * 540,
    endFreq: 380 + progress * 660,
    type: "sine",
    duration: 0.05,
    gain: 0.014 + progress * 0.018,
  });
}

export function playPackRipOpen() {
  const ctx = getCtx();
  if (!ctx) return;
  // Crisp foil tear burst
  playFilteredNoise(ctx, { start: 0, duration: 0.24, gain: 0.11, freq: 3200, q: 1.1, type: "highpass" });
  playFilteredNoise(ctx, { start: 0.03, duration: 0.18, gain: 0.09, freq: 1400, q: 1.4, type: "bandpass" });
  // Deep tactile thump
  playTone(ctx, { freq: 165, endFreq: 52, type: "sine", start: 0.02, duration: 0.26, gain: 0.13, attack: 0.005 });
  // Ethereal Greed Island Nen shimmer swell
  const chord = [440, 554.37, 659.25, 880, 1108.73];
  chord.forEach((f, idx) => {
    playTone(ctx, {
      freq: f,
      type: idx % 2 === 0 ? "triangle" : "sine",
      start: 0.06 + idx * 0.045,
      duration: 0.55,
      gain: 0.036,
      attack: 0.025,
    });
  });
}

export function playCardFlip(soundTier = 0, isAlt = false) {
  const ctx = getCtx();
  if (!ctx) return;
  // Paper snap
  playFilteredNoise(ctx, { start: 0, duration: 0.08, gain: 0.06, freq: 2200, q: 1.5, type: "bandpass" });
  playTone(ctx, { freq: 290, endFreq: 480, type: "triangle", start: 0, duration: 0.08, gain: 0.045 });

  if (isAlt) {
    // Full-art prismatic harp cascade + rich golden resonance!
    const notes = [523.25, 659.25, 783.99, 987.77, 1046.5, 1318.5, 1567.98, 2093];
    notes.forEach((f, i) => {
      playTone(ctx, {
        freq: f,
        type: i < 3 ? "triangle" : "sine",
        start: 0.04 + i * 0.048,
        duration: 0.65 - i * 0.03,
        gain: 0.052,
        attack: 0.012,
      });
    });
    playTone(ctx, { freq: 261.63, type: "sine", start: 0.05, duration: 0.75, gain: 0.075, attack: 0.03 });
    return;
  }

  if (soundTier >= 4) {
    // SS Sovereign chord
    const notes = [392, 493.88, 587.33, 783.99, 1174.66];
    notes.forEach((f, i) => {
      playTone(ctx, {
        freq: f,
        type: i === 0 ? "triangle" : "sine",
        start: 0.04 + i * 0.055,
        duration: 0.58,
        gain: 0.05,
        attack: 0.015,
      });
    });
  } else if (soundTier === 3) {
    // S Cosmos shimmer
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      playTone(ctx, { freq: f, type: "sine", start: 0.03 + i * 0.045, duration: 0.42, gain: 0.042 });
    });
  } else if (soundTier === 2) {
    // A/B Holo sparkle
    playTone(ctx, { freq: 587.33, type: "sine", start: 0.03, duration: 0.26, gain: 0.04 });
    playTone(ctx, { freq: 880, type: "sine", start: 0.08, duration: 0.3, gain: 0.036 });
  } else if (soundTier === 1) {
    // C/D Satin subtle chime
    playTone(ctx, { freq: 659.25, type: "sine", start: 0.03, duration: 0.16, gain: 0.025 });
  }
}

export function playPageTurn() {
  const ctx = getCtx();
  if (!ctx) return;
  playFilteredNoise(ctx, { start: 0, duration: 0.14, gain: 0.05, freq: 1650, q: 0.9, type: "bandpass" });
  playTone(ctx, { freq: 240, endFreq: 160, type: "sine", start: 0.02, duration: 0.1, gain: 0.025 });
}
