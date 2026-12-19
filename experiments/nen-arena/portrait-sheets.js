// These six rivals appear in both combat rulesets. Keep the portable rhythm
// build independent of the arena's action sheets, maps and card catalogue.
import bisky from "./art/bisky.webp";
import hisoka from "./art/hisoka.webp";
import genthru from "./art/genthru.webp";
import bara from "./art/bara.webp";
import sub from "./art/sub.webp";
import tsezguerra from "./art/tsezguerra.webp";

export const sharedPortraits = { bisky, hisoka, genthru, bara, sub, tsezguerra };

// Both story encounters and combat use two rows of square portraits.
export function portraitStyle(sheet, slot, cols = 4) {
  return {
    backgroundImage: "url(" + sheet + ")",
    backgroundSize: cols * 100 + "% 200%",
    backgroundPosition: ((slot % cols) * 100) / (cols - 1) + "% " + (slot >= cols ? 100 : 0) + "%",
  };
}
