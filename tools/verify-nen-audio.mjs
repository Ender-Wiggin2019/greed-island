// Optional real-time check of the portable game, without a virtual clock.
// Run with the same Playwright setup as verify-nen-flow.mjs. The probe
// observes the game's own mix and DOM. It never records system audio.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

const engine = process.argv[2] || "chromium";
const file = process.argv[3] || fileURLToPath(new URL("../dist/nen-flow.html", import.meta.url));
const playwright = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || "playwright");
const browser = await playwright[engine].launch();
const keys = { attack: "a", guard: "s", focus: "d", ten: "f" };

function observeMusic() {
  const probe = (window.songProbe = { drum: [], clock: [], peak: 0 });
  const start = OscillatorNode.prototype.start;
  OscillatorNode.prototype.start = function (time, ...rest) {
    if (["kick", "snare-body"].includes(this.nenMusicRole)) probe.drum.push(time);
    return start.call(this, time, ...rest);
  };

  const connect = AudioNode.prototype.connect;
  const samples = new Float32Array(1024);
  AudioNode.prototype.connect = function (target, ...rest) {
    if (!probe.bus && target === this.context.destination) {
      probe.bus = this.context.createAnalyser();
      probe.bus.fftSize = samples.length;
      connect.call(this, probe.bus);
    }
    return connect.call(this, target, ...rest);
  };

  function observeFrame() {
    const strip = document.querySelector(".conveyor")?.getBoundingClientRect();
    if (strip && probe.bus && probe.drum.length) {
      const ring = document.querySelector(".station").getBoundingClientRect();
      const beat = (ring.x + ring.width / 2 - strip.x) / strip.width;
      const bpm = Number(document.querySelector(".game").dataset.bpm);
      const ctx = probe.bus.context;
      probe.position = beat;
      if (beat >= 1) {
        const offset = ctx.currentTime - probe.drum[0] - (60 / bpm) * beat;
        probe.clock.push(Math.abs(offset));
        probe.bus.getFloatTimeDomainData(samples);
        for (const sample of samples) probe.peak = Math.max(probe.peak, Math.abs(sample));
      }
    }
    requestAnimationFrame(observeFrame);
  }
  requestAnimationFrame(observeFrame);
}

async function runStage(level) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  try {
    page.on("pageerror", (e) => errors.push(e.message));
    await page.addInitScript(observeMusic);
    await page.goto(pathToFileURL(file).href);
    await page.locator(".start").waitFor();
    if (level > 0) await page.keyboard.press(String(level + 1));
    await page.keyboard.press("Enter");
    const deadline = Date.now() + 35000;
    while (Date.now() < deadline) {
      const cue = await page.evaluate(() => {
        const { screen, beat, bpm, action } = document.querySelector(".game").dataset;
        const left = ((Number(beat) - window.songProbe.position) * 60000) / Number(bpm);
        return {
          screen,
          left,
          action,
          digit: String(document.querySelectorAll(".hand-signal.revealed .raised-finger").length || ""),
        };
      });
      if (cue.screen !== "play") break;
      if (cue.left <= 10 && (cue.digit || keys[cue.action])) {
        await page.keyboard.press(cue.digit || keys[cue.action]);
      } else {
        await page.waitForTimeout(Number.isFinite(cue.left) ? Math.min(80, Math.max(5, cue.left - 25)) : 25);
      }
    }
    const report = await page.evaluate(() => {
      const { bus, clock, drum, peak } = window.songProbe;
      return {
        ...document.querySelector(".game").dataset,
        outputDelay: bus?.context.outputLatency || 0,
        medianOffset: clock.sort((a, b) => a - b)[Math.floor(clock.length / 2)],
        drum: drum.sort((a, b) => a - b),
        peak,
      };
    });
    assert.deepEqual(errors, []);
    assert.equal(report.screen, "reward");
    assert.equal(report.hits, report.total);
    if (!level) assert.equal(report.numbers, "3");
    assert.ok(report.peak > 0.01 && report.peak < 1, "expected an audible mix with headroom");
    assert.ok(report.medianOffset < report.outputDelay + 0.075, "check the rail against the audio clock");
    // Each quarter note starts with either a bass drum or a snare.
    const beat = 60 / Number(report.bpm);
    const zero = report.drum[0];
    for (let i = 0; i < 36; i++) {
      assert.ok(
        report.drum.some((at) => Math.abs(at - zero - i * beat) < 0.001),
        "missing percussion at beat " + i,
      );
    }
    assert.ok(report.drum.at(-1) < zero + 36 * beat - 0.001, "a drum was scheduled past the last bar");
    console.log(
      "PASS",
      engine,
      level + 1,
      report.bpm + " BPM",
      report.hits + "/" + report.total,
      "peak",
      report.peak.toFixed(3),
      "median render vs synthesis",
      Math.round(1000 * report.medianOffset) + " ms",
    );
  } finally {
    await page.close();
  }
}

try {
  for (const level of [0, 1, 2]) await runStage(level);
} finally {
  await browser.close();
}
