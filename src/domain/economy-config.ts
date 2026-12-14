/** V2 balance sheet. Costs are coins, percentages are whole percentage points.
 * Changing one of these values should be accompanied by npm run balance:check. */
export const ECONOMY = Object.freeze({
  initialReturn: 25, paidPct: 72, carry: 80, maxReturn: 480, protectedJourneys: 10,
  journeyCatchUpAfter: 25, journeyCatchUpMinutes: 15, chapter7Journeys: 6,
  workThreshold: 165, workPerLink: 30, maxLinks: 3, decayMinutes: 10,
  rubyMoved: 30, rubyStayed: 18, rubyExponent: 0.60,
  stampCost: 40, stampSpendCap: 120, stampsPerVoucher: 14, maxStamps: 4,
  taxBasePct: 16, taxBonusPct: 14, taxWin: 20,
  pearlSpend: 400, pearlCoins: 48,
  beetleSpend: 240, beetlePerCreature: 5, beetleMin: 8, beetleMax: 28,
  sapphireEmpty: 0.16, sapphireMaxEmpty: 5, sapphireSoloCharges: 6,
  catalogBreak: 30, catalogFirst: 0.4, catalogLater: 0.15,
  pondSeed: 2, dustPerVoucher: 100,
  fullArtCost: 420, stereoArtCost: 1480,
  rareWidgetCoins: 350, fullArtWidgetCoins: 700, stereoWidgetCoins: 2000,
});
