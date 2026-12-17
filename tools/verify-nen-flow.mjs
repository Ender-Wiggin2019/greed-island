// Black-box browser verification for the three-stage Nen rhythm game.
// Run after build:nen with Playwright installed or PLAYWRIGHT_PATH set.
//   node tools/verify-nen-flow.mjs chromium
//   node tools/verify-nen-flow.mjs webkit
//
// This deliberately knows only the public DOM contract. The audio graph is
// disabled here; audio and the real clock are checked by a separate pass.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

const engine = process.argv[2] || "chromium";
assert.ok(["chromium", "webkit"].includes(engine), "Expected chromium or webkit");
const playwright = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || "playwright");
const htmlPath = process.argv[3] || fileURLToPath(new URL("../dist/nen-flow.html", import.meta.url));
const url = pathToFileURL(htmlPath).href;
const browser = await playwright[engine].launch();
const errors = [];

const VIEW_CASES = [
  // The first case deliberately answers one number incorrectly while keeping
  // every combat action correct. The keyboard case covers the A/S/D/F path.
  { width: 390, height: 844, touch: true, stage: 0, wrongNumber: true },
  { width: 320, height: 568, touch: true, stage: 1 },
  { width: 844, height: 390, touch: true, stage: 2 },
  { width: 1440, height: 900, touch: false, stage: 0 },
  { width: 568, height: 320, touch: true, stage: 1 },
];

const ACTIONS = new Set(["attack", "guard", "focus", "ten", "number"]);
const KEY_FOR_ACTION = { attack: "a", guard: "s", focus: "d", ten: "f" };
const SCREENS = new Set(["home", "play", "reward", "result"]);
const START_LEAD_MS = 45;
// Install before the application bundle runs. Advancing in small frame-sized
// slices keeps RAF-driven UI state observable while still making the run fast.
function installFakeClock() {
  let now = 0;
  let nextId = 0;
  const frames = new Map();
  const frameMs = 1000 / 60;

  Object.defineProperty(window, "AudioContext", {
    configurable: true,
    value: undefined,
  });
  Object.defineProperty(window, "webkitAudioContext", {
    configurable: true,
    value: undefined,
  });
  Object.defineProperty(performance, "now", {
    configurable: true,
    writable: true,
    value: () => now,
  });

  window.requestAnimationFrame = (callback) => {
    const id = ++nextId;
    frames.set(id, callback);
    return id;
  };
  window.cancelAnimationFrame = (id) => frames.delete(id);
  window.__fakeNow = () => now;
  window.advance = (milliseconds) => {
    if (!Number.isFinite(milliseconds) || milliseconds <= 0) return;
    const end = now + milliseconds;
    while (now < end) {
      now = Math.min(end, now + frameMs);
      const callbacks = [...frames.values()];
      frames.clear();
      for (const callback of callbacks) callback(now);
      // No pending RAF means the game is paused or has reached a static
      // screen. Jumping to the requested endpoint avoids needless fake frames.
      if (!frames.size && now < end) now = end;
    }
  };
}

function reportError(label, message) {
  errors.push(`${label}: ${message}`);
}

function describeCase(view, extra = "") {
  return `${engine} ${view.width}x${view.height} stage ${view.stage}${extra ? ` ${extra}` : ""}`;
}

async function instrument(page, label) {
  page.setDefaultTimeout(5000);
  page.on("pageerror", (error) => reportError(label, `pageerror ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error") reportError(label, `console ${message.text().slice(0, 240)}`);
  });
  page.on("request", (request) => {
    if (/^https?:/i.test(request.url())) reportError(label, `external request ${request.url().slice(0, 180)}`);
  });
  await page.route(/^https?:/i, (route) => route.abort());
  await page.addInitScript(installFakeClock);
  await page.goto(url);
  await page.locator('.game[data-screen="home"]').waitFor({ state: "visible" });
}

async function snapshot(page) {
  return page.locator(".game").evaluate((node) => {
    const data = node.dataset;
    return {
      screen: data.screen || null,
      paused: data.paused || null,
      bpm: data.bpm ?? null,
      index: data.index ?? null,
      beat: data.beat ?? null,
      action: data.action ?? null,
      stage: data.level ?? null,
      hits: data.hits ?? null,
      total: data.total ?? null,
      numbers: data.numbers ?? null,
    };
  });
}

async function advance(page, milliseconds) {
  await page.evaluate((duration) => window.advance(duration), milliseconds);
  // Let a discrete React update commit without advancing the game clock.
  await page.waitForTimeout(0);
}

function finiteNumber(value, label) {
  const number = Number(value);
  assert.ok(value !== null && value !== "" && Number.isFinite(number), `${label} must be numeric, got ${value}`);
  return number;
}

function integerValue(value, label) {
  const number = finiteNumber(value, label);
  assert.equal(Number.isInteger(number), true, `${label} must be an integer, got ${value}`);
  return number;
}

async function findReachable(page, selector, label, timeout = 5000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const locator = page.locator(selector);
    const count = await locator.count();
    for (let index = 0; index < count; index++) {
      const candidate = locator.nth(index);
      try {
        const point = await candidate.evaluate((node) => {
          const style = getComputedStyle(node);
          const rect = node.getBoundingClientRect();
          const x = rect.left + rect.width / 2;
          const y = rect.top + rect.height / 2;
          const top = document.elementFromPoint(x, y);
          return {
            x,
            y,
            visible:
              style.display !== "none" &&
              style.visibility !== "hidden" &&
              style.pointerEvents !== "none" &&
              rect.width > 0 &&
              rect.height > 0,
            inside:
              rect.left >= -1 && rect.top >= -1 && rect.right <= innerWidth + 1 && rect.bottom <= innerHeight + 1,
            unobscured: top === node || node.contains(top),
          };
        });
        if (point.visible && point.inside && point.unobscured) return { locator: candidate, point };
      } catch {
        // A React render may replace the candidate between count and evaluate.
      }
    }
    await page.waitForTimeout(20);
  }
  throw new Error(`Unreachable or missing ${selector} (${label})`);
}

async function assertReachable(page, selector, label) {
  return (await findReachable(page, selector, label)).point;
}

async function tap(page, selector, touch, label) {
  const { locator, point } = await findReachable(page, selector, label);
  if (touch) await page.touchscreen.tap(point.x, point.y);
  else await page.mouse.click(point.x, point.y);
  await page.waitForTimeout(0);
  return locator;
}

async function selectStageAndStart(page, view, label) {
  const home = await snapshot(page);
  assert.equal(home.screen, "home", `${label}: initial screen`);
  assert.equal(home.paused, "false", `${label}: home paused flag`);
  for (const stage of [0, 1, 2]) {
    await assertReachable(page, `.game[data-screen="home"] [data-stage="${stage}"]`, `${label}: stage ${stage}`);
  }
  await tap(page, ".help-btn", view.touch, `${label}: open instructions`);
  await tap(page, ".resume", view.touch, `${label}: dismiss instructions`);
  await tap(page, `.game[data-screen="home"] [data-stage="${view.stage}"]`, view.touch, `${label}: select stage`);
  await tap(page, '.game[data-screen="home"] .start', view.touch, `${label}: start`);
  await page.locator('.game[data-screen="play"]').waitFor({ state: "visible" });
  const game = await snapshot(page);
  assert.equal(game.paused, "false", `${label}: play paused flag`);
  const bpm = finiteNumber(game.bpm, `${label}: data-bpm`);
  assert.ok(bpm > 0, `${label}: data-bpm must be positive`);
  return { game, beatMs: 60000 / bpm };
}

async function waitForTargetOrEnd(page, beatMs, timing, lastAnsweredIndex, label) {
  // A target can be separated from the preceding one by its resolve window.
  // The public contract also promises the terminal screen within three beats
  // after the last note, so 4.5 beats is a useful diagnostic upper bound.
  const maxIdle = Math.max(beatMs * 4.5, 2500);
  const tick = Math.max(8, Math.min(35, beatMs / 8));
  let idle = 0;
  while (idle <= maxIdle) {
    const state = await snapshot(page);
    assert.ok(SCREENS.has(state.screen), `${label}: unknown data-screen ${state.screen}`);
    assert.equal(state.paused, "false", `${label}: game unexpectedly paused`);
    if (state.screen !== "play") return state;
    if (state.action && state.index !== String(lastAnsweredIndex)) {
      const beat = integerValue(state.beat, `${label}: data-beat`);
      const now = await page.evaluate(() => window.__fakeNow());
      const untilTarget = START_LEAD_MS + timing.shiftMs + beat * beatMs - now;
      if (untilTarget <= 2) return state;
      const delta = Math.min(tick, untilTarget);
      await advance(page, Math.max(1, delta));
      idle += Math.max(1, delta);
    } else {
      await advance(page, tick);
      idle += tick;
    }
  }
  throw new Error(`${label}: no next target or terminal screen within ${Math.round(maxIdle)} ms`);
}

async function pauseAndResume(page, view, beatMs, timing, label) {
  const before = await snapshot(page);
  assert.equal(before.screen, "play", `${label}: pause must happen during play`);
  await tap(page, ".pause-btn", view.touch, `${label}: pause button`);
  await page.locator('.game[data-paused="true"]').waitFor({ state: "visible" });
  const paused = await snapshot(page);
  assert.equal(paused.screen, "play", `${label}: pause screen`);
  assert.equal(paused.index, before.index, `${label}: paused index changed`);
  assert.equal(paused.action, before.action, `${label}: paused action changed`);
  const pausedDuration = beatMs * 8;
  await advance(page, pausedDuration);
  // Resume preserves musical position while performance.now keeps moving.
  // Carry that fake-clock gap into all subsequent target deadlines.
  timing.shiftMs += pausedDuration;
  const frozen = await snapshot(page);
  assert.equal(frozen.index, paused.index, `${label}: clock advanced while paused`);
  assert.equal(frozen.action, paused.action, `${label}: target changed while paused`);
  await tap(page, ".resume", view.touch, `${label}: resume button`);
  await page.locator('.game[data-paused="false"]').waitFor({ state: "visible" });
}

async function pressAction(page, view, action, label) {
  if (view.touch) await tap(page, `[data-key="${action}"]`, true, `${label}: ${action}`);
  else await page.keyboard.press(KEY_FOR_ACTION[action]);
}

async function assertNeutralTrack(page, label) {
  const ui = await page.evaluate(() => {
    const notes = [...document.querySelectorAll(".rail .note")];
    const differentPaints = new Set(
      notes.map((el) => {
        const css = getComputedStyle(el);
        return [css.background, css.color, css.border, css.boxShadow].join(" ");
      }),
    );
    return {
      highlights: document.querySelectorAll(".pad.preview, .play-dock .meaning, .call-tip, .quiz-digit").length,
      paints: differentPaints.size,
      hints: notes.some(
        (el) =>
          el.className !== "note" ||
          el.textContent.trim() ||
          el.childElementCount ||
          el.dataset.key ||
          el.dataset.action,
      ),
    };
  });
  assert.equal(ui.highlights, 0, `${label}: live controls should not supply an answer`);
  assert.ok(ui.paints <= 1, `${label}: timing dots have different colours`);
  assert.equal(ui.hints, false, `${label}: timing dots must only show time`);
}

async function checkHand(page, revealed, label) {
  await page.locator(revealed ? ".hand-signal.revealed" : ".hand-signal.waiting").waitFor({ state: "visible" });
  assert.equal(await page.locator(".hand-signal").count(), 1);
  assert.equal(await page.locator(".numeric .pad").count(), revealed ? 3 : 0);
  assert.doesNotMatch(
    await page.locator(".challenge").textContent(),
    /[123一二三]/,
    `${label}: the hand cannot have a written answer`,
  );
  const raised = await page.locator(".hand-signal .raised-finger").count();
  if (revealed) assert.ok(raised >= 1 && raised <= 3, `${label}: expected 1–3 extended fingers, got ${raised}`);
  else assert.equal(raised, 0, `${label}: fingers visible before focusing`);
  return raised;
}

async function answerTarget(page, view, state, wrongNumber, label) {
  assert.ok(ACTIONS.has(state.action), `${label}: invalid data-action ${state.action}`);
  await assertNeutralTrack(page, label);
  if (state.action === "number") {
    const correct = await checkHand(page, true, label);
    const chosen = view.wrongNumber && !wrongNumber.used ? (correct % 3) + 1 : correct;
    if (chosen !== correct) wrongNumber.used = true;
    wrongNumber.seen += 1;
    if (view.touch) await tap(page, `[data-key="${chosen}"]`, true, `${label}: number ${chosen}`);
    else await page.keyboard.press(wrongNumber.seen === 1 ? "asd"[chosen - 1] : String(chosen));
    return;
  }
  const hand = view.stage === 0 && state.action === "focus";
  if (hand) await checkHand(page, false, label);
  await pressAction(page, view, state.action, label);
  if (hand) await checkHand(page, true, label);
}

async function finishResult(page, touch, label) {
  let state = await snapshot(page);
  assert.ok(
    ["reward", "result"].includes(state.screen),
    `${label}: expected reward or result, got ${state.screen}`,
  );
  assert.equal(state.paused, "false", `${label}: terminal paused flag`);
  if (state.screen === "reward") {
    assert.equal(
      await page.locator(".draw-card").getAttribute("aria-label"),
      state.stage === "0" ? "翻开卡牌" : "打出「强夺」",
    );
    await tap(page, ".draw-card", touch, `${label}: draw-card`);
    await page.locator('.game[data-screen="result"]').waitFor({ state: "visible" });
    state = await snapshot(page);
  }
  assert.equal(state.screen, "result", `${label}: result screen`);
  const hits = integerValue(state.hits, `${label}: data-hits`);
  const total = integerValue(state.total, `${label}: data-total`);
  assert.ok(total > 0, `${label}: data-total must be positive`);
  assert.ok(hits >= 0 && hits <= total, `${label}: invalid hit score ${hits}/${total}`);
  assert.ok(String(state.numbers ?? "").trim(), `${label}: data-numbers is required`);
  return { state, hits, total };
}

async function runSuccessful(view) {
  const label = describeCase(view, view.wrongNumber ? "wrong-number" : "correct");
  const page = await browser.newPage({
    viewport: { width: view.width, height: view.height },
    hasTouch: view.touch,
    reducedMotion: "reduce",
  });
  try {
    await instrument(page, label);
    const { beatMs } = await selectStageAndStart(page, view, label);
    let state = await snapshot(page);
    let previousIndex = -1;
    let previousBeat = 3;
    let lastAnsweredIndex = -1;
    let firstTarget = true;
    let pauseChecked = false;
    let lastAnswerAt = 0;
    const timing = { shiftMs: 0 };
    const wrongNumber = { used: false, seen: 0 };

    while (true) {
      state = await waitForTargetOrEnd(page, beatMs, timing, lastAnsweredIndex, label);
      if (state.screen !== "play") break;
      const index = integerValue(state.index, `${label}: data-index`);
      const beat = integerValue(state.beat, `${label}: data-beat`);
      assert.ok(index >= 0, `${label}: data-index must be non-negative`);
      assert.ok(beat >= 4, `${label}: data-beat must start at 4 or later`);
      assert.ok(index > previousIndex, `${label}: data-index did not advance (${previousIndex} -> ${index})`);
      assert.ok(beat >= previousBeat, `${label}: data-beat went backwards (${previousBeat} -> ${beat})`);
      if (firstTarget) {
        assert.equal(beat, 4, `${label}: first target must be on beat 4`);
        firstTarget = false;
      }
      previousIndex = index;
      previousBeat = beat;

      if (!pauseChecked) {
        await pauseAndResume(page, view, beatMs, timing, label);
        pauseChecked = true;
        state = await snapshot(page);
      }

      await answerTarget(page, view, state, wrongNumber, label);
      lastAnsweredIndex = index;
      lastAnswerAt = await page.evaluate(() => window.__fakeNow());
    }

    assert.equal(firstTarget, false, `${label}: no target was exposed`);
    assert.equal(pauseChecked, true, `${label}: pause path was not exercised`);
    if (view.wrongNumber) assert.ok(wrongNumber.used, `${label}: no intentionally wrong number was answered`);
    if (view.wrongNumber) assert.ok(wrongNumber.seen > 0, `${label}: no number target was exposed`);

    const elapsedAfterLast = (await page.evaluate(() => window.__fakeNow())) - lastAnswerAt;
    assert.ok(
      elapsedAfterLast <= beatMs * 4.5,
      `${label}: terminal screen did not appear by three beats after the last note (${Math.round(elapsedAfterLast)} ms)`,
    );

    const result = await finishResult(page, view.touch, label);
    assert.equal(result.hits, result.total, `${label}: all combat actions should hit`);
    assert.equal(
      Number(result.state.numbers),
      view.stage === 0 ? (view.wrongNumber ? 2 : 3) : 0,
      `${label}: incorrect answer count`,
    );
    assert.equal(Number(result.state.stage), view.stage);
    assert.equal(
      await page.locator(".result .gift .rank b").first().textContent(),
      ["051", "081", "017"][view.stage],
    );
    await assertReachable(page, ".retry", `${label}: retry`);
    await assertReachable(page, ".home-btn", `${label}: home button`);
    if (view.stage < 2) await assertReachable(page, ".next", `${label}: next`);
    if (view.stage < 2 && view.touch && view.height > view.width) {
      await tap(page, ".next", true, `${label}: next chapter`);
      await page.locator('.game[data-screen="home"]').waitFor({ state: "visible" });
      assert.equal(Number((await snapshot(page)).stage), view.stage + 1);
      await tap(page, ".start", true, `${label}: start next chapter`);
    } else {
      await tap(page, ".retry", view.touch, `${label}: retry click`);
    }
    await page.locator('.game[data-screen="play"]').waitFor({ state: "visible" });
    const restarted = await snapshot(page);
    assert.equal(restarted.hits, "0", `${label}: new game clears hits`);
    assert.equal(restarted.paused, "false", `${label}: retry should resume unpaused play`);
    console.log("PASS", label, "hits=" + result.hits + "/" + result.total, "numbers=" + result.state.numbers);
  } finally {
    await page.close();
  }
}

async function runZeroInput(view) {
  const zeroView = { ...view, stage: 0, wrongNumber: false };
  const label = describeCase(zeroView, "zero-input");
  const page = await browser.newPage({
    viewport: { width: view.width, height: view.height },
    hasTouch: view.touch,
    reducedMotion: "reduce",
  });
  try {
    await instrument(page, label);
    const { beatMs } = await selectStageAndStart(page, zeroView, label);
    await advance(page, START_LEAD_MS + 8 * beatMs);
    await checkHand(page, false, label);
    await advance(page, 0.65 * beatMs);
    assert.equal(
      await page.locator(".hand-signal.revealed, .numeric").count(),
      0,
      `${label}: missing focus must skip the number`,
    );
    // No input at all: let the fake clock cover the full stage and its three-
    // beat tail. A generous bound catches a stuck game without real waiting.
    await advance(page, Math.max(120000, beatMs * 60));
    let state = await snapshot(page);
    assert.equal(state.screen, "result", `${label}: zero input should fail into result, got ${state.screen}`);
    assert.equal(state.paused, "false", `${label}: zero-input paused flag`);
    const hits = integerValue(state.hits, `${label}: data-hits`);
    const total = integerValue(state.total, `${label}: data-total`);
    assert.equal(hits, 0, `${label}: zero input must have zero combat hits`);
    assert.ok(total > 0, `${label}: zero input total must be positive`);
    assert.ok(String(state.numbers ?? "").trim(), `${label}: zero input data-numbers is required`);
    await tap(page, ".home-btn", view.touch, `${label}: home button`);
    await page.locator('.game[data-screen="home"]').waitFor({ state: "visible" });
    state = await snapshot(page);
    assert.equal(state.screen, "home", `${label}: home button did not return home`);
    console.log("PASS", label, "hits=" + hits + "/" + total);
  } finally {
    await page.close();
  }
}

try {
  for (const view of VIEW_CASES) await runSuccessful(view);
  await runZeroInput({ width: 390, height: 844, touch: true });
  assert.deepEqual(errors, [], `Browser diagnostics failed:\n${errors.join("\n")}`);
} finally {
  await browser.close();
}
