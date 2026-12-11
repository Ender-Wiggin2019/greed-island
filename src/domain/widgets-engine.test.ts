import test from "node:test";
import assert from "node:assert/strict";
import {
  EGG_WIDGET_IDS,
  WIDGET_CARD_IDS,
  WIDGET_MANIFESTS,
  evaluateActiveBuffs,
  evaluateWidgetViews,
  interactWithWidget,
  onPackOpenedWidgetsHook,
  type WidgetEngineBookState,
} from "./widgets-engine.ts";

test("all 38+ desktop widgets exist and obey strict UI copy length redlines", () => {
  assert.ok(WIDGET_CARD_IDS.length >= 38, `expected >= 38 widgets, got ${WIDGET_CARD_IDS.length}`);
  for (const id of WIDGET_CARD_IDS) {
    const m = WIDGET_MANIFESTS[id];
    assert.ok(m.shortTitle.length <= 7, `${id} shortTitle > 7 chars: ${m.shortTitle}`);
    assert.ok(m.actionLabel.length <= 5, `${id} actionLabel > 5 chars: ${m.actionLabel}`);
    assert.ok(m.effectLine.length <= 18, `${id} effectLine > 18 chars (${m.effectLine.length}): ${m.effectLine}`);
  }
});

test("Batch 4.1 creatures: 049 stance switches Buff, 035 amplifies target, 051 refreshes CD, 098/096/099/054/585 work", () => {
  const now = 2_000_000;
  const state: WidgetEngineBookState = {
    deck: ["049", "051", "050", "035", "098", "096", "099", "054", "585"],
    cardExp: { "049": 20, "051": 20, "035": 22, "096": 20 },
    widgets: {
      "098": { cardId: "098", custom: { silver: 100 } },
      "054": { cardId: "054", custom: { powder: 5 } },
      "050": { cardId: "050", cooldownUntil: now + 120_000 },
    },
    activeTempBuffs: [],
  };

  // 049 switch water stance to abyss (deep sea alt buff)
  const sw = interactWithWidget(state, { cardId: "049", action: "stance", stance: "abyss" }, { now });
  assert.equal(sw.soundCue, "dial");
  const buffBeforeMimic = evaluateActiveBuffs(state, { now }).altMult;
  assert.ok(buffBeforeMimic > 1.2);

  // 035 chameleon locks onto 049 -> amplifies 049 buff further!
  interactWithWidget(state, { cardId: "035", action: "mimic", targetCardId: "049" }, { now });
  const buffAfterMimic = evaluateActiveBuffs(state, { now }).altMult;
  assert.ok(buffAfterMimic > buffBeforeMimic, "035 should amplify 049 buff");

  // 051 dragon refreshes 050 cooldown immediately
  interactWithWidget(state, { cardId: "051", action: "primary", targetCardId: "050" }, { now });
  assert.equal(state.widgets?.["050"]?.cooldownUntil, 0);

  // 098 silver hound chooses half-price seal (never loose coins!)
  const silverRes = interactWithWidget(state, { cardId: "098", action: "primary", choice: "half_price" }, { now });
  assert.equal(silverRes.coinsDelta, 0);
  assert.ok(state.activeTempBuffs?.some((b) => b.kind === "half_price_pack"));

  // 096 snake consumes 1 excess normal copy and outputs a spell card
  const snakeRes = interactWithWidget(
    state,
    { cardId: "096", action: "primary", targetCardId: "163" },
    { now, random: () => 0.1, collection: { "163|normal": 2 } },
  );
  assert.equal(snakeRes.grantedCards.length, 1);
  assert.ok(snakeRes.grantedCards[0].id.startsWith("10"));

  // 054 butterfly scatters powder -> guaranteed high sub-affix buff
  interactWithWidget(state, { cardId: "054", action: "primary" }, { now });
  assert.ok(state.activeTempBuffs?.some((b) => b.kind === "sub_affix_guaranteed"));

  // 585 bubble horse activates phantom buff
  const bubbleRes = interactWithWidget(state, { cardId: "585", action: "primary" }, { now });
  assert.equal(bubbleRes.soundCue, "bubble");
  assert.ok(state.activeTempBuffs?.some((b) => b.kind === "bubble_phantom"));

  // 099 panda gives deckSwapCooldownMult 0.5 and storageCapBonus >= 1
  const mods = evaluateActiveBuffs(state, { now });
  assert.equal(mods.deckSwapCooldownMult, 0.5);
  assert.ok(mods.storageCapBonus >= 1);
});

test("Batch 4.2 eggs (037-045 + 007): hazy omens, warm-up, hatch awakening, and 007 card birth", () => {
  assert.equal(EGG_WIDGET_IDS.length, 10);
  const now = 3_000_000;
  const state: WidgetEngineBookState = {
    deck: ["037", "007"],
    cardExp: {},
    widgets: {
      "037": { cardId: "037", progress: 11, hatched: false },
      "007": { cardId: "007", progress: 10, hatched: false },
    },
  };

  // Pre-hatch view shows hazy omen (not final buff label)
  const viewBefore = evaluateWidgetViews(state, { now, cardIds: ["037"] })[0];
  assert.equal(viewBefore.hatched, false);
  assert.ok(viewBefore.statusLine.length <= 10);

  // Warm 037 to 12, then hatch
  interactWithWidget(state, { cardId: "037", action: "primary" }, { now });
  assert.equal(state.widgets?.["037"]?.progress, 12);
  const hatch37 = interactWithWidget(state, { cardId: "037", action: "primary" }, { now: now + 600_000 });
  assert.equal(state.widgets?.["037"]?.hatched, true);
  assert.ok(hatch37.eventProgressDelta >= 30);
  assert.ok(evaluateActiveBuffs(state, { now }).badges.some((b) => b.cardId === "037"));

  // Hatch 007 and then birth a high-rarity slot card at full stone charge
  interactWithWidget(state, { cardId: "007", action: "primary" }, { now });
  assert.equal(state.widgets?.["007"]?.hatched, true);
  state.widgets!["007"].custom = { birthCharge: 10 };
  const birth = interactWithWidget(state, { cardId: "007", action: "primary" }, { now: now + 600_000, random: () => 0.3 });
  assert.equal(birth.grantedCards.length, 1);
});

test("Batch 4.3 shop/forge widgets: 027, 004, 014, 029, 072, 036 (peek voids!), 097, 003, 063", () => {
  const now = 4_000_000;
  const state: WidgetEngineBookState = {
    deck: ["027", "004", "014", "029", "072", "036", "097", "003", "063", "022"],
    cardExp: {},
    widgets: {
      "027": { cardId: "027", custom: { stamps: 4 } },
      "004": { cardId: "004", custom: { heat: 5 } },
      "022": { cardId: "022", charges: 2, accrualAt: now - 600_000 },
      "063": { cardId: "063", cooldownUntil: now + 200_000 },
    },
    severed: [],
  };

  // 027 stamp redeem grants relic voucher
  const v27 = interactWithWidget(state, { cardId: "027", action: "primary" }, { now });
  assert.equal(v27.freePacks.relic, 1);

  // 004 hot spring bath grants luck
  const v04 = interactWithWidget(state, { cardId: "004", action: "primary" }, { now });
  assert.ok(v04.luckDelta >= 16);

  // 014 shears severs a card
  interactWithWidget(state, { cardId: "014", action: "primary", targetCardId: "163" }, { now });
  assert.deepEqual(state.severed, ["163"]);

  // 029 reserve & claim
  interactWithWidget(state, { cardId: "029", action: "primary", packId: "wilds" }, { now });
  const claim29 = interactWithWidget(state, { cardId: "029", action: "claim_reservation" }, { now: now + 20 * 60_000 });
  assert.equal(claim29.soundCue, "stamp");

  // 072 surgery 95% success vs 5% mummy compensation
  const surgOk = interactWithWidget(state, { cardId: "072", action: "primary", targetCardId: "022" }, { now, random: () => 0.2 });
  assert.equal(surgOk.meta?.surgerySuccess, true);
  state.widgets!["072"].cooldownUntil = 0;
  const surgMummy = interactWithWidget(state, { cardId: "072", action: "primary", targetCardId: "022" }, { now, random: () => 0.99 });
  assert.equal(surgMummy.meta?.mummy, true);
  assert.equal(surgMummy.luckDelta, 18);

  // 036 repair house: start 15m lock, peeking early voids job!
  interactWithWidget(state, { cardId: "036", action: "primary", cardIds: ["163", "263"] }, { now });
  assert.ok(state.widgets?.["036"]?.custom?.repairCards);
  const peeked = interactWithWidget(state, { cardId: "036", action: "repair_peek" }, { now: now + 60_000 });
  assert.equal(peeked.meta?.voided, true);
  assert.equal(state.widgets?.["036"]?.custom?.repairCards, null);

  // 003 spring cuts remaining CD on 063
  const beforeCd = state.widgets!["063"].cooldownUntil! - now;
  interactWithWidget(state, { cardId: "003", action: "primary" }, { now });
  const afterCd = state.widgets!["063"].cooldownUntil! - now;
  assert.ok(afterCd < beforeCd);
});

test("Batch 4.4 fortune/fate & core treasury widgets + pack hook work end-to-end", () => {
  const now = 5_000_000;
  const state: WidgetEngineBookState = {
    deck: ["013", "025", "084", "024", "020", "046", "009", "089", "008"],
    widgets: {
      "009": { cardId: "009", charges: 6, accrualAt: now },
      "046": { cardId: "046", charges: 2, accrualAt: now },
      "089": { cardId: "089", custom: { taxCoins: 40 } },
    },
    eventGauge: {
      current: 0,
      max: 100,
      overflowStored: 0,
      maxOverflow: 2,
      ready: false,
      lockedNextType: null,
      nextMainStoryId: null,
      completedMainStoryIds: [],
      spotlightActive: false,
    },
  };

  // 025 Risky Dice opens the dedicated 3D Dorias stage (no invented off-stage quick-roll!) and mirrors real session.dice
  const diceStageRedirect = interactWithWidget(state, { cardId: "025", action: "primary" }, { now, random: () => 0.99, walletCoins: 100 });
  assert.equal(diceStageRedirect.meta?.openDiceStage, true);
  assert.equal(diceStageRedirect.coinsDelta, 0);
  const diceViews = evaluateWidgetViews(state, { now, dice: { ownsDice: true, charges: 3, maxCharges: 5, nextInMs: 45_000 } });
  const diceTile = diceViews.find((v) => v.cardId === "025");
  assert.equal(diceTile?.actionLabel, "进入赌台");
  assert.equal(diceTile?.progressLabel, "3/5");

  // 024 locks next event gauge channel to "story"
  interactWithWidget(state, { cardId: "024", action: "primary", channel: 3 }, { now });
  assert.equal(state.eventGauge?.lockedNextType, "story");

  // 020 switches dial to 3 o'clock -> eventProgressMult +0.35
  interactWithWidget(state, { cardId: "020", action: "stance", stance: "3" }, { now });
  assert.ok(evaluateActiveBuffs(state, { now }).eventProgressMult >= 1.35);

  // 046 gold dust sweep with 100% manual sweep gives +30% bonus over 0% sweep
  const autoCoins = interactWithWidget(state, { cardId: "046", action: "primary", sweepRatio: 0 }, { now }).coinsDelta;
  state.widgets!["046"].charges = 2;
  const manualCoins = interactWithWidget(state, { cardId: "046", action: "primary", sweepRatio: 1 }, { now }).coinsDelta;
  assert.ok(manualCoins > autoCoins);

  // 009 full 6-fruit harvest yields coins + adventure voucher
  const treeRes = interactWithWidget(state, { cardId: "009", action: "primary" }, { now });
  assert.ok(treeRes.coinsDelta > 0);
  assert.equal(treeRes.freePacks.adventure, 1);

  // Pack open hook advances 089 tax box automatically
  onPackOpenedWidgetsHook(state, { draws: [{ id: "022" }], ownedBefore: new Set(["022"]), chargeCost: 40, now });
  assert.ok(Number(state.widgets?.["089"]?.custom?.taxCoins) >= 50);
});
