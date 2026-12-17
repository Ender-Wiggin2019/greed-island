/*
 * Nen Flow's little adventure band.
 *
 * This file intentionally has no dependencies and does not use a transport
 * timer as its source of truth.  Web Audio gets notes with absolute times so
 * the kick stays on the same sample-accurate grid even when a frame is late.
 * The public position is derived from the audio clock when it is available,
 * and from performance.now() otherwise.  That makes the game playable in a
 * private tab, in a browser without Web Audio, and while an AudioContext is
 * being resumed by an autoplay policy.
 */

const TAU = Math.PI * 2;
const BAR_BEATS = 4;
const DEFAULT_BPM = 108;
const MIN_BPM = 62;
const MAX_BPM = 168;
const START_LEAD_SECONDS = 0.045;
const LOOK_AHEAD_SECONDS = 1.35;
const SCHEDULER_MS = 80;
// Headroom for a simultaneous kick, melody, short chord and key confirmation.
const MASTER_LEVEL = 0.86;
const EPSILON = 0.0001;

const clamp = (value, min, max) => {
  const number = Number(value);
  if (!Number.isFinite(number)) return min;
  return Math.min(max, Math.max(min, number));
};

const finite = (value, fallback) => {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
};

const midi = (note) => 440 * 2 ** ((Number(note) - 69) / 12);

const normalLevel = (value) => {
  const number = Number(value);
  return Number.isInteger(number) && number >= 0 && number <= 2 ? number : 0;
};

const normalRound = (value) => Math.max(1, Math.floor(finite(value, 1)));

const audioContextConstructor = () => {
  if (typeof globalThis === "undefined") return null;
  return globalThis.AudioContext || globalThis.webkitAudioContext || null;
};

const performanceSeconds = () => {
  try {
    const value = globalThis.performance?.now?.();
    if (Number.isFinite(Number(value))) return Number(value) / 1000;
  } catch {
    // A locked-down document can expose performance without now().
  }
  return Date.now() / 1000;
};

const contextSeconds = (context) => {
  const value = Number(context?.currentTime);
  return Number.isFinite(value) ? value : null;
};

const call = (target, method, ...args) => {
  if (!target) return false;
  try {
    if (typeof target[method] === "function") {
      target[method](...args);
      return true;
    }
  } catch {
    // Tiny Web Audio shims often implement only .value.  Fall through.
  }
  return false;
};

const setParam = (param, value, at) => {
  if (!param) return;
  const next = finite(value, 0);
  if (!call(param, "setValueAtTime", next, finite(at, 0))) {
    try {
      param.value = next;
    } catch {
      // Ignore a read-only AudioParam from an incomplete test/browser shim.
    }
  }
};

const rampParam = (param, value, at) => {
  if (!param) return;
  const next = finite(value, 0);
  if (!call(param, "linearRampToValueAtTime", next, finite(at, 0))) setParam(param, next, at);
};

const cancelParam = (param, at) => {
  call(param, "cancelScheduledValues", finite(at, 0));
};

const tag = (node, role) => {
  if (!node || !role) return;
  try {
    node.nenMusicRole = role;
  } catch {
    // Native nodes are extensible in current browsers; some shims are not.
  }
};

const callConnect = (node, destination) => {
  if (!node || !destination) return false;
  try {
    node.connect?.(destination);
    return true;
  } catch {
    return false;
  }
};

const disconnect = (node) => {
  try {
    node?.disconnect?.();
  } catch {
    // Disconnecting an already-ended voice is harmless.
  }
};

const CHORDS = [
  // D major, B minor, G major, A sus / A major.  The final C# points home to
  // D when the four-bar phrase turns over.
  { root: 50, bass: 38, tones: [62, 66, 69, 74] },
  { root: 47, bass: 35, tones: [59, 62, 66, 71] },
  { root: 43, bass: 31, tones: [55, 59, 62, 67] },
  { root: 45, bass: 33, tones: [57, 61, 64, 69] },
];

// Each row is one four-beat bar.  The notes deliberately leave little gaps;
// a handheld melody needs air between the plucks and the drum transients.
const MOTIFS = [
  [
    [
      [0, 69, 0.57],
      [0.75, 66, 0.2],
      [1, 64, 0.36],
      [1.5, 66, 0.28],
      [2, 69, 0.57],
      [2.75, 71, 0.22],
      [3, 74, 0.7],
    ],
    [
      [0, 71, 0.6],
      [0.75, 69, 0.21],
      [1, 66, 0.38],
      [1.5, 64, 0.31],
      [2, 62, 0.58],
      [2.75, 64, 0.2],
      [3, 66, 0.4],
      [3.5, 69, 0.32],
    ],
    [
      [0, 67, 0.35],
      [0.5, 71, 0.3],
      [1, 74, 0.67],
      [1.75, 71, 0.21],
      [2, 69, 0.35],
      [2.5, 67, 0.31],
      [3, 62, 0.61],
    ],
    [
      [0, 64, 0.46],
      [0.5, 69, 0.28],
      [1, 73, 0.36],
      [1.5, 76, 0.35],
      [2, 74, 0.49],
      [2.75, 73, 0.19],
      [3, 69, 0.3],
      [3.5, 64, 0.25],
    ],
  ],
  [
    [
      [0, 74, 0.37],
      [0.75, 76, 0.2],
      [1, 78, 0.34],
      [1.5, 76, 0.24],
      [2.25, 74, 0.24],
      [2.75, 71, 0.2],
      [3, 69, 0.37],
      [3.5, 71, 0.22],
    ],
    [
      [0, 71, 0.36],
      [0.5, 69, 0.24],
      [1, 71, 0.3],
      [1.75, 74, 0.2],
      [2, 76, 0.34],
      [2.5, 74, 0.22],
      [3, 71, 0.36],
      [3.5, 69, 0.2],
    ],
    [
      [0, 74, 0.34],
      [0.5, 76, 0.22],
      [1, 78, 0.34],
      [1.5, 81, 0.22],
      [2, 78, 0.34],
      [2.5, 76, 0.22],
      [3, 74, 0.34],
      [3.5, 71, 0.25],
    ],
    [
      [0, 76, 0.38],
      [0.5, 78, 0.22],
      [1, 81, 0.34],
      [1.5, 78, 0.22],
      [2, 76, 0.34],
      [2.5, 74, 0.22],
      [3, 71, 0.34],
      [3.5, 69, 0.27],
    ],
  ],
  [
    [
      [0, 76, 0.22],
      [0.25, 78, 0.18],
      [0.5, 81, 0.2],
      [1, 78, 0.22],
      [1.5, 76, 0.2],
      [2, 74, 0.22],
      [2.5, 76, 0.2],
      [3, 78, 0.22],
      [3.5, 81, 0.2],
    ],
    [
      [0, 74, 0.22],
      [0.5, 76, 0.2],
      [0.75, 78, 0.18],
      [1, 81, 0.22],
      [1.5, 78, 0.2],
      [2, 76, 0.22],
      [2.5, 74, 0.2],
      [3, 71, 0.22],
      [3.5, 74, 0.2],
    ],
    [
      [0, 79, 0.22],
      [0.5, 81, 0.2],
      [1, 83, 0.22],
      [1.5, 81, 0.2],
      [2, 79, 0.22],
      [2.5, 76, 0.2],
      [3, 74, 0.22],
      [3.5, 76, 0.2],
    ],
    [
      [0, 81, 0.24],
      [0.5, 83, 0.2],
      [1, 85, 0.24],
      [1.5, 83, 0.2],
      [2, 81, 0.24],
      [2.5, 78, 0.2],
      [3, 76, 0.24],
      [3.5, 74, 0.26],
    ],
  ],
];

const FX_NOTES = {
  tap: [{ note: 79, delay: 0, duration: 0.035, level: 0.06 }],
  perfect: [
    { note: 74, delay: 0, duration: 0.06, level: 0.065 },
    { note: 78, delay: 0.045, duration: 0.06, level: 0.07 },
    { note: 81, delay: 0.09, duration: 0.1, level: 0.075 },
  ],
  good: [
    { note: 74, delay: 0, duration: 0.055, level: 0.06 },
    { note: 78, delay: 0.055, duration: 0.075, level: 0.06 },
  ],
  miss: [
    { note: 57, end: 52, delay: 0, duration: 0.13, level: 0.065 },
    { note: 45, delay: 0.035, duration: 0.12, level: 0.035 },
  ],
  focus: [
    { note: 62, end: 69, delay: 0, duration: 0.18, level: 0.05 },
    { note: 74, delay: 0.07, duration: 0.08, level: 0.035 },
  ],
  number: [{ note: 86, delay: 0, duration: 0.05, level: 0.06 }],
  win: [
    { note: 74, delay: 0, duration: 0.08, level: 0.06 },
    { note: 78, delay: 0.07, duration: 0.08, level: 0.065 },
    { note: 81, delay: 0.14, duration: 0.08, level: 0.07 },
    { note: 86, delay: 0.21, duration: 0.15, level: 0.075 },
  ],
  retry: [
    { note: 57, end: 62, delay: 0, duration: 0.1, level: 0.05 },
    { note: 62, end: 69, delay: 0.08, duration: 0.11, level: 0.055 },
  ],
  flip: [
    { note: 81, delay: 0, duration: 0.035, level: 0.045 },
    { note: 86, delay: 0.045, duration: 0.045, level: 0.05 },
  ],
  // Card sounds are deliberately tiny, dry gestures.  They can sit on top
  // of the slow groove without stealing the melody's register or tail.
  steal: [
    { note: 69, delay: 0, duration: 0.045, level: 0.05 },
    { note: 76, delay: 0.055, duration: 0.065, level: 0.055 },
    { note: 81, delay: 0.11, duration: 0.075, level: 0.06 },
  ],
  block: [
    { note: 62, end: 58, delay: 0, duration: 0.08, level: 0.05 },
    { note: 55, end: 50, delay: 0.065, duration: 0.1, level: 0.04 },
  ],
};

export function createMusic() {
  let context = null;
  let master = null;
  let musicBus = null;
  let muted = false;
  let destroyed = false;
  let status = "stopped";
  let currentBpm = DEFAULT_BPM;
  let currentLevel = 0;
  let currentRound = 1;
  let phase = "play";
  let secondsPerBeat = 60 / currentBpm;
  let beatZeroAudio = 0;
  let beatZeroPerformance = 0;
  let pausedPosition = 0;
  let clock = "performance";
  let outputDelay = 0;
  let resumeFloor = -Infinity;
  let nextBar = 0;
  let endBeat = Infinity;
  let schedulerTimer = null;
  const voices = new Set();
  const noiseBuffers = new Map();

  const audioNow = () => contextSeconds(context);

  const clearScheduler = () => {
    if (schedulerTimer !== null) {
      clearTimeout(schedulerTimer);
      schedulerTimer = null;
    }
  };

  const ensureContext = () => {
    if (destroyed) return null;
    if (context && context.state !== "closed") return context;
    const Constructor = audioContextConstructor();
    if (typeof Constructor !== "function") return null;
    try {
      const next = new Constructor();
      if (!next || typeof next.createGain !== "function") return null;
      const bus = next.createGain();
      const song = next.createGain();
      if (!bus || !song || !callConnect(bus, next.destination) || !callConnect(song, bus)) return null;
      context = next;
      master = bus;
      musicBus = song;
      tag(master, "master");
      tag(musicBus, "music-bus");
      setParam(master.gain, muted ? 0 : MASTER_LEVEL, contextSeconds(context) ?? 0);
      setParam(musicBus.gain, muted ? 0 : songLevel(), contextSeconds(context) ?? 0);
      return context;
    } catch {
      context = null;
      master = null;
      musicBus = null;
      return null;
    }
  };

  const setMaster = (target, at = audioNow() ?? 0) => {
    if (!master?.gain) return;
    const value = clamp(target, 0, 1);
    cancelParam(master.gain, at);
    if (!call(master.gain, "setTargetAtTime", value, at, 0.008)) setParam(master.gain, value, at);
  };

  const desiredMaster = () => (muted || status === "paused" ? 0 : MASTER_LEVEL);

  const phaseScale = () => {
    switch (phase) {
      case "cards":
        return 0.56;
      case "impact":
        return 0.7;
      case "opening":
        return 0.84;
      default:
        return 1;
    }
  };

  const songLevel = () => (muted || status === "paused" ? 0 : phaseScale());

  const setSongBus = (at = audioNow() ?? 0) => {
    if (!musicBus?.gain) return;
    const value = clamp(songLevel(), 0, 1);
    cancelParam(musicBus.gain, at);
    if (!call(musicBus.gain, "setTargetAtTime", value, at, 0.035)) setParam(musicBus.gain, value, at);
  };

  const removeVoice = (voice) => {
    if (!voice || voice.removed) return;
    voice.removed = true;
    voices.delete(voice);
    for (const node of voice.nodes) disconnect(node);
  };

  const cancelVoices = () => {
    const now = audioNow() ?? 0;
    for (const voice of [...voices]) {
      voice.cancelled = true;
      cancelParam(voice.envelope?.gain, now);
      setParam(voice.envelope?.gain, 0, now);
      const stopAt = voice.startAt > now + 0.002 ? voice.startAt + 0.006 : now + 0.006;
      try {
        voice.source?.stop?.(stopAt);
      } catch {
        // An ended source or an unsupported fake source is safe to ignore.
      }
      removeVoice(voice);
    }
    voices.clear();
  };

  const cancelFutureMusic = () => {
    const now = audioNow() ?? 0;
    for (const voice of [...voices]) {
      if (!voice.music || voice.startAt <= now + 0.018) continue;
      voice.cancelled = true;
      cancelParam(voice.envelope?.gain, now);
      setParam(voice.envelope?.gain, 0, now);
      try {
        voice.source?.stop?.(voice.startAt + 0.006);
      } catch {
        // A source may already be ended or stopped by the browser.
      }
      removeVoice(voice);
    }
  };

  const makeFilter = (type, frequency, q, at) => {
    if (typeof context?.createBiquadFilter !== "function") return null;
    try {
      const filter = context.createBiquadFilter();
      if (!filter) return null;
      filter.type = type;
      setParam(filter.frequency, clamp(frequency, 80, 8000), at);
      setParam(filter.Q, clamp(q, 0.1, 8), at);
      return filter;
    } catch {
      return null;
    }
  };

  const phaseAllowsRole = (role) => {
    if (phase === "play" || phase === "opening") return true;
    // Card choice and impact keep the pulse and harmonic floor, but never
    // replay a cue-like lead, answer, or flourish over the decision UI.
    return !/^(?:melody|pluck|counter|spark|arp|round-|count-in|offbeat)/.test(String(role));
  };

  const scheduleTone = ({
    time,
    frequency,
    frequencyEnd = frequency,
    type = "triangle",
    level = 0.1,
    attack = 0.008,
    duration = 0.12,
    release = 0.08,
    sustain = 0.55,
    filter = 2600,
    filterType = "lowpass",
    q = 0.55,
    role = "tone",
    music = true,
  }) => {
    if (!context || !master || !Number.isFinite(Number(time))) return false;
    if (music && !phaseAllowsRole(role)) return false;
    const now = audioNow() ?? 0;
    const startAt = Number(time);
    // The look-ahead window may contain a whole bar past a short exchange.
    // Gate by the actual start beat here (rather than by bar) so every voice,
    // including count-in, arpeggio, and tiny ornament offsets, obeys endBeat.
    if (music && Number.isFinite(endBeat)) {
      const startBeat = (startAt - beatZeroAudio) / secondsPerBeat;
      if (!(startBeat < endBeat - EPSILON)) return false;
    }
    if (startAt < now - 0.018) return false;
    const body = clamp(duration, 0.012, 6);
    const attackTime = clamp(attack, 0.001, Math.max(0.001, body * 0.45));
    const releaseTime = clamp(release, 0.012, 1.2);
    const bodyEnd = startAt + body;
    const endAt = bodyEnd + releaseTime;
    let oscillator;
    let envelope;
    let filterNode = null;
    try {
      oscillator = context.createOscillator?.();
      envelope = context.createGain?.();
      if (!oscillator || !envelope) return false;
      filterNode = makeFilter(filterType, filter, q, startAt);
      oscillator.type = ["sine", "triangle", "square", "sawtooth"].includes(type) ? type : "triangle";
      tag(oscillator, role);
      tag(envelope, role + "-envelope");
      const frequencyParam = oscillator.frequency;
      setParam(frequencyParam, clamp(frequency, 28, 4200), startAt);
      if (Number.isFinite(Number(frequencyEnd)) && Math.abs(Number(frequencyEnd) - Number(frequency)) > 0.5)
        rampParam(frequencyParam, clamp(frequencyEnd, 28, 4200), bodyEnd);

      const peak = clamp(level, 0, 1);
      setParam(envelope.gain, 0, startAt);
      rampParam(envelope.gain, peak, startAt + attackTime);
      // A continuous decay avoids a tiny click on every tuned note.
      const held = peak * clamp(sustain, 0, 1);
      const decay = Math.min(body * 0.72, role === "kick" ? 0.1 : 0.15);
      rampParam(envelope.gain, held, startAt + Math.max(attackTime, decay));
      rampParam(envelope.gain, held * 0.8, bodyEnd);
      rampParam(envelope.gain, 0, endAt);
      if (filterNode) {
        callConnect(oscillator, filterNode);
        callConnect(filterNode, envelope);
      } else callConnect(oscillator, envelope);
      callConnect(envelope, music ? musicBus || master : master);

      const voice = { source: oscillator, envelope, nodes: [oscillator, envelope], startAt, endAt, music, removed: false };
      if (filterNode) voice.nodes.splice(1, 0, filterNode);
      voices.add(voice);
      oscillator.onended = () => removeVoice(voice);
      oscillator.start(startAt);
      oscillator.stop(endAt + 0.004);
      return true;
    } catch {
      disconnect(oscillator);
      disconnect(filterNode);
      disconnect(envelope);
      return false;
    }
  };

  const noiseBuffer = (duration) => {
    if (!context || typeof context.createBuffer !== "function") return null;
    const rate = Math.max(8000, Math.round(finite(context.sampleRate, 44100)));
    const length = Math.max(1, Math.ceil(rate * clamp(duration, 0.018, 0.35)));
    const key = String(length) + ":" + rate;
    if (noiseBuffers.has(key)) return noiseBuffers.get(key);
    try {
      const buffer = context.createBuffer(1, length, rate);
      const data = buffer?.getChannelData?.(0);
      if (!data) return null;
      // A tiny deterministic LCG is sufficient for percussion and avoids
      // depending on crypto or a random source unavailable in offline files.
      let seed = 0x7f4a7c15 ^ length;
      for (let index = 0; index < data.length; index += 1) {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        data[index] = ((seed / 0xffffffff) * 2 - 1) * (1 - index / data.length) ** 0.18;
      }
      noiseBuffers.set(key, buffer);
      return buffer;
    } catch {
      return null;
    }
  };

  const scheduleNoise = ({
    time,
    duration = 0.08,
    level = 0.08,
    filterType = "highpass",
    filter = 1800,
    q = 0.7,
    role = "noise",
    music = true,
  }) => {
    if (!context || !master || !Number.isFinite(Number(time))) return false;
    if (music && !phaseAllowsRole(role)) return false;
    const now = audioNow() ?? 0;
    const startAt = Number(time);
    if (music && Number.isFinite(endBeat)) {
      const startBeat = (startAt - beatZeroAudio) / secondsPerBeat;
      if (!(startBeat < endBeat - EPSILON)) return false;
    }
    if (startAt < now - 0.018) return false;
    let source;
    let envelope;
    let filterNode;
    try {
      source = context.createBufferSource?.();
      envelope = context.createGain?.();
      const buffer = noiseBuffer(duration);
      if (!source || !envelope || !buffer) return false;
      source.buffer = buffer;
      filterNode = makeFilter(filterType, filter, q, startAt);
      tag(source, role);
      tag(envelope, role + "-envelope");
      const body = clamp(duration, 0.018, 0.35);
      const endAt = startAt + body;
      setParam(envelope.gain, 0, startAt);
      rampParam(envelope.gain, clamp(level, 0, 1), startAt + Math.min(0.004, body * 0.25));
      rampParam(envelope.gain, 0, endAt);
      if (filterNode) {
        callConnect(source, filterNode);
        callConnect(filterNode, envelope);
      } else callConnect(source, envelope);
      callConnect(envelope, music ? musicBus || master : master);
      const voice = { source, envelope, nodes: [source, envelope], startAt, endAt, music, removed: false };
      if (filterNode) voice.nodes.splice(1, 0, filterNode);
      voices.add(voice);
      source.onended = () => removeVoice(voice);
      source.start(startAt);
      source.stop(endAt + 0.004);
      return true;
    } catch {
      disconnect(source);
      disconnect(filterNode);
      disconnect(envelope);
      return false;
    }
  };

  const beatTime = (beat) => beatZeroAudio + Number(beat) * secondsPerBeat;

  const scheduleKick = (beat, accent = 1) => {
    const time = beatTime(beat);
    return scheduleTone({
      time,
      frequency: 136,
      frequencyEnd: 53,
      type: "sine",
      level: 0.32 * accent,
      attack: 0.001,
      duration: 0.11,
      release: 0.09,
      sustain: 0.28,
      filter: 680,
      role: "kick",
    });
  };

  const scheduleSnare = (beat, accent = 1) => {
    const time = beatTime(beat);
    const body = scheduleTone({
      time,
      frequency: 208,
      frequencyEnd: 128,
      type: "triangle",
      level: 0.085 * accent,
      attack: 0.001,
      duration: 0.07,
      release: 0.045,
      sustain: 0.18,
      filter: 1250,
      role: "snare-body",
    });
    const noise = scheduleNoise({
      time: time + 0.003,
      duration: 0.095,
      level: 0.19 * accent,
      filterType: "bandpass",
      filter: 2100,
      q: 0.75,
      role: "snare",
    });
    return body || noise;
  };

  const scheduleHat = (beat, accent = 1, open = false) =>
    scheduleNoise({
      time: beatTime(beat),
      duration: open ? 0.12 : 0.035,
      level: (open ? 0.071 : 0.06) * accent,
      filterType: "highpass",
      filter: open ? 3000 : 4200,
      q: 0.55,
      role: open ? "hat-open" : "hat",
    });

  const scheduleBar = (barStart, barNumber) => {
    if (!context || !master) return;
    const bar = ((barNumber % CHORDS.length) + CHORDS.length) % CHORDS.length;
    const chord = CHORDS[bar];
    // Keep the harmony grounded while rotating the four-bar melody on later
    // exchanges.  This makes round two and three recognisably related, not
    // merely louder copies of the opening phrase.
    const motifBar = (bar + (currentRound - 1)) % MOTIFS[currentLevel].length;
    const arrangement = MOTIFS[currentLevel][motifBar];
    const base = barStart;
    const level = currentLevel;

    // The low triangle bass gets the harmonic motion; it is intentionally
    // short enough that the kick still owns the downbeat.
    scheduleTone({
      time: beatTime(base),
      frequency: midi(chord.bass),
      type: "triangle",
      level: level === 0 ? 0.095 : 0.105,
      attack: 0.012,
      duration: 1.46 * secondsPerBeat,
      release: 0.12,
      sustain: 0.56,
      filter: 720,
      role: "bass",
    });
    scheduleTone({
      time: beatTime(base + 2),
      frequency: midi(chord.bass + (bar === 3 ? 12 : 7)),
      type: "triangle",
      level: 0.07,
      attack: 0.012,
      duration: 1.24 * secondsPerBeat,
      release: 0.1,
      sustain: 0.48,
      filter: 700,
      role: "bass",
    });

    if (level === 0) {
      chord.tones.slice(0, 3).forEach((note, index) =>
        scheduleTone({
          time: beatTime(base + index * 0.018),
          frequency: midi(note),
          type: "sine",
          level: 0.022,
          attack: 0.07,
          duration: 3.35 * secondsPerBeat,
          release: 0.2,
          sustain: 0.52,
          filter: 1700,
          role: "harmony",
        }),
      );
    } else {
      // Higher stages add a warmer pad and a very quiet counter line rather
      // than simply increasing loudness.
      chord.tones.forEach((note, index) =>
        scheduleTone({
          time: beatTime(base + index * 0.035),
          frequency: midi(note + (level === 2 && index === 3 ? 12 : 0)),
          type: "triangle",
          level: level === 1 ? 0.021 : 0.018,
          attack: 0.055,
          duration: 3.25 * secondsPerBeat,
          release: 0.18,
          sustain: 0.46,
          filter: level === 1 ? 1950 : 2200,
          role: "harmony",
        }),
      );
      scheduleTone({
        time: beatTime(base + 1.75),
        frequency: midi(chord.tones[1] + 12),
        type: "sine",
        level: level === 1 ? 0.034 : 0.026,
        attack: 0.012,
        duration: 0.24,
        release: 0.09,
        sustain: 0.35,
        filter: 2700,
        role: level === 1 ? "counter" : "spark",
      });
    }

    // Short up-strokes make the rests between the prompts audible. Leave the
    // first measure uncluttered so the four count-in clicks stand out.
    if (barStart === 0) {
      for (let j = 0; j < 4; j++)
        scheduleTone({
          time: beatTime(j),
          frequency: j === 0 ? 1090 : 825,
          frequencyEnd: j === 0 ? 940 : 742,
          type: "triangle",
          attack: 0.001,
          duration: 0.028,
          release: 0.045,
          level: 0.14,
          sustain: 0.19,
          filter: 3100,
          role: "count-in",
        });
    } else {
      for (const j of [0.5, 1.5, 2.5, 3.5]) {
        chord.tones.slice(0, 3).forEach((pitch, i) =>
          scheduleTone({
            time: beatTime(base + j) + i * 0.008,
            frequency: midi(pitch),
            type: "triangle",
            attack: 0.003,
            duration: 0.08,
            release: 0.07,
            sustain: 0.19,
            level: j % 2 > 1 ? 0.045 : 0.031,
            filter: 1800,
            role: "offbeat",
          }),
        );
      }
    }
    for (const [offset, note, duration] of arrangement) {
      scheduleTone({
        time: beatTime(base + offset),
        frequency: midi(note),
        type: level === 2 ? "sine" : "triangle",
        level: level === 0 ? 0.121 : level === 1 ? 0.106 : 0.095,
        attack: level === 2 ? 0.004 : 0.008,
        duration: duration * secondsPerBeat,
        release: level === 2 ? 0.063 : 0.095,
        sustain: level === 2 ? 0.34 : 0.41,
        filter: level === 2 ? 3000 : 2450,
        role: level === 0 ? "melody" : level === 1 ? "melody-warm" : "melody-spark",
      });
      if (level === 0 && offset % 1 === 0)
        scheduleTone({
          time: beatTime(base + offset) + 0.004,
          frequency: midi(note + 12),
          level: 0.025,
          type: "sine",
          attack: 0.002,
          duration: 0.065,
          release: 0.12,
          sustain: 0.24,
          role: "pluck",
        });
    }

    if (level === 2) {
      // A soft arpeggiated answer makes the third stage feel like a new
      // arrangement while the primary melody remains easy to follow.
      [0, 1, 2, 3].forEach((offset, index) =>
        scheduleTone({
          time: beatTime(base + offset + 0.25),
          frequency: midi(chord.tones[(index + 1) % chord.tones.length]),
          type: "triangle",
          level: 0.032,
          attack: 0.003,
          duration: 0.16,
          release: 0.06,
          sustain: 0.25,
          filter: 3000,
          role: "arp",
        }),
      );
    }

    if (currentRound === 2) {
      // A warm answer on the last offbeat gives the middle exchange its own
      // contour without disturbing the kick / snare grid.
      scheduleTone({
        time: beatTime(base + 3.25),
        frequency: midi(chord.tones[2] + 12),
        type: "sine",
        level: 0.022,
        attack: 0.012,
        duration: 0.13,
        release: 0.09,
        sustain: 0.3,
        filter: 2400,
        role: "round-counter",
      });
    } else if (currentRound >= 3) {
      // The last exchange gets a restrained high response; it is a colour
      // change rather than another layer of constant eighth notes.
      scheduleTone({
        time: beatTime(base + 1.25),
        frequency: midi(chord.tones[0] + 12),
        type: "triangle",
        level: 0.019,
        attack: 0.008,
        duration: 0.16,
        release: 0.08,
        sustain: 0.28,
        filter: 2700,
        role: "round-glint",
      });
    }

    // Kick, snare, and closed hat are present in every level.  Their small
    // level changes give the stages character without turning the loop into
    // a click track.
    scheduleKick(base, 0.91);
    scheduleKick(base + 2, level === 0 ? 0.82 : level === 1 ? 0.9 : 0.96);
    scheduleSnare(base + 1, level === 0 ? 0.76 : 0.84);
    scheduleSnare(base + 3, level === 2 && bar === 3 ? 1.0 : 0.8);
    for (let step = 0; step < 8; step += 1) {
      const hatAccent = step % 2 === 0 ? 0.86 : 0.62;
      scheduleHat(base + step * 0.5, hatAccent, level === 2 && bar === 3 && step === 7);
    }
    if (level >= 1) {
      for (const offset of [0.75, 1.75, 2.75, 3.75])
        scheduleNoise({
          time: beatTime(base + offset),
          duration: 0.045,
          level: level === 1 ? 0.022 : 0.03,
          filterType: "highpass",
          filter: 5200,
          q: 0.45,
          role: "shaker",
        });
    }
    if (level === 2 && bar === 3) {
      scheduleKick(base + 3.5, 0.42);
      scheduleSnare(base + 3.5, 0.5);
    }
  };

  const scheduleAhead = () => {
    schedulerTimer = null;
    if (destroyed || status !== "playing" || !context) return;
    const current = position();
    if (Number.isFinite(endBeat) && current >= endBeat - EPSILON) return;
    const ahead = current + LOOK_AHEAD_SECONDS / secondsPerBeat;
    while (nextBar < endBeat && nextBar <= ahead + EPSILON) {
      scheduleBar(nextBar, Math.round(nextBar / BAR_BEATS));
      nextBar += BAR_BEATS;
      // A broken clock should never trap the UI in an infinite scheduler loop.
      if (nextBar > current + 512) break;
    }
    // Once the final partial bar has entered the look-ahead queue there is no
    // future work to poll.  The voices themselves clean up on ended/stop.
    if (Number.isFinite(endBeat) && nextBar >= endBeat - EPSILON) return;
    if (status === "playing") {
      schedulerTimer = setTimeout(scheduleAhead, SCHEDULER_MS);
      schedulerTimer?.unref?.();
    }
  };

  const setClocksForStart = () => {
    const nowPerformance = performanceSeconds();
    const nowAudio = audioNow();
    outputDelay = clamp(context?.outputLatency ?? 0, 0, 0.24);
    resumeFloor = -Infinity;
    beatZeroPerformance = nowPerformance + START_LEAD_SECONDS;
    beatZeroAudio = (nowAudio ?? nowPerformance) + START_LEAD_SECONDS;
    clock = context && nowAudio !== null && context.state !== "suspended" ? "audio" : "performance";
  };

  const setClocksForPosition = (positionBeats) => {
    const nowPerformance = performanceSeconds();
    const nowAudio = audioNow();
    resumeFloor = positionBeats;
    beatZeroPerformance = nowPerformance - positionBeats * secondsPerBeat;
    beatZeroAudio = (nowAudio ?? nowPerformance) - positionBeats * secondsPerBeat;
    clock = context && nowAudio !== null && context.state !== "suspended" ? "audio" : "performance";
  };

  const position = () => {
    if (status === "stopped" || destroyed) return 0;
    if (status === "paused") return pausedPosition;
    // A context can be suspended by the browser after the tab is backgrounded
    // without dispatching the app's blur handler.  Move the transport to the
    // monotonic performance clock once, keeping the exact beat at the handoff.
    if (clock === "audio" && context?.state === "suspended") {
      const nowAudio = audioNow();
      const audioPosition =
        nowAudio === null ? 0 : Math.max(resumeFloor, (nowAudio - beatZeroAudio - outputDelay) / secondsPerBeat);
      beatZeroPerformance = performanceSeconds() - audioPosition * secondsPerBeat;
      clock = "performance";
    }
    if (clock === "audio") {
      const now = audioNow();
      // The DAC hears a beat a little later than the synthesis clock.
      // Keep the ring centred when the beat reaches the speakers, and avoid
      // rewinding the song while the first post-pause buffer is filling.
      if (now !== null) return Math.max(resumeFloor, (now - beatZeroAudio - outputDelay) / secondsPerBeat);
    }
    return (performanceSeconds() - beatZeroPerformance) / secondsPerBeat;
  };

  const start = (bpm = DEFAULT_BPM, level = 0, lengthInBeats = Infinity, round = 1) => {
    if (destroyed) return false;
    // Starting always means a clean phrase.  This also makes retry/start
    // buttons safe if a previous scheduler was still in its look-ahead queue.
    clearScheduler();
    cancelVoices();
    currentBpm = clamp(finite(bpm, DEFAULT_BPM), MIN_BPM, MAX_BPM);
    currentLevel = normalLevel(level);
    endBeat = Number.isFinite(Number(lengthInBeats)) ? Math.max(0, Number(lengthInBeats)) : Infinity;
    currentRound = normalRound(round);
    phase = "play";
    secondsPerBeat = 60 / currentBpm;
    pausedPosition = 0;
    status = "playing";
    ensureContext();
    // Starting is normally called directly from the launch button.  Resuming
    // here keeps that first click sufficient; a rejected autoplay promise is
    // caught by this synchronous call and the performance clock still works.
    try {
      const result = context?.resume?.();
      result?.catch?.(() => {});
    } catch {
      // Web Audio is optional; position() will use performance.now().
    }
    setClocksForStart();
    nextBar = 0;
    setMaster(desiredMaster());
    setSongBus();
    scheduleAhead();
    return true;
  };

  const pause = () => {
    if (destroyed || status !== "playing") return false;
    pausedPosition = position();
    status = "paused";
    clearScheduler();
    cancelVoices();
    setMaster(0);
    setSongBus();
    return true;
  };

  const resume = () => {
    if (destroyed || status !== "paused") return false;
    status = "playing";
    setClocksForPosition(pausedPosition);
    nextBar = Math.max(0, Math.floor(Math.max(0, pausedPosition) / BAR_BEATS) * BAR_BEATS);
    setMaster(desiredMaster());
    setSongBus();
    scheduleAhead();
    return true;
  };

  const stop = () => {
    if (destroyed) return false;
    clearScheduler();
    cancelVoices();
    status = "stopped";
    pausedPosition = 0;
    setMaster(desiredMaster());
    setSongBus();
    return true;
  };

  const unlock = () => {
    if (destroyed) return false;
    const before = context;
    const next = ensureContext();
    if (!next) return false;
    setMaster(desiredMaster());
    setSongBus();
    try {
      const result = next.resume?.();
      result?.catch?.(() => {});
    } catch {
      // Autoplay rejection is expected until the next trusted gesture.
    }
    if (!before && status === "playing") {
      // If start happened before the browser exposed audio, attach the new
      // audio clock without moving the visual position.
      beatZeroAudio = (audioNow() ?? performanceSeconds()) - position() * secondsPerBeat;
      scheduleAhead();
    }
    return true;
  };

  const setPhase = (nextPhase = "play", round = currentRound) => {
    if (destroyed) return false;
    const normalized = typeof nextPhase === "string" ? nextPhase.toLowerCase() : "";
    if (!["play", "opening", "cards", "impact"].includes(normalized)) return false;
    const changed = normalized !== phase || normalRound(round) !== currentRound;
    phase = normalized;
    currentRound = normalRound(round);
    setSongBus();
    if (changed && status === "playing") {
      // Keep the same beat zero and only replace notes that were queued in
      // the old phase. The next scheduler pass fills the current bar with a
      // lighter card/impact layer or the new round's lead.
      const current = position();
      cancelFutureMusic();
      nextBar = Math.max(0, Math.floor(Math.max(0, current) / BAR_BEATS) * BAR_BEATS);
      scheduleAhead();
    }
    return true;
  };

  const setMuted = (value) => {
    muted = Boolean(value);
    setMaster(desiredMaster());
    setSongBus();
    return muted;
  };

  const fx = (kind) => {
    if (destroyed || muted || !context || !master) return false;
    const key = typeof kind === "string" ? kind.toLowerCase() : "";
    const notes = FX_NOTES[key];
    if (!notes) return false;
    const now = audioNow();
    if (now === null) return false;
    let played = false;
    for (const note of notes) {
      played =
        scheduleTone({
          time: now + clamp(note.delay, 0, 0.8),
          frequency: midi(note.note),
          frequencyEnd: midi(note.end ?? note.note),
          type: ["miss", "retry", "block"].includes(key) ? "triangle" : "sine",
          level: note.level,
          attack: key === "focus" ? 0.018 : 0.003,
          duration: note.duration,
          release: key === "win" ? 0.08 : 0.055,
          sustain: 0.42,
          filter: key === "number" || key === "flip" || key === "steal" ? 3100 : 2400,
          role: "fx-" + key,
          music: false,
        }) || played;
    }
    return played;
  };

  const destroy = () => {
    if (destroyed) return false;
    stop();
    destroyed = true;
    clearScheduler();
    disconnect(musicBus);
    disconnect(master);
    try {
      context?.close?.()?.catch?.(() => {});
    } catch {
      // Closing an already closed context is safe to ignore.
    }
    context = null;
    master = null;
    musicBus = null;
    noiseBuffers.clear();
    return true;
  };

  return {
    unlock,
    start,
    position,
    pause,
    resume,
    stop,
    setMuted,
    setPhase,
    fx,
    destroy,
  };
}

export default createMusic;
