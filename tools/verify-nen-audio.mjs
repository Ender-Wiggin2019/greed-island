// Real-time audio QA for the short three-round Nen rhythm phrases.
//
// The probe observes the Web Audio graph and the public DOM contract only. It
// does not record system audio and it never imports the game implementation.
// Run after `npm run build:nen`:
//   node tools/verify-nen-audio.mjs chromium
//   node tools/verify-nen-audio.mjs webkit

import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

const engine = process.argv[2] || "chromium";
assert.ok(["chromium", "webkit"].includes(engine), "Expected chromium or webkit");
const file = process.argv[3] || fileURLToPath(new URL("../dist/nen-flow.html", import.meta.url));

const require = createRequire(import.meta.url);
const playwright = require(process.env.PLAYWRIGHT_PATH || "playwright");
const browser = await playwright[engine].launch();
const SCREEN_SET = new Set(["home", "play", "choice", "impact", "result"]);
const STAGES = [
  { right: 0, level: 0, name: "bisky" },
  { right: 7, level: 7, name: "hisoka" },
  { right: 12, level: 12, name: "bomber" },
];

// Installed before the bundle runs. Every source is tagged by music.js with a
// role (kick, melody, fx-steal, ...), so scheduled future starts are visible
// even when the page has not rendered the corresponding sound yet.
function installAudioProbe() {
  const probe = (window.songProbe = {
    sources: [],
    drums: [],
    transitions: [],
    peak: 0,
    screen: null,
    bus: null,
  });

  const installSourceProbe = (Constructor, kind) => {
    const prototype = Constructor?.prototype;
    const start = prototype?.start;
    if (!prototype || typeof start !== "function") return;
    prototype.start = function (when, ...rest) {
      const role = typeof this.nenMusicRole === "string" ? this.nenMusicRole : "";
      const at = Number(when);
      const record = {
        kind,
        role,
        at: Number.isFinite(at) ? at : null,
        wall: performance.now(),
      };
      probe.sources.push(record);
      if (["kick", "snare", "snare-body"].includes(role)) probe.drums.push(record);
      return start.call(this, when, ...rest);
    };
  };

  installSourceProbe(globalThis.OscillatorNode, "oscillator");
  installSourceProbe(globalThis.AudioBufferSourceNode, "buffer");

  // Put an analyser in parallel with the real destination. This measures
  // headroom without changing the audible bus or requiring microphone access.
  const audioPrototype = globalThis.AudioNode?.prototype;
  const connect = audioPrototype?.connect;
  if (audioPrototype && typeof connect === "function") {
    audioPrototype.connect = function (target, ...rest) {
      if (
        !probe.bus &&
        target === this.context?.destination &&
        typeof this.context?.createAnalyser === "function"
      ) {
        probe.bus = this.context.createAnalyser();
        probe.bus.fftSize = 1024;
        connect.call(this, probe.bus);
      }
      return connect.call(this, target, ...rest);
    };
  }

  const samples = new Float32Array(1024);
  const sampleFrame = () => {
    const game = document.querySelector(".game");
    const screen = game?.dataset.screen || null;
    if (screen !== probe.screen) {
      probe.transitions.push({ screen, wall: performance.now(), audio: probe.bus?.context?.currentTime ?? null });
      probe.screen = screen;
    }
    if (probe.bus) {
      try {
        probe.bus.getFloatTimeDomainData(samples);
        for (const sample of samples) probe.peak = Math.max(probe.peak, Math.abs(sample));
      } catch {
        // An analyser may be unavailable briefly while an AudioContext closes.
      }
    }
    requestAnimationFrame(sampleFrame);
  };
  requestAnimationFrame(sampleFrame);
}

function instrument(page, label) {
  const errors = [];
  page.setDefaultTimeout(7000);
  page.on("pageerror", (error) => errors.push(`${label}: pageerror ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`${label}: console ${message.text().slice(0, 240)}`);
  });
  page.on("request", (request) => {
    if (/^https?:/i.test(request.url())) errors.push(`${label}: external request ${request.url().slice(0, 180)}`);
  });
  return errors;
}

async function gameData(page) {
  return page.locator(".game").evaluate((node) => ({ ...node.dataset }));
}

async function waitForScreen(page, screen, timeout = 25000) {
  await page.locator(`.game[data-screen="${screen}"]`).waitFor({ state: "visible", timeout });
}

async function runStage(stage) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const label = `${engine} ${stage.name}`;
  const errors = instrument(page, label);
  try {
    await page.route(/^https?:/i, (route) => route.abort());
    await page.addInitScript(installAudioProbe);
    await page.goto(pathToFileURL(file).href);
    await waitForScreen(page, "home");

    const initial = await gameData(page);
    assert.equal(initial.screen, "home");
    assert.equal(Number(initial.level), 0, `${label}: home should begin at bisky`);

    for (let index = 0; index < stage.right; index += 1) await page.keyboard.press("ArrowRight");
    const selected = await gameData(page);
    assert.equal(Number(selected.level), stage.level, `${label}: ArrowRight selection`);

    await page.locator(".start").click();
    await waitForScreen(page, "play");

    const rounds = new Set();
    let sawOpen = false;
    let sawAction = false;
    let lastBeat = -Infinity;
    const playDeadline = Date.now() + 25000;
    while (Date.now() < playDeadline) {
      const state = await gameData(page);
      assert.ok(SCREEN_SET.has(state.screen), `${label}: unknown screen ${state.screen}`);
      if (state.screen === "choice") break;
      assert.equal(state.screen, "play", `${label}: expected play before first choice`);
      const round = Number(state.round);
      const beat = Number(state.beat);
      assert.ok(Number.isInteger(round) && round >= 1 && round <= 3, `${label}: invalid round ${state.round}`);
      assert.ok(Number.isFinite(beat), `${label}: data-beat must be finite`);
      assert.ok(beat + 1e-6 >= lastBeat, `${label}: beat moved backwards`);
      lastBeat = beat;
      rounds.add(round);
      if (state.open === "true") {
        sawOpen = true;
        assert.ok(state.action, `${label}: open cue needs data-action`);
        sawAction = true;
      }
      await page.waitForTimeout(45);
    }

    await waitForScreen(page, "choice", 1500);
    await page.waitForTimeout(100);
    assert.deepEqual(errors, []);
    assert.ok(rounds.has(1), `${label}: first segment should expose round 1`);
    assert.equal(sawOpen, true, `${label}: data-open never became true`);
    assert.equal(sawAction, true, `${label}: no visible action was exposed`);

    const report = await page.evaluate(() => {
      const game = document.querySelector(".game");
      const probe = window.songProbe;
      const choiceTransition = [...probe.transitions].reverse().find((item) => item.screen === "choice");
      return {
        ...game.dataset,
        peak: probe.peak,
        sources: probe.sources,
        drums: probe.drums,
        choiceAudio: choiceTransition?.audio ?? probe.bus?.context?.currentTime ?? null,
        choiceWall: choiceTransition?.wall ?? performance.now(),
        outputDelay: probe.bus?.context?.outputLatency || 0,
      };
    });

    const bpm = Number(report.bpm);
    assert.ok(Number.isFinite(bpm) && bpm >= 72 && bpm <= 86, `${label}: expected 72-86 BPM, got ${report.bpm}`);
    assert.ok(Number.isFinite(Number(report.beat)), `${label}: choice must retain data-beat`);
    assert.ok(
      report.sources.some((source) => source.role === "kick"),
      `${label}: no kick source`,
    );
    assert.ok(
      report.sources.some((source) => source.role === "snare" || source.role === "snare-body"),
      `${label}: no snare source`,
    );
    assert.ok(report.peak > 0.003 && report.peak < 1.05, `${label}: mix peak lacks headroom (${report.peak})`);

    const firstDrum = report.drums.find((source) => Number.isFinite(source.at));
    assert.ok(firstDrum, `${label}: no measurable drum clock`);
    const beatSeconds = 60 / bpm;
    for (let beat = 0; beat < 4; beat += 1) {
      assert.ok(
        report.drums.some((source) => Math.abs(source.at - firstDrum.at - beat * beatSeconds) < 0.04),
        `${label}: missing drum pulse at beat ${beat}`,
      );
    }

    // Choice, resolution and the next rally share one audio clock. A
    // quieter arrangement still needs an actual, correctly phased beat.
    const choiceAudio = Number(report.choiceAudio);
    await page.waitForTimeout(1600);
    const onDeck = await page.evaluate(() => ({
      clock: window.songProbe.bus.context.currentTime,
      drums: window.songProbe.drums,
      total: window.songProbe.sources.length,
    }));
    const pulses = onDeck.drums.filter((hit) => hit.at > choiceAudio + 0.05 && hit.at < onDeck.clock);
    assert.ok(pulses.length, label + ": missing card-choice pulse");
    // The bomber band adds a short syncopated fill on beat 3½ of bar four.
    const onGrid = (q) =>
      Math.abs(q - Math.round(q)) < 0.065 || (stage.level === 12 && Math.abs((q % 16) - 15.5) < 0.065);
    for (const hit of pulses) {
      const quarters = (hit.at - firstDrum.at) / beatSeconds;
      assert.ok(onGrid(quarters), label + ": choice pulse left the beat grid");
    }
    const beforeChoice = report.sources.filter((source) => !source.role.startsWith("fx-")).length;
    assert.equal(report.phase, "guard", label + ": zero-input rally should open a defence");
    await page.locator('[data-spell="1003"]').click();
    await waitForScreen(page, "impact");
    await waitForScreen(page, "play", 6000);
    const next = await gameData(page);
    assert.equal(next.round, "2");
    await page.waitForTimeout(1200);
    const after = await page.evaluate(() => ({
      drums: window.songProbe.drums,
      elapsed: window.songProbe.bus.context.currentTime,
    }));
    const continued = after.drums.filter((hit) => hit.at > onDeck.clock + 0.3 && hit.at <= after.elapsed);
    assert.ok(continued.length >= 2, label + ": the next rally lost its pulse");
    for (const hit of continued) {
      const quarters = (hit.at - firstDrum.at) / beatSeconds;
      assert.ok(onGrid(quarters), label + ": next rally restarted the beat grid");
    }
    assert.deepEqual(errors, []);

    console.log(
      "PASS",
      label,
      report.bpm + " BPM",
      "rounds",
      "1→2",
      "music sources",
      beforeChoice,
      "peak",
      Number(report.peak).toFixed(3),
      "output delay",
      Math.round(1000 * Number(report.outputDelay)) + " ms",
    );
  } finally {
    await page.close();
  }
}

try {
  for (const stage of STAGES) await runStage(stage);
} finally {
  await browser.close();
}
