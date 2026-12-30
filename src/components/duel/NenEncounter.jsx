import { SoulEscapeButton } from "./SoulEscapeButton.jsx";
import React from "react";
import { useI18n } from "../../i18n/react.jsx";
import ArenaApp from "../../../experiments/nen-arena/ArenaApp.jsx";
import { Face, Reference, Panel, Sound, Primary } from "../../../experiments/nen-arena/Shared.jsx";
import { EQUIPMENT } from "../../../experiments/nen-arena/progress.js";
import { byId } from "../../../experiments/nen-arena/roster.js";
import { opponentAlias } from "../../../experiments/nen-arena/catchup.js";
import { card, portraits, stadium, openingPose } from "../../../experiments/nen-arena/art.js";
import { firstLiveGear, liveRally } from "../../domain/rhythm-battle.js";

function stageForView(view) {
  const stage = byId(opponentAlias[view.npcId] || view.npcId);
  return { ...stage, person: stage.name, portrait: portraits[stage.face] };
}

function Preview({ app }) {
  const { t } = useI18n();
  const { view, pending } = app.state;
  const stage = stageForView(view);
  const equipment = view.rhythm ? view.rhythm.gear : firstLiveGear(view.activeArmory);
  const gear = EQUIPMENT.find((e) => e.id === equipment);
  const bowArrows = Math.max(0, Number(view.player?.bowArrows) || 0);
  return (
    <main className="na na-page-brief" data-page="brief" lang="zh-CN">
      <div className="na-wrap">
        <header className="na-nav">
          <button className="na-link" onClick={app.home} disabled={pending}>
            返回小岛
          </button>
          <Sound app={app} />
        </header>
        <div className="na-content">
          <section className="na-brief na-paper">
            <div className="na-brief-scene" style={{ backgroundImage: "url(" + stadium + ")" }}>
              <span className="na-tag">{stage.moves.length} 种招式</span>
              <Face who={stage} pose={openingPose(stage)} />
              <p>{stage.line}</p>
            </div>
            <div className="na-brief-info">
              <div className="na-place">{t(view.fromArena ? "战斗场实战" : "咒语实战")} · 第 {view.turn} / 3 段</div>
              <h1>{stage.name}</h1>
              <Reference stage={stage} />
              <p className="na-rules">
                看招后有 {stage.read / 1000} 秒起手。击溃对方可出一张进攻牌，失守时可防守或硬接。
                连胜三段或夺光对手的卡即可获胜。实战消耗自己的咒语。
              </p>
              {gear && (
                <p className="na-rules">
                  {card(gear.id).name} · {gear.text}
                  {gear.id === "086" && bowArrows > 0 ? ` 开战后可耗 1 支箭安全脱身（余 ${bowArrows} 支）。` : ""}
                </p>
              )}
              {gear?.id !== "086" && bowArrows > 0 && (
                <p className="na-rules">
                  {card("086").name} · 开战后可耗 1 支箭带战利品安全脱身（余 {bowArrows} 支）。
                </p>
              )}
              <Primary action="begin-live" onClick={app.start}>
                {pending ? "正在准备" : view.rhythm ? "继续对决" : "开始对决"}
              </Primary>
              {!view.rhythm && app.props.onPractice && (
                <button className="na-link" disabled={pending} onClick={app.props.onPractice}>
                  {app.props.dreamMirror ? t("入梦演练这位对手（S03）") : t("先回比斯吉教学课热身")}
                </button>
              )}
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}

// The adventure controller keeps the music running through the one-card
// window. The same arena pad, animations and input clock drive each phrase.
export const nenEncounter = {
  stage: stageForView,
  create: (view, origin) => liveRally(view.npcId, view.rhythm, view.turn, origin),
  render(app) {
    if (app.state.screen === "home") return <Preview app={app} />;
    return (
      <ArenaApp
        key={app.state.view.turn}
        initialMuted={app.state.muted}
        duel={{
          rally: app.rally,
          music: app.music,
          view: app.state.view,
          score: app.end,
          home: app.home,
          mute: app.mute,
          fleeBow: app.fleeBow,
          fleeSoul: app.fleeSoul,
          pending: app.state.pending,
          reviewOpen: app.state.reviewOpen,
          reviewHistory: app.reviewHistory,
          onOpenReview: app.openReview,
          onCloseReview: app.closeReview,
        }}
      />
    );
  },
  pause(app) {
    return (
      <div className="na">
        <Panel label="对战暂停" close={app.resume}>
          <p>每段结束只能出一张牌，或者选择空手奇袭、硬接。两次失守会失去战利品。</p>
          <Reference stage={stageForView(app.state.view)} />
          <div className="na-pause-actions">
            <button className="na-link" disabled={app.state.pending} onClick={app.home}>
              返回小岛
            </button>
            <SoulEscapeButton className="na-link" player={app.state.view?.player} onAttempt={app.fleeSoul} pending={app.state.pending} />
            {Number(app.state.view?.player?.bowArrows) > 0 && (
              <button
                className="na-link"
                disabled={app.state.pending}
                onClick={(e) => app.fleeBow(e.currentTarget)}
              >
                挫折之箭脱身（×{app.state.view.player.bowArrows}）
              </button>
            )}
            <Primary action="resume" onClick={app.resume}>
              继续
            </Primary>
          </div>
        </Panel>
      </div>
    );
  },
};
