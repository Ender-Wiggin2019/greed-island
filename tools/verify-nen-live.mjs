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
// The optional "spell" pass keeps coverage for a duel explicitly started
// from the player's spell bag. The normal run exercises the new map flow.
const viaMap = process.argv[4] !== "spell";
const browser = await playwright[engine].launch();
const touch = engine === "webkit";
const page = await browser.newPage({
  viewport: touch ? { width: 390, height: 844 } : { width: 1280, height: 800 },
  hasTouch: touch,
  locale: "zh-CN",
  serviceWorkers: "block",
});
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.route("**/*", (route) =>
  new URL(route.request().url()).origin === origin ? route.continue() : route.abort(),
);
const game = page.locator(".game");
const screen = (name) =>
  page.locator('[data-live="true"][data-screen="' + name + '"]').waitFor({ state: "attached" });
const snap = async (name) => {
  if (process.env.NEN_SHOTS)
    await page.screenshot({ path: process.env.NEN_SHOTS + "/" + engine + "-" + name + ".png" });
};
const enter = async () => {
  await page.goto(origin + (viaMap ? "/#map" : "/#shop"), { waitUntil: "domcontentloaded" });
  // A hash-only navigation preserves the current React session. Force a
  // fresh restore both after the memory card import and mid-rally.
  await page.reload({ waitUntil: "domcontentloaded" });
  const mute = page.getByRole("button", { name: /Enter Muted|进入静音|静音进入/u }).first();
  const resume = page.locator(viaMap ? '[data-testid="nen-arena-resume-action"]' : '[data-testid="spell-resume-duel"]');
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
  return page.evaluate(async (viaMap) => {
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
        stats: { eventsDone: 3 },
        eventGauge: {
          current: 100, max: 100, ready: true,
          completedMainStoryIds: ["story_02_wilds_forest", "story_03_spell_shop"],
        },
      },
    };
    const snapshot = { version: 2, activeProfileId: id, profiles: { [id]: profile }, revision: 1 };
    const archive = createSaveArchiveFromLocalState(snapshot, { exportedAt: new Date(now).toISOString() });
    await api.importMemoryCard(JSON.stringify(archive));
    const post = (route, body) => api(route, { method: "POST", body });
    const intro = await post("events/trigger", { interactive: true });
    if (intro.event?.id !== "story_bisky_trial" || intro.battle) throw Error("Expected Bisky, not combat");
    await post("event/choose", { choiceId: "run" });
    let battle;
    if (viaMap) {
      const meeting = await post("events/trigger", { interactive: true });
      if (meeting.event?.id !== "arena_meet_rookie" || meeting.battle) throw Error("Missing rookie meeting");
      const farewell = await post("event/choose", { choiceId: "reply_0" });
      if (farewell.battle) throw Error("Journey choice started combat");
      ({ battle } = await post("arena/accept", { npcId: "rookie" }));
    } else {
      battle = (await post("spells/cast", { spellId: "1017" })).cast.battle;
    }
    return { ...battle, baseCopies: (await api("collection")).totalCopies };
  }, viaMap);
}

// Read the published move reference and then respond only to visible tells.
let tells;
async function winPhrase() {
  await screen("play");
  const active = page.locator('.na-combat[data-phase="cue"] .na-call strong');
  const choice = page.locator('.game[data-screen="choice"]');
  while (true) {
    await active.or(choice).first().waitFor({ timeout: 12000 });
    if (await choice.isVisible()) break;
    const label = await active.innerText();
    const sequence = tells[label];
    assert.ok(sequence, "Missing visible response for " + label);
    for (const technique of sequence) {
      if (touch) await page.locator('.na-key[aria-label="' + technique + '"]').tap();
      else await page.keyboard.press({ 缠: "a", 绝: "s", 练: "d", 发: "f" }[technique]);
      await page.waitForTimeout(100);
    }
    await page.locator('.na-combat[data-phase="echo"] .na-call.hit').waitFor({ timeout: 2000 });
  }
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
  await snap("live-brief");
  await page.getByText("先和比斯吉练习", { exact: true }).click();
  await page.locator(".na-page-map").waitFor();
  await page.getByRole("button", { name: "回到备战" }).click();
  await screen("home");
  tells = await page
    .locator(".na-reference > div")
    .evaluateAll((rows) =>
      Object.fromEntries(
        rows.flatMap((row) =>
          row.firstElementChild.innerText
            .split("、")
            .map((tell) => [tell, [...row.querySelectorAll(".na-recipe strong")].map((el) => el.innerText)]),
        ),
      ),
    );
  await page.locator('[data-action="begin-live"]').click();
  await winPhrase();
  await snap("attack");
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
  await page.locator('.na-combat .na-tools button[aria-label="暂停与招式表"]').click();
  await page.locator(".na-pause-actions").getByText("返回小岛").click();
  await page.locator(viaMap ? '[data-testid="nen-arena-resume-action"]' : '[data-testid="spell-resume-duel"]').click();
  await screen("home");
  assert.match(await page.locator(".na-place").innerText(), /第 2 \/ 3 段/);
  await page.locator('[data-action="begin-live"]').click();
  await screen("choice");
  assert.equal(await game.getAttribute("data-phase"), "guard");
  const bomb = await page.locator(".cast-call .speech").innerText();
  await checkHand(bomb.includes("凶弹") ? 5 : 6);
  await page.locator('[data-spell="1004"]').click();
  await screen("impact");
  await page.locator(".skip").click();
  await page
    .locator('[data-live="true"]:is([data-screen="play"],[data-screen="result"])')
    .waitFor({ state: "attached" });
  if (await page.locator('[data-screen="play"]').count()) {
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
  assert.deepEqual(result.used, { ...(viaMap ? {} : { 1017: 1 }), 1021: 1, 1004: 1 });
  assert.equal(result.copies, initial.baseCopies + kept);
  assert.deepEqual(errors, []);
  console.log("PASS", engine, initial.npcId, result);
} catch (err) {
  await snap("error");
  console.error(
    errors,
    await page
      .locator("body")
      .innerText()
      .then((text) => text.slice(-240)),
  );
  throw err;
} finally {
  await browser.close();
}
