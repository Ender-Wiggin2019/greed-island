import React, { useState } from "react";
import { useCapabilities } from "@gi/runtime-contract/react";
import { battleStateHelpEntries } from "../domain/battle-state-descriptions.js";
import { describeSubAffix, SUB_AFFIX_DEFS, SUB_AFFIX_RANKS } from "../domain/sub-affixes.ts";
import { BOOK_PAGE_UNLOCKS } from "../book-engine";
import { useI18n } from "../i18n/react.jsx";
import { CoinText } from "./CoinText";

const topics = [
  ["旅途", [
    ["怎么主动发动同行？", "不用等热气球到站。点旅途条下的「咒语」，在「发起对决 · 奇遇」里点 1039 同行，选择人物、地点或随机奇遇。查看名单不会消耗卡，确认出发才扣一张。对战已有战利品时，可以在一段交锋后的出牌环节用同行带走战利品，但脱身不算获胜。"],
    ["同行、磁力能找谁？", "同行能去人物奇遇，也能找见过的猎人。磁力可追踪猎人。点开下方名单，查看你这份存档能去的地点和会触发的对决。"],
    ["如何上擂台？", "旅途中完成比斯吉的试炼，就能在地图进入岩石荒地战斗场。结识河滩扒手、西索和炸弹魔后，点大地图上的「三人连擂」直接备战。普通修行使用借来的咒语，接受正式战书要用自己的牌。"],
    ["地图地点一定要等奇遇吗？", "不用。第三章后，点地图上的「探索骰台」。第五章后，交换店也可直接拜访。第一次探索完成后地点会永久开放，不扣旅途进度。"],
    ["悬赏都市有哪些挑战？", "收录 24 种非咒语卡后，留意旅途中的猜拳大会告示。解锁交换店后，在店铺下方的告示板可找赏金猎人和炸弹魔赴约。正式对决跟着节奏接招，击溃对手后可以进攻，失守时可以防守或硬接。连胜三段或夺光对手的卡即可获胜。"],
    ["悬赏令和生命之音怎么算？", "同行去酒馆找绝兹绝拉可以接悬赏令。正式夺卡对决累计获胜 3 场可领奖。身中生命之音时，在倒计时耗尽前用 1034 净化，或赢一场正式夺卡对决。找到炸弹魔不会自动拆弹。见过西索后，还能用同行去「旅团的线索 · 除念师」，追查生命之音并请求解除。"],
    ["如何救治生病的村民？", "持有 163 时，可用 1034 净化，或带上 084 圣骑士的首饰、017 大天使的气息出发。病村奇遇也能消耗一粒 065 魔女的回春药。首次治愈送 25 金币。把 263 健康的村民放入主卡组，每次旅途可得基础补给 8 金币。"],
    ["道具和限时奖励在哪？", "点「道具」查找旅途信物、剩余次数和倒计时。灯神或失物速递送来的卡可以直接点开看。需要一张咒语时，试试让失物速递寻找咒语包裹。"],
  ]],
  ["卡组", [
    ["卡位不够，怎么放下更多张卡？", "初始有 3 页。持有不同卡牌达到 " + BOOK_PAGE_UNLOCKS.map((s) => s.uniqueCards).join("、") + " 种，基础容量就会依次升到 " + BOOK_PAGE_UNLOCKS.map((s) => s.pages).join("、") + " 页。多数卡占 1 页，卡面会标出例外。"],
    ["哪些卡能加页？", "002 一坪的海岸线增加 4 页，057 藏身处不动产增加 2 页，039 大政治家的蛋孵化后增加 2 页。035 变色龙猫自身不占页并加 1 页，拟态 002 或 057 时还能复制加页效果。固定页数不随增幅翻倍。"],
    ["怎么让卡片不占页？", "030、035、080、673 天生不占页。066 魔女的瘦身药能赋予或提升「扩容」词条。装上后，A 级最多占半页，S 级不占页，SS 级还增加 1 页。瘦身药初始可给 3 张卡使用，升到 7 级可给 9 张。"],
    ["第一套卡组怎么摆？", "先放脱拉A梦，每 5 分钟得 16 金币。把一坪的密林放在左边，每份就有 32 金币。扩容后可以继续加产金卡，每张都能拿到完整收益。"],
    ["多张全队加成怎么算？", "同类全队加成直接相加。比如睡眠少女提速 10%，再加上觉醒后的蛋提速 6%，全队就提速 16%。产金和提速分开算。"],
    ["贤者的海蓝宝石怎么摆？", "把它放在想加强的卡左边。1 级时，宝石左侧每有 1 张出战卡，右邻主效果就多 1%。左侧放 20 张就是 +20%，不占页的卡也算。"],
    ["换阵会改变已经存下的金币吗？", "按份产金、陈酿和养鱼都会记住已攒部分的价值，换阵只改变之后新攒的部分。领取时仍可触发双倍。"],
    ["加成可以接力吗？", "增益卡看自身等级、异画和词条。密林和蓝色行星的同类加成相加，变色龙猫按自己的模仿强度加入。多张增益卡一起扶持主力，比把增益传来传去更有效。"],
    ["主卡组和对战卡组怎么选？", "编辑备用卡组时，工作台仍按主卡组运行。想更换工作台，点「设为主卡组」。对战时可以另选出战卡组。进入一次 Book! 即可消除新卡红点。"],
  ]],
  ["成长", [
    ["经验从哪来？", "拆包拿到可成长卡的重复普通版，基础经验 +1。指定包、指定三连的普通重复卡 +2，稀有包 +3。全幅异画即使首次获得也有 3 点基础经验。黄莺糖等道具也能提供经验，悟性会加快成长。"],
    ["距升级还差几张？", "点开卡片可看还差多少经验。SS 卡共 3 级，累计 4、12 点升级。常规 S、A、B～D 卡共 7 级，满级分别需要 32、27、24 点。大师蛋先孵满 12 格，破壳后再成长，大政治家的蛋共 5 级。"],
    ["一直开到重复卡怎么办？", "每次花金币开常规包却没有新卡，下次付费开同款包时，首张同稀有度的新卡就多一份抽取权重。连续重复可累积，抽到新卡重置。用券不累积，也不消耗。"],
    ["怎么多拿重复卡？", "购满 20 包后，再用金币买基础包，有 20% 机会加送一张已持有且未满级的 B～D 级普通成长卡。断缘的卡不会入选。开包播报速度可在设置里调整。"],
  ]],
  ["状态", battleStateHelpEntries().map((effect) => [effect.label, effect.detail])],
  ["词条", Object.keys(SUB_AFFIX_DEFS).map((id) => [
    SUB_AFFIX_DEFS[id].name, SUB_AFFIX_RANKS.map((rank) => rank + " · " + describeSubAffix({ id, rank }).detail).join("\n"),
  ])],
];

export function FieldGuide({ adventure }) {
  const { t, tx } = useI18n();
  const { allowFreeText } = useCapabilities();
  const [topic, setTopic] = useState(0);
  const [query, setQuery] = useState("");
  const term = query.trim().toLowerCase();
  const entries = term ? topics.flatMap(([, list]) => list)
    .filter(([title, body]) => (tx(title) + tx(body)).toLowerCase().includes(term)) : topics[topic][1];
  return <div className="gi-field-guide">
    <div className="gi-guide-welcome">
      <img src="/art/intro/attendant.webp" alt="" />
      <p>{t("我是爱莲娜。想找人、配卡，还是看懂对手的下一招？选个话题，我来解释。")}</p>
    </div>
    {(typeof __GI_TOY_BUILD__ === "undefined" || !__GI_TOY_BUILD__) && allowFreeText ?
    <input aria-label={t("搜索帮助")} type="search" placeholder={t("搜卡位、拆弹、经验、防壁…")} value={query}
      onChange={(event) => setQuery(event.target.value)} /> :
    <select aria-label={t("查找帮助")} value={query} onChange={(event) => setQuery(event.target.value)}>
      <option value="">{t("选择一个问题")}</option>
      {topics.map(([category, list]) => <optgroup key={category} label={t(category)}>
        {list.map(([title]) => <option key={title} value={tx(title)}>{tx(title)}</option>)}
      </optgroup>)}
    </select>}
    <div className="gi-guide-topics">
      {topics.map(([title], index) => <button key={title} type="button" aria-pressed={index === topic && !term}
        onClick={() => { setTopic(index); setQuery(""); }}>{t(title)}</button>)}
    </div>
    <div key={topic + ":" + term} className="gi-guide-questions">
      {entries.map(([title, body], index) => <details key={title} open={index === 0 || Boolean(term)}>
        <summary>{tx(title)}</summary>
        <p><CoinText text={tx(body)} /></p>
        {title === "同行、磁力能找谁？" && ["1039", "1005"].map((id) => {
          const destinations = adventure?.travelRoster?.[id];
          return destinations?.length ? <p key={id}><strong>{id === "1039" ? t("同行") : t("磁力")} · </strong>
            {destinations.map((place) => tx(place.name)).join("、")}</p> : null;
        })}
      </details>)}
      {!entries.length && <p>{t("没找到相关条目。试试卡名中的两个字，或直接选择上方话题。")}</p>}
    </div>
  </div>;
}
