// Exercise a real Book! encounter on a local Vite server in a fresh,
// non-persistent browser context. External requests are blocked.
// VITE_GAME_MODE=local node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 5183 --strictPort
// node tools/verify-nen-live.mjs webkit http://127.0.0.1:5183/
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const engine = process.argv[2] || "chromium";
assert.ok(["chromium", "webkit"].includes(engine));
const origin = new URL(process.argv[3] || "http://127.0.0.1:5183/").origin;
assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(new URL(origin).hostname));
const playwright = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || "playwright");
const browser = await playwright[engine].launch();
const touch = engine === "webkit";
const page = await browser.newPage({
  viewport: touch ? { width: 390, height: 844 } : { width: 1280, height: 800 },
  hasTouch: touch,
  serviceWorkers: "block",
});
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.route("**/*", (route) =>
  new URL(route.request().url()).origin === origin ? route.continue() : route.abort(),
);
const game = page.locator(".game");
const screen = (name) => page.locator('.game[data-screen="' + name + '"]').waitFor();
const enter = async () => {
  await page.goto(origin, { waitUntil: "domcontentloaded" });
  const mute = page.getByRole("button", { name: /Enter Muted|进入静音|静音进入/u }).first();
  const resume = page.locator('[data-event-target=""]');
  await mute.or(resume).first().waitFor();
  if (await mute.isVisible()) await mute.click();
  await resume.click();
};

async function seed() {
  await page.goto(origin, { waitUntil: "domcontentloaded" });
  await page
    .getByRole("button", { name: /Enter Muted|进入静音|静音进入/u })
    .first()
    .click();
  return page.evaluate(async () => {
    const { getGameMode } = await import("/src/storage/config.js");
    if (getGameMode() !== "local") throw new Error("Use a VITE_GAME_MODE=local dev server.");
    const { ANNOUNCEMENTS, ANNOUNCEMENTS_SEEN_KEY } = await import("/src/announcements.js");
    localStorage.setItem(ANNOUNCEMENTS_SEEN_KEY, JSON.stringify(ANNOUNCEMENTS.map((item) => item.id)));
    const { bundledLocalApi: api } = await import("/src/storage/local-game-api.js");
    const { createSaveArchiveFromLocalState } = await import("/src/storage/save-archive.js");
    const { createNewPlayerBookState } = await import("/src/book-engine.js");
    const now = Date.now(),
      id = "rhythm-smoke";
    const stock = [
      1003, 1004, 1005, 1006, 1007, 1008, 1011, 1017, 1018, 1019, 1021, 1022, 1025, 1026, 1028, 1029, 1035,
    ];
    const profile = {
      id,
      kind: "guest",
      username: null,
      usernameNorm: null,
      passwordHash: null,
      coins: 0,
      luck: 0,
      coinAccrualAt: now,
      starterClaimed: true,
      starterWelcomeGranted: true,
      openings: [],
      idempotency: {},
      createdAt: now,
      updatedAt: now,
      collection: Object.fromEntries(["022", ...stock].map((key) => [key + "|normal", 1])),
      bookState: {
        ...createNewPlayerBookState(),
        unlockedPacks: ["relic", "adventure", "spell"],
        tutorial: { step: "done" },
        firstSpellPackOpened: true,
        firstSpellDuelCompleted: true,
      },
    };
    const snapshot = { version: 2, activeProfileId: id, profiles: { [id]: profile }, revision: 1 };
    const archive = createSaveArchiveFromLocalState(snapshot, { exportedAt: new Date(now).toISOString() });
    await api.importMemoryCard(JSON.stringify(archive));
    const started = await api("spells/cast", { method: "POST", body: { spellId: "1017" } });
    return { ...started.cast.battle, baseCopies: (await api("collection")).totalCopies };
  });
}

async function winPhrase() {
  await screen("play");
  // Match only visible cues, without importing the chart or changing time.
  const need = Number(await game.getAttribute("data-need"));
  for (let i = 0; i < need; i++) {
    const cue = page.locator('.game[data-index="' + i + '"][data-open="true"]');
    await cue.waitFor({ timeout: 9500 });
    const key = await cue.getAttribute("data-action");
    if (touch) await page.locator('[data-key="' + key + '"]').tap();
    else await page.keyboard.press({ attack: "a", guard: "s", focus: "d", ten: "f" }[key]);
  }
  await screen("choice");
  assert.equal(await game.getAttribute("data-phase"), "attack");
}

async function checkHand(expected) {
  const ids = new Set();
  for (let i = 0; i < Math.ceil(expected / 3); i++) {
    const shown = await page.locator(".spell-card").evaluateAll((nodes) => nodes.map((el) => el.dataset.spell));
    for (const id of shown) ids.add(id);
    await page.locator(".page-next").click();
  }
  assert.equal(ids.size, expected);
}

try {
  const initial = await seed();
  assert.equal(initial.canSwitchPreset, true);
  await enter();
  await page.locator(".gi-brief-rhythm").click();
  await screen("home");
  await page.locator(".try-first").click();
  await page.locator('.game[data-live="false"]').waitFor();
  await page.locator(".back-live").click();
  await page.locator('.game[data-live="true"]').waitFor();
  await page.locator(".start").click();
  await winPhrase();
  await checkHand(10);
  await enter();
  await screen("choice");
  assert.equal(await game.getAttribute("data-phase"), "attack");
  await page.locator('[data-spell="1021"]').evaluate((el) => {
    el.click();
    el.click();
  });
  await screen("impact");
  await page.locator(".skip").click();
  await screen("play");
  await page.locator(".pause-btn").click();
  await page.locator(".modal-actions .home-btn").click();
  await page.locator('[data-event-target=""]').click();
  await screen("home");
  assert.equal(await game.getAttribute("data-round"), "2");
  await page.locator(".start").click();
  await screen("choice");
  assert.equal(await game.getAttribute("data-phase"), "guard");
  const bomb = await page.locator(".cast-call .speech").innerText();
  await checkHand(bomb.includes("凶弹") ? 5 : 6);
  await page.locator('[data-spell="1004"]').click();
  await screen("impact");
  await page.locator(".skip").click();
  await page.locator('.game:is([data-screen="play"],[data-screen="result"])').waitFor();
  if ((await game.getAttribute("data-screen")) === "play") {
    await winPhrase();
    await page.locator('[data-choice="strike"]').click();
  }
  await screen("result");
  const kept = await page.locator(".finish-body .prize").count();
  assert.ok(kept > 0);
  await page.locator(".finish-actions .home-btn").click();
  const result = await page.evaluate(async () => {
    const { bundledLocalApi: api } = await import("/src/storage/local-game-api.js");
    const session = await api("auth/me");
    return {
      pending: session.adventure.battle,
      used: session.bookState.spellsUsed,
      copies: (await api("collection")).totalCopies,
    };
  });
  assert.equal(result.pending, null);
  assert.deepEqual(result.used, { 1017: 1, 1021: 1, 1004: 1 });
  assert.equal(result.copies, initial.baseCopies + kept);
  assert.deepEqual(errors, []);
  console.log("PASS", engine, initial.npcId, result);
} finally {
  await browser.close();
}
