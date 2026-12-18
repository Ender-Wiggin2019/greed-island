import React, { useMemo, useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import DesignatedTrialModal from "../DesignatedTrialModal";
import DesignatedTrialGameRunner from "./DesignatedTrialGames";
import IslandMap from "../IslandMap";
import { CARD_CATALOG_BY_ID } from "../../domain/cards-catalog.ts";
import {
  DESIGNATED_CARD_TRIALS,
  STAGE_META,
  TRIAL_DEFEAT_CONSOLATION_LUCK,
  buildDesignatedTrialLaunchView,
  buildDiscoveredTrialsMapView,
  createEmptyDesignatedTrialsState,
  getDesignatedTrialSpec,
  startMapDesignatedTrialAttempt,
  type DesignatedTrialStage,
  type DesignatedTrialsState,
} from "../../domain/designated-trials.ts";
import {
  buildIslandMapView,
  createEmptyIslandMapState,
  unlockIslandMapState,
} from "../../domain/island-map.ts";
import "../../i18n/init.js";
import "../../style.css";
import "../../styles/tokens.css";
import "../../styles/shell.css";
import "../../styles/adventure.css";
import "../../styles/card-detail.css";
import "../../styles/parallax-card.css";
import "../../styles/island-map.css";
import "../../styles/designated-trials.css";

interface SingleTrialStoryProps {
  trialId: string;
  stage: DesignatedTrialStage;
  perkActive: boolean;
  directPlay?: boolean;
}

function buildMockLaunchView(trialId: string, stage: DesignatedTrialStage, perkActive: boolean) {
  const spec = getDesignatedTrialSpec(trialId) || DESIGNATED_CARD_TRIALS[0];
  const state = createEmptyDesignatedTrialsState();
  state.discovered = [spec.id];
  const clearedStage = (stage - 1) as 0 | 1 | 2;
  state.records[spec.id] = {
    discoveredAt: Date.now() - 60_000,
    clearedStage,
    lastFinishedAt: null,
    plays: clearedStage,
    wins: clearedStage,
  };
  const owned = new Set<string>(["022"]);
  if (perkActive && spec.perkCardId) owned.add(spec.perkCardId);
  return buildDesignatedTrialLaunchView(spec, {
    state,
    stage,
    facts: {
      uniqueOwned: 95,
      slotOwned: 80,
      eventsDone: 40,
      ownedCardIds: owned,
      catalogUnlocked: Array.from(owned),
    },
    now: Date.now(),
    isFirstEverTrial: stage === 1,
    fromJourney: stage === 1,
  });
}

function SingleTrialSandbox({ trialId, stage, perkActive, directPlay = false }: SingleTrialStoryProps) {
  const [curStage, setCurStage] = useState<DesignatedTrialStage>(stage);
  const [curPerk, setCurPerk] = useState<boolean>(perkActive);
  const [mode, setMode] = useState<"modal" | "direct">(directPlay ? "direct" : "modal");
  const [directOutcome, setDirectOutcome] = useState<"playing" | "win" | "fail">("playing");
  const [runKey, setRunKey] = useState(1);

  React.useEffect(() => { setCurStage(stage); }, [stage]);
  React.useEffect(() => { setCurPerk(perkActive); }, [perkActive]);

  const spec = getDesignatedTrialSpec(trialId) || DESIGNATED_CARD_TRIALS[0];
  const view = useMemo(
    () => buildMockLaunchView(spec.id, curStage, curPerk),
    [spec.id, curStage, curPerk],
  );

  return (
    <div style={{ maxWidth: 680, margin: "0 auto", display: "flex", flexDirection: "column", gap: 12 }}>
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          gap: 8,
          padding: "10px 12px",
          borderRadius: "var(--r-md)",
          border: "2px solid var(--on-night-line-2)",
          background: "var(--panel)",
        }}
      >
        <strong style={{ fontSize: 13, color: "var(--sun-hi)" }}>难度切换：</strong>
        {([1, 2, 3] as DesignatedTrialStage[]).map((s) => (
          <button
            key={s}
            type="button"
            className={"gi-btn gi-btn--sm" + (curStage === s ? "" : " gi-btn--night")}
            onClick={() => {
              setCurStage(s);
              setDirectOutcome("playing");
              setRunKey((k) => k + 1);
            }}
          >
            <span>第 {s} 关 · {STAGE_META[s].label}（{STAGE_META[s].rewardLabel}）</span>
          </button>
        ))}
        <button
          type="button"
          className={"gi-btn gi-btn--sm" + (curPerk ? " gi-btn--leaf" : " gi-btn--night")}
          onClick={() => {
            setCurPerk((p) => !p);
            setDirectOutcome("playing");
            setRunKey((k) => k + 1);
          }}
        >
          <span>原著增益：{curPerk ? "已开启" : "关闭"}</span>
        </button>
        <button
          type="button"
          className="gi-btn gi-btn--sm gi-btn--sea"
          onClick={() => {
            setMode((m) => (m === "modal" ? "direct" : "modal"));
            setDirectOutcome("playing");
            setRunKey((k) => k + 1);
          }}
        >
          <span>{mode === "modal" ? "切至直玩小游戏" : "切至完整弹窗体验"}</span>
        </button>
      </div>

      {mode === "modal" ? (
        <DesignatedTrialModal
          key={`${spec.id}-${curStage}-${curPerk}-${runKey}`}
          trial={view}
          byId={CARD_CATALOG_BY_ID}
          sandboxMode
          onResolve={async (_id, outcome, resolvedStage) => {
            const st = (resolvedStage || curStage) as DesignatedTrialStage;
            if (outcome === "win") {
              return {
                firstTimeClear: true,
                grantedCardId: spec.cardId,
                grantedVariant: STAGE_META[st].rewardVariant,
                grantedStereo: st === 3,
                effectParts: [spec.winEffect.summary],
              };
            }
            return {
              firstTimeClear: false,
              effectParts: [`奇运 +${TRIAL_DEFEAT_CONSOLATION_LUCK}`, `地图解锁「${spec.landmarkName}」`],
            };
          }}
        />
      ) : (
        <article className="dt-modal" style={{ margin: "0 auto" }}>
          <header className={"dt-hero is-accent-" + spec.accent}>
            <div className="dt-hero-top">
              <span className="dt-tier-chip"><span>{spec.landmarkName}</span></span>
              <span className={"dt-stage-chip is-stage-" + curStage}>{STAGE_META[curStage].label}</span>
              <span className="dt-pill" style={{ marginLeft: "auto" }}>奖励：{STAGE_META[curStage].rewardLabel}</span>
            </div>
            <p style={{ margin: 0, fontSize: 12.5, color: "var(--on-night-2)" }}>{spec.stageHints[curStage - 1]}</p>
          </header>
          <div className="dt-body">
            {directOutcome === "playing" ? (
              <DesignatedTrialGameRunner
                key={`${spec.id}-${curStage}-${curPerk}-${runKey}`}
                gameKind={spec.gameKind}
                difficulty={curStage}
                perkActive={curPerk}
                onWin={() => setDirectOutcome("win")}
                onFail={() => setDirectOutcome("fail")}
              />
            ) : (
              <div className={"dt-result " + (directOutcome === "win" ? "is-victory" : "is-defeat")}>
                <span className={"dt-stamp " + (directOutcome === "win" ? "is-victory" : "is-defeat")}>
                  {directOutcome === "win" ? `通关！获得「${STAGE_META[curStage].rewardLabel}」` : "挑战失败（进入地图 10 分钟休整）"}
                </span>
                <p className="dt-result-line">{directOutcome === "win" ? spec.victoryLine : spec.retryLine}</p>
                <div className="dt-result-actions">
                  <button
                    type="button"
                    className="gi-btn gi-btn--lg dt-primary-btn"
                    onClick={() => {
                      setDirectOutcome("playing");
                      setRunKey((k) => k + 1);
                    }}
                  >
                    <span>再来一局</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </article>
      )}
    </div>
  );
}

function All13ArcadePlayground() {
  const [selectedId, setSelectedId] = useState(DESIGNATED_CARD_TRIALS[0].id);
  const [stage, setStage] = useState<DesignatedTrialStage>(1);
  const [perkActive, setPerkActive] = useState(false);

  return (
    <div className="dt-arcade-layout">
      <aside
        style={{
          display: "flex",
          flexDirection: "column",
          gap: 6,
          padding: 12,
          borderRadius: "var(--r-lg)",
          border: "2.5px solid var(--ink-900)",
          background: "var(--panel)",
          boxShadow: "var(--pop-2)",
        }}
      >
        <strong style={{ fontFamily: "var(--font-display)", fontSize: 16, color: "var(--sun-hi)", marginBottom: 4 }}>
          全部 12 款秘境小游戏
        </strong>
        {DESIGNATED_CARD_TRIALS.map((trial, idx) => {
          const active = trial.id === selectedId;
          const card = CARD_CATALOG_BY_ID.get(trial.cardId);
          return (
            <button
              key={trial.id}
              type="button"
              onClick={() => setSelectedId(trial.id)}
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "flex-start",
                gap: 2,
                padding: "8px 10px",
                borderRadius: "var(--r-sm)",
                border: active ? "2px solid var(--ink-900)" : "1.5px solid var(--on-night-line-2)",
                background: active ? "var(--sun)" : "var(--night-900)",
                color: active ? "var(--ink-900)" : "var(--on-night)",
                textAlign: "left",
                cursor: "pointer",
              }}
            >
              <span style={{ fontSize: 12.5, fontWeight: 800 }}>
                {idx + 1}. {trial.landmarkName} · {trial.mechanicTitle.split(" · ")[0]}
              </span>
              <small style={{ fontSize: 11, opacity: 0.82 }}>
                № {trial.cardNumber} {card?.name || ""}（{trial.winEffect.summary}）
              </small>
            </button>
          );
        })}
      </aside>

      <SingleTrialSandbox
        key={selectedId}
        trialId={selectedId}
        stage={stage}
        perkActive={perkActive}
      />
    </div>
  );
}

function SecretLandmarksOnMapDemo() {
  const [coins, setCoins] = useState(260);
  const [uniqueOwned, setUniqueOwned] = useState(64);
  const [now, setNow] = useState(() => Date.now());
  const [trialsState, setTrialsState] = useState<DesignatedTrialsState>(() => {
    const base = createEmptyDesignatedTrialsState();
    const t = Date.now();
    base.discovered = [
      "trial_046_gold_dust",
      "trial_053_white_beetle",
      "trial_077_beauty_emerald",
      "trial_015_fickle_genie",
    ];
    base.completed = ["trial_046_gold_dust", "trial_077_beauty_emerald"];
    base.records = {
      trial_046_gold_dust: { discoveredAt: t - 900_000, clearedStage: 1, lastFinishedAt: t - 700_000, plays: 1, wins: 1 },
      trial_053_white_beetle: { discoveredAt: t - 120_000, clearedStage: 0, lastFinishedAt: t - 90_000, plays: 1, wins: 0 },
      trial_077_beauty_emerald: { discoveredAt: t - 1_500_000, clearedStage: 2, lastFinishedAt: t - 800_000, plays: 3, wins: 2 },
      trial_015_fickle_genie: { discoveredAt: t - 30_000, clearedStage: 0, lastFinishedAt: null, plays: 0, wins: 0 },
    };
    return base;
  });
  const [activeTrial, setActiveTrial] = useState<ReturnType<typeof buildDesignatedTrialLaunchView> | null>(null);
  const [banner, setBanner] = useState("示例存档已发现 4 处秘境：幽林巨巢处于 10 分钟休整 CD（可付费加赛），翡翠古矿已解锁宗师第 3 关（立体全幅）！");

  React.useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const facts = useMemo(
    () => ({
      uniqueOwned,
      slotOwned: Math.round(uniqueOwned * 0.75),
      eventsDone: 35,
      ownedCardIds: new Set(["022", "046", "077", "1004", "1033"]),
      catalogUnlocked: ["022", "046", "077", "1004", "1033"],
      catalogAltUnlocked: ["077"],
      catalogStereoUnlocked: [],
    }),
    [uniqueOwned],
  );

  const mapView = useMemo(() => {
    const m = unlockIslandMapState(createEmptyIslandMapState(), now, "antokiba_rps");
    return buildIslandMapView(m, { ownedCardIds: facts.ownedCardIds });
  }, [facts.ownedCardIds, now]);

  const discoveredTrials = useMemo(
    () => buildDiscoveredTrialsMapView(trialsState, { facts, now }),
    [trialsState, facts, now],
  );

  return (
    <div style={{ maxWidth: 1080, margin: "0 auto", display: "flex", flexDirection: "column", gap: 12 }}>
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 10,
          padding: "10px 14px",
          borderRadius: "var(--r-md)",
          border: "2px solid var(--sun)",
          background: "var(--panel-2)",
          fontSize: 13,
        }}
      >
        <span>{banner}</span>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <span className="dt-pill is-good">金币 {coins}</span>
          <span className="dt-pill is-ready">图鉴 {uniqueOwned} 种</span>
          <button
            type="button"
            className="gi-btn gi-btn--sm gi-btn--paper"
            onClick={() => setUniqueOwned((n) => (n >= 92 ? 36 : 92))}
          >
            <span>{uniqueOwned >= 92 ? "切回中期图鉴(36)" : "拉满图鉴解锁全 3 关(92)"}</span>
          </button>
        </div>
      </div>

      <IslandMap
        islandMap={mapView}
        discoveredTrials={discoveredTrials}
        byId={CARD_CATALOG_BY_ID}
        coins={coins}
        now={now}
        onLaunchTrial={async (trialId: string, stage: DesignatedTrialStage, retry: any) => {
          const started = startMapDesignatedTrialAttempt(trialsState, trialId, stage, {
            now,
            coins,
            retry,
            facts,
          });
          setTrialsState(started.state);
          if (started.cost > 0) setCoins((c) => c - started.cost);
          setActiveTrial(
            buildDesignatedTrialLaunchView(started.trial, {
              state: started.state,
              stage: started.stage,
              facts,
              now,
              fromJourney: false,
            }),
          );
        }}
      />

      {activeTrial && (
        <DesignatedTrialModal
          trial={activeTrial}
          byId={CARD_CATALOG_BY_ID}
          onResolve={async (trialId: string, outcome: "win" | "fail" | "postpone", rawStage?: number) => {
            const stage = (rawStage === 3 ? 3 : rawStage === 2 ? 2 : 1) as DesignatedTrialStage;
            const spec = getDesignatedTrialSpec(trialId)!;
            const finishNow = Date.now();
            setTrialsState((prev) => {
              const next: DesignatedTrialsState = structuredClone(prev);
              const rec = next.records[trialId] || { discoveredAt: finishNow, clearedStage: 0, lastFinishedAt: null, plays: 0, wins: 0 };
              rec.plays += 1;
              rec.lastFinishedAt = finishNow;
              if (outcome === "win") {
                rec.wins += 1;
                if (stage > rec.clearedStage) rec.clearedStage = stage;
                if (!next.completed.includes(trialId)) next.completed.push(trialId);
              }
              next.records[trialId] = rec;
              next.activeAttempt = null;
              return next;
            });
            if (outcome === "win") {
              setCoins((c) => c + spec.winEffect.coins);
              setBanner(`通关「${spec.landmarkName} · ${STAGE_META[stage].label}」！获得 ${STAGE_META[stage].rewardLabel} 与 ${spec.winEffect.summary}，已进入 10 分钟休整 CD。`);
              return {
                firstTimeClear: true,
                grantedCardId: spec.cardId,
                grantedVariant: STAGE_META[stage].rewardVariant,
                grantedStereo: stage === 3,
                effectParts: [spec.winEffect.summary],
              };
            }
            setBanner(`「${spec.landmarkName}」挑战惜败，进入 10 分钟休整 CD（可在地图付费加赛）。`);
            return { firstTimeClear: false, effectParts: [`「${spec.landmarkName}」进入 10 分钟休整`] };
          }}
          onClose={() => setActiveTrial(null)}
        />
      )}
    </div>
  );
}

const meta: Meta<SingleTrialStoryProps> = {
  title: "Adventure/Secret Landmark Trials (12 Mini-Games)",
  component: SingleTrialSandbox,
  argTypes: {
    trialId: {
      control: "select",
      options: DESIGNATED_CARD_TRIALS.map((t) => t.id),
    },
    stage: {
      control: "inline-radio",
      options: [1, 2, 3],
    },
    perkActive: { control: "boolean" },
    directPlay: { control: "boolean" },
  },
  args: {
    trialId: "trial_046_gold_dust",
    stage: 1,
    perkActive: false,
    directPlay: false,
  },
};

export default meta;
type Story = StoryObj<SingleTrialStoryProps>;

/** All 12 mini-games in one unified arcade playground with live 3-stage & perk switches. */
export const All12MiniGamesArcade: Story = {
  name: "00 · 全部 12 款小游戏总览试玩台",
  render: () => <All13ArcadePlayground />,
};

/** Interactive Island Map demo showing discovered Secret Landmarks, 3 stages & 10-min cooldowns. */
export const SecretLandmarksOnMap: Story = {
  name: "00 · 地图秘境三档难度与 10 分钟冷却演练",
  render: () => <SecretLandmarksOnMapDemo />,
};

export const Trial046GoldDust: Story = {
  name: "01 · 046 沐金阁（三波轻柔收集金粉）",
  args: { trialId: "trial_046_gold_dust", stage: 1 },
};

export const Trial053WhiteBeetle: Story = {
  name: "02 · 053 幽林巨巢（黄昏绝息潜行）",
  args: { trialId: "trial_053_white_beetle", stage: 1 },
};

export const Trial054PhoenixMoth: Story = {
  name: "03 · 054 老橡树林（瞬移月环截光）",
  args: { trialId: "trial_054_phoenix_moth", stage: 1 },
};

export const Trial079RainbowDiamond: Story = {
  name: "04 · 079 棱镜工坊（三幕七彩棱镜折射）",
  args: { trialId: "trial_079_rainbow_diamond", stage: 1 },
};

export const Trial008WondrousPond: Story = {
  name: "05 · 008 山涧秘池（三段控漂搏鱼）",
  args: { trialId: "trial_008_wondrous_pond", stage: 1 },
};

export const Trial035ChameleonCat: Story = {
  name: "06 · 035 迷雾竹林（凝眼打地鼠破幻 ★新版）",
  args: { trialId: "trial_035_chameleon_cat", stage: 1 },
};

export const Trial099MaidPanda: Story = {
  name: "07 · 099 阳光托儿所（三线手忙脚乱大管家 ★重做）",
  args: { trialId: "trial_099_maid_panda", stage: 1 },
};

export const Trial031PostcardDead: Story = {
  name: "08 · 031 暮色邮局（彼岸邮戳回响）",
  args: { trialId: "trial_031_postcard_dead", stage: 1 },
};

export const Trial005SpiritCave: Story = {
  name: "09 · 005 无名白漆洞（5×5/6×6 暗室迷窟）",
  args: { trialId: "trial_005_spirit_cave", stage: 1 },
};

export const Trial077BeautyEmerald: Story = {
  name: "10 · 077 翡翠古矿（三层念视透晶雕琢）",
  args: { trialId: "trial_077_beauty_emerald", stage: 1 },
};

export const Trial092ShadowTicket: Story = {
  name: "11 · 092 暗夜宅邸（三更精准防壁守夜）",
  args: { trialId: "trial_092_shadow_ticket", stage: 1 },
};

export const Trial015FickleGenie: Story = {
  name: "12 · 015 云巅旧灯台（擦灯+狂点手速唤魔神 ★新版）",
  args: { trialId: "trial_015_fickle_genie", stage: 1 },
};
