import React from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import IslandMap from "./IslandMap";
import RpsTournamentModal from "./RpsTournamentModal";
import DodgeballArenaModal from "./DodgeballArenaModal";
import MapMinigameModal from "./MapMinigameModal";
import StereoDetailFace from "./StereoDetailFace";
import { useCoinPurse } from "./CoinFxLayer";
import { CARD_CATALOG_BY_ID } from "../domain/cards-catalog.ts";
import { celebrateCoins } from "../utils/coin-fx.js";
import { getParallaxCardAsset } from "../utils/parallax-cards.ts";
import { stereoAction } from "../utils/stereo-motion.js";
import {
  buildIslandMapView,
  createEmptyIslandMapState,
  isGenericMinigameSiteId,
  playAntokibaRpsRound,
  playMapMinigameStep,
  startAntokibaRpsMatch,
  startMapMinigameMatch,
  unlockIslandMapState,
  type IslandMapState,
  type MapMinigameSiteId,
  type RpsHand,
} from "../domain/island-map.ts";
import "../styles/tokens.css";
import "../styles/shell.css";
import "../styles/adventure.css";
import "../styles/parallax-card.css";
import "../styles/island-map.css";

const EIGHT_ROUND_WINS: ReadonlyArray<{ hand: RpsHand; rand: number }> = [
  { hand: "paper", rand: 0.05 },
  { hand: "rock", rand: 0.5 },
  { hand: "scissors", rand: 0.8 },
  { hand: "paper", rand: 0.05 },
  { hand: "scissors", rand: 0.8 },
  { hand: "paper", rand: 0.05 },
  { hand: "paper", rand: 0.05 },
  { hand: "scissors", rand: 0.8 },
];

function winAllEightRpsRounds(state: IslandMapState): IslandMapState {
  let s = startAntokibaRpsMatch(state, Date.now()).state;
  for (const step of EIGHT_ROUND_WINS) {
    s = playAntokibaRpsRound(s, step.hand, { random: () => step.rand }).state;
  }
  return s;
}

function advanceRpsToRound(state: IslandMapState, targetRound: number): IslandMapState {
  let s = startAntokibaRpsMatch(state, Date.now()).state;
  const count = Math.max(0, Math.min(EIGHT_ROUND_WINS.length - 1, targetRound - 1));
  for (let i = 0; i < count; i += 1) {
    const step = EIGHT_ROUND_WINS[i];
    s = playAntokibaRpsRound(s, step.hand, { random: () => step.rand }).state;
  }
  return s;
}

function LiveIslandMapDemo({
  unlockMode = "all",
  preChampionAll = false,
}: {
  unlockMode?: "all" | "partial" | "locked";
  preChampionAll?: boolean;
}) {
  const [mapState, setMapState] = React.useState<IslandMapState>(() => {
    if (unlockMode === "locked") return createEmptyIslandMapState();
    let s =
      unlockMode === "partial"
        ? unlockIslandMapState(unlockIslandMapState(createEmptyIslandMapState(), Date.now(), "antokiba_rps"), Date.now(), "soufrabi_dodgeball")
        : unlockIslandMapState(createEmptyIslandMapState(), Date.now(), "all");
    if (preChampionAll) {
      s = winAllEightRpsRounds(s);
      s = startMapMinigameMatch(s, "soufrabi_dodgeball").state;
      s = playMapMinigameStep(s, "soufrabi_dodgeball", "brace").state;
      s = playMapMinigameStep(s, "soufrabi_dodgeball", "cut").state;
      s = playMapMinigameStep(s, "soufrabi_dodgeball", "team_absorb").state;
    }
    return s;
  });
  const [coins, setCoins] = React.useState(240);
  const heldCoins = useCoinPurse();
  const displayedCoins = Math.max(0, coins - heldCoins);
  const [notice, setNotice] = React.useState("");

  const view = React.useMemo(
    () => buildIslandMapView(mapState, { ownedCardIds: new Set(["022", "1015", "011", "083"]) }),
    [mapState],
  );

  return (
    <div style={{ minHeight: "100vh", padding: "28px 18px 60px", background: "var(--night-800)" }}>
      {notice && (
        <div
          style={{
            maxWidth: 1040,
            margin: "0 auto 14px",
            padding: "10px 14px",
            borderRadius: "var(--r-md)",
            border: "var(--line-thin) solid var(--sun)",
            background: "var(--panel-2)",
            color: "var(--sun-hi)",
            fontSize: 13.5,
          }}
        >
          {notice}
        </div>
      )}
      <IslandMap
        islandMap={view}
        byId={CARD_CATALOG_BY_ID}
        coins={displayedCoins}
        onStartRps={async () => {
          const started = startAntokibaRpsMatch(mapState, Date.now());
          setMapState(started.state);
          return { match: started.match };
        }}
        onPlayRps={async (hand: RpsHand, from?: Element | DOMRect | { x: number; y: number } | null) => {
          const res = playAntokibaRpsRound(mapState, hand, { now: Date.now(), random: Math.random });
          setMapState(res.state);
          const rewardCoins = Math.round(Number(res.reward?.coins) || 0);
          if (rewardCoins > 0) {
            setCoins((c) => c + rewardCoins);
            void celebrateCoins({ amount: rewardCoins, from });
          }
          if (res.wonTournament && res.reward?.firstTimeChampion) {
            setNotice("八轮全胜制霸！解锁成就「安多奇拔猜拳王」与唯一地图限定立体动画全幅「083 真实之剑」（卡包无法抽到）！");
          }
          return res;
        }}
        onStartMinigame={async (siteId: string) => {
          if (!isGenericMinigameSiteId(siteId)) return {};
          const started = startMapMinigameMatch(mapState, siteId, { now: Date.now(), random: Math.random });
          setMapState(started.state);
          return { match: started.match };
        }}
        onPlayMinigame={async (
          siteId: string,
          choice: string,
          from?: Element | DOMRect | { x: number; y: number } | null,
        ) => {
          if (!isGenericMinigameSiteId(siteId)) return {};
          const res = playMapMinigameStep(mapState, siteId, choice, { now: Date.now(), random: Math.random });
          setMapState(res.state);
          const rewardCoins = Math.round(Number(res.reward?.coins) || 0);
          if (rewardCoins > 0) {
            setCoins((c) => c + rewardCoins);
            void celebrateCoins({ amount: rewardCoins, from });
          }
          if (res.won && res.reward?.firstTimeChampion) {
            setNotice(`挑战通关！已解锁专属地图成就与原著奖品卡牌 № ${res.reward.canonCardId}！`);
          }
          return res;
        }}
        onOpenShop={() => setNotice("已触发传送：前往玛莎多拉魔法商店 (#shop)")}
        onInspectCard={(card: { number: string; name: string }, variant: string) =>
          setNotice(`正在鉴赏卡牌：№ ${card.number} ${card.name}（${variant === "stereo" ? "立体动画全幅" : "全幅异画"}）`)
        }
      />
    </div>
  );
}

function StandaloneRpsDemo({
  forceChampion = false,
  startRound = 1,
}: {
  forceChampion?: boolean;
  startRound?: number;
}) {
  const [mapState, setMapState] = React.useState<IslandMapState>(() => {
    const unlocked = unlockIslandMapState(createEmptyIslandMapState(), Date.now(), "antokiba_rps");
    if (forceChampion) return winAllEightRpsRounds(unlocked);
    if (startRound > 1) return advanceRpsToRound(unlocked, startRound);
    return startAntokibaRpsMatch(unlocked, Date.now()).state;
  });
  const [coins, setCoins] = React.useState(240);
  const heldCoins = useCoinPurse();
  const displayedCoins = Math.max(0, coins - heldCoins);
  const [closed, setClosed] = React.useState(false);

  const view = React.useMemo(
    () => buildIslandMapView(mapState, { ownedCardIds: new Set(["022", "1015", "011"]) }),
    [mapState],
  );

  if (closed) {
    return (
      <div style={{ padding: 40, textAlign: "center", color: "var(--cream)" }}>
        <p>已离开安多奇拔每日猜拳擂台。</p>
        <button
          type="button"
          className="gi-btn"
          onClick={() => {
            const started = startAntokibaRpsMatch(mapState, Date.now());
            setMapState(started.state);
            setClosed(false);
          }}
        >
          重新登台
        </button>
      </div>
    );
  }

  return (
    <RpsTournamentModal
      match={view.rps.activeMatch}
      rpsStats={view.rps}
      byId={CARD_CATALOG_BY_ID}
      coins={displayedCoins}
      onStart={async () => {
        const started = startAntokibaRpsMatch(mapState, Date.now());
        setMapState(started.state);
        return { match: started.match };
      }}
      onPlay={async (hand: RpsHand, from?: Element | DOMRect | { x: number; y: number } | null) => {
        const res = playAntokibaRpsRound(mapState, hand, { now: Date.now(), random: Math.random });
        setMapState(res.state);
        const rewardCoins = Math.round(Number(res.reward?.coins) || 0);
        if (rewardCoins > 0) {
          setCoins((c) => c + rewardCoins);
          void celebrateCoins({ amount: rewardCoins, from });
        }
        return res;
      }}
      onClose={() => setClosed(true)}
    />
  );
}

function StandaloneDodgeballDemo({ autoStart = false }: { autoStart?: boolean }) {
  const [mapState, setMapState] = React.useState<IslandMapState>(() => {
    const unlocked = unlockIslandMapState(createEmptyIslandMapState(), Date.now(), "soufrabi_dodgeball");
    return startMapMinigameMatch(unlocked, "soufrabi_dodgeball", { now: Date.now() }).state;
  });
  const [coins, setCoins] = React.useState(240);
  const heldCoins = useCoinPurse();
  const displayedCoins = Math.max(0, coins - heldCoins);
  const [closed, setClosed] = React.useState(false);

  if (closed) {
    return (
      <div style={{ padding: 40, textAlign: "center", color: "var(--cream)" }}>
        <p>已离开寿富拉比躲避球场。</p>
        <button
          type="button"
          className="gi-btn"
          onClick={() => {
            const started = startMapMinigameMatch(mapState, "soufrabi_dodgeball", { now: Date.now() });
            setMapState(started.state);
            setClosed(false);
          }}
        >
          重返球场
        </button>
      </div>
    );
  }

  return (
    <DodgeballArenaModal
      match={mapState.minigames.soufrabi_dodgeball?.activeMatch}
      byId={CARD_CATALOG_BY_ID}
      coins={displayedCoins}
      autoStart={autoStart}
      onStart={async () => {
        const started = startMapMinigameMatch(mapState, "soufrabi_dodgeball", { now: Date.now() });
        setMapState(started.state);
        return { match: started.match };
      }}
      onPlay={async (_sid, choice, from) => {
        const res = playMapMinigameStep(mapState, "soufrabi_dodgeball", choice, { now: Date.now() });
        setMapState(res.state);
        const rewardCoins = Math.round(Number(res.reward?.coins) || 0);
        if (rewardCoins > 0) {
          setCoins((c) => c + rewardCoins);
          void celebrateCoins({ amount: rewardCoins, from });
        }
        return res;
      }}
      onClose={() => setClosed(true)}
    />
  );
}

function StandaloneGenericMinigameDemo({
  siteId,
}: {
  siteId: Exclude<MapMinigameSiteId, "antokiba_rps">;
}) {
  const [mapState, setMapState] = React.useState<IslandMapState>(() => {
    const unlocked = unlockIslandMapState(createEmptyIslandMapState(), Date.now(), siteId);
    return startMapMinigameMatch(unlocked, siteId, { now: Date.now(), random: () => 0.25 }).state;
  });
  const [coins, setCoins] = React.useState(240);
  const heldCoins = useCoinPurse();
  const displayedCoins = Math.max(0, coins - heldCoins);
  const [closed, setClosed] = React.useState(false);

  if (closed) {
    return (
      <div style={{ padding: 40, textAlign: "center", color: "var(--cream)" }}>
        <button
          type="button"
          className="gi-btn"
          onClick={() => {
            const started = startMapMinigameMatch(mapState, siteId, { now: Date.now(), random: Math.random });
            setMapState(started.state);
            setClosed(false);
          }}
        >
          重新挑战
        </button>
      </div>
    );
  }

  return (
    <MapMinigameModal
      siteId={siteId}
      match={mapState.minigames[siteId]?.activeMatch}
      hasInsightBuff
      byId={CARD_CATALOG_BY_ID}
      coins={displayedCoins}
      onStart={async (sid) => {
        if (!isGenericMinigameSiteId(sid)) return {};
        const started = startMapMinigameMatch(mapState, sid, { now: Date.now(), random: Math.random });
        setMapState(started.state);
        return { match: started.match };
      }}
      onPlay={async (sid, choice, from) => {
        if (!isGenericMinigameSiteId(sid)) return {};
        const res = playMapMinigameStep(mapState, sid, choice, { now: Date.now(), random: Math.random });
        setMapState(res.state);
        const rewardCoins = Math.round(Number(res.reward?.coins) || 0);
        if (rewardCoins > 0) {
          setCoins((c) => c + rewardCoins);
          void celebrateCoins({ amount: rewardCoins, from });
        }
        return res;
      }}
      onClose={() => setClosed(true)}
    />
  );
}

function TruthSword083StereoShowcase() {
  const card = CARD_CATALOG_BY_ID.get("083")!;
  const asset = getParallaxCardAsset("083")!;
  const tap = stereoAction("083");
  return (
    <div
      style={{
        minHeight: "100vh",
        display: "grid",
        placeItems: "center",
        padding: 28,
        background: "var(--night-800)",
        color: "var(--cream)",
      }}
    >
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 16, maxWidth: 420, textAlign: "center" }}>
        <span className="gi-eyebrow">MAP EXCLUSIVE · NON-PACK STEREO FULL-ART</span>
        <h2 style={{ margin: 0, fontFamily: "var(--font-display)", fontSize: 28 }}>
          № 083 真实之剑 · 唯一地图限定立体动画全幅
        </h2>
        <div style={{ width: 320, aspectRatio: "680 / 950" }}>
          <StereoDetailFace card={card} asset={asset} flipped={false} />
        </div>
        <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.6, color: "var(--on-night-2)" }}>
          仅可通过安多奇拔每日猜拳大会八轮全胜夺冠获得，无法在任何卡包中抽取。移动鼠标观摩三层实景景深，轻点卡面即可触发专属动效「{tap}」。
        </p>
      </div>
    </div>
  );
}

const meta: Meta<typeof IslandMap> = {
  title: "V7 World/IslandMapAndRps",
  component: IslandMap,
  parameters: {
    layout: "fullscreen",
  },
};

export default meta;
type Story = StoryObj<typeof IslandMap>;

export const AdventureMapAll4Minigames: Story = {
  render: () => <LiveIslandMapDemo unlockMode="all" />,
};

export const AdventureMapProgressiveFog: Story = {
  render: () => <LiveIslandMapDemo unlockMode="partial" />,
};

export const AdventureMapTrophiesEarned: Story = {
  render: () => <LiveIslandMapDemo unlockMode="all" preChampionAll />,
};

export const TruthSword083ExclusiveStereo: Story = {
  render: () => <TruthSword083StereoShowcase />,
};

export const RpsChampionVictory083Stereo: Story = {
  render: () => <StandaloneRpsDemo forceChampion />,
};

export const Minigame1AntokibaDailyRps: Story = {
  render: () => <StandaloneRpsDemo />,
};

export const Minigame1RpsFinalRound8: Story = {
  render: () => <StandaloneRpsDemo startRound={8} />,
};

export const Minigame2SoufrabiDodgeball: Story = {
  render: () => <StandaloneDodgeballDemo />,
};

export const Minigame2DodgeballLiveAction: Story = {
  render: () => <StandaloneDodgeballDemo autoStart />,
};

export const Minigame3DoriasRiskDice: Story = {
  render: () => <StandaloneGenericMinigameDemo siteId="dorias_casino" />,
};

export const Minigame4LimeiroQuiz: Story = {
  render: () => <StandaloneGenericMinigameDemo siteId="limeiro_quiz" />,
};

export const AdventureMapLocked: Story = {
  render: () => <LiveIslandMapDemo unlockMode="locked" />,
};
