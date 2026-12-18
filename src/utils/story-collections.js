import { islandCollections } from "./island-collections.js";
import { RESERVED_EVENT_CARD_IDS } from "../pack-ladder.js";

// Greed Island finale, chapter 185: https://shonenjumpplus.com/episode/13932016480028736724
// Card identities and spell effects: https://www.ntv.co.jp/hunterhunter/dictionary/gi.html
const protagonistCollections = [
  {
    id: "protagonist-mainline",
    name: "主角主线",
    description: "从磊札的球场到最后的三格卡夹，六张卡记下了小杰一行人的通关旅程。",
    members: {
      "022": "离岛时只能带走三张卡。小杰他们还真想过，把更多宝物塞进脱拉A梦的腹袋里。",
      "081": "比司吉上岛就惦记着这颗宝石。通关时轮到她挑奖励，她早就知道自己要哪一张。",
      "002": "为了这一小片海岸，小杰、奇犽和西索站在一起，接住了磊札的球。",
      "084": "小杰用这条首饰解开村民身上的诅咒。恢复健康的村民，送了他们一颗奇运亚历山大变色石。",
      "017": "打赢炸弹客后，小杰也把大天使的气息用在了刚刚交手的对手身上。",
      "1039": "只要说出一个名字，两个人就能一同启程。找父亲的最后一步，小杰想和奇犽一起走。",
    },
  },
  {
    id: "finale-cards",
    name: "结局带出",
    description: "离开贪婪之岛时，奖励卡夹里只有三个位置。",
    members: {
      "1039": "离岛时，「同行」被拟态成 002「一坪的海岸线」。到了岛外，圣骑士的首饰才让它恢复原貌。",
      "081": "卡夹里的这颗行星有了归宿。比司吉带走了她梦寐以求的蓝色宝石。",
      "084": "走出游戏，小杰戴上圣骑士的首饰，伸手一碰。「一坪的海岸线」露出了真正的名字。",
    },
  },
  {
    id: "biscuit-wish",
    name: "比司吉心愿",
    description: "三人通关时，比司吉给自己挑了一份礼物。",
    members: {
      "081": "那么多宝物，比司吉偏偏为这一抹蓝色上了岛。现在，它也在你的集卡书里了。",
    },
  },
  {
    id: "killua-final-plan",
    name: "奇犽的如意算盘",
    description: "能把哪两张卡搭在一起，在现实里也交上好运？奇犽早就盘算过了。",
    members: {
      "015": "一千个愿望，魔神只挑三个。奇犽想到的搭档是一枚能左右运气的骰子。",
      "025": "十九面大吉，一面大凶。如果先掷出大吉，再请任性魔神挑愿望呢？",
    },
  },
  // Chapter 151: https://shonenjumpplus.com/episode/13932016480028734608
  {
    id: "killua-casino",
    name: "奇犽的赌局",
    description: "在多利亚斯的赌场，奇犽把好运押在了老虎机上。",
    members: {
      "025": "奇犽掷出大吉，老虎机送上头奖。直到身旁有人掷出大凶，他才想起这枚骰子的另一面。",
      "079": "一把好运气，换来七种颜色。奇犽在赌场赢到的头奖就是这颗彩虹钻石。",
    },
  },
  // 2011 anime episode guide:
  // https://www.ntv.co.jp/hunterhunter/story/066.html
  // https://www.ntv.co.jp/hunterhunter/story/071.html
  // https://www.ntv.co.jp/hunterhunter/story/074.html
  // https://www.ntv.co.jp/hunterhunter/story/075.html
  // https://www.ntv.co.jp/hunterhunter/story/076.html
  {
    id: "anime-named-moments",
    name: "动画名场面",
    description: "沿着卡片，回到 2011 版动画里它们登场的那一集。",
    members: {
      "053": "第 66 集 · 奇犽考完猎人执照归队，三人一起寻找国王白大甲虫。",
      "025": "第 66 集 · 奇犽在赌场尝到了大吉的甜头，也亲眼看到了大凶的代价。",
      "002": "第 71 集 · 拿下躲避球的最后一分，大家终于赢得了「一坪的海岸线」。",
      "017": "第 74 集 · 战斗结束，天使俯身吹出一口气。重伤的小杰得以痊愈。",
      "000": "第 75 集 · 一路填满指定口袋，小杰终于把编号 000 放进卡册，完成了金留下的游戏。",
      "110": "第 75 集 · 小杰在最后的问答大会胜出，收到一封通往城堡的邀请。",
      "081": "第 75 集 · 比司吉拿到蓝色行星，她上岛时的心愿终于成真。",
      "084": "第 75 集 · 小杰用圣骑士的首饰解开伪装，卡夹里的海岸线变回了同行。",
      "1039": "第 75 集 · 小杰与奇犽发动「同行」，向名单上的 Nigg 出发。第 76 集揭晓了等在那里的猎人。",
    },
  },
];

// Collections may intentionally overlap by card ID: progress belongs to each
// emotional set independently. Group/member uniqueness is asserted in tests.
export const storyCollections = [...protagonistCollections, ...islandCollections];

export const STORY_COLLECTION_BY_ID = new Map(
  storyCollections.map((collection) => [collection.id, collection]),
);
export const STORY_COLLECTION_IDS = new Set(STORY_COLLECTION_BY_ID.keys());

export function normalizeSeriesRewardsClaimed(raw) {
  const out = [];
  const seen = new Set();
  for (const item of Array.isArray(raw) ? raw : []) {
    const id = String(item ?? "");
    if (!id || seen.has(id) || !STORY_COLLECTION_IDS.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

/**
 * Resolves first-time series completion full-art rewards triggered by a draw.
 * Compatibility rule: existing completed sets are NOT granted retroactively on
 * load. Instead, whenever a draw pulls any member of a series that is now
 * complete and whose ID is not yet in `claimedSeriesIds`, one full-art (`alt`)
 * card belonging to that series is awarded (preferring a series member whose
 * full-art is not yet unlocked) and the series ID is recorded as claimed.
 */
export function resolveSeriesCompletionRewards({
  drawnCardIds = [],
  collectedCardIds = new Set(),
  unlockedAltCardIds = new Set(),
  claimedSeriesIds = [],
  catalogById = null,
  random = Math.random,
} = {}) {
  const drawn = new Set(Array.from(drawnCardIds ?? [], String).filter(Boolean));
  const claimed = normalizeSeriesRewardsClaimed(claimedSeriesIds);
  if (drawn.size === 0) {
    return { rewards: [], nextClaimed: claimed };
  }

  const collected = collectedCardIds instanceof Set
    ? collectedCardIds
    : new Set(Array.from(collectedCardIds ?? [], String));
  const alts = new Set(
    unlockedAltCardIds instanceof Set
      ? unlockedAltCardIds
      : Array.from(unlockedAltCardIds ?? [], String),
  );
  const claimedSet = new Set(claimed);
  const hasCatalog = catalogById instanceof Map && catalogById.size > 0;
  const rewards = [];

  for (const collection of storyCollections) {
    if (claimedSet.has(collection.id)) continue;
    const memberIds = Object.keys(collection.members);
    if (memberIds.length === 0) continue;
    if (!memberIds.some((id) => drawn.has(id))) continue;
    if (!memberIds.every((id) => collected.has(id))) continue;

    const candidates = hasCatalog
      ? memberIds.filter((id) => {
          const card = catalogById.get(id);
          return Boolean(card) && card.type !== "gm";
        })
      : memberIds;
    if (candidates.length === 0) continue;

    const nonReserved = candidates.filter((id) => !RESERVED_EVENT_CARD_IDS.has(id));
    const eligible = nonReserved.length > 0 ? nonReserved : candidates;
    const unownedAlts = eligible.filter((id) => !alts.has(id));
    const pool = unownedAlts.length > 0 ? unownedAlts : eligible;
    const roll = typeof random === "function" ? Number(random()) : Math.random();
    const safeRoll = Number.isFinite(roll) && roll >= 0 && roll < 1 ? roll : Math.random();
    const pickedId = pool[Math.floor(safeRoll * pool.length)];
    const isNewAlt = !alts.has(pickedId);

    alts.add(pickedId);
    claimedSet.add(collection.id);
    claimed.push(collection.id);

    rewards.push({
      seriesId: collection.id,
      seriesName: collection.name,
      seriesDescription: collection.description,
      total: memberIds.length,
      memberIds,
      cardId: pickedId,
      variant: "alt",
      isNewAlt,
    });
  }

  return { rewards, nextClaimed: claimed };
}

export function getStoryProgress(ownedIds) {
  const owned = ownedIds instanceof Set ? ownedIds : new Set(ownedIds ?? []);

  return storyCollections.map((collection) => {
    const memberIds = Object.keys(collection.members);
    const count = memberIds.reduce((sum, id) => sum + (owned.has(id) ? 1 : 0), 0);
    return {
      ...collection,
      members: { ...collection.members },
      owned: count,
      total: memberIds.length,
    };
  });
}
