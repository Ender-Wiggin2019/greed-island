import test from "node:test";
import assert from "node:assert/strict";
import cards from "../../data/cards.json" with { type: "json" };
import { createLocalGameApi } from "./local-game-api.js";
import { createMemorySnapshotStore } from "./index.js";
import { DESIGNATED_CARD_TRIALS, TRIAL_RETRY_INTERVAL_MS } from "../domain/designated-trials.ts";
import { ISLAND_MAP_ACHIEVEMENTS, ISLAND_MAP_GATE_VERSION, LIMEIRO_QUIZ_BANK, MAP_RETRY_INTERVAL_MS } from "../domain/island-map.ts";
import { PARALLAX_CARD_BY_ID } from "../utils/parallax-cards.ts";

// The encounter gates and arcade controls have separate tests. Start with the
// sites discovered, no cleared stages, and no art flags. All prizes must come
// through player actions in a single save, even across memory-code restores.
test("one local save collects every regular, full-art and stereo ID and survives both export formats", async () => {
  let now = 1_800_000_000_000;
  let roll = 0.4186;
  const id = "collector";
  const profile = {
    id, kind: "guest", coins: 320_000, coinAccrualAt: now, createdAt: now, updatedAt: now,
    starterClaimed: true, starterWelcomeGranted: true,
    collection: { "022|normal": 1, "102|normal": 8 }, // The ninth voucher comes from the item pool.
    bookState: {
      bookVersion: 2, rulesVersion: 4, growthVersion: 2, schemaVersion: 6,
      tutorial: { step: "done" }, deck: [], unlockedPacks: ["relic", "full_art", "stereo_art"],
      designatedTrials: { discovered: DESIGNATED_CARD_TRIALS.map(t => t.id) },
      islandMap: {
        unlocked: true, gateVersion: ISLAND_MAP_GATE_VERSION,
        unlockedSites: ISLAND_MAP_ACHIEVEMENTS.filter(p => p.siteId !== "limeiro_quiz").map(p => p.siteId),
      },
    },
    openings: [], idempotency: {},
  };
  const setup = initial => createLocalGameApi({
    store: createMemorySnapshotStore(initial), cards, random: () => roll, now: () => now,
  });
  let api = setup({ version: 2, activeProfileId: id, revision: 0, profiles: { [id]: profile } });
  const post = (route, body) => api(route, { method: "POST", body });
  const full = new Set();
  const stereo = new Set();
  let purchase = 0;
  for (const [type, expected] of [["item", 26], ["spell", 40], ["slot", 84], ["stereo", 93]]) {
    const layered = type === "stereo";
    const register = layered ? stereo : full;
    const open = () => api(layered ? "packs/stereo_art/open" : "packs/full_art/open", {
      method: "POST", body: layered ? {} : { fullArtType: type },
      headers: { "Idempotency-Key": "purchase-" + (++purchase) },
    });
    for (let i = 0; i < expected; i++) {
      const [card] = (await open()).cards;
      assert.equal(card.variant, "alt");
      if (layered) assert.ok(card.stereo);
      else assert.equal(card.type, type);
      assert.ok(!register.has(card.id), "duplicate " + card.id);
      register.add(card.id);
    }
    const before = (await api("auth/me")).coins;
    await assert.rejects(open, { code: layered ? "STEREO_ART_EXHAUSTED" : "FULL_ART_EXHAUSTED" });
    assert.equal((await api("auth/me")).coins, before);
    const { memoryCode } = await api.exportMemoryCard();
    api = setup();
    await api.importMemoryCard(memoryCode);
    const book = (await api("auth/me")).bookState;
    assert.deepEqual(new Set(book.catalogAltUnlocked), full);
    assert.deepEqual(new Set(book.catalogStereoUnlocked), stereo);
  }

  const tiers = ["catalogUnlocked", "catalogAltUnlocked", "catalogStereoUnlocked"];
  for (const trial of DESIGNATED_CARD_TRIALS) {
    for (const [index, tier] of tiers.entries()) {
      now += TRIAL_RETRY_INTERVAL_MS + 1;
      const body = { trialId: trial.id, stage: index + 1 };
      await post("trials/start", body);
      const result = await post("trials/resolve", { ...body, outcome: "win" });
      assert.ok(result.session.bookState[tier].includes(trial.cardId), trial.id + " " + tier);
    }
  }

  // The three RPS tournaments use successively longer prefixes of this script.
  const hands = [
    ["paper", 0.05], ["rock", 0.5], ["scissors", 0.8], ["paper", 0.05],
    ["scissors", 0.8], ["paper", 0.05], ["paper", 0.05], ["scissors", 0.8],
  ];
  for (const { siteId, rewardCardId } of ISLAND_MAP_ACHIEVEMENTS.filter(p => p.siteId !== "limeiro_quiz")) {
    const stages = ["antokiba_rps", "soufrabi_dodgeball"].includes(siteId) ? [1, 2, 3] : [1];
    for (const stage of stages) {
      now += MAP_RETRY_INTERVAL_MS + 1;
      const { match } = await post("map/minigame-start", { siteId, stage });
      for (let i = 0; i < match.totalRounds; i++) {
        now += 1000;
        roll = 0.2;
        let choice;
        if (siteId === "antokiba_rps") [choice, roll] = hands[i];
        else if (siteId === "soufrabi_dodgeball") choice = "wave_clear";
        else choice = "bold_roll";
        const result = await post("map/minigame-play", { siteId, choice });
        if (i === match.totalRounds - 1) assert.equal(result.match.status, "champion");
      }
    }
    assert.ok((await api("auth/me")).bookState.catalogStereoUnlocked.includes(rewardCardId), siteId);
  }

  // At 98/99 non-000 designated slots (still missing 017), Limeiro Castle remains hidden & locked!
  const before99 = await api("auth/me");
  assert.equal(before99.bookState.islandMap.unlockedSites.includes("limeiro_quiz"), false);
  assert.equal(before99.adventure.rulerSummon.pending, false);
  await assert.rejects(post("map/minigame-start", { siteId: "limeiro_quiz" }), { code: "MAP_SITE_LOCKED" });

  // Claiming 017 completes all 99 non-000 designated slots (001–099) -> Limeiro Castle auto-unlocks!
  await post("book/deck", { deck: ["102"] });
  for (const tier of tiers) {
    const result = await post("widgets/interact", { cardId: "102", action: "primary" });
    assert.ok(result.session.bookState[tier].includes("017"), tier);
  }

  const at99 = await api("auth/me");
  assert.equal(at99.bookState.islandMap.unlockedSites.includes("limeiro_quiz"), true);
  assert.equal(at99.adventure.rulerSummon.pending, true);
  assert.equal(at99.adventure.rulerSummon.slotsCollected, 99);

  // Ace all 10 questions at Limeiro Castle -> earn #000 Ruler's Blessing (normal + alt + stereo)!
  now += MAP_RETRY_INTERVAL_MS + 1;
  const { match: quizMatch } = await post("map/minigame-start", { siteId: "limeiro_quiz" });
  assert.equal(quizMatch.totalRounds, 10);
  for (let i = 0; i < quizMatch.totalRounds; i++) {
    now += 1000;
    const choice = LIMEIRO_QUIZ_BANK.find(q => q.id === quizMatch.questionIds[i]).answerId;
    const result = await post("map/minigame-play", { siteId: "limeiro_quiz", choice });
    if (i === quizMatch.totalRounds - 1) assert.equal(result.match.status, "champion");
  }
  assert.ok((await api("auth/me")).bookState.catalogStereoUnlocked.includes("000"), "limeiro_quiz");
  assert.equal((await api("auth/me")).adventure.rulerSummon.pending, false);

  const regular = new Set(cards.filter(c => c.type !== "gm").map(c => c.id));
  assert.equal(regular.size, 166);
  assert.equal(PARALLAX_CARD_BY_ID.size, 110);
  const { memoryCode, archive } = await api.exportMemoryCard();
  for (const payload of [memoryCode, JSON.stringify(archive)]) {
    api = setup();
    await api.importMemoryCard(payload);
    const book = (await api("auth/me")).bookState;
    assert.deepEqual(new Set(book.catalogUnlocked), regular);
    assert.deepEqual(new Set(book.catalogAltUnlocked), regular);
    assert.deepEqual(new Set(book.catalogStereoUnlocked), new Set(PARALLAX_CARD_BY_ID.keys()));
  }
});
