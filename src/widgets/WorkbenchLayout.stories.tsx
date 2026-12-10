import React, { useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import WidgetWorkbench from "./WidgetWorkbench.tsx";
import WidgetHalfCard from "./WidgetHalfCard.tsx";
import type { ActiveBuffBadge } from "../domain/types.ts";
import { useStorybookDev } from "../storybook/dev-context.tsx";
import { celebrateCoins } from "../utils/coin-fx.js";
import { flyReward } from "../utils/fly-fx.ts";
import { playWidgetCue } from "../utils/sound.js";

const meta: Meta<typeof WidgetWorkbench> = {
  title: "V5 Workbench/WorkbenchLayout",
  component: WidgetWorkbench,
  parameters: {
    viewport: {
      defaultViewport: "mobile375",
    },
  },
};

export default meta;
type Story = StoryObj<typeof WidgetWorkbench>;

function InteractiveWorkbenchDemo() {
  const dev = useStorybookDev();
  const [mermaidStance, setMermaidStance] = useState<"coral" | "abyss" | "pearl">("abyss");
  const [dragonStance, setDragonStance] = useState<"warm" | "patrol">("warm");
  const [lvUpCard, setLvUpCard] = useState<string | null>(null);

  const mermaidBuffMap: Record<"coral" | "abyss" | "pearl", ActiveBuffBadge> = {
    coral: {
      id: "buff-049",
      cardId: "049",
      label: "浅滩 Buff · 奇运 +55%",
      detail: "掌上人鱼 Lv.3：拆包奇运获取效率 +55%",
      accent: "sun",
      icon: "mermaid",
      stanceKey: "coral",
    },
    abyss: {
      id: "buff-049",
      cardId: "049",
      label: "深海 Buff · 异画 ×1.5",
      detail: "掌上人鱼 Lv.3：全幅异画与 A+ 珍品出现率 ×1.5",
      accent: "sea",
      icon: "mermaid",
      stanceKey: "abyss",
    },
    pearl: {
      id: "buff-049",
      cardId: "049",
      label: "暖流 Buff · 旅途 +45%",
      detail: "掌上人鱼 Lv.3：旅途事件进度获取 +45%",
      accent: "sky",
      icon: "mermaid",
      stanceKey: "pearl",
    },
  };

  const buffs: ActiveBuffBadge[] = [
    mermaidBuffMap[mermaidStance],
    {
      id: "buff-051",
      cardId: "051",
      label: dragonStance === "warm" ? "暖翼 Buff · 产速 +30%" : "巡空 Buff · 无视防壁",
      detail: "掌上飞龙 Lv.3 常驻增益",
      accent: dragonStance === "warm" ? "coral" : "violet",
      icon: "dragon",
      stanceKey: dragonStance,
    },
    {
      id: "buff-027",
      cardId: "027",
      label: "通行特权 · 全店 88 折",
      detail: "万用通行回数券 Lv.3",
      accent: "leaf",
      icon: "ticket",
    },
  ];

  const force = dev.widgetForceState;
  const resolveStatus = (natural: "running" | "ready" | "cooldown") =>
    force === "auto" ? natural : force === "maxed" ? "ready" : force;

  const lvOf = (base: number, max: number) => (force === "maxed" ? max : base);

  return (
    <div style={{ maxWidth: 375, margin: "0 auto" }}>
      <WidgetWorkbench
        buffs={buffs}
        presetName="日常产出"
        deckCount={4}
        deckCapacity={6}
        spellCount={3}
        onOpenBook={() => playWidgetCue("dial")}
        onOpenSpells={() => playWidgetCue("buff")}
      >
        <WidgetHalfCard
          cardId="049"
          title="掌上人鱼"
          statusLine="海露投喂就绪"
          actionLabel="投喂海露"
          status={resolveStatus("ready")}
          accent={mermaidBuffMap[mermaidStance].accent}
          icon="mermaid"
          level={lvOf(3, 5)}
          maxLevel={5}
          progressRatio={1}
          progressLabel="3/3"
          hasAltArt
          levelUpStamp={lvUpCard === "049"}
          stances={[
            { id: "coral", short: "浅滩", active: mermaidStance === "coral", accent: "sun" },
            { id: "abyss", short: "深海", active: mermaidStance === "abyss", accent: "sea" },
            { id: "pearl", short: "暖流", active: mermaidStance === "pearl", accent: "sky" },
          ]}
          onSelectStance={(id) => {
            playWidgetCue("dial");
            setMermaidStance(id as "coral" | "abyss" | "pearl");
          }}
          onAction={(el) => {
            playWidgetCue("buff");
            flyReward({ kind: "exp", label: "经验 +2", from: el });
            setLvUpCard("049");
            window.setTimeout(() => setLvUpCard(null), 900);
          }}
        />

        <WidgetHalfCard
          cardId="051"
          title="掌上飞龙"
          statusLine="龙息充能完毕"
          actionLabel="刷新 CD"
          status={resolveStatus("ready")}
          accent={dragonStance === "warm" ? "coral" : "violet"}
          icon="dragon"
          level={lvOf(3, 5)}
          maxLevel={5}
          progressRatio={1}
          progressLabel="就绪"
          stances={[
            { id: "warm", short: "暖翼", active: dragonStance === "warm", accent: "coral" },
            { id: "patrol", short: "巡空", active: dragonStance === "patrol", accent: "violet" },
          ]}
          onSelectStance={(id) => {
            playWidgetCue("dial");
            setDragonStance(id as "warm" | "patrol");
          }}
          onAction={(el) => {
            playWidgetCue("buff");
            flyReward({ kind: "buff", label: "刷新 CD", from: el });
          }}
        />

        <WidgetHalfCard
          cardId="022"
          title="脱拉A梦"
          statusLine="腹袋积蓄中"
          actionLabel="领取产出"
          status={resolveStatus("running")}
          accent="sun"
          icon="pouch"
          level={lvOf(2, 5)}
          maxLevel={5}
          progressRatio={0.68}
          progressLabel="2/4 格"
          onAction={(el) => {
            celebrateCoins({ amount: 30, from: el });
          }}
        />

        <WidgetHalfCard
          cardId="037"
          title="大师之蛋"
          statusLine="壳内微热轻颤"
          actionLabel="掌心温养"
          status={resolveStatus("cooldown")}
          accent="pink"
          icon="egg"
          level={lvOf(1, 2)}
          maxLevel={2}
          progressRatio={0.75}
          progressLabel="9/12"
          cooldownRemainingMs={114_000}
          onAction={(el) => {
            playWidgetCue("egg");
            flyReward({ kind: "progress", label: "孵化 +1", from: el });
          }}
        />
      </WidgetWorkbench>
    </div>
  );
}

export const Mobile375FourStates: Story = {
  render: () => <InteractiveWorkbenchDemo />,
};
