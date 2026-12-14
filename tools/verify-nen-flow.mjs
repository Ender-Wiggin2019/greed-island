// Optional black-box check. Run after build:nen with a local Playwright installation.
// Uses the shipped HTML as a local file and never imports the simulator.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

const engine = process.argv[2] || "chromium";
assert.ok(["chromium", "webkit"].includes(engine), "Expected chromium or webkit");
const playwright = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || "playwright");
const url = pathToFileURL(process.argv[3] || fileURLToPath(new URL("../dist/nen-flow.html", import.meta.url))).href;
const browser = await playwright[engine].launch();
const errors = [];

// Only the performance clock and random seed are fixed. Actions still use the
// visible keys, click targets and hints that an actual player receives.
function installClock() {
  let now = 100,
    id = 0;
  const frames = new Map();
  Date.now = () => 1234678;
  Object.defineProperty(performance, "now", { value: () => now });
  window.requestAnimationFrame = (cb) => {
    frames.set(++id, cb);
    return id;
  };
  window.cancelAnimationFrame = (key) => frames.delete(key);
  window.advance = (ms) => {
    while (ms > 0) {
      const dt = Math.min(ms, 100);
      now += dt;
      ms -= dt;
      const callbacks = [...frames.values()];
      frames.clear();
      for (const cb of callbacks) cb(now);
    }
  };
}

async function play(width, height, touch, level, route, expectedHits, expectedLoot) {
  const page = await browser.newPage({ viewport: { width, height }, hasTouch: touch, reducedMotion: "reduce" });
  page.setDefaultTimeout(3000);
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text().slice(0, 200));
  });
  page.on("request", (r) => {
    if (/^https?:/.test(r.url())) errors.push("External request " + r.url().slice(0, 150));
  });
  await page.route(/^https?:/, (r) => r.abort());
  await page.addInitScript(installClock);
  await page.goto(url);
  await page.evaluate(() => document.fonts.ready);
  const get = (selector) => page.locator(selector).first().textContent();
  const state = (phase) => page.waitForSelector('.game[data-phase="' + phase + '"]');
  const step = (ms) => page.evaluate((dt) => window.advance(dt), ms);
  const key = (k) => page.keyboard.press(k);
  const tap = async (selector) => {
    const el = page.locator(selector).first();
    await el.waitFor();
    const point = await el.evaluate((node) => {
      const b = node.getBoundingClientRect();
      const x = b.left + b.width / 2,
        y = b.top + b.height / 2;
      if (b.left < -1 || b.right > innerWidth + 1 || b.top < -1 || b.bottom > innerHeight + 1) return null;
      return node.contains(document.elementFromPoint(x, y)) ? { x, y } : null;
    });
    assert.ok(point, "Clipped or obscured control " + selector);
    if (touch) await page.touchscreen.tap(point.x, point.y);
    else await page.mouse.click(point.x, point.y);
  };
  const action = (kind) => (touch ? tap(".key." + kind) : key({ strike: "a", guard: "s", focus: "d" }[kind]));
  const beats = [4, 5, 6][level],
    windowMs = [1800, 1360, 1080][level],
    settle = [600, 540, 420][level];

  await tap(".guide-button");
  await tap(".help .wide");
  if (touch) {
    await tap(".modes button:nth-child(" + (level + 1) + ")");
    await tap(".launch-btn");
  } else {
    await key(String(level + 1));
    await key("Enter");
  }
  for (let round = 1; round <= 3; round++) {
    await state("count");
    await step(round === 1 ? 1800 : 1200);
    await state("cue");
    if (round === 1) {
      if (touch) await tap('[aria-label="暂停"]');
      else await key("Escape");
      await page.waitForSelector(".game[data-paused=true]");
      await step(7000);
      await tap(".pause .wide");
      await state("cue");
    }
    let answered = 0;
    for (let n = 0; n <= beats; n++) {
      await state("cue");
      const sight = (await get(".track-label")).includes("念视");
      if (route === "sight") assert.equal(sight, round === 2);
      await step(450);
      const cue = await get(".message");
      if (cue.includes("举指")) {
        await action("focus");
        await state("digit");
        const digit = Number(await get(".message strong"));
        assert.ok([1, 2, 3].includes(digit));
        const choice = route === "wrongDigits" ? (digit % 3) + 1 : digit;
        if (touch) await tap('[aria-label="数字 ' + choice + '"]');
        else await key(round === 1 ? String(choice) : ["a", "s", "d"][choice - 1]);
        await state("resolve");
        await step(810);
        continue;
      }
      const kind = /散气|虚晃/.test(cue)
        ? "feint"
        : /绯焰掌|来袭/.test(cue)
          ? "guard"
          : cue.includes("破绽")
            ? "strike"
            : cue.includes("隐去")
              ? "focus"
              : null;
      assert.ok(kind, "Unknown move " + cue);
      const respond = route !== "miss" && (route !== "reflect" || round !== 1 || !answered);
      if (respond && kind !== "feint") {
        await action(kind);
        answered++;
      } else if (!respond && kind === "feint") await action("guard");
      await step(windowMs + (sight ? 350 : 0) - 450);
      await state("resolve");
      await step(settle);
    }
    await state("book");
    await step(30000);
    await state("book");
    const slot =
      route === "sight" && round === 1
        ? 2
        : route === "reflect" && round === 1
          ? 3
          : route === "leave" && round === 2
            ? 4
            : 1;
    if (touch) {
      await tap(".spell:nth-child(" + slot + ")");
      await tap(".book-actions .gi-btn");
    } else {
      await key(String(slot));
      await key("Enter");
    }
    await state("cast");
    await step(1450);
    if (route === "leave" && round === 2) break;
  }
  await state("end");
  const results = await page.locator(".score strong").allTextContents();
  assert.equal(results[0], expectedHits);
  if (route === "wrongDigits") assert.equal(results[2], "0 / 3");
  assert.equal(await page.locator(".results .caught").count(), expectedLoot);
  await tap(".result-actions button:nth-child(2)");
  await state("count");
  await tap('[aria-label="暂停"]');
  await tap(".pause .text-btn");
  await state("title");
  console.log("PASS", engine, width + "x" + height, route, results, expectedLoot);
  await page.close();
}

try {
  await play(390, 844, true, 0, "perfect", "12 / 12", 3);
  await play(1440, 900, false, 2, "sight", "18 / 18", 3);
  await play(844, 390, true, 1, "reflect", "11 / 15", 3);
  await play(320, 568, true, 2, "wrongDigits", "18 / 18", 3);
  await play(568, 320, true, 1, "leave", "10 / 10", 1);
  await play(1280, 720, false, 0, "miss", "0 / 12", 0);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
