import React from "react";
import GoldDustGame from "./games/GoldDustGame";
import ZetsuStalkGame from "./games/ZetsuStalkGame";
import MothCatchGame from "./games/MothCatchGame";
import PrismAlignGame from "./games/PrismAlignGame";
import PondReelGame from "./games/PondReelGame";
import MimicSpotGame from "./games/MimicSpotGame";
import NurseryRushGame from "./games/NurseryRushGame";
import PostcardMemoryGame from "./games/PostcardMemoryGame";
import CavePathGame from "./games/CavePathGame";
import GemLoupeGame from "./games/GemLoupeGame";
import ManorParryGame from "./games/ManorParryGame";
import GenieAuditGame from "./games/GenieAuditGame";

/**
 * Dispatcher for the 12 Secret Landmark 3-Difficulty Parallax-Art Mini-Games:
 *   1. gold_dust       (046) — Gold-Dust Collection & Sweep
 *   2. zetsu_stalk     (053) — Twilight Zetsu Stealth Stalk (Timed + Fake-outs)
 *   3. moth_catch      (054) — Moonlight Figure-8 Moth Intercept
 *   4. prism_align     (079) — Real-Time Rainbow Prism Optics
 *   5. pond_reel       (008) — Timed Horizontal Elastic Pond Fishing
 *   6. mimic_spot      (035) — Visual Size-Ratio Deduction + Bamboo Bush Shuffle
 *   7. nursery_rush    (099) — 3-Station Nursery Dispatch (Double Waves)
 *   8. postcard_memory (031) — Wax-Seal Postcard Sequence & Reply Timer
 *   9. cave_path       (005) — 5x5 / 6x6 Torchlight Labyrinth Path Memory
 *  10. gem_loupe       (077) — Interactive Nen X-Ray Loupe & Impurity Carving
 *  11. manor_parry     (092) — 3-Window Gothic Manor Reflex Parry
 *  12. genie_audit     (015) — Rapid Wish-Scroll Audit & Fickle Genie Mood Flips
 */
export default function DesignatedTrialGameRunner({
  gameKind,
  difficulty = 1,
  perkActive = false,
  onWin,
  onFail,
}) {
  const level = difficulty >= 3 ? 3 : difficulty === 2 ? 2 : 1;
  switch (gameKind) {
    case "gold_dust": return <GoldDustGame difficulty={level} perkActive={perkActive} onWin={onWin} onFail={onFail} />;
    case "zetsu_stalk": return <ZetsuStalkGame difficulty={level} perkActive={perkActive} onWin={onWin} onFail={onFail} />;
    case "moth_catch": return <MothCatchGame difficulty={level} perkActive={perkActive} onWin={onWin} onFail={onFail} />;
    case "prism_align": return <PrismAlignGame difficulty={level} perkActive={perkActive} onWin={onWin} onFail={onFail} />;
    case "pond_reel": return <PondReelGame difficulty={level} perkActive={perkActive} onWin={onWin} onFail={onFail} />;
    case "mimic_spot": return <MimicSpotGame difficulty={level} perkActive={perkActive} onWin={onWin} onFail={onFail} />;
    case "nursery_rush": return <NurseryRushGame difficulty={level} perkActive={perkActive} onWin={onWin} onFail={onFail} />;
    case "postcard_memory": return <PostcardMemoryGame difficulty={level} perkActive={perkActive} onWin={onWin} onFail={onFail} />;
    case "cave_path": return <CavePathGame difficulty={level} perkActive={perkActive} onWin={onWin} onFail={onFail} />;
    case "gem_loupe": return <GemLoupeGame difficulty={level} perkActive={perkActive} onWin={onWin} onFail={onFail} />;
    case "manor_parry": return <ManorParryGame difficulty={level} perkActive={perkActive} onWin={onWin} onFail={onFail} />;
    case "genie_audit": return <GenieAuditGame difficulty={level} perkActive={perkActive} onWin={onWin} onFail={onFail} />;
    default: return <GoldDustGame difficulty={level} perkActive={perkActive} onWin={onWin} onFail={onFail} />;
  }
}
