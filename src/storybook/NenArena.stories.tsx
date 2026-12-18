import React from "react";
import "../styles/tokens.css";
import "../../experiments/nen-arena/styles.css";
import type { Meta, StoryObj } from "@storybook/react-vite";
import ArenaApp from "../../experiments/nen-arena/ArenaApp.jsx";
import { PRIZES } from "../../experiments/nen-arena/administrator.js";
import { RECORDS } from "../../experiments/nen-arena/achievements.js";
import { byId, LADDER, RIVALS } from "../../experiments/nen-arena/roster.js";

const STAGE_IDS = [
  "basics",
  "sight",
  "range",
  "rookie",
  "pickpocket",
  "collector",
  "forger",
  "wanderer",
  "bounty",
  "bara",
  "sub",
  "boss",
  "tsezguerra",
  "hisoka",
  "genthru",
  "chrollo",
  "arena",
] as const;
type ArenaStoryProps = {
  entry: "map" | "brief" | "tournament" | "roster" | "expressions" | "invitation" | "album" | "farewell";
  preview?:
    | "practice"
    | "champion"
    | "complete"
    | "last"
    | "gear"
    | "veteran"
    | "rematch"
    | "flawless"
    | "damage"
    | "reserve"
    | "refill"
    | "legacy"
    | "journeyLocked"
    | "journeyLiberated";
  stageId: (typeof STAGE_IDS)[number];
  guide: boolean;
  persist: boolean;
};
// Story fixtures stay outside the standalone entry and never write storage.
// Individual challenger stories open a session with that opponent unlocked.
function ArenaStory({ entry, stageId, guide, persist, preview }: ArenaStoryProps) {
  const training = ["basics", "sight", "range"];
  const regular = RIVALS.map((s) => s.id);
  const stageIndex = regular.indexOf(stageId);
  const seen = LADDER.indexOf(stageId) + 1;
  const single =
    entry === "brief" && stageIndex >= 0
      ? seen
        ? { seen }
        : { done: training.slice(0, stageIndex < 3 ? 1 : stageIndex === 3 ? 2 : 3) }
      : undefined;
  const champion = { done: [...training, "arena"], gmStolen: [] };
  const visits = { done: training, seen: 3 };
  const last = {
    done: [...champion.done, "razor"],
    gmStolen: PRIZES.slice(0, 3),
    gmRepeats: 2,
    wins: regular,
    firstDigit: 8,
    gear: "082",
    clean: RECORDS.filter((id) => id !== "razor"),
  };
  const legacy = { done: [...champion.done, "razor"], wins: regular, firstDigit: 7 };
  const complete = { ...legacy, gmStolen: PRIZES };
  const journeyLocked = {
    journey: true,
    known: ["hisoka", "chrollo", "collector"],
  };
  const journeyLiberated = {
    journey: true,
    known: [
      "hisoka",
      "chrollo",
      "pickpocket",
      "genthru",
      "rookie",
      "collector",
      "forger",
      "wanderer",
      "bounty",
      "bara",
      "sub",
      "boss",
      "tsezguerra",
    ],
  };
  const previews = {
    champion,
    complete,
    last,
    practice: visits,
    gear: { done: training, gear: "090" },
    veteran: {},
    rematch: { ...visits, gear: "088", rematches: { hisoka: { n: 1, pending: true, cards: ["081"] } } },
    damage: { ...visits, gear: "082" },
    reserve: { ...champion, gear: "084" },
    refill: { ...champion, gear: "095" },
    legacy,
    flawless: { ...complete, clean: RECORDS, finds: ["081", "001", "087", "051", "094"] },
    journeyLocked,
    journeyLiberated,
  };
  const initialProfile = preview === "legacy" ? legacy
    : preview ? { gmStolen: [], ...previews[preview] }
    : single ? { ...single, gmStolen: [] } : undefined;
  const islandProgress =
    preview === "veteran"
      ? {
          bookState: {
            eventGauge: { completedMainStoryIds: ["story_bisky_trial", "story_06_specified_vault"] },
            knownOpponents: ["arrogant_riverbank_collector", "bounty_hunter", "chrollo"],
          },
          facts: { uniqueOwned: 38 },
        }
      : undefined;
  return (
    <ArenaApp
      key={`${entry}:${stageId}:${guide}:${persist}:${preview}`}
      initialProfile={initialProfile}
      islandProgress={islandProgress}
      showLoadout={preview === "gear"}
      entry={entry}
      stageId={stageId}
      guide={guide}
      persist={persist}
    />
  );
}

const meta = {
  title: "玩法实验/念能力战斗场",
  id: "nen-arena",
  component: ArenaStory,
  parameters: { layout: "fullscreen", standaloneGame: true },
  args: { entry: "brief", stageId: "basics", guide: true, persist: false },
  argTypes: {
    preview: { control: false, table: { disable: true } },
    entry: { control: false, table: { disable: true } },
    stageId: {
      name: "关卡或对手",
      if: { arg: "entry", eq: "brief" },
      control: {
        type: "select",
        labels: Object.fromEntries(
          STAGE_IDS.map((id) => {
            const s = byId(id);
            return [
              id,
              id === "arena" ? "安多奇拔 · 三人连擂" : "lesson" in s ? "比斯吉 · " + s.title : String(s.name),
            ];
          }),
        ),
      },
      options: STAGE_IDS,
    },
    guide: { name: "比斯吉分步教学", control: "boolean" },
    persist: { name: "记住地图进度", control: "boolean" },
  },
} satisfies Meta<typeof ArenaStory>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Journey: Story = {
  name: "01 · 修行地图 · 完整流程",
  args: { entry: "map", stageId: "basics", persist: true },
};

export const FirstLesson: Story = {
  name: "比斯吉一 · 缠绝发",
  args: { stageId: "basics" },
};

export const SecondLesson: Story = {
  name: "比斯吉二 · 练与凝",
  args: { stageId: "sight" },
};

export const ThirdLesson: Story = {
  name: "比斯吉三 · 坚与圆",
  args: { stageId: "range" },
};

export const Tournament: Story = {
  name: "安多奇拔 · 三人连擂",
  args: { entry: "tournament", stageId: "arena" },
};

export const Sparring: Story = {
  name: "自由对练",
  args: { entry: "roster", stageId: "arena", persist: true },
};

export const Rookie: Story = {
  name: "新手玩家",
  args: { stageId: "rookie" },
};

export const Pickpocket: Story = {
  name: "河滩扒手",
  args: { stageId: "pickpocket" },
};

export const Collector: Story = {
  name: "傲慢集卡客",
  args: { stageId: "collector" },
};

export const Forger: Story = {
  name: "夜市赝品师",
  args: { stageId: "forger" },
};

export const Wanderer: Story = {
  name: "巡游猎人",
  args: { stageId: "wanderer" },
};

export const Bounty: Story = {
  name: "赏金猎人",
  args: { stageId: "bounty" },
};

export const Bara: Story = {
  name: "巴拉",
  args: { stageId: "bara" },
};

export const Sub: Story = {
  name: "萨布",
  args: { stageId: "sub" },
};

export const Boss: Story = {
  name: "猎卡团首领",
  args: { stageId: "boss" },
};

export const Tsezguerra: Story = {
  name: "绝兹绝拉",
  args: { stageId: "tsezguerra" },
};

export const Hisoka: Story = {
  name: "西索",
  args: { stageId: "hisoka" },
};

export const Genthru: Story = {
  name: "炸弹魔",
  args: { stageId: "genthru" },
};

export const Chrollo: Story = {
  name: "团长 · 库洛洛",
  args: { stageId: "chrollo" },
};

export const JourneyRosterLocked: Story = {
  name: "旅途角色 · 已遇西索，连擂未开",
  args: { entry: "roster", stageId: "chrollo", preview: "journeyLocked" },
};

export const JourneyRosterLiberated: Story = {
  name: "旅途角色 · 三位擂主已到齐",
  args: { entry: "roster", stageId: "chrollo", preview: "journeyLiberated" },
};

export const Expressions: Story = {
  name: "角色图鉴 · 八种表情",
  args: { entry: "expressions", stageId: "arena", preview: "practice" },
};

export const Loadout: Story = {
  name: "出战装备 · 十张可选",
  args: { entry: "roster", preview: "gear" },
};
export const AfterTournament: Story = {
  name: "夺冠之后 · 地图来信",
  args: { entry: "map", preview: "champion" },
};
export const Razor: Story = {
  name: "灯塔球场 · 一场夺卡",
  args: { entry: "invitation", preview: "champion" },
};
export const Reserve: Story = {
  name: "重击与轻击 · 蓄念 4 格",
  args: { entry: "invitation", preview: "reserve" },
};
export const Refill: Story = {
  name: "重击与轻击 · 第五招回气",
  args: { entry: "invitation", preview: "refill" },
};
export const LegacyAlbum: Story = {
  name: "老卡册 · 保留旧奖与独立窃取进度",
  args: { entry: "album", preview: "legacy" },
};
export const Invitation: Story = {
  name: "赛后邀请 · 只差最后一张",
  args: { entry: "invitation", preview: "last" },
};
export const Album: Story = {
  name: "修行卡册 · 终章回顾",
  args: { entry: "album", preview: "complete" },
};
export const Letter: Story = {
  name: "全收集 · 作者来信",
  args: { entry: "farewell", preview: "complete" },
};

export const Veteran: Story = {
  name: "老玩家 · 补发错过的邀请",
  args: { entry: "map", preview: "veteran" },
};
export const Rematch: Story = {
  name: "地图再战 · 追回蓝色行星",
  args: { entry: "map", preview: "rematch" },
};
export const Damage: Story = {
  name: "追击 · 天罚之杖对西索",
  args: { entry: "brief", stageId: "hisoka", preview: "damage" },
};
export const Flawless: Story = {
  name: "全程无伤 · 稀有成就",
  args: { entry: "album", preview: "flawless" },
};
