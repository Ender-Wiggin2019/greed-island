// A voluntary exhibition after the ladder. Reuse arena reads and reserve
// judgement without starting an inventory-bearing match or awarding loot.
const moves = {
  ten:  { label: "直拳 · 1 攻", skill: "ten", power: 1 },
  zetsu: { label: "气息被锁定", skill: "zetsu" },
  ren: { label: "念气不足", skill: "ren" },
  hatsu: { label: "露出破绽", skill: "hatsu" },
  ken: { label: "重拳 · 2 攻", skill: "ken", power: 2 },
  en: { label: "身影消失", skill: "en", invisible: true },
  gyo: { label: "隐蔽的念线", skill: "gyo" },
};
function shadow(face, bpm, read, combo, need, limit, skills) {
  return { face, bpm, read, combo, need, limit, moves: skills.split(" ").map((id) => moves[id]) };
}

export const SHADOW_STAGES = [
  shadow("leorio", 120, 1650, 800, 4, 3, "ten ken ren hatsu zetsu"),
  shadow("gon", 128, 1450, 700, 5, 3, "ken hatsu ten ren gyo"),
  shadow("killua", 136, 1250, 640, 6, 3, "en zetsu hatsu gyo ren"),
  shadow("kurapika", 142, 1120, 590, 7, 2, "gyo zetsu en ken ten hatsu"),
  shadow("bisky", 150, 960, 520, 8, 2, "ken en gyo zetsu ten ren hatsu"),
];
