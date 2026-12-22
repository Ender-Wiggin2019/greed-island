import test from "node:test";
import assert from "node:assert/strict";
import cards from "../../data/cards.json" with { type: "json" };
import {
  MAX_FREE_PACKS,
  addPackVouchers,
  refreshPackUnlocks,
} from "../pack-ladder.js";
import {
  applyHarvestToBookState,
  applyPackOpenToBook,
  createEmptyBookState,
  normalizeBookState,
  resolveDeckSlots,
} from "../book-engine.js";

const catalogById = new Map(cards.map(card => [String(card.id), card]));

test("unlock, opening and harvest receipts only report vouchers that fit in the bank", () => {
  // The shared voucher writer caps normal stacks and reports the actual delta.
  const capped = { relic: MAX_FREE_PACKS };
  assert.equal(addPackVouchers(capped, "relic", 1), 0);
  assert.equal(capped.relic, MAX_FREE_PACKS);

  // Unlock gifts use the same writer, so a gift at cap is not minted to 100.
  const unlockState = createEmptyBookState();
  unlockState.unlockedPacks = ["relic"];
  unlockState.freePacks = { spell: MAX_FREE_PACKS };
  const owned = new Set(["001", "003", "004", "006", "007", "009", "010", "011", "012", "013"]);
  const unlocked = refreshPackUnlocks(unlockState, {
    ownedCardIds: owned,
    catalogById,
    widgetActions: 2,
  });
  assert.deepEqual(unlocked, ["spell"]);
  assert.equal(unlockState.freePacks.spell, MAX_FREE_PACKS);

  // Book! reward, event, and inventory agree when the target stack is full.
  const state = normalizeBookState({
    ...createEmptyBookState(),
    deck: ["063"],
    freePacks: { relic: MAX_FREE_PACKS },
    cardAffixes: {
      "063": {
        unlocked: [{ id: "encore", rank: "SS" }],
        equipped: ["encore"],
      },
    },
    tutorial: { step: "done" },
  }, { ownedCardIds: new Set(["063"]), catalogById, now: 0 });
  const slots = resolveDeckSlots({ ...state, ownedCardIds: new Set(["063"]), catalogById }).slots;
  const opened = applyPackOpenToBook({
    bookState: state,
    slots,
    draws: [{ id: "024", variant: "normal" }],
    ownedBefore: new Set(["063"]),
    ownedCardIds: new Set(["063"]),
    catalogById,
    pack: { id: "relic" },
    chargeCost: 10,
    isPaid: true,
    random: () => 0.1,
    now: 0,
  });
  assert.equal(state.freePacks.relic, MAX_FREE_PACKS);
  assert.deepEqual(opened.freePacksGranted, {});
  assert.equal(opened.instantEvents.some(event => event.type === "free_pack"), false);
  assert.equal(opened.bookTriggers.some(trigger => trigger.deltaText.includes("赠")), false);

  // Harvest feedback is also normalized to the actual capped add.
  const harvestState = createEmptyBookState();
  harvestState.freePacks = { relic: MAX_FREE_PACKS };
  const harvest = { freePacksGranted: { relic: 1 }, notes: ["满树摇落：赠卡包券"] };
  applyHarvestToBookState(harvestState, harvest);
  assert.equal(harvestState.freePacks.relic, MAX_FREE_PACKS);
  assert.deepEqual(harvest.freePacksGranted, {});
  assert.deepEqual(harvest.notes, []);
});
