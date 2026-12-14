/* Procedural Web Audio foley synthesizer for Greed Island Parallax Assembly Reveals.
 * Zero external audio assets; only triggers after explicit user opt-in & gesture unlock.
 * Mirrors Greed Island's signature crystalline chimes + pre-impact vacuum tension + lock slam.
 */

import { getCtx, connectToSfx } from "./sound.js";

function playTone(c, { freq, freqEnd, dur, type = "sine", gain = 0.08, delay = 0, q = 1 }) {
  const t0 = c.currentTime + delay;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (freqEnd && freqEnd !== freq) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t0 + dur);
  }

  g.gain.setValueAtTime(0.0001, t0);
  g.gain.linearRampToValueAtTime(gain, t0 + Math.min(0.018, dur * 0.2));
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

  if (q > 1) {
    const filter = c.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(freq * 1.4, t0);
    filter.Q.setValueAtTime(q, t0);
    osc.connect(filter);
    filter.connect(g);
  } else {
    osc.connect(g);
  }
  connectToSfx(c, g);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

function playNoiseSwoosh(c, { dur = 0.16, freqStart = 520, freqEnd = 2600, gain = 0.05 }) {
  const len = Math.max(1, Math.floor(c.sampleRate * dur));
  const buf = c.createBuffer(1, len, c.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

  const src = c.createBufferSource();
  src.buffer = buf;
  const filter = c.createBiquadFilter();
  filter.type = "bandpass";
  filter.Q.setValueAtTime(2.6, c.currentTime);
  filter.frequency.setValueAtTime(freqStart, c.currentTime);
  filter.frequency.exponentialRampToValueAtTime(freqEnd, c.currentTime + dur);

  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, c.currentTime);
  g.gain.linearRampToValueAtTime(gain, c.currentTime + dur * 0.35);
  g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + dur);

  src.connect(filter);
  filter.connect(g);
  connectToSfx(c, g);
  src.start();
}

export function playParallaxRevealCue(cue, isSovereign = true) {
  const c = getCtx();
  if (!c) return;

  const root = isSovereign ? 523.25 : 440; // C5 for SS★, A4 for S★
  if (cue === "pack-tear") {
    playNoiseSwoosh(c, { dur: 0.14, freqStart: 1400, freqEnd: 4600, gain: 0.065 });
    playTone(c, { freq: 340, freqEnd: 680, dur: 0.14, type: "triangle", gain: 0.04 });
  } else if (cue === "pack-burst") {
    playNoiseSwoosh(c, { dur: 0.24, freqStart: 900, freqEnd: 3800, gain: 0.09 });
    playTone(c, { freq: 180, freqEnd: 62, dur: 0.28, type: "sine", gain: 0.14 });
    playTone(c, { freq: 523.25, dur: 0.34, type: "triangle", gain: 0.06, delay: 0.04 });
    playTone(c, { freq: 783.99, dur: 0.36, type: "sine", gain: 0.05, delay: 0.08 });
  } else if (cue === "card-flip") {
    playNoiseSwoosh(c, { dur: 0.09, freqStart: 1100, freqEnd: 2800, gain: 0.045 });
    playTone(c, { freq: 620, freqEnd: 880, dur: 0.14, type: "sine", gain: 0.05 });
  } else if (cue === "card-flip-alt") {
    playNoiseSwoosh(c, { dur: 0.12, freqStart: 1200, freqEnd: 3400, gain: 0.055 });
    [587.33, 880, 1174.66].forEach((f, idx) => {
      playTone(c, { freq: f, dur: 0.34, type: "triangle", gain: 0.05, delay: idx * 0.03 });
    });
  } else if (cue === "breakthrough-charge") {
    playTone(c, { freq: 165, freqEnd: 420, dur: 0.48, type: "sawtooth", gain: 0.032, q: 4.5 });
    playTone(c, { freq: 330, freqEnd: 660, dur: 0.48, type: "triangle", gain: 0.045 });
  } else if (cue === "breakthrough-crack") {
    playTone(c, { freq: 130, freqEnd: 48, dur: 0.26, type: "sine", gain: 0.16 });
    playNoiseSwoosh(c, { dur: 0.15, freqStart: 3600, freqEnd: 920, gain: 0.085 });
    playTone(c, { freq: root * 1.5, freqEnd: root * 2.25, dur: 0.3, type: "triangle", gain: 0.065 });
  } else if (cue === "fullart-splash") {
    // Authentic rainbow Full-Art broadcast fanfare arpeggio!
    playNoiseSwoosh(c, { dur: 0.22, freqStart: 700, freqEnd: 4200, gain: 0.085 });
    [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((freq, idx) => {
      playTone(c, { freq, dur: 0.48, type: "triangle", gain: 0.06, delay: idx * 0.04 });
    });
  } else if (cue === "dimension-rift") {
    // Stereo Full-Art dimension crack right after the Full-Art flash!
    playTone(c, { freq: 118, freqEnd: 34, dur: 0.42, type: "sine", gain: 0.22 });
    playNoiseSwoosh(c, { dur: 0.16, freqStart: 4800, freqEnd: 560, gain: 0.11 });
    playTone(c, { freq: root * 2.0, freqEnd: root * 3.0, dur: 0.26, type: "sawtooth", gain: 0.036, q: 3.5 });
  } else if (cue === "cage") {
    playTone(c, { freq: root * 0.5, freqEnd: root, dur: 0.24, type: "triangle", gain: 0.055 });
  } else if (cue === "far") {
    playTone(c, { freq: 160, freqEnd: 58, dur: 0.2, type: "sine", gain: 0.11 });
    playNoiseSwoosh(c, { dur: 0.18, freqStart: 320, freqEnd: 1600, gain: 0.06 });
    playTone(c, { freq: root * 0.75, dur: 0.28, type: "sine", gain: 0.07 });
  } else if (cue === "mid") {
    playTone(c, { freq: 145, freqEnd: 48, dur: 0.24, type: "sine", gain: 0.15 });
    playNoiseSwoosh(c, { dur: 0.20, freqStart: 480, freqEnd: 2600, gain: 0.075 });
    playTone(c, { freq: root, dur: 0.34, type: "triangle", gain: 0.09 });
    playTone(c, { freq: root * 1.25, dur: 0.30, type: "sine", gain: 0.06, delay: 0.03 });
  } else if (cue === "near") {
    playTone(c, { freq: 138, freqEnd: 44, dur: 0.26, type: "sine", gain: 0.16 });
    playNoiseSwoosh(c, { dur: 0.18, freqStart: 900, freqEnd: 4200, gain: 0.08 });
    playTone(c, { freq: root * 1.5, dur: 0.30, type: "sine", gain: 0.085 });
  } else if (cue === "hold") {
    // Rising Nen tension hum right before the vacuum snap
    playTone(c, { freq: root * 0.45, freqEnd: root * 1.35, dur: 0.28, type: "sawtooth", gain: 0.034, q: 4.5 });
  } else if (cue === "lock") {
    // Massive sub-bass railgun magnetic slam + sparkling prismatic chord!
    playTone(c, { freq: 162, freqEnd: 38, dur: 0.44, type: "sine", gain: 0.24 });
    playNoiseSwoosh(c, { dur: 0.14, freqStart: 3600, freqEnd: 620, gain: 0.1 });
    const chord = isSovereign ? [1, 1.25, 1.5, 2, 2.5, 3] : [1, 1.2, 1.5, 2, 2.4];
    chord.forEach((mul, idx) => {
      playTone(c, {
        freq: root * mul,
        dur: 0.72 + idx * 0.1,
        type: idx % 2 === 0 ? "triangle" : "sine",
        gain: 0.062 / (1 + idx * 0.15),
        delay: idx * 0.02,
      });
    });
  }
}
