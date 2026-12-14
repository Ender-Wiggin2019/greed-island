/**
 * Small, dependency-free sound engine for the Nen Flow duel.
 *
 * The engine is deliberately event driven: every sound is a short scheduled
 * Web Audio phrase.  There is no background clock, music loop, or timer that
 * keeps running when the duel is paused.
 */

const MASTER_LEVEL = 0.62;
const MAX_VOICE_SECONDS = 3;
const TAU = Math.PI * 2;

const CUE_DETAILS = new Set([
  'strike',
  'guard',
  'focus',
  'feint',
  'number',
]);

const clamp = (value, min, max) => {
  const number = Number(value);
  if (!Number.isFinite(number)) return min;
  return Math.min(max, Math.max(min, number));
};

const finite = (value, fallback) => {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
};

const getAudioContextConstructor = () => {
  if (typeof globalThis === 'undefined') return null;
  return globalThis.AudioContext || globalThis.webkitAudioContext || null;
};

const safeCurrentTime = (context) => {
  const value = Number(context?.currentTime);
  return Number.isFinite(value) ? value : 0;
};

const setAudioParam = (param, method, value, at) => {
  if (!param) return;
  const nextValue = finite(value, 0);
  try {
    if (typeof param[method] === 'function') {
      param[method](nextValue, at);
    } else {
      param.value = nextValue;
    }
  } catch {
    // An incomplete AudioParam implementation should not take down the game.
    try {
      param.value = nextValue;
    } catch {
      // Ignore read-only or already-disconnected parameters.
    }
  }
};

const rampAudioParam = (param, value, at) => {
  setAudioParam(param, 'linearRampToValueAtTime', value, at);
};

const setOscillatorFrequency = (oscillator, start, end, at, stopAt) => {
  const frequency = oscillator?.frequency;
  if (!frequency) return;
  const startFrequency = clamp(start, 45, 2200);
  const endFrequency = clamp(end ?? start, 45, 2200);
  setAudioParam(frequency, 'setValueAtTime', startFrequency, at);
  if (Math.abs(endFrequency - startFrequency) > 0.5) {
    rampAudioParam(frequency, endFrequency, stopAt);
  }
};

const normalizeDetail = (detail) => {
  if (typeof detail === 'string') return detail.toLowerCase();
  if (detail && typeof detail === 'object') {
    const value = detail.kind ?? detail.detail ?? detail.type;
    return typeof value === 'string' ? value.toLowerCase() : '';
  }
  return '';
};

/**
 * Create the duel sound bus.
 *
 * Public API:
 *   - unlock(): create/resume AudioContext from a user gesture.
 *   - setMuted(boolean): mute or restore the master bus.
 *   - play(name, detail): play one named event sound.
 *   - stop(): cancel active and scheduled voices (safe on pause/background).
 *
 * The methods are intentionally safe when Web Audio is unavailable.  They
 * return a boolean where useful, but callers do not need to await them.
 */
export function createSound() {
  let context = null;
  let master = null;
  let muted = false;
  const voices = new Set();

  const disconnect = (node) => {
    try {
      node?.disconnect?.();
    } catch {
      // A node may already have been disconnected by the browser.
    }
  };

  const clearVoice = (voice) => {
    if (!voice || voice.cleared) return;
    voice.cleared = true;
    voices.delete(voice);
    try {
      if (voice.oscillator) voice.oscillator.onended = null;
    } catch {
      // Ignore a host object that has already gone away.
    }
    for (const node of voice.nodes) disconnect(node);
  };

  const createContext = () => {
    if (context && context.state !== 'closed') return context;

    const AudioContextConstructor = getAudioContextConstructor();
    if (typeof AudioContextConstructor !== 'function') return null;

    try {
      const nextContext = new AudioContextConstructor();
      if (!nextContext || typeof nextContext.createGain !== 'function') {
        return null;
      }
      const nextMaster = nextContext.createGain();
      if (!nextMaster || typeof nextMaster.connect !== 'function') return null;
      nextMaster.connect(nextContext.destination);
      context = nextContext;
      master = nextMaster;

      const now = safeCurrentTime(context);
      const gain = muted ? 0 : MASTER_LEVEL;
      setAudioParam(master.gain, 'setValueAtTime', gain, now);
      return context;
    } catch {
      context = null;
      master = null;
      return null;
    }
  };

  const setMasterLevel = () => {
    if (!context || !master) return;
    const now = safeCurrentTime(context);
    const gain = muted ? 0 : MASTER_LEVEL;
    try {
      master.gain?.cancelScheduledValues?.(now);
    } catch {
      // Not every Web Audio shim exposes cancellation.
    }
    if (typeof master.gain?.setTargetAtTime === 'function') {
      try {
        master.gain.setTargetAtTime(gain, now, 0.012);
        return;
      } catch {
        // Fall through to an immediate value write.
      }
    }
    setAudioParam(master.gain, 'setValueAtTime', gain, now);
  };

  const scheduleTone = ({
    frequency,
    frequencyEnd = frequency,
    type = 'sine',
    level = 0.18,
    attack = 0.006,
    decay = 0.035,
    sustain = 0.52,
    duration = 0.09,
    release = 0.06,
    delay = 0,
    detune = 0,
    filter = 1800,
  }) => {
    if (!context || !master || muted) return false;

    let oscillator;
    let envelope;
    let filterNode = null;
    try {
      oscillator = context.createOscillator();
      envelope = context.createGain();
      if (!oscillator || !envelope) return false;

      const now = safeCurrentTime(context);
      const startAt = now + clamp(delay, 0, 2);
      const bodyDuration = clamp(duration, 0.008, MAX_VOICE_SECONDS);
      const attackTime = clamp(attack, 0.001, Math.max(0.001, bodyDuration * 0.45));
      const decayTime = clamp(decay, 0.001, Math.max(0.001, bodyDuration - attackTime));
      const releaseTime = clamp(release, 0.006, 1.2);
      const sustainAt = Math.min(startAt + bodyDuration, startAt + attackTime + decayTime);
      const releaseAt = startAt + bodyDuration;
      const endAt = releaseAt + releaseTime;
      const peak = clamp(level, 0, 1);
      const sustainLevel = clamp(peak * clamp(sustain, 0, 1), 0, 1);

      // A gentle low-pass keeps the triangle partials round and avoids harsh
      // digital edges on laptop speakers.  It is optional for tiny shims.
      if (typeof context.createBiquadFilter === 'function') {
        filterNode = context.createBiquadFilter();
        if (filterNode) {
          filterNode.type = 'lowpass';
          setAudioParam(filterNode.frequency, 'setValueAtTime', clamp(filter, 280, 2800), startAt);
          setAudioParam(filterNode.Q, 'setValueAtTime', 0.55, startAt);
        }
      }

      oscillator.type = ['sine', 'triangle', 'square', 'sawtooth'].includes(type) ? type : 'sine';
      if (Number.isFinite(Number(detune))) {
        setAudioParam(oscillator.detune, 'setValueAtTime', clamp(detune, -80, 80), startAt);
      }
      setOscillatorFrequency(oscillator, frequency, frequencyEnd, startAt, releaseAt);

      setAudioParam(envelope.gain, 'setValueAtTime', 0, startAt);
      rampAudioParam(envelope.gain, peak, startAt + attackTime);
      setAudioParam(envelope.gain, 'setValueAtTime', sustainLevel, sustainAt);
      rampAudioParam(envelope.gain, 0, endAt);

      oscillator.connect(filterNode || envelope);
      if (filterNode) filterNode.connect(envelope);
      envelope.connect(master);

      const voice = {
        oscillator,
        nodes: filterNode ? [oscillator, filterNode, envelope] : [oscillator, envelope],
        startAt,
        endAt,
        cleared: false,
      };
      voices.add(voice);
      oscillator.onended = () => clearVoice(voice);
      oscillator.start(startAt);
      oscillator.stop(endAt + 0.01);
      return true;
    } catch {
      disconnect(oscillator);
      disconnect(filterNode);
      disconnect(envelope);
      return false;
    }
  };

  const playCue = (detail) => {
    // Strike, guard, focus, and feint intentionally share the same neutral
    // signal.  The ear must not reveal that a hidden card is a feint.
    const isNumberCue = detail === 'number';
    scheduleTone({
      frequency: isNumberCue ? 574 : 520,
      frequencyEnd: isNumberCue ? 574 : 548,
      type: 'sine',
      level: 0.16,
      attack: 0.004,
      decay: 0.026,
      sustain: 0.32,
      duration: isNumberCue ? 0.055 : 0.07,
      release: 0.045,
      filter: 1700,
    });
    scheduleTone({
      frequency: isNumberCue ? 287 : 260,
      type: 'triangle',
      level: 0.045,
      attack: 0.002,
      decay: 0.02,
      sustain: 0.18,
      duration: 0.045,
      release: 0.04,
      filter: 950,
    });
  };

  const playName = (name, detail) => {
    switch (name) {
      case 'tap':
        scheduleTone({
          frequency: 760,
          frequencyEnd: 690,
          type: 'sine',
          level: 0.14,
          attack: 0.002,
          decay: 0.02,
          sustain: 0.22,
          duration: 0.035,
          release: 0.035,
          filter: 1800,
        });
        return scheduleTone({
          frequency: 1260,
          type: 'triangle',
          level: 0.045,
          attack: 0.001,
          decay: 0.012,
          sustain: 0.1,
          duration: 0.018,
          release: 0.024,
          delay: 0.004,
          filter: 2200,
        });

      case 'count':
        scheduleTone({
          frequency: 430,
          frequencyEnd: 455,
          type: 'triangle',
          level: 0.13,
          attack: 0.004,
          decay: 0.03,
          sustain: 0.36,
          duration: 0.08,
          release: 0.055,
          filter: 1500,
        });
        return scheduleTone({
          frequency: 860,
          type: 'sine',
          level: 0.05,
          attack: 0.003,
          decay: 0.02,
          sustain: 0.2,
          duration: 0.045,
          release: 0.04,
          filter: 1900,
        });

      case 'go':
        scheduleTone({
          frequency: 430,
          frequencyEnd: 620,
          type: 'triangle',
          level: 0.16,
          attack: 0.006,
          decay: 0.03,
          sustain: 0.42,
          duration: 0.11,
          release: 0.065,
          filter: 1800,
        });
        return scheduleTone({
          frequency: 650,
          frequencyEnd: 820,
          type: 'sine',
          level: 0.11,
          attack: 0.008,
          decay: 0.03,
          sustain: 0.45,
          duration: 0.11,
          release: 0.08,
          delay: 0.055,
          filter: 2100,
        });

      case 'cue':
        playCue(CUE_DETAILS.has(detail) ? detail : 'number');
        return true;

      case 'beat':
        scheduleTone({
          frequency: 178,
          frequencyEnd: 132,
          type: 'sine',
          level: 0.17,
          attack: 0.002,
          decay: 0.025,
          sustain: 0.24,
          duration: 0.055,
          release: 0.065,
          filter: 750,
        });
        return scheduleTone({
          frequency: 690,
          type: 'triangle',
          level: 0.045,
          attack: 0.001,
          decay: 0.012,
          sustain: 0.14,
          duration: 0.022,
          release: 0.035,
          delay: 0.004,
          filter: 1500,
        });

      case 'focus':
        scheduleTone({
          frequency: 300,
          frequencyEnd: 470,
          type: 'sine',
          level: 0.12,
          attack: 0.03,
          decay: 0.08,
          sustain: 0.7,
          duration: 0.22,
          release: 0.12,
          filter: 1300,
        });
        return scheduleTone({
          frequency: 600,
          frequencyEnd: 720,
          type: 'triangle',
          level: 0.045,
          attack: 0.05,
          decay: 0.08,
          sustain: 0.46,
          duration: 0.2,
          release: 0.1,
          delay: 0.045,
          filter: 1750,
        });

      case 'strike':
        // A descending low thump plus a brief upper snap gives strike a
        // physical, energetic identity without using abrasive noise bursts.
        scheduleTone({
          frequency: 185,
          frequencyEnd: 72,
          type: 'triangle',
          level: 0.32,
          attack: 0.002,
          decay: 0.03,
          sustain: 0.22,
          duration: 0.11,
          release: 0.1,
          filter: 850,
        });
        scheduleTone({
          frequency: 470,
          frequencyEnd: 235,
          type: 'sine',
          level: 0.18,
          attack: 0.002,
          decay: 0.028,
          sustain: 0.16,
          duration: 0.08,
          release: 0.07,
          delay: 0.003,
          filter: 1500,
        });
        return scheduleTone({
          frequency: 790,
          frequencyEnd: 525,
          type: 'triangle',
          level: 0.075,
          attack: 0.001,
          decay: 0.018,
          sustain: 0.08,
          duration: 0.045,
          release: 0.04,
          delay: 0.006,
          filter: 2100,
        });

      case 'guard':
        // Guard is brighter and more resonant: a lifted dyad rather than
        // strike's downward impact.
        scheduleTone({
          frequency: 260,
          frequencyEnd: 330,
          type: 'sine',
          level: 0.22,
          attack: 0.004,
          decay: 0.05,
          sustain: 0.4,
          duration: 0.14,
          release: 0.11,
          filter: 1250,
        });
        scheduleTone({
          frequency: 520,
          frequencyEnd: 690,
          type: 'triangle',
          level: 0.17,
          attack: 0.006,
          decay: 0.045,
          sustain: 0.38,
          duration: 0.13,
          release: 0.12,
          delay: 0.006,
          filter: 1900,
        });
        return scheduleTone({
          frequency: 920,
          frequencyEnd: 760,
          type: 'sine',
          level: 0.055,
          attack: 0.003,
          decay: 0.028,
          sustain: 0.24,
          duration: 0.08,
          release: 0.07,
          delay: 0.012,
          filter: 2300,
        });

      case 'hold':
        scheduleTone({
          frequency: 215,
          frequencyEnd: 228,
          type: 'sine',
          level: 0.13,
          attack: 0.025,
          decay: 0.06,
          sustain: 0.78,
          duration: 0.25,
          release: 0.13,
          filter: 1050,
        });
        return scheduleTone({
          frequency: 430,
          type: 'triangle',
          level: 0.035,
          attack: 0.035,
          decay: 0.06,
          sustain: 0.36,
          duration: 0.22,
          release: 0.12,
          delay: 0.015,
          filter: 1400,
        });

      case 'miss':
        scheduleTone({
          frequency: 275,
          frequencyEnd: 145,
          type: 'triangle',
          level: 0.15,
          attack: 0.004,
          decay: 0.045,
          sustain: 0.25,
          duration: 0.14,
          release: 0.1,
          filter: 950,
        });
        return scheduleTone({
          frequency: 190,
          frequencyEnd: 122,
          type: 'sine',
          level: 0.06,
          attack: 0.005,
          decay: 0.05,
          sustain: 0.18,
          duration: 0.12,
          release: 0.1,
          delay: 0.018,
          filter: 700,
        });

      case 'correct':
        scheduleTone({
          frequency: 560,
          frequencyEnd: 690,
          type: 'triangle',
          level: 0.15,
          attack: 0.006,
          decay: 0.03,
          sustain: 0.48,
          duration: 0.1,
          release: 0.08,
          filter: 1800,
        });
        return scheduleTone({
          frequency: 720,
          frequencyEnd: 900,
          type: 'sine',
          level: 0.1,
          attack: 0.008,
          decay: 0.03,
          sustain: 0.45,
          duration: 0.1,
          release: 0.085,
          delay: 0.07,
          filter: 2150,
        });

      case 'wrong':
        scheduleTone({
          frequency: 355,
          frequencyEnd: 240,
          type: 'triangle',
          level: 0.14,
          attack: 0.006,
          decay: 0.04,
          sustain: 0.3,
          duration: 0.14,
          release: 0.11,
          filter: 1200,
        });
        return scheduleTone({
          frequency: 296,
          frequencyEnd: 204,
          type: 'sine',
          level: 0.08,
          attack: 0.008,
          decay: 0.045,
          sustain: 0.24,
          duration: 0.13,
          release: 0.1,
          delay: 0.018,
          filter: 1050,
        });

      case 'book':
        // Three light notes suggest a card/leaf fanfare, with no sample asset.
        scheduleTone({
          frequency: 510,
          type: 'triangle',
          level: 0.1,
          attack: 0.008,
          decay: 0.04,
          sustain: 0.45,
          duration: 0.08,
          release: 0.07,
          filter: 1800,
        });
        scheduleTone({
          frequency: 680,
          type: 'triangle',
          level: 0.1,
          attack: 0.008,
          decay: 0.04,
          sustain: 0.45,
          duration: 0.08,
          release: 0.07,
          delay: 0.07,
          filter: 1950,
        });
        return scheduleTone({
          frequency: 910,
          type: 'sine',
          level: 0.085,
          attack: 0.01,
          decay: 0.05,
          sustain: 0.38,
          duration: 0.11,
          release: 0.1,
          delay: 0.14,
          filter: 2200,
        });

      case 'cast':
        scheduleTone({
          frequency: 420,
          frequencyEnd: 545,
          type: 'sine',
          level: 0.08,
          attack: 0.012,
          decay: 0.035,
          sustain: 0.45,
          duration: 0.09,
          release: 0.08,
          filter: 1700,
        });
        scheduleTone({
          frequency: 630,
          frequencyEnd: 760,
          type: 'triangle',
          level: 0.075,
          attack: 0.012,
          decay: 0.035,
          sustain: 0.4,
          duration: 0.09,
          release: 0.08,
          delay: 0.055,
          filter: 1900,
        });
        scheduleTone({
          frequency: 850,
          frequencyEnd: 1040,
          type: 'sine',
          level: 0.065,
          attack: 0.012,
          decay: 0.04,
          sustain: 0.34,
          duration: 0.095,
          release: 0.09,
          delay: 0.11,
          filter: 2300,
        });
        return scheduleTone({
          frequency: 1120,
          type: 'triangle',
          level: 0.04,
          attack: 0.01,
          decay: 0.035,
          sustain: 0.28,
          duration: 0.09,
          release: 0.085,
          delay: 0.165,
          filter: 2500,
        });

      case 'win':
        scheduleTone({
          frequency: 523,
          type: 'triangle',
          level: 0.12,
          attack: 0.006,
          decay: 0.04,
          sustain: 0.48,
          duration: 0.11,
          release: 0.08,
          filter: 1900,
        });
        scheduleTone({
          frequency: 659,
          type: 'triangle',
          level: 0.12,
          attack: 0.006,
          decay: 0.04,
          sustain: 0.48,
          duration: 0.11,
          release: 0.08,
          delay: 0.085,
          filter: 2000,
        });
        return scheduleTone({
          frequency: 784,
          type: 'sine',
          level: 0.11,
          attack: 0.008,
          decay: 0.05,
          sustain: 0.44,
          duration: 0.15,
          release: 0.13,
          delay: 0.17,
          filter: 2200,
        });

      case 'lose':
        scheduleTone({
          frequency: 330,
          frequencyEnd: 294,
          type: 'triangle',
          level: 0.11,
          attack: 0.007,
          decay: 0.04,
          sustain: 0.4,
          duration: 0.12,
          release: 0.09,
          filter: 1400,
        });
        scheduleTone({
          frequency: 277,
          frequencyEnd: 247,
          type: 'triangle',
          level: 0.095,
          attack: 0.007,
          decay: 0.04,
          sustain: 0.38,
          duration: 0.12,
          release: 0.09,
          delay: 0.105,
          filter: 1250,
        });
        return scheduleTone({
          frequency: 220,
          frequencyEnd: 188,
          type: 'sine',
          level: 0.08,
          attack: 0.008,
          decay: 0.05,
          sustain: 0.34,
          duration: 0.16,
          release: 0.14,
          delay: 0.21,
          filter: 1000,
        });

      default:
        return false;
    }
  };

  return {
    /** Resume/create the audio context from a trusted user gesture. */
    unlock() {
      const audioContext = createContext();
      if (!audioContext) return false;
      setMasterLevel();
      try {
        if (typeof audioContext.resume === 'function') {
          const resumeResult = audioContext.resume();
          // Do not let a browser autoplay rejection become an unhandled
          // rejection.  A later gesture can call unlock() again.
          resumeResult?.catch?.(() => {});
        }
      } catch {
        // Autoplay policy and missing resume implementations are harmless.
      }
      return true;
    },

    /** Mute or restore the master output without destroying the context. */
    setMuted(value) {
      muted = Boolean(value);
      setMasterLevel();
    },

    /** Play one short named event; unknown names are safely ignored. */
    play(name, detail) {
      const audioContext = createContext();
      if (!audioContext || muted) return false;
      const normalizedName = typeof name === 'string' ? name.toLowerCase() : '';
      const normalizedDetail = normalizeDetail(detail);
      return Boolean(playName(normalizedName, normalizedDetail));
    },

    /** Stop all voices and future scheduled starts, safe during pause/blur. */
    stop() {
      const audioContext = context;
      const now = safeCurrentTime(audioContext);
      for (const voice of [...voices]) {
        try {
          // Stopping at max(now, startAt) also covers voices scheduled from a
          // future beat without violating OscillatorNode's start/stop order.
          voice.oscillator?.stop?.(Math.max(now, voice.startAt));
        } catch {
          // The oscillator may have naturally ended or already been stopped.
        }
        clearVoice(voice);
      }
      voices.clear();
      return true;
    },
  };
}

export default createSound;
