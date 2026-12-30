import React, { useMemo, useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import WidgetWorkbench from "./WidgetWorkbench.tsx";
import WidgetHalfCard from "./WidgetHalfCard.tsx";
import WidgetDrawerModal from "./WidgetDrawerModal.tsx";
import {
  WIDGET_CARD_IDS,
  WIDGET_MANIFESTS,
  evaluateActiveBuffs,
  evaluateWidgetViews,
  interactWithWidget,
  type WidgetEngineBookState,
} from "../domain/widgets-engine.ts";
import type { WidgetCategory, WidgetInteractionPayload, WidgetRuntimeView } from "../domain/types.ts";
import { useStorybookDev } from "../storybook/dev-context.tsx";
import { celebrateCoins } from "../utils/coin-fx.js";
import { flyReward } from "../utils/fly-fx.ts";
import { playWidgetCue } from "../utils/sound.js";
import "../styles/dialogs.css";

const meta: Meta = {
  title: "V5 Widgets/WidgetsGallery",
  parameters: {
    viewport: {
      defaultViewport: "mobile375",
    },
  },
};

export default meta;
type Story = StoryObj;

const CATEGORY_TABS: Array<{ id: WidgetCategory | "all"; label: string }> = [
  { id: "all", label: `全部 (${WIDGET_CARD_IDS.length})` },
  { id: "creature", label: "奇兽伙伴" },
  { id: "egg", label: "温养孵蛋" },
  { id: "shop_forge", label: "特权锻造" },
  { id: "fortune_fate", label: "奇运命运" },
  { id: "treasury", label: "正统聚宝" },
];

function FullWidgetsGalleryStory() {
  const dev = useStorybookDev();
  const [category, setCategory] = useState<WidgetCategory | "all">("all");
  const [drawerCardId, setDrawerCardId] = useState<string | null>(null);
  const [bookState, setBookState] = useState<WidgetEngineBookState>(() => ({
    deck: [...WIDGET_CARD_IDS],
    cardExp: { "049": 20, "051": 20, "027": 18, "004": 18, "022": 18 },
    widgets: {
      "098": { cardId: "098", custom: { silver: 100 } },
      "054": { cardId: "054", custom: { powder: 5 } },
      "027": { cardId: "027", custom: { stamps: 4 } },
      "004": { cardId: "004", custom: { heat: 5 } },
      "089": { cardId: "089", custom: { taxCoins: 65 } },
      "009": { cardId: "009", charges: 6, accrualAt: Date.now() },
      "046": { cardId: "046", charges: 2, accrualAt: Date.now() },
      "008": { cardId: "008", custom: { fishCount: 10 }, accrualAt: Date.now() },
      "037": { cardId: "037", progress: 12, hatched: false },
    },
    activeTempBuffs: [],
    severed: [],
  }));

  const effectiveNow = Date.now() + dev.timeAdvanceMinutes * 60_000;
  const visibleIds = useMemo(
    () =>
      category === "all"
        ? [...WIDGET_CARD_IDS]
        : WIDGET_CARD_IDS.filter((id) => WIDGET_MANIFESTS[id].category === category),
    [category],
  );

  const buffEval = useMemo(
    () => evaluateActiveBuffs(bookState, { now: effectiveNow, luck: 100, altCardIds: ["049", "022"] }),
    [bookState, effectiveNow],
  );
  const views = useMemo(
    () =>
      evaluateWidgetViews(bookState, {
        now: effectiveNow,
        luck: 100,
        walletCoins: 300,
        altCardIds: ["049", "022"],
        cardIds: visibleIds,
      }).map((v) => {
        if (dev.widgetForceState === "auto") return v;
        if (dev.widgetForceState === "maxed") return { ...v, level: v.maxLevel, status: "ready" as const, ready: true, progressRatio: 1 };
        if (dev.widgetForceState === "cooldown") return { ...v, status: "cooldown" as const, ready: false, cooldownRemainingMs: 145_000 };
        return { ...v, status: dev.widgetForceState, ready: dev.widgetForceState === "ready" };
      }),
    [bookState, dev.widgetForceState, effectiveNow, visibleIds],
  );

  const activeDrawerView = drawerCardId ? views.find((v) => v.cardId === drawerCardId) ?? null : null;

  function runInteraction(payload: WidgetInteractionPayload, source: HTMLElement | null) {
    const clone: WidgetEngineBookState = JSON.parse(JSON.stringify(bookState));
    const res = interactWithWidget(clone, payload, {
      now: effectiveNow,
      luck: 100,
      walletCoins: 300,
      collection: { "163|normal": 3, "263|normal": 3 },
      ownedCardIds: new Set(["022", "163", "263", "049"]),
    });
    setBookState(clone);
    playWidgetCue(res.soundCue);
    if (res.coinsDelta > 0) void celebrateCoins({ amount: res.coinsDelta, from: source });
    for (const r of res.rewards) {
      if (r.kind !== "coins") flyReward({ kind: r.kind, amount: r.amount, label: r.label, from: source });
    }
    if (payload.action !== "stance" && payload.cardId !== "014") setDrawerCardId(null);
  }

  function handleAction(view: WidgetRuntimeView, source: HTMLElement | null) {
    if (view.manifest.mode === "drawer" || view.manifest.mode === "stage") {
      setDrawerCardId(view.cardId);
      return;
    }
    runInteraction({ cardId: view.cardId, action: "primary" }, source);
  }

  return (
    <div style={{ maxWidth: 375, margin: "0 auto", display: "grid", gap: 10 }}>
      <div style={{ display: "flex", gap: 6, overflowX: "auto", paddingBottom: 4 }}>
        {CATEGORY_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            className={"gi-chip" + (category === tab.id ? " is-on" : "")}
            onClick={() => setCategory(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <WidgetWorkbench
        buffs={buffEval.badges}
        presetName="375px 全量压测"
        deckCount={visibleIds.length}
        deckCapacity={12}
      >
        {views.map((view) => (
          <WidgetHalfCard
            key={view.cardId}
            cardId={view.cardId}
            title={view.manifest.shortTitle}
            statusLine={view.statusLine}
            actionLabel={view.actionLabel}
            status={view.status}
            accent={view.manifest.accent}
            icon={view.manifest.icon}
            level={view.level}
            maxLevel={view.maxLevel}
            progressRatio={view.progressRatio}
            progressLabel={view.progressLabel}
            cooldownRemainingMs={view.cooldownRemainingMs}
            stanceLabel={view.stanceLabel}
            hasAltArt={view.hasAltArt}
            stances={view.manifest.stances?.map((st) => ({
              id: st.id,
              short: st.short,
              active: view.stance === st.id,
              accent: st.accent,
            }))}
            onSelectStance={(stanceId, el) => runInteraction({ cardId: view.cardId, action: "stance", stance: stanceId }, el)}
            onAction={(el) => handleAction(view, el)}
          />
        ))}
      </WidgetWorkbench>

      <WidgetDrawerModal
        view={activeDrawerView}
        deckViews={views.slice(0, 6)}
        ownedDuplicates={[
          { cardId: "163", name: "生病的村民", copies: 3 },
          { cardId: "263", name: "健康的村民", copies: 3 },
        ]}
        severableCards={[
          { cardId: "022", name: "脱拉A梦", severed: false, normalCopies: 2, altCopies: 0, copies: 2, currentExp: 0, maxExp: 24, expGain: 2 },
          { cardId: "049", name: "掌上人鱼", severed: Boolean(bookState.severed?.includes("049")), normalCopies: 2, altCopies: 0, copies: 2, currentExp: 3, maxExp: 24, expGain: 2 },
        ]}
        onSubmit={(p, el) => runInteraction(p, el)}
        onClose={() => setDrawerCardId(null)}
      />
    </div>
  );
}

export const All38PlusWidgetsMobile375: Story = {
  render: () => <FullWidgetsGalleryStory />,
};
