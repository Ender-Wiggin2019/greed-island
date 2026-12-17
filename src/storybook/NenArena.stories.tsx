import React from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import ArenaApp from "../../experiments/nen-arena/ArenaApp.jsx";
import { byId } from "../../experiments/nen-arena/roster.js";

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
  "arena",
] as const;
type ArenaStoryProps = {
  entry: "map" | "brief" | "tournament" | "roster" | "expressions";
  stageId: (typeof STAGE_IDS)[number];
  guide: boolean;
  persist: boolean;
};
function ArenaStory({ entry, stageId, guide, persist }: ArenaStoryProps) {
  return (
    <ArenaApp
      key={`${entry}:${stageId}:${guide}:${persist}`}
      entry={entry}
      stageId={stageId}
      guide={guide}
      persist={persist}
    />
  );
}

const meta = {
  title: "玩法实验/念能力擂台",
  id: "nen-arena",
  component: ArenaStory,
  parameters: { layout: "fullscreen" },
  args: { entry: "brief", stageId: "basics", guide: true, persist: false },
  argTypes: {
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
              id === "arena" ? "安多奇拔 · 三人连擂" : "lesson" in s ? "比司吉 · " + s.title : String(s.name),
            ];
          }),
        ),
      },
      options: STAGE_IDS,
    },
    guide: { name: "比司吉分步教学", control: "boolean" },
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
  name: "比司吉一 · 缠绝发",
  args: { stageId: "basics" },
};

export const SecondLesson: Story = {
  name: "比司吉二 · 练与凝",
  args: { stageId: "sight" },
};

export const ThirdLesson: Story = {
  name: "比司吉三 · 坚与圆",
  args: { stageId: "range" },
};

export const Tournament: Story = {
  name: "安多奇拔 · 三人连擂",
  args: { entry: "tournament", stageId: "arena" },
};

export const Sparring: Story = {
  name: "自由对练",
  args: { entry: "roster", stageId: "arena" },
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

export const Expressions: Story = {
  name: "角色图鉴 · 八种表情",
  args: { entry: "expressions", stageId: "arena" },
};
