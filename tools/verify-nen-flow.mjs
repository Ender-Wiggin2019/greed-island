// Black-box browser verification for the 13-opponent rhythm / spell duel.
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

const KEY_FOR_ACTION = { attack: "a", guard: "s", focus: "d", ten: "f" };
const sizes = [
  [390, 844],
  [320, 568],
  [844, 390],
  [1440, 900],
  [568, 320],
  [375, 667],
  [1024, 768],
  [390, 844],
  [768, 1024],
  [430, 932],
  [932, 430],
  [390, 844],
  [1280, 720],
];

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

const snapshot = (page) => page.locator(".game").evaluate((el) => ({ ...el.dataset }));
const screen = (page, name) => page.locator('.game[data-screen="' + name + '"]').waitFor({ state: "visible" });

async function advance(page, milliseconds) {
  await page.evaluate((duration) => window.advance(duration), milliseconds);
  // Let a discrete React update commit without advancing the game clock.
  await page.waitForTimeout(0);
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

async function pauseAndResume(page, view, beatMs, timing, label) {
  const before = await snapshot(page);
  assert.equal(before.screen, "play", `${label}: pause must happen during play`);
  // Re-enable animation here so a dialog frozen at opacity 0 will fail.
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await tap(page, ".pause-btn", view.touch, `${label}: pause button`);
  await page.locator('.game[data-paused="true"]').waitFor({ state: "visible" });
  await page.waitForFunction(
    () => {
      const dialog = document.querySelector("dialog[open]");
      return dialog && Number(getComputedStyle(dialog).opacity) > 0.95;
    },
    null,
    { polling: 25, timeout: 2500 },
  );
  await page.emulateMedia({ reducedMotion: "reduce" });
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

async function enter(page, view, label) {
  await instrument(page, label);
  await tap(page, ".open-roster", view.touch, label);
  assert.equal(await page.locator(".rival").count(), 13);
  const button = '[data-stage="' + view.stage + '"]';
  await page.locator(button).evaluate((el) => el.scrollIntoView({ block: "center" }));
  await tap(page, button, view.touch, label);
  assert.equal(Number((await snapshot(page)).level), view.stage);
  await tap(page, ".start", view.touch, label);
  await screen(page, "play");
  await page.evaluate(() => {
    window.foeAtStart = document.querySelector(".teacher-card");
  });
}

async function verifyScene(page, label) {
  const same = await page.evaluate(() => window.foeAtStart === document.querySelector(".teacher-card"));
  assert.equal(same, true, label + ": changing to cards must not replace the opponent");
  const images = await page.evaluate(() =>
    Array.from(document.querySelectorAll("img"))
      .filter((img) => img.complete && !img.naturalWidth)
      .map((img) => img.alt),
  );
  assert.deepEqual(images, [], label + ": broken artwork");
  const collision = await page.evaluate(() => {
    const rect = (sel) => document.querySelector(sel)?.getBoundingClientRect();
    const issues = [];
    for (const [s, t] of [
      [".stance-bars", ".teacher-card"],
      [".stance-bars", ".speech"],
      [".pocket", ".play-dock"],
      [".speech", ".play-dock"],
      [".stance-bars", ".song-name"],
      [".speech", ".teacher-card"],
      [".teacher-card", ".play-dock"],
    ]) {
      const a = rect(s),
        b = rect(t);
      if (a && b && a.left < b.right - 2 && b.left < a.right - 2 && a.top < b.bottom - 2 && b.top < a.bottom - 2)
        issues.push(s + " overlaps " + t);
    }
    return issues;
  });
  assert.deepEqual(collision, [], label + ": collision");
}

async function play(page, view, mode, round) {
  const label = describeCase(view, mode + " round " + round);
  await screen(page, "play");
  assert.equal(Number((await snapshot(page)).round), round);
  let bonus = 0,
    wrong = false;
  const clear = mode === "attack";
  for (let n = 0; n < 125; n++) {
    const data = await snapshot(page);
    if (data.closing === "true") break;
    if (data.open !== "true") {
      await advance(page, 312);
      continue;
    }
    if (!clear) {
      // Stop polling within a fraction of a beat of the actual break.
      await advance(page, 260);
      continue;
    }
    await assertNeutralTrack(page, label);
    if (data.index === "0" && round === 1) await verifyScene(page, label);
    if (view.stage === 0 && round === 1 && data.index === "0") {
      await pauseAndResume(page, view, 60000 / Number(data.bpm), { shiftMs: 0 }, label);
    }
    if (data.action === "number") {
      const answer = await checkHand(page, true, label);
      const key = view.stage === 0 && round === 1 ? (answer % 3) + 1 : answer;
      await advance(page, 410);
      if (view.touch) await tap(page, '[data-key="' + key + '"]', true, label);
      else await page.keyboard.press(String(key));
      bonus += Number(key === answer);
    } else {
      if (view.stage === 0 && data.action === "focus") await checkHand(page, false, label);
      if (view.stage === 7 && round === 1 && data.index === "0") {
        // Read for two full seconds after seeing the tell. The old Hisoka
        // window was already gone by this point.
        await advance(page, 2160);
        assert.equal((await snapshot(page)).open, "true");
      } else await advance(page, 480);
      const takeMiss = view.stage === 12 && !wrong;
      await pressAction(
        page,
        view,
        takeMiss ? (data.action === "attack" ? "guard" : "attack") : data.action,
        label,
      );
      if (takeMiss) wrong = true;
    }
    await page.waitForTimeout(5);
  }
  const last = await snapshot(page);
  assert.equal(last.closing, "true", label + ": missing break beat");
  assert.equal(Number(last.numbers), bonus, label + ": wrong bonus count");
  if (clear) assert.equal(last.hits, last.need);
  else assert.equal(last.misses, last.limit);
  assert.equal(await page.locator(".stance.broken").count(), 1, label);
  assert.equal(await page.locator(".handoff").count(), 1, label);
  await advance(page, 510);
  assert.equal((await snapshot(page)).screen, "play", label + ": hands appeared abruptly");
  await advance(page, 2500);
  await screen(page, "choice");
  await verifyScene(page, label);
  assert.equal((await snapshot(page)).phase, mode);
  const ids = await page.locator(".spell-card").evaluateAll((nodes) => nodes.map((el) => el.dataset.spell));
  if (clear) assert.ok(ids.length && ids.every((id) => ["1007", "1021", "1011"].includes(id)), label);
  else
    assert.ok(
      ids.every((id) => ["1003", "1004"].includes(id)),
      label,
    );
  for (const id of ids) await assertReachable(page, '[data-spell="' + id + '"]', label);
  await assertReachable(page, ".fallback", label);
  await advance(page, 4600);
  assert.equal((await snapshot(page)).screen, "choice", label + ": an unchosen card was spent");
}

async function cast(page, view, selector, final = false) {
  const label = describeCase(view, selector);
  await tap(page, selector, view.touch, label);
  await screen(page, "impact");
  await verifyScene(page, label);
  assert.equal(await page.locator(".spell-card").count(), 0);
  await advance(page, 3300);
  await screen(page, final ? "result" : "play");
}

async function check(stage) {
  const [width, height] = sizes[stage];
  const view = { stage, width, height, touch: width < 1100 };
  const label = describeCase(view);
  const page = await browser.newPage({
    viewport: { width, height },
    hasTouch: view.touch,
    reducedMotion: "reduce",
  });
  try {
    await enter(page, view, label);
    await play(page, view, "attack", 1);
    await tap(page, ".pocket-card:first-child", view.touch, label);
    assert.equal(await page.locator('.pocket-card[aria-pressed="true"]').count(), 1);
    await cast(page, view, '[data-spell="1007"]');
    await play(page, view, "guard", 2);
    if (stage === 1)
      assert.equal(await page.locator(".spell-card").count(), 0, "equipped shield should cover the blow");
    const lose = stage === 7 || stage === 12;
    await cast(
      page,
      view,
      stage === 1 || lose ? ".fallback" : stage === 0 ? '[data-spell="1004"]' : '[data-spell="1003"]',
    );
    await play(page, view, lose ? "guard" : "attack", 3);
    await cast(page, view, lose ? ".fallback" : '[data-spell="1007"]', true);
    assert.equal(await page.locator(".recap-row>div").count(), 3);
    assert.equal(await page.locator(".finish-screen.lost").count(), Number(lose));
    assert.equal(await page.locator(".finish-body .prize").count(), lose ? 0 : stage === 0 ? 3 : 2);
    await tap(page, ".finish-actions .home-btn", view.touch, label);
    await screen(page, "home");
    console.log("PASS", label);
  } finally {
    await page.close();
  }
}
try {
  for (let i = 0; i < sizes.length; i++) await check(i);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
