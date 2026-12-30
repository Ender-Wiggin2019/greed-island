/*
 * Book! card and system adjustment ledger.
 *
 * The ledger is intentionally data-first: a release can be added without
 * changing the page or owner notice. `before` and `after` are short display
 * lines; `values` keeps the approved numbers available to rules, tests and
 * future migrations.
 */

/** @typedef {"card" | "system"} CardAdjustmentKind */

/**
 * @typedef {Object} CardAdjustmentRelease
 * @property {string} id
 * @property {string} date ISO date used for ordering/display
 * @property {string} title
 * @property {CardAdjustmentKind} kind
 * @property {string[]} cardIds
 * @property {string} before
 * @property {string} after
 * @property {Object} [values]
 * @property {boolean} [popupEligible]
 * @property {boolean} [historicalOnly]
 * @property {boolean} [isHistorical]
 * @property {boolean} [current]
 * @property {string} [note]
 * @property {string[]} [tags]
 */

export function normalizeCardId(id) {
  const text = String(id);
  return /^\d{1,2}$/.test(text) ? text.padStart(3, "0") : text;
}

const freezeRelease = (release) => {
  const cardIds = Object.freeze([...release.cardIds].map(normalizeCardId));
  const changes = release.changes || (
    release.kind === "card"
      ? cardIds.map((cardId) => ({
          cardId,
          before: release.before,
          after: release.after,
          values: release.values,
        }))
      : [{ before: release.before, after: release.after, values: release.values }]
  );
  return Object.freeze({
    ...release,
    cardIds,
    changes: Object.freeze(changes.map((change) => {
      const next = { ...change };
      if (next.cardId != null) next.cardId = normalizeCardId(next.cardId);
      if (next.tags) next.tags = Object.freeze([...next.tags]);
      if (next.values) next.values = deepFreeze({ ...next.values });
      return Object.freeze(next);
    })),
    tags: release.tags ? Object.freeze([...release.tags]) : undefined,
    values: release.values ? deepFreeze({ ...release.values }) : undefined,
  });
};

function deepFreeze(value) {
  if (!value || typeof value !== "object" || Object.isFrozen(value)) return value;
  Object.freeze(value);
  for (const child of Object.values(value)) deepFreeze(child);
  return value;
}

/*
 * Newest first. Keep the rows small and concrete: this ledger is also the
 * source for the owner-facing update notice, so system rows are deliberately
 * marked non-popup and never surface in that notice.
 */
export const CARD_ADJUSTMENT_RELEASES = Object.freeze([
  freezeRelease({
    id: "2026-12-29-system-book", date: "2026-12-29", title: "出战页直接看收益",
    kind: "system", cardIds: [], popupEligible: false,
    before: "卡位只显示自身倍率，换阵可能改写之前攒下的金币",
    after: "每张产金卡都按完整基础产量结算。拖动时能看到试排收益，点卡查看每次能领多少、要等多久。",
    note: "全队产金和提速分开相加，每张出战卡都能享受。已攒的金币、酒和鱼保留原价，收获时仍能翻倍。",
    tags: ["出战页", "产金"],
  }),
  freezeRelease({
    id: "2026-12-29-system-discovery", date: "2026-12-29", title: "重复包帮你补图鉴",
    kind: "system", cardIds: [], popupEligible: false,
    before: "连续开到重复卡也不会改善下次抽取",
    after: "付费开常规包没出新卡，下次付费开同款包时，第一抽中同稀有度的未收录卡各多一份权重。",
    note: "连续重复可累积，开到新卡后重置。用券不累积，也不消耗。原有保底照常。",
    tags: ["开包", "收录"],
  }),
  freezeRelease({
    id: "2026-12-29-system-fortune", date: "2026-12-29", title: "奇运包多了四种收集帮手",
    kind: "system", cardIds: [], popupEligible: false,
    before: "奇运包有 25 种可抽卡，收集到后期经常开到重复卡。",
    after: "新增大演员的蛋、掌上恐龙、魔女的媚药和银犬。每包仍有两张卡，各稀有度的基础概率保持到小数点后两位。",
    note: "想多抽可孵化大演员的蛋，想找新卡可带掌上恐龙，想要特定卡可用媚药，重复卡还能让银犬炼银。",
    tags: ["开包", "收录"],
  }),
  freezeRelease({
    id: "2026-12-29-card-support", date: "2026-12-29", title: "增益与拟态",
    kind: "card", cardIds: ["001", "016", "035", "048", "049", "074", "078", "081"], popupEligible: false,
    before: "重复的同类增幅连续相乘，放入更多卡牌时经验和产金可同时大幅上涨",
    after: "密林和行星的同类增幅相加。变色龙猫发挥 50%～74% 的数值增幅，页数和特殊能力照常。",
    note: "1 级时，贤者的海蓝宝石左侧每有 1 张出战卡，右邻主效果 +1%。妖精王每张出战卡加 2% 经验，孤独的蓝宝石每空 1 页增产 3%。",
    tags: ["成长", "拟态"],
  }),
  freezeRelease({
    id: "2026-12-29-card-claims", date: "2026-12-29", title: "收获与显影",
    kind: "card", cardIds: ["006", "008", "056", "089", "099"], popupEligible: false,
    before: "同一笔高收益能重复显影，熊猫代领会遗漏部分额外奖励",
    after: "照相馆出战时只保留最高一笔，显影领取 50%～74% 后清空，冷却 12 分钟。",
    note: "熊猫可代收鱼和满阶酒，保留额外奖励。合计和退税不能拍成新照片，单领退税不发小费。",
    tags: ["代领", "显影"],
  }),
  freezeRelease({
    id: "2026-12-29-card-chance", date: "2026-12-29", title: "幸运与保底",
    kind: "card", cardIds: ["004", "043", "044", "054", "058", "077", "7018"], popupEligible: false,
    before: "概率直接乘算，普通增益叠加就可能变成必出",
    after: "提高的是至少命中一次的机会。多开、双倍和异画仍可触发，明确写着必得的效果继续必得。",
    note: "在商店查看当前适用的异画概率。每张卡的双倍机会合并计算，同笔产出只翻倍一次。",
    tags: ["异画", "双倍"],
  }),
  freezeRelease({
    id: "2026-12-29-card-choices", date: "2026-12-29", title: "先看能否生效，再花资源",
    kind: "card", cardIds: ["003", "017", "031", "032", "033", "051", "063", "065", "092", "098", "102", "1024", "1027"], popupEligible: false,
    before: "部分道具和咒语可能扣除库存或进入冷却，却没有实际收益",
    after: "满级卡不能再喂糖，未装副词条的卡不能吃饼干。没有可推进的计时目标时，回春药和套票留在手里。",
    note: "开包和黄莺糖的零碎经验会积累。温养、喂糖和重复卡一起推进奇蛋的 12 格孵化进度。",
    tags: ["消耗品", "成长"],
  }),
  freezeRelease({
    id: "2026-12-29-card-battle", date: "2026-12-29", title: "对决奖励跟着实际动作走",
    kind: "card", cardIds: ["019", "028", "034", "055", "070", "082", "083", "084", "085", "086", "088", "089", "091", "598", "unnumbered-white-spear-of-glory"], popupEligible: false,
    before: "部分对决能力的额外金币或奇运只写在卡面上",
    after: "按各卡等级和实际动作结算。首次偷牌、破壁、反击和胜利各有自己的触发时机。",
    note: "复仇商店每次投入 10 金币，怨气达到 3 点就能影响下一场对决。",
    tags: ["对决", "奖励"],
  }),
  freezeRelease({
    id: "2026-12-29-system-milestones", date: "2026-12-29", title: "十连包看真实产出",
    kind: "system", cardIds: [], popupEligible: false,
    before: "任意卡位达到 10、30、80 倍都有机会解锁对应十连包",
    after: "出战的收获卡自身达到 10、16、24 倍，或单笔收获达到 500、2000、8000 金币，都能解锁相应十连包。",
    note: "已经解锁的卡包和领取过的奖励保留。多项代领的合计金额不计入单笔纪录。",
    tags: ["收获", "十连"],
  }),
  freezeRelease({
    id: "2026-12-25-card-263", date: "2026-12-25", title: "263 健康的村民",
    kind: "card", cardIds: ["263"], popupEligible: false,
    before: "每次旅途补给 6 金币", after: "每次旅途补给 8 金币",
    values: { before: { journeySupply: 6, healing: 25 }, after: { journeySupply: 8, healing: 25 } },
    note: "首次治愈仍获 25 金币。病村奇遇中也能用一粒魔女的回春药救治村民。",
    tags: ["旅途", "治愈"],
  }),
  freezeRelease({
    id: "2026-12-16-system-direct-payout",
    date: "2026-12-16",
    title: "取消高额平滑，产金所见即所得",
    kind: "system",
    cardIds: [],
    before: "定时产金超过阈值或连续收获时触发对数平滑折算",
    after: "取消连续收获与高额平滑折算，产金按卡面倍率全额实领；保留左到右乘算，克制高级成长与倍率上限",
    note: "所有产金卡 1 级下限保持不变，升满级与叠乘增幅更平稳，界面不再显示平滑折算提示。",
    popupEligible: false,
    tags: ["系统", "金币", "乘算"],
  }),
  freezeRelease({
    id: "2026-12-15-system-card-growth",
    date: "2026-12-15",
    title: "卡牌经验与风险骰子",
    kind: "system",
    cardIds: [],
    before: "掷骰、开库和对决等操作会给部分卡牌额外经验",
    after: "卡牌通过重复卡、全幅异画和明确标注的成长奖励获得经验",
    note: "保留已有经验和等级。重新装备风险骰子会保留剩余次数和冷却进度。",
    popupEligible: false,
    tags: ["系统", "成长"],
  }),
  freezeRelease({
    id: "2026-12-14-system-journey-catch-up",
    date: "2026-12-14",
    title: "立体全幅与后期旅途",
    kind: "system",
    cardIds: [],
    before: "立体全幅包 1,680 金币，基础旅途进度 100 点",
    after: "立体全幅包 1,480 金币，每包至少推进一整格旅途",
    values: {
      before: { stereoArtCost: 1680 },
      after: { stereoArtCost: 1480, journeyCatchUpAfter: 25, journeyCatchUpMinutes: 15, chapter7Journeys: 6 },
    },
    note: "完成 25 次旅途后，若 15 分钟未出发，下一次付费拆包、能推进旅途的秘宝互动或掷骰可补满一格。离线不累计次数。第六章后，购包进度满 30 点或再经历 6 次旅途均可进入第七章。",
    popupEligible: false,
    tags: ["系统", "旅途", "卡包"],
  }),
  freezeRelease({
    id: "2026-12-14-card-263",
    date: "2026-12-14",
    title: "263 健康的村民",
    kind: "card",
    cardIds: ["263"],
    before: "每次旅途补给 18 金币",
    after: "每次旅途补给 6 金币",
    values: {
      before: { journeySupply: 18, healing: 25 },
      after: { journeySupply: 6, healing: 25 },
    },
    note: "首次治愈仍获 25 金币谢礼。",
    tags: ["旅途", "治愈"],
  }),
  freezeRelease({
    id: "2026-12-14-card-076",
    date: "2026-12-14",
    title: "076 流浪的红宝石",
    kind: "card",
    cardIds: ["076"],
    before: "换位赏金 45 金币，原位赏金 25 金币",
    after: "换位赏金 30 金币，原位赏金 18 金币",
    values: {
      before: { claim: 45, journeyGain: 25 },
      after: { claim: 30, journeyGain: 18, claimAddsJourneyGain: false },
    },
    note: "领取赏金不再推进旅途。指定包解锁后，换位跑旅途可用每 40 金币实付记录换 1–4 枚印记，集齐 14 枚获指定包券。",
    tags: ["旅途", "领取"],
  }),
  freezeRelease({
    id: "2026-12-14-card-066",
    date: "2026-12-14",
    title: "066 魔女的瘦身药",
    kind: "card",
    cardIds: ["066"],
    before: "每瓶可用 5 次，每次让目标卡 24 小时内不占页",
    after: "使用 1 瓶，让一张卡永久少占 1 页。每档限 3 张不同卡",
    values: {
      before: { bottles: 1, usesPerBottle: 5, durationHours: 24, pagesOccupied: 0 },
      after: { bottles: 1, pagesPerBottle: 1, permanent: true, uniqueTarget: true, maxPagesPerSave: 3 },
    },
    note: "旧的限时效果照原规则生效，到期前占用使用名额。",
    tags: ["Book!", "容量"],
  }),
  freezeRelease({
    id: "2026-12-14-card-074",
    date: "2026-12-14",
    title: "074 贤者的海蓝宝石",
    kind: "card",
    cardIds: ["074"],
    before: "计算左侧所有出战卡",
    after: "最多计入左侧 8 张生效卡",
    values: {
      before: { friendCountMax: null },
      after: { friendCountMax: 8 },
    },
    tags: ["计数"],
  }),
  freezeRelease({
    id: "2026-12-14-card-077",
    date: "2026-12-14",
    title: "077 召唤美的绿宝石",
    kind: "card",
    cardIds: ["077"],
    before: "免费或付费卡包均可获得稀有包券",
    after: "付费包开出全幅时，每包赠 1 张稀有包券",
    values: {
      before: { paidPackOnly: false, rarePackVoucherMaxWithAlt: null },
      after: { paidPackOnly: true, rarePackVoucherMaxWithAlt: 1 },
    },
    tags: ["付费卡包", "全幅异画"],
  }),
  freezeRelease({
    id: "2026-12-14-card-056",
    date: "2026-12-14",
    title: "056 回忆照相馆",
    kind: "card",
    cardIds: ["056"],
    before: "按历史高额收益复刻，单次不封顶",
    after: "结算增幅和双倍后，单次最多 90 金币",
    values: {
      before: { finalPayoutMax: null },
      after: { finalPayoutMax: 90 },
    },
    tags: ["发放"],
  }),
  freezeRelease({
    id: "2026-12-14-card-081",
    date: "2026-12-14",
    title: "081 蓝色行星",
    kind: "card",
    cardIds: ["081"],
    before: "图鉴产金加成无上限",
    after: "图鉴产金加成合计最多 +100%，含拟态",
    values: {
      before: { globalCoinAuraMaxPercent: null, gemPreserved: true },
      after: { globalCoinAuraMaxPercent: 100, gemPreserved: true },
    },
    note: "右侧宝石仍获得效果增幅。",
    tags: ["金币", "宝石"],
  }),
  freezeRelease({
    id: "2026-12-14-card-008", date: "2026-12-14", title: "008 不可思议之池",
    kind: "card", cardIds: ["008"],
    before: "每次捕捞全部池鱼",
    after: "捕捞时留下 2 尾鱼苗，余下的鱼兑换金币并推进旅途",
  }),
  freezeRelease({
    id: "2026-12-14-card-052", date: "2026-12-14", title: "052 珍珠蝗虫",
    kind: "card", cardIds: ["052"],
    before: "出战每拆 24 包触发一次",
    after: "每实付 400 金币触发 48 金币珍珠奖励，余数保留",
  }),
  freezeRelease({
    id: "2026-12-14-card-053", date: "2026-12-14", title: "053 国王白大甲虫",
    kind: "card", cardIds: ["053"],
    before: "出战每拆 12 包触发一次",
    after: "每实付 240 金币，按出战生物数触发 8–28 金币奖励",
  }),
  freezeRelease({
    id: "2026-12-14-card-078", date: "2026-12-14", title: "078 孤独的蓝宝石",
    kind: "card", cardIds: ["078"],
    before: "每空一页增产 40%，独自出战产速 3 倍",
    after: "每空一页增产 16%，最多计 5 页。独自出战可存 6 份，恢复正常产速",
  }),
  freezeRelease({
    id: "2026-12-14-card-089", date: "2026-12-14", title: "089 税务长的护手",
    kind: "card", cardIds: ["089"],
    before: "买包按 25% 退税，每次至少 2 金币",
    after: "按实付金额从 16% 起退税，随倍率提升至接近 30%，胜战另奖 20 金币",
  }),
  freezeRelease({
    id: "2026-12-14-card-093", date: "2026-12-14", title: "093 人生图鉴",
    kind: "card", cardIds: ["093"],
    before: "每种卡按 0.75 计入稿酬",
    after: "前 30 种每种计 0.4，往后每种计 0.15",
  }),
  freezeRelease({
    id: "2026-12-14-system-returns", date: "2026-12-14", title: "买包与旅途返奖",
    kind: "system", cardIds: [], popupEligible: false,
    before: "开包奖励、退税和旅途金币各自结算",
    after: "每次实付增加 72% 返奖额度，旧额度最多带入 80 金币。前 10 次旅途和主线奖励保留。",
    note: "免费包不增加额度。额度只限制返奖，不扣钱包余额。",
  }),
  freezeRelease({
    id: "2026-12-14-system-work", date: "2026-12-14", title: "连续收获与卡牌配合",
    kind: "system", cardIds: [], popupEligible: false,
    before: "频繁收获与增幅可以持续叠加",
    after: "短时间集中收获时收益递减。有效增幅链每多一跳，足额收获区间增加 30 金币，最多 3 跳。",
    note: "随时间自然恢复，调整顺序可提高收益。",
  }),
  freezeRelease({
    id: "2026-12-14-system-deck",
    date: "2026-12-14",
    title: "Book! 牌组上限",
    kind: "system",
    cardIds: [],
    before: "最多 12 张出战卡",
    after: "48 张 / 最多 14 页",
    values: {
      before: { deckMax: 12, pageMax: 14 },
      after: { deckMax: 48, pageMax: 14 },
    },
    popupEligible: false,
    tags: ["系统", "牌组"],
  }),
  freezeRelease({
    id: "2026-12-14-system-gauge",
    date: "2026-12-14",
    title: "旅途事件刻度",
    kind: "system",
    cardIds: [],
    before: "基础门槛固定为 100 点",
    after: "完成 10 / 25 / 45 次旅途后，门槛升为 130 / 170 / 220 点",
    values: {
      before: { thresholds: [100] },
      after: { thresholds: [100, 130, 170, 220] },
    },
    popupEligible: false,
    tags: ["系统", "旅途"],
  }),
  freezeRelease({
    id: "2026-12-14-system-harvest",
    date: "2026-12-14",
    title: "秘宝收获",
    kind: "system",
    cardIds: [],
    before: "收益无本金上限，上次收益可以滚入本次底金",
    after: "总收益最多为本次金库本金的 4 倍",
    values: {
      before: { principalMultiplier: null, historyRollover: true },
      after: { principalMultiplier: 4, historyRollover: false },
    },
    popupEligible: false,
    tags: ["系统", "收获"],
  }),
  freezeRelease({
    id: "2026-12-14-system-refund",
    date: "2026-12-14",
    title: "重复卡退款",
    kind: "system",
    cardIds: [],
    before: "满级卡的溢出退款逐张计算",
    after: "每个付费包的溢出退款合计最多为实付金额的 45%",
    values: {
      before: { paidDuplicateRefundPercent: null },
      after: { paidDuplicateRefundPercent: 45 },
    },
    popupEligible: false,
    tags: ["系统", "退款"],
  }),
  freezeRelease({
    id: "2026-12-14-system-packs",
    date: "2026-12-14",
    title: "卡包解锁刻度",
    kind: "system",
    cardIds: [],
    before: "稀有包 480 金币，全幅包 1200 金币",
    after: "稀有包 350 金币，全幅包 700 金币",
    values: {
      before: { thresholds: [480, 1200] },
      after: { thresholds: [350, 700] },
    },
    popupEligible: false,
    tags: ["系统", "卡包"],
  }),
  freezeRelease({
    id: "2026-12-14-system-full-art",
    date: "2026-12-14",
    title: "全幅异画发现规则",
    kind: "system",
    cardIds: [],
    before: "全幅包标价 480 金币，可能开出已经收录的全幅",
    after: "全幅包降到 420 金币，只开未收录的全幅。已有普通版仍可抽，收齐保留金币与包券",
    values: {
      before: {
        guaranteesUndiscoveredAlt: false,
        normalOwnedCanDraw: true,
        completionKeepsCoinsAndTickets: false,
      },
      after: {
        guaranteesUndiscoveredAlt: true,
        normalOwnedCanDraw: true,
        completionKeepsCoinsAndTickets: true,
      },
    },
    popupEligible: false,
    tags: ["系统", "全幅异画"],
  }),
  freezeRelease({
    id: "2026-12-14-system-growth",
    date: "2026-12-14",
    title: "卡牌成长经验",
    kind: "system",
    cardIds: [],
    before: "开出全幅经验 +6，Lv.4 / Lv.5 累计需要 7 / 15",
    after: "开出全幅经验 +3，Lv.4 / Lv.5 累计需要 8 / 18",
    values: {
      before: { fullArtXp: 6, normalDuplicateRule: "unchanged", level4: 7, level5: 15 },
      after: {
        fullArtXp: 3,
        normalDuplicateRule: "unchanged",
        level4: 8,
        level5: 18,
        existingLevelsPreserved: true,
      },
    },
    popupEligible: false,
    note: "旧档保留已达到的等级，并迁移进行中的成长进度。",
    tags: ["系统", "成长"],
  }),
]);

function toIdSet(ids) {
  if (ids == null) return new Set();
  if (typeof ids === "string" || typeof ids === "number") return new Set([normalizeCardId(ids)]);
  if (ids instanceof Set || Array.isArray(ids)) {
    return new Set([...ids].map(normalizeCardId));
  }
  if (typeof ids[Symbol.iterator] === "function") {
    return new Set([...ids].map(normalizeCardId));
  }
  return new Set();
}

function releaseCardIds(release) {
  const direct = Array.isArray(release?.cardIds)
    ? release.cardIds
    : release?.cardId == null
      ? []
      : [release.cardId];
  const fromChanges = Array.isArray(release?.changes)
    ? release.changes.map((change) => change?.cardId).filter((id) => id != null)
    : [];
  return [...new Set([...direct, ...fromChanges].map(normalizeCardId))];
}

function releaseChanges(release) {
  if (Array.isArray(release?.changes)) return release.changes;
  const ids = releaseCardIds(release);
  if (ids.length) {
    return ids.map((cardId) => ({
      cardId,
      before: release?.before ?? "",
      after: release?.after ?? "",
      values: release?.values,
    }));
  }
  return [];
}

/**
 * Return card adjustments relevant to cards the player owns.
 *
 * System rows and rows explicitly marked `popupEligible: false` are page-only.
 * The input is not mutated, and the result keeps the release order supplied by
 * the caller so a server snapshot can preserve its chronology.
 *
 * @param {Iterable<CardAdjustmentRelease> | CardAdjustmentRelease[] | null} releases
 * @param {Iterable<string | number> | string | number | null} ownedCardIds
 * @returns {CardAdjustmentRelease[]}
 */
export function getOwnedCardAdjustments(releases = CARD_ADJUSTMENT_RELEASES, ownedCardIds = []) {
  const owned = toIdSet(ownedCardIds);
  if (!owned.size || !Array.isArray(releases)) return [];
  return releases.flatMap((release) => {
    if (
      !release ||
      release.kind === "system" ||
      release.popupEligible === false ||
      release.historicalOnly === true ||
      release.isHistorical === true ||
      release.current === false
    ) return [];
    const changes = releaseChanges(release);
    const ownedChanges = changes.filter((change) => {
      const cardId = change?.cardId;
      return cardId != null && owned.has(normalizeCardId(cardId));
    });
    if (!ownedChanges.length) return [];
    return [{
      ...release,
      cardIds: [...new Set(ownedChanges.map((change) => normalizeCardId(change.cardId)))],
      changes: ownedChanges,
    }];
  });
}

/**
 * Keep all rows for the full history page. This small helper gives callers a
 * single place to handle future server-supplied rows without duplicating the
 * null/array checks used by the UI.
 *
 * @param {Iterable<CardAdjustmentRelease> | CardAdjustmentRelease[] | null} releases
 * @returns {CardAdjustmentRelease[]}
 */
export function normalizeCardAdjustments(releases = CARD_ADJUSTMENT_RELEASES) {
  if (!Array.isArray(releases)) return [];
  return releases.filter(Boolean).map((release) => ({
    ...release,
    cardIds: releaseCardIds(release),
    changes: releaseChanges(release),
  }));
}
