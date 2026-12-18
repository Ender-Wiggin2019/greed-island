import React from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import EventStage from "./EventStage";
import IslandMap from "./IslandMap";
import RhythmDuelStage from "./duel/RhythmDuelStage.jsx";
import { buildIslandMapView } from "../domain/island-map.ts";
import { arenaAction, arenaProfile, normalizeArenaState } from "../domain/nen-session.js";
import { useCoinPurse } from "./CoinFxLayer";
import { CARD_CATALOG_BY_ID } from "../domain/cards-catalog.ts";
import { celebrateCoins } from "../utils/coin-fx.js";
import {
  JOURNEY_STORY_EVENT_CATALOG,
  buildJourneyEventView,
  resolveJourneyEventChoice,
  startJourneyStoryEvent,
  type JourneyBookStateLike,
  type JourneyEventCtx,
} from "../domain/journey-story-events.ts";
import { MAIN_STORY_EVENTS, createEmptyEventGauge } from "../domain/event-engine.ts";
import { thumbURL } from "../game";
import "../styles/tokens.css";
import "../styles/shell.css";
import "../styles/adventure.css";
import "../styles/adventure-event.css";

function createStoryCtx(mode: "canon" | "starter" = "canon", overrides: Partial<JourneyEventCtx> = {}): JourneyEventCtx {
  const isStarter = mode === "starter";
  const bookState: JourneyBookStateLike = overrides.bookState || {
    deck: isStarter ? ["022", "046"] : ["022", "046", "011", "084", "075", "073", "083"],
    v5Affixes: isStarter
      ? {
          "022": { unlocked: [{ id: "amplify", rank: "A" }], equipped: ["amplify"] },
          "046": { unlocked: [{ id: "haste", rank: "A" }], equipped: ["haste"] },
        }
      : {
          "022": { unlocked: [{ id: "amplify", rank: "A" }], equipped: ["amplify"] },
          "046": { unlocked: [{ id: "haste", rank: "S" }, { id: "fortune", rank: "A" }], equipped: ["haste", "fortune"] },
          "011": { unlocked: [{ id: "expand", rank: "A" }], equipped: ["expand"] },
          "084": { unlocked: [], equipped: [] },
        },
    cardExp: { "022": 3, "046": 8, "011": 1, "084": 0 },
    widgets: {},
    consumables: isStarter ? {} : { "032": { remaining: 2, max: 5 } },
    activeOverlays: [],
    unlockedPacks: ["relic", "spell", "dorias", "pure_slot", "rare"],
    freePacks: {},
    stats: { eventsDone: 8 },
    adventure: { relics: [], visited: [], recentJourneyIds: [] },
    eventGauge: { ...createEmptyEventGauge(), current: 100, ready: true },
  };
  const collection: Record<string, number> = overrides.collection || (isStarter
    ? {
        "022|normal": 2,
        "046|normal": 2,
      }
    : {
        "022|normal": 3,
        "046|normal": 2,
        "046|alt": 1,
        "011|normal": 2,
        "084|normal": 1,
        "075|normal": 1,
        "073|normal": 1,
        "081|normal": 1,
        "083|normal": 1,
        "032|normal": 1,
        "1002|normal": 2,
        "1009|normal": 2,
        "1011|normal": 1,
        "1024|normal": 1,
        "1031|normal": 1,
        "1034|normal": 2,
        "1039|normal": 2,
      });
  const owned = new Set(Object.keys(collection).map((k) => k.split("|")[0]));
  return {
    bookState,
    collection,
    owned,
    alts: new Set(isStarter ? [] : ["046"]),
    activeDeck: [...(bookState.deck || [])],
    coins: overrides.coins ?? (isStarter ? 60 : 240),
    mods: isStarter
      ? { ...(overrides.mods || {}) }
      : {
          eventRewardMult: 1.25,
          hasAlexandrite: true,
          hasDarkJade: true,
          hasTrueSword: true,
          ...(overrides.mods || {}),
        },
    now: Date.now(),
    random: () => 0.12,
  };
}

// The story and its map share an isolated Book! record. The hand-off is
// interactive and can be repeated without touching a player's real save.
function TrialMap({ ctx, reset }: { ctx: JourneyEventCtx; reset: () => void }) {
  const [training, setTraining] = React.useState(false);
  const { bookState, owned } = ctx;
  const profile = arenaProfile(bookState, owned);
  return (
    <div style={{ padding: 16 }}>
      <button type="button" className="gi-btn" onClick={reset}>重看初遇</button>
      <IslandMap
        islandMap={buildIslandMapView(bookState.islandMap, { ownedCardIds: owned })}
        initialSiteId="nen_arena"
        byId={CARD_CATALOG_BY_ID}
        nenArena={profile}
        onOpenArena={() => setTraining(true)}
        onOpenShop={reset}
      />
      {training && (
        <RhythmDuelStage
          profile={profile}
          match={normalizeArenaState(bookState.nenArena).match}
          onArena={async (route: string, input: object) =>
            arenaAction(bookState, route, input, { now: Date.now(), random: ctx.random, owned })}
          onClose={() => setTraining(false)}
          initialMuted
        />
      )}
    </div>
  );
}

function InteractiveDemo({
  eventId,
  storyId,
  nature = "fortune",
  mode = "canon",
  mapSiteId,
  onCloseOverride,
}: {
  eventId?: string;
  storyId?: string;
  nature?: "fortune" | "negative" | "story";
  mode?: "canon" | "starter";
  mapSiteId?: string;
  onCloseOverride?: () => void;
}) {
  const buildSession = React.useCallback(() => {
    const ctx = createStoryCtx(mode);
    if (nature === "story" && storyId) {
      const story = MAIN_STORY_EVENTS.find((m) => m.id === storyId) || MAIN_STORY_EVENTS[0];
      startJourneyStoryEvent(ctx.bookState, {
        nature: "story",
        eventId,
        storyId: story.id,
        storyCoreReward: {
          coinsDelta: story.rewardCoins ?? 25,
          freePacks: story.rewardFreePack ? { [story.rewardFreePack]: 1 } : {},
          unlockedPackId: story.unlockPackId,
          unlockPages: story.unlockPages ?? null,
          rewardText: story.rewardText,
        },
        ctx,
      });
    } else {
      startJourneyStoryEvent(ctx.bookState, {
        nature: nature === "negative" ? "negative" : "fortune",
        eventId,
        ctx,
      });
    }
    return ctx;
  }, [eventId, storyId, nature, mode]);

  const ctxRef = React.useRef<JourneyEventCtx | null>(null);
  if (!ctxRef.current) ctxRef.current = buildSession();

  const [ev, setEv] = React.useState(() =>
    buildJourneyEventView(ctxRef.current!.bookState.adventure!.event as never, ctxRef.current!),
  );
  const [coins, setCoins] = React.useState(ctxRef.current.coins);
  const heldCoins = useCoinPurse();
  const displayedCoins = Math.max(0, coins - heldCoins);
  const [closed, setClosed] = React.useState(false);
  const [mapJumpToast, setMapJumpToast] = React.useState(false);
  const [unlockedSiteId, setUnlockedSiteId] = React.useState<string | null>(null);

  const reset = React.useCallback(() => {
    const ctx = buildSession();
    ctxRef.current = ctx;
    setEv(buildJourneyEventView(ctx.bookState.adventure!.event as never, ctx));
    setCoins(ctx.coins);
    setClosed(false);
    setMapJumpToast(false);
    setUnlockedSiteId(null);
  }, [buildSession]);

  if (mapJumpToast && unlockedSiteId === "nen_arena") return <TrialMap ctx={ctxRef.current!} reset={reset} />;

  if (closed || !ev) {
    return (
      <div style={{ padding: 36, textAlign: "center", color: "var(--cream)", fontFamily: "var(--font-body)" }}>
        <p style={{ marginBottom: 14 }}>
          {mapJumpToast
            ? "已点击前往「地图」——可在 Storybook 左侧 V7 World / IslandMapAndRps 中直接验收地图页与猜拳大会！"
            : unlockedSiteId && unlockedSiteId === mapSiteId
              ? "会面结束，地图已解锁对应地点。"
            : "事件已结束，点击重置再次预览。"}
        </p>
        <button type="button" className="gi-btn" onClick={reset}>
          重新触发该事件
        </button>
      </div>
    );
  }

  return (
    <EventStage
      event={ev}
      byId={CARD_CATALOG_BY_ID}
      coins={displayedCoins}
      onChoose={async (choiceId: string, from: Element | DOMRect | { x: number; y: number } | null, targetCardId?: string | null) => {
        const ctx = ctxRef.current!;
        const res = resolveJourneyEventChoice(ctx.bookState, { choiceId, targetCardId }, ctx);
        if (res.outcome.unlockedSiteId) setUnlockedSiteId(res.outcome.unlockedSiteId);
        const coinDelta = Math.round(Number(res.outcome.delta.coins) || 0);
        ctx.coins = Math.max(0, ctx.coins + coinDelta);
        setCoins(ctx.coins);
        if (coinDelta > 0) {
          void celebrateCoins({ amount: coinDelta, from });
        }
        if (res.event) setEv(res.event);
        return res;
      }}
      onOpenMap={() => {
        setMapJumpToast(true);
        if (onCloseOverride) onCloseOverride();
        else setClosed(true);
      }}
      onClose={() => {
        if (onCloseOverride) onCloseOverride();
        else setClosed(true);
      }}
    />
  );
}

const STORY_CARD_IDS: Readonly<Record<string, string>> = {
  story_bisky_trial: "085",
  story_02_wilds_forest: "050",
  story_03_spell_shop: "1015",
  story_04_dorias_dice: "025",
  story_antokiba_rps: "083",
  story_05_binder_page_4: "002",
  story_06_specified_vault: "101",
  story_07_rare_auction: "079",
  story_09_specified_trio: "010",
  story_10_full_art_sanctuary: "081",
  story_soufrabi_dodgeball: "002",
};

const TIER_FILTERS = [
  { id: "all", label: "全部 38 个" },
  { id: "story", label: "主线篇章 · 12 章" },
  { id: "rare", label: "地图小游戏事件 · 4" },
  { id: "legendary", label: "传说神域" },
  { id: "common", label: "岛屿奇遇" },
  { id: "twist", label: "意外遭遇" },
] as const;

function AllEventsExplorer() {
  const [filter, setFilter] = React.useState<(typeof TIER_FILTERS)[number]["id"]>("all");
  const [deckMode, setDeckMode] = React.useState<"canon" | "starter">("canon");
  const [active, setActive] = React.useState<
    | { kind: "dynamic"; id: string; nature: "fortune" | "negative" }
    | { kind: "story"; id: string }
    | null
  >(null);

  const dynamicItems = JOURNEY_STORY_EVENT_CATALOG.filter(
    (e) => filter === "all" || e.tier === filter,
  );
  const storyItems =
    filter === "all" || filter === "story" ? MAIN_STORY_EVENTS : [];

  return (
    <div
      style={{
        minHeight: "100vh",
        padding: "24px clamp(16px, 3vw, 36px) 56px",
        background: "var(--night-800)",
        color: "var(--on-night)",
        fontFamily: "var(--font-body)",
      }}
    >
      <div style={{ maxWidth: 1120, margin: "0 auto", display: "flex", flexDirection: "column", gap: 18 }}>
        <header style={{ display: "flex", flexWrap: "wrap", alignItems: "flex-end", justifyContent: "space-between", gap: 12 }}>
          <div>
            <span className="gi-eyebrow">GREED ISLAND V7 · FULL EVENT CATALOG</span>
            <h1 style={{ margin: "4px 0 0", fontFamily: "var(--font-display)", fontSize: 30, color: "var(--cream)" }}>
              全量旅途事件验收台（26 奇遇 + 12 主线）
            </h1>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button
              type="button"
              className={"gi-btn gi-btn--sm" + (deckMode === "canon" ? "" : " gi-btn--night")}
              aria-pressed={deckMode === "canon"}
              onClick={() => setDeckMode("canon")}
            >
              满配原作彩蛋阵容
            </button>
            <button
              type="button"
              className={"gi-btn gi-btn--sm" + (deckMode === "starter" ? "" : " gi-btn--night")}
              aria-pressed={deckMode === "starter"}
              onClick={() => setDeckMode("starter")}
            >
              新手基础阵容
            </button>
          </div>
        </header>

        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }} role="group" aria-label="按事件类型筛选">
          {TIER_FILTERS.map((t) => (
            <button
              key={t.id}
              type="button"
              className={"gi-btn gi-btn--sm" + (filter === t.id ? "" : " gi-btn--night")}
              aria-pressed={filter === t.id}
              onClick={() => setFilter(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))",
            gap: 12,
          }}
        >
          {dynamicItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActive({ kind: "dynamic", id: item.id, nature: item.nature })}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 12,
                padding: 10,
                textAlign: "left",
                borderRadius: "var(--r-lg)",
                border: "var(--line) solid var(--ink-900)",
                background: "linear-gradient(180deg, var(--panel-2), var(--panel))",
                color: "var(--cream)",
                boxShadow: "var(--pop-1)",
                cursor: "pointer",
              }}
            >
              <img
                src={thumbURL(item.cardId, "normal")}
                alt=""
                style={{
                  width: 54,
                  height: 72,
                  borderRadius: 8,
                  border: "1.5px solid var(--ink-900)",
                  objectFit: "cover",
                  flex: "none",
                }}
              />
              <span style={{ display: "flex", flexDirection: "column", gap: 3, minWidth: 0 }}>
                <small style={{ color: "var(--sun-hi)", fontSize: 11.5, fontFamily: "var(--font-display)" }}>
                  {item.tierLabel} · № {CARD_CATALOG_BY_ID.get(item.cardId)?.number || item.cardId}{item.steps > 1 ? ` · ${item.steps}幕` : ""}
                </small>
                <strong style={{ fontFamily: "var(--font-display)", fontSize: 16, lineHeight: 1.2 }}>
                  {item.title}
                </strong>
                <small style={{ color: "var(--on-night-3)", fontSize: 12 }}>
                  {item.subtitle}
                </small>
              </span>
            </button>
          ))}

          {storyItems.map((story) => {
            const cid = STORY_CARD_IDS[story.id] || "022";
            return (
              <button
                key={story.id}
                type="button"
                onClick={() => setActive({ kind: "story", id: story.id })}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                  padding: 10,
                  textAlign: "left",
                  borderRadius: "var(--r-lg)",
                  border: "var(--line) solid var(--ink-900)",
                  background: "linear-gradient(180deg, var(--night-600), var(--panel))",
                  color: "var(--cream)",
                  boxShadow: "var(--pop-1)",
                  cursor: "pointer",
                }}
              >
                <img
                  src={thumbURL(cid, "normal")}
                  alt=""
                  style={{
                    width: 54,
                    height: 72,
                    borderRadius: 8,
                    border: "1.5px solid var(--ink-900)",
                    objectFit: "cover",
                    flex: "none",
                  }}
                />
                <span style={{ display: "flex", flexDirection: "column", gap: 3, minWidth: 0 }}>
                  <small style={{ color: "var(--sky-hi)", fontSize: 11.5, fontFamily: "var(--font-display)" }}>
                    主线篇章 · № {cid}
                  </small>
                  <strong style={{ fontFamily: "var(--font-display)", fontSize: 16, lineHeight: 1.2 }}>
                    {story.title}
                  </strong>
                  <small style={{ color: "var(--on-night-3)", fontSize: 12 }}>
                    {story.subtitle}
                  </small>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {active && (
        <InteractiveDemo
          key={`${active.kind}-${active.id}-${deckMode}`}
          eventId={active.kind === "dynamic" ? active.id : undefined}
          storyId={active.kind === "story" ? active.id : undefined}
          nature={active.kind === "story" ? "story" : active.nature}
          mode={deckMode}
          onCloseOverride={() => setActive(null)}
        />
      )}
    </div>
  );
}

const meta: Meta<typeof EventStage> = {
  title: "V7 Journey/EventStageModal",
  component: EventStage,
  parameters: {
    layout: "fullscreen",
  },
};

export default meta;
type Story = StoryObj<typeof EventStage>;

export const All38EventsGallery: Story = {
  render: () => <AllEventsExplorer />,
};

export const BiskyTrialIntro: Story = {
  name: "比斯吉的试炼 · 初次会面",
  render: () => (
    <InteractiveDemo
      eventId="story_bisky_trial"
      storyId="story_bisky_trial"
      nature="story"
      mode="starter"
      mapSiteId="nen_arena"
    />
  ),
};

export const AntokibaRpsInvite: Story = {
  render: () => <InteractiveDemo eventId="antokiba_rps_invite" />,
};

export const BubbleHorseMeadow: Story = {
  render: () => <InteractiveDemo eventId="bubble_horse_meadow" />,
};

export const RadioRatArmor: Story = {
  render: () => <InteractiveDemo eventId="radio_rat_armor" />,
};

export const SoufrabiLighthouseDodgeball: Story = {
  render: () => <InteractiveDemo eventId="soufrabi_lighthouse_dodgeball" />,
};

export const AntokibaSpaghettiFeast: Story = {
  render: () => <InteractiveDemo eventId="antokiba_spaghetti_feast" />,
};

export const AiaiCityOfLove: Story = {
  render: () => <InteractiveDemo eventId="aiai_city_of_love" />,
};

export const SickVillageCharity: Story = {
  render: () => <InteractiveDemo eventId="sick_village_charity" />,
};

export const AffixForgeDoctor: Story = {
  render: () => <InteractiveDemo eventId="crazy_doctor_clinic" />,
};

export const AngelGraceNoParallax: Story = {
  render: () => <InteractiveDemo eventId="angel_grace" />,
};

export const BiskyBluePlanetEgg: Story = {
  render: () => <InteractiveDemo eventId="bisky_master_camp" />,
};

export const BlackMarketTruthSwordEgg: Story = {
  render: () => <InteractiveDemo eventId="black_market_caskets" />,
};

export const HollowTwoStepGreed: Story = {
  render: () => <InteractiveDemo eventId="hollow_echo" />,
};

export const BomberTwistDilemma: Story = {
  render: () => <InteractiveDemo eventId="bomber_handshake" nature="negative" />,
};

export const DoriasTripleDice: Story = {
  render: () => <InteractiveDemo eventId="dorias_triple_dice" />,
};
