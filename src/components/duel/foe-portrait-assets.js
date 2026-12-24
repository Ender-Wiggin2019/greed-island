// The six rivals below use the same eight-frame atlases in the rhythm and
// arena toys. Importing the modules keeps the main battle on the same asset
// pipeline instead of asking it to guess a public URL at runtime.
import { sharedPortraits } from "../../../experiments/nen-arena/portrait-sheets.js";

export const FOE_PORTRAIT_SHEETS = Object.freeze({
  "npc-bisky": sharedPortraits.bisky,
  "npc-hisoka": sharedPortraits.hisoka,
  "npc-genthru": sharedPortraits.genthru,
  "npc-bara": sharedPortraits.bara,
  "npc-sub": sharedPortraits.sub,
  "npc-tsezguerra": sharedPortraits.tsezguerra,
});

export function foePortraitSheet(key) {
  return FOE_PORTRAIT_SHEETS[key] || null;
}
