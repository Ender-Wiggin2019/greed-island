import { getDesignatedTrialByCardId } from "../domain/designated-trials.ts";
import { ISLAND_MAP_ACHIEVEMENTS } from "../domain/island-map.ts";
import { RESERVED_EVENT_CARD_IDS } from "../pack-ladder.js";
import { REGISTERED_STEREO_CARD_IDS, isRegisteredStereoCard } from "./stereo-collection.js";

const mapPrizes = new Map(ISLAND_MAP_ACHIEVEMENTS.filter((entry) => entry.rewardStereo)
  .map(({ rewardCardId, siteId }) => [rewardCardId, siteId]));

// Keep the normal Full Art of 025 in packs. Only its stereo finish is a map prize.
export function artSource(cardId, variant) {
  const id = String(cardId);
  const stereo = variant === "stereo";
  if (stereo && !isRegisteredStereoCard(id)) return null;
  if (id === "017") {
    return { kind: "voucher", hint: stereo ? "已有全幅后用 3 张 102 兑换券升级" : "已有原卡后用 3 张 102 兑换券升级" };
  }
  const site = mapPrizes.get(id);
  if (site && (stereo || RESERVED_EVENT_CARD_IDS.has(id))) {
    const hint = {
      antokiba_rps: stereo ? "猜拳大赛 · 宗师赛" : "猜拳大赛 · 进阶赛",
      soufrabi_dodgeball: stereo ? "躲避球 · 宗师赛" : "躲避球 · 进阶赛",
      dorias_casino: "多利亚斯 · 连续掷出三次大吉",
      limeiro_quiz: "集齐 99 张指定卡 · 利梅罗城堡满分问答",
    }[site];
    return { kind: "map", hint };
  }
  if (getDesignatedTrialByCardId(id)) {
    return { kind: "trial", hint: stereo ? "旅途发现秘境 · 宗师试炼" : "旅途发现秘境 · 进阶试炼" };
  }
  return { kind: "pack", hint: stereo ? "立体全幅包" : "全幅包" };
}

export const STEREO_SOURCES = new Map(REGISTERED_STEREO_CARD_IDS.map((id) => [id, artSource(id, "stereo")]));

export function stereoSourceProgress(unlocked) {
  const counts = {};
  for (const [id, { kind }] of STEREO_SOURCES) {
    const group = counts[kind] ??= { current: 0, total: 0 };
    group.total++;
    if (unlocked.has(id)) group.current++;
  }
  return counts;
}
