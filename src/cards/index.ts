/* ============================================================================
 * GREED ISLAND v2 — Registered Card Modules Barrel (`src/cards/index.ts`)
 *
 * Imports and registers all migrated card definitions into `cardRegistry`:
 *  - Batch 1: 7 Charge-Accrual Timed Treasury Cards (022, 046, 009, 069, 078, 093, 673)
 *  - Batch 2: 10 Incubation Eggs (037–045 + 007) & 6 Long-Cycle Sanctuaries (005, 012, 017, 029, 031, 036)
 * ============================================================================ */

import { cardRegistry } from "./core/registry.ts";
import { card009TreeOfPlenty } from "./slot/009-tree-of-plenty/index.ts";
import { card022Toraemon } from "./slot/022-toraemon.ts";
import { card046GoldDustGirl } from "./slot/046-gold-dust-girl/index.ts";
import { card069HairTonic } from "./slot/069-hair-tonic.ts";
import { card078LonelySapphire } from "./slot/078-lonely-sapphire.ts";
import { card093LifeEncyclopedia } from "./slot/093-life-encyclopedia.ts";
import { card673HyperPuffball } from "./items/673-hyper-puffball.ts";
import { EGG_CARDS } from "./slot/eggs/index.ts";
import { SANCTUARY_CARDS } from "./slot/sanctuaries/index.ts";

export const REGISTERED_CHARGE_ACCRUAL_CARDS = Object.freeze([
  card022Toraemon,
  card046GoldDustGirl,
  card009TreeOfPlenty,
  card069HairTonic,
  card078LonelySapphire,
  card093LifeEncyclopedia,
  card673HyperPuffball,
]);

export const ALL_REGISTERED_CARDS = Object.freeze([
  ...EGG_CARDS,
  ...SANCTUARY_CARDS,
  ...REGISTERED_CHARGE_ACCRUAL_CARDS,
]);

for (const def of ALL_REGISTERED_CARDS) {
  if (!cardRegistry.has(def.id)) {
    cardRegistry.register(def);
  }
}

export { cardRegistry } from "./core/registry.ts";
export type {
  CardCapDoc,
  CardDefinition,
  CardInstrumentKind,
  CardLevelStatSpec,
  CardPresentationMeta,
  CardRole,
  ChargeAccrualBuffView,
  ChargeAccrualConfig,
  EggIncubationConfig,
  SanctuaryConfig,
} from "./core/types.ts";
export {
  computeAccrualInterval,
  computeAccrualSnapshot,
  computeChargeAccrualCapacity,
  computePostClaimAnchor,
  evaluateChargeAccrualView,
  executeChargeAccrualClaim,
} from "./core/behaviors/charge-accrual.ts";
export {
  computeNextCooldownUntil,
  preserveCooldownUntil,
} from "./core/behaviors/cooldown-action.ts";
export {
  SANCTUARY_DURATIONS_MS,
  evaluateSanctuaryElapsedMs,
  sanctuaryBoostMs,
  sanctuaryDurationMs,
} from "./core/behaviors/sanctuary-timer.ts";
