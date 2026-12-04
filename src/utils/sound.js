/* Procedural Web Audio tactile SFX engine — zero external assets, graceful fallback.
 * Features Hearthstone-inspired 2-beat reveal audio:
 *   1. playCardCharge(soundTier, isAlt): escalating anticipation swell as rarity light leaks out.
 *   2. playCardFlip(soundTier, isAlt): punchy impact + rarity-calibrated harmonic climax!
 */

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
  const len = Math.floor(ctx.sampleRate * 1.4);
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
  g.gain.linearRampToValueAtTime(gain, t0 + Math.min(attack, duration * 0.8));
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
  endFreq = null,
  q = 1.6,
  type = "bandpass",
  attack = 0.01,
}) {
  const t0 = ctx.currentTime + start;
  const src = ctx.createBufferSource();
  src.buffer = getNoiseBuffer(ctx);
  const filter = ctx.createBiquadFilter();
  filter.type = type;
  filter.frequency.setValueAtTime(freq, t0);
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
  g.connect(ctx.destination);
  src.start(t0, Math.random() * 0.3, duration + 0.02);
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

/* Joyful burst of golden coins spilling out of A-22 Toraemon's belly pocket */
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
    });
  });
}

/* Ascending metallic pickup clink as each flying coin lands in the HUD counter */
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

export function playPackChargeSwell() {
  const ctx = getCtx();
  if (!ctx) return;
  // Rising Nen compression swell (Clash Royale chest-shake tension!)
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
  // Two crisp anticipation heartbeat ticks
  playTone(ctx, { freq: 520, endFreq: 680, type: "sine", start: 0.24, duration: 0.09, gain: 0.024, attack: 0.005 });
  playTone(ctx, { freq: 660, endFreq: 880, type: "sine", start: 0.5, duration: 0.11, gain: 0.03, attack: 0.005 });
}

export function playCardDeal(index = 0) {
  const ctx = getCtx();
  if (!ctx) return;
  const pitch = 1 + index * 0.07;
  playFilteredNoise(ctx, {
    start: 0,
    duration: 0.12,
    gain: 0.042,
    freq: 1500 * pitch,
    endFreq: 850,
    q: 1.2,
    type: "bandpass",
    attack: 0.01,
  });
  playTone(ctx, {
    freq: 195 * pitch,
    endFreq: 135 * pitch,
    type: "sine",
    start: 0.05,
    duration: 0.09,
    gain: 0.028,
    attack: 0.005,
  });
}

export function playPackRipOpen() {
  const ctx = getCtx();
  if (!ctx) return;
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
    });
  });
}

/* Clash Royale / Hearthstone mid-charge rarity breakthrough ("破境升格") chime! */
export function playRarityBreakthrough(kind = "cosmos") {
  const ctx = getCtx();
  if (!ctx) return;
  const isRainbow = kind === "alt";
  const isMythic = kind === "mythic" || kind === "gm";

  // Crisp prismatic shatter + deep dramatic sub-drop
  playTone(ctx, { freq: 160, endFreq: 54, type: "sine", start: 0, duration: 0.36, gain: 0.12, attack: 0.006 });
  playFilteredNoise(ctx, {
    start: 0,
    duration: 0.32,
    gain: 0.085,
    freq: isRainbow ? 4200 : 2800,
    endFreq: 1400,
    q: 1.2,
    type: "highpass",
    attack: 0.01,
  });

  // Soaring ascending fanfare during the vertical light-pillar splash
  const notes = isRainbow
    ? [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98, 2093, 2637.02]
    : isMythic
      ? [392, 493.88, 587.33, 783.99, 987.77, 1174.66, 1567.98]
      : [329.63, 440, 523.25, 659.25, 880, 1046.5];

  notes.forEach((f, i) => {
    playTone(ctx, {
      freq: f,
      endFreq: f * 1.03,
      type: i < 2 ? "triangle" : "sine",
      start: 0.03 + i * (isRainbow ? 0.12 : 0.11),
      duration: 0.72,
      gain: 0.036 + i * 0.004,
      attack: 0.02,
    });
  });
}

/* Beat 1: Hearthstone-style rarity light buildup BEFORE the card flips! */
export function playCardCharge(soundTier = 0, isAlt = false) {
  const ctx = getCtx();
  if (!ctx) return;

  // Tactile finger click-lift
  playTone(ctx, { freq: 360, endFreq: 540, type: "triangle", start: 0, duration: 0.07, gain: 0.042, attack: 0.003 });

  if (isAlt || soundTier >= 3) {
    // Stage 1A dramatic low-end suspense swell leading into the mid-charge breakthrough!
    playTone(ctx, { freq: 110, endFreq: 220, type: "triangle", start: 0.02, duration: 0.62, gain: 0.07, attack: 0.15 });
    playTone(ctx, { freq: 220, endFreq: 392, type: "sine", start: 0.06, duration: 0.56, gain: 0.048, attack: 0.16 });
    playFilteredNoise(ctx, { start: 0.04, duration: 0.58, gain: 0.055, freq: 560, endFreq: 2600, q: 1.9, type: "bandpass", attack: 0.24 });
    return;
  }

  if (soundTier === 2) {
    // A/B Arcane Amethyst Purple: fuller mystical rising chord swell (~0.92s)
    playTone(ctx, { freq: 220, endFreq: 440, type: "triangle", start: 0.02, duration: 0.88, gain: 0.052, attack: 0.18 });
    playTone(ctx, { freq: 329.63, endFreq: 659.25, type: "sine", start: 0.1, duration: 0.8, gain: 0.042, attack: 0.18 });
    playTone(ctx, { freq: 493.88, endFreq: 880, type: "sine", start: 0.28, duration: 0.62, gain: 0.032, attack: 0.16 });
    playFilteredNoise(ctx, { start: 0.04, duration: 0.84, gain: 0.042, freq: 820, endFreq: 2600, q: 2.1, type: "bandpass", attack: 0.26 });
  } else if (soundTier === 1) {
    // C/D Frost Sapphire Blue: crisp crystalline swell (~0.58s)
    playTone(ctx, { freq: 392, endFreq: 740, type: "sine", start: 0.02, duration: 0.56, gain: 0.04, attack: 0.12 });
    playTone(ctx, { freq: 587.33, endFreq: 987.77, type: "sine", start: 0.12, duration: 0.46, gain: 0.03, attack: 0.12 });
  } else {
    // E-H Ivory Pearl: tactile warm lift (~0.38s)
    playTone(ctx, { freq: 440, endFreq: 659.25, type: "sine", start: 0.02, duration: 0.34, gain: 0.028, attack: 0.06 });
  }
}

/* Beat 2: Explosive 3D spin-flip climax calibrated to rarity! */
export function playCardFlip(soundTier = 0, isAlt = false) {
  const ctx = getCtx();
  if (!ctx) return;

  // Air-whoosh + crisp card spin snap
  playFilteredNoise(ctx, { start: 0, duration: 0.11, gain: 0.068, freq: 2400, endFreq: 1200, q: 1.4, type: "bandpass" });
  playTone(ctx, { freq: 290, endFreq: 510, type: "triangle", start: 0, duration: 0.09, gain: 0.046 });

  if (isAlt) {
    // Full-Art Hyper-Prismatic Rainbow: cosmic sub-impact + radiant 2-octave celesta harp explosion!
    playTone(ctx, { freq: 145, endFreq: 48, type: "sine", start: 0.02, duration: 0.42, gain: 0.14, attack: 0.008 });
    playFilteredNoise(ctx, { start: 0.02, duration: 0.35, gain: 0.09, freq: 3800, endFreq: 1600, q: 1.1, type: "highpass" });
    const notes = [523.25, 659.25, 783.99, 987.77, 1046.5, 1318.51, 1567.98, 1975.53, 2093, 2637.02];
    notes.forEach((f, i) => {
      playTone(ctx, {
        freq: f,
        type: i < 3 ? "triangle" : "sine",
        start: 0.03 + i * 0.046,
        duration: 0.78 - i * 0.025,
        gain: 0.055,
        attack: 0.01,
      });
    });
    playTone(ctx, { freq: 261.63, type: "triangle", start: 0.05, duration: 0.95, gain: 0.075, attack: 0.03 });
    playTone(ctx, { freq: 392.0, type: "sine", start: 0.07, duration: 0.9, gain: 0.055, attack: 0.04 });
    return;
  }

  if (soundTier >= 4) {
    // SS Solar Sovereign Gold: thunderous bass drop + triumphant sovereign fanfare
    playTone(ctx, { freq: 138, endFreq: 44, type: "sine", start: 0.02, duration: 0.38, gain: 0.135, attack: 0.008 });
    playFilteredNoise(ctx, { start: 0.02, duration: 0.26, gain: 0.08, freq: 3000, q: 1.2, type: "highpass" });
    const notes = [392, 493.88, 587.33, 783.99, 987.77, 1174.66, 1567.98];
    notes.forEach((f, i) => {
      playTone(ctx, {
        freq: f,
        type: i < 2 ? "sawtooth" : i < 4 ? "triangle" : "sine",
        start: 0.03 + i * 0.052,
        duration: 0.72,
        gain: i < 2 ? 0.036 : 0.054,
        attack: 0.014,
      });
    });
  } else if (soundTier === 3) {
    // S Blazing Legendary Orange: Hearthstone-inspired blazing orange legendary brass chord!
    playTone(ctx, { freq: 155, endFreq: 54, type: "sine", start: 0.02, duration: 0.3, gain: 0.115, attack: 0.006 });
    const notes = [392, 523.25, 659.25, 783.99, 1046.5, 1318.5];
    notes.forEach((f, i) => {
      playTone(ctx, {
        freq: f,
        type: i < 2 ? "triangle" : "sine",
        start: 0.03 + i * 0.048,
        duration: 0.56,
        gain: 0.05,
        attack: 0.012,
      });
    });
  } else if (soundTier === 2) {
    // A/B Arcane Amethyst Purple: resonant magical chord
    playTone(ctx, { freq: 196, endFreq: 84, type: "sine", start: 0.02, duration: 0.2, gain: 0.075, attack: 0.005 });
    [440, 554.37, 659.25, 880].forEach((f, i) => {
      playTone(ctx, { freq: f, type: "sine", start: 0.03 + i * 0.04, duration: 0.36, gain: 0.042 });
    });
  } else if (soundTier === 1) {
    // C/D Frost Sapphire Blue: crisp icy dual chime
    playTone(ctx, { freq: 659.25, type: "sine", start: 0.03, duration: 0.22, gain: 0.034 });
    playTone(ctx, { freq: 987.77, type: "sine", start: 0.08, duration: 0.24, gain: 0.028 });
  } else {
    // E-H Ivory Pearl: crisp card snap + soft chime
    playTone(ctx, { freq: 587.33, type: "sine", start: 0.02, duration: 0.12, gain: 0.02 });
  }
}

export function playPageTurn() {
  const ctx = getCtx();
  if (!ctx) return;
  playFilteredNoise(ctx, { start: 0, duration: 0.14, gain: 0.05, freq: 1650, q: 0.9, type: "bandpass" });
  playTone(ctx, { freq: 240, endFreq: 160, type: "sine", start: 0.02, duration: 0.1, gain: 0.025 });
}

/* Crisp jewel-enamel click + crystalline shimmer when switching story affixes ("词条") */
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
