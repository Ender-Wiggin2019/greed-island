import { SoulEscapeButton } from "../../src/components/duel/SoulEscapeButton.jsx";
import { Grade } from "./Records.jsx";
import React from "react";
import {
  ArenaGlyph as Glyph,
  ArenaSticker,
  BeatSticker,
  CourtSticker,
  FinaleGlyph,
  GyoFigure,
  NenGlyph,
  GreedRingGlyph,
} from "../../src/components/IslandGlyphs.jsx";
import { BASE, SKILLS, SEQUENCES, buttonsFor, recipe, LADDER, byId } from "./roster.js";
import { BOSS_ACCENTS, combatSpeech } from "./dialogue.js";
import { attackPower } from "./reserve.js";
import { livePhases } from "./engine.js";
import { EQUIPMENT } from "./progress.js";
import { THREATS } from "./trial.js";
import { back, canyon, stadium, lighthouse, card, cardArt, fullArt, openingPose, nextPortraitSheets } from "./art.js";
import { Face, Sound, Panel, Primary, Reference } from "./Shared.jsx";
import { BattleReview } from "../../src/components/duel/BattleReview.jsx";
import { BattleStatusDetails, BattleStatusList } from "../../src/components/duel/BattleStatusDetails.jsx";

function Bars({ n, total, self, threat = 0 }) {
  return (
    <div className={"na-bar" + (self ? " self" : "")}>
      {Array.from({ length: total }, (_, i) => (
        <i key={i} className={i >= n ? "" : i >= n - threat ? "full threatened" : "full"} />
      ))}
    </div>
  );
}

function Status({ app, r, trial, onStatus }) {
  const duel = app.props?.duel;
  const s = r.stage;
  const { mode, round, damage, wins } = trial;
  const lesson = mode === "lesson";
  const ladder = mode === "ladder";
  const yours = r.guardLeft;
  const power = livePhases.includes(r.phase) ? attackPower(r.move) : 0;
  const covered = r.aura === 2 || (r.gear === "085" && !r.armorUsed);
  const threat = covered ? 0 : Math.max(0, power - Number(r.presses[0]?.key === "ten"));
  const atRisk = !covered && (yours === 1 || (threat > 0 && threat >= yours));
  const theirs = s.need - r.progress;
  const label = r.guide
    ? "示范 " + Math.min(r.step + 1, s.teach.length) + " / " + s.teach.length
    : s.boss
      ? "灯塔 · " + (s.wave === 2 ? "二阶段" : "一阶段")
      : ladder
        ? "第 " + Math.min(wins + 1, LADDER.length) + " 擂"
        : lesson
          ? (trial.practice ? "练习 " : "考验 ") + s.code
          : trial.practice
            ? "练习 " + round
            : "第 " + round + " 段";
  return (
    <header className="na-hud">
      <div className="na-hud-line">
        <div className="na-info">
          <span className="na-round">{label}</span>
          <h1>{s.name}</h1>
          {r.guide ? (
            <button className="na-skip" onClick={app.challenge}>
              跳过示范
            </button>
          ) : (
            <span className="na-wins">
              {!lesson && !s.boss && (
                <>
                  {mode === "live" ? "旅途" : <Glyph name="trophy" size={16} />}
                  {wins} / {trial.goal}
                </>
              )}
            </span>
          )}
        </div>
        <div className="na-tools">
          {r.gear && (
            <span
              className={"na-worn" + (r.gear === "085" && r.armorUsed ? " spent" : "")}
              title={card(r.gear).name}
              data-worn={r.gear}
            >
              <img
                src={cardArt(r.gear)}
                alt={card(r.gear).name + (r.gear === "085" && r.armorUsed ? " 已消耗" : "")}
              />
            </span>
          )}
          <span className="na-tempo">
            <NenGlyph name="music" size={17} />
            {s.bpm}
          </span>
          <Sound app={app} />
          {duel?.onOpenReview && (
            <button className="na-icon" aria-label="战斗回顾" title="战斗回顾" onClick={duel.onOpenReview}>
              <GreedRingGlyph size={18} />
            </button>
          )}
          <button className="na-icon" aria-label="暂停与招式表" title="暂停与招式表 (P)" onClick={app.pause}>
            <NenGlyph name="pause" size={18} />
          </button>
        </div>
      </div>
      {r.guide ? (
        <div className="na-course">
          <Bars n={r.step + (r.phase === "explain" && r.last.ok ? 1 : 0)} total={s.teach.length} />
        </div>
      ) : (
        <div className="na-meters">
          <div className={"na-meter" + (theirs <= 1 ? " warning" : "")}>
            <span>对手体力</span>
            <Bars n={theirs} total={s.need} />
            <strong>{theirs === 0 ? "已击溃" : theirs === 1 ? "剩 1 点" : theirs + " / " + s.need}</strong>
          </div>
          <div className={"na-meter" + (atRisk ? " warning" : "")}>
            <span>我方防线</span>
            <Bars n={yours} total={s.limit} self threat={threat} />
            <strong>{yours === 0 ? "已失守" : yours === 1 && atRisk ? "危险" : yours + " / " + s.limit}</strong>
          </div>
        </div>
      )}
      {!r.guide && (
        <div className="na-supplies">
          <span
            className={"na-reserve" + (r.reserve < 2 ? " low" : "")}
            aria-label={"念气 " + r.reserve + " / " + r.capacity}
          >
            <i>念气</i>
            {Array.from({ length: r.capacity }, (_, i) => (
              <b
                key={i}
                className={i >= r.reserve ? "" : r.phase === "cue" && i >= r.reserve - r.recovered ? "charged filled" : "charged"}
              />
            ))}
            <strong>{r.reserve}/{r.capacity}</strong>
            {r.aura > 0 && <em>{r.aura === 2 ? "护身" : "蓄气"}</em>}
            {r.sneak && <em>{r.targetedBySword ? "瞄准" : "潜行"}</em>}
          </span>
          {theirs === 1 || atRisk || r.streak >= 2 ? (
            <span className="na-streak">
              {theirs === 0 || yours === 0
                ? "咒语交锋"
                : theirs === 1 && atRisk
                  ? "决胜一击"
                  : theirs === 1
                    ? "再中一次可出牌"
                    : atRisk
                      ? "当心失守"
                      : r.streak + " 连中"}
            </span>
          ) : null}
          <span className="na-losses">
            <i className="na-loot-count">
              <Glyph name="book" size={16} />
              {trial.practice ? "练习借牌" : "入手 " + trial.loot.length}
            </i>
            <i />
            硬接 {damage} / 2
          </span>
        </div>
      )}
      {!r.guide && duel?.view && (
        <div className="na-battle-buffs" aria-label="双方战斗状态">
          <BattleStatusList
            statuses={duel.view.player?.buffs || duel.view.player?.status || []}
            side="player"
            ariaLabel="我方状态"
            onSelect={onStatus}
            compact
          />
          <BattleStatusList
            statuses={duel.view.npcBuffs || []}
            side="npc"
            ariaLabel="对手状态"
            onSelect={onStatus}
            compact
          />
        </div>
      )}
    </header>
  );
}

const special = new Set(["coinShot", "gum", "vanish", "charge", "weak", "smash", "track", "book", "knife", "fish", "palm"]);
function Tell({ move }) {
  const { icon, card: cardId } = move;
  if (icon === "finger") return null;
  if (cardId) {
    const info = card(cardId);
    return (
      <div className="na-tell na-tell-card" data-gm-card={cardId} aria-label={"管理员卡 " + (info?.name || cardId)}>
        <img src={fullArt(cardId)} alt={info?.name || cardId} />
        <span className="na-tell-card-tag">
          <b>GM {cardId}</b>
          <em>{info?.name}</em>
        </span>
      </div>
    );
  }
  return (
    <div className={"na-tell icon-" + icon} aria-hidden="true">
      {move.court ? (
        <CourtSticker kind={icon} />
      ) : special.has(icon) ? (
        <ArenaSticker kind={icon} />
      ) : (
        <BeatSticker kind={icon} />
      )}
    </div>
  );
}

// The same last point excites Hisoka, sobers Razor and rattles Genthru.
const warningFrame = { bisky: 6, hisoka: 4, chrollo: 0, razor: 6, genthru: 3 };

function mood(r, impact, tone) {
  const { phase, move, last, stage: { face } } = r;
  if (face === "razor" && impact?.attack) return impact.promoted ? 4 : 7;
  if (impact) return impact.attack || impact.id === "1004" ? 2 : impact.id === "hard" ? 4 : 5;
  if (phase === "deal" || phase === "cards") return r.won ? 3 : 1;
  if (phase === "trained") return 7;
  if (phase === "explain" || phase === "echo") {
    if (tone === "warning") return warningFrame[face] ?? 6;
    if (face === "bisky") {
      if (!last.ok) return last.absorbed ? 5 : r.guide ? 6 : 1;
      if (r.guide || tone === "hit") return 4;
      return last.used === "hatsu" ? 3 : 0;
    }
    if (!last.ok) return r.guide ? 6 : last.absorbed ? 5 : 4;
    if (tone === "hit" && face === "chrollo") return 5;
    if (tone === "hit" && face === "razor") return 4;
    if (last.used === "hatsu" || last.used === "ken") return 2;
    if (last.skill === "gyo" || last.skill === "en" || last.skill === "zetsu") return 5;
    if (warningFrame[face] != null) return last.power ? 2 : 5;
    return r.hits % 2 ? 5 : 2;
  }
  if (phase === "breath" && warningFrame[face] != null) {
    return r.stage.need - r.progress === 1 ? warningFrame[face] : 0;
  }
  if ((phase === "cue" || phase === "combo") && face === "razor") {
    if (move === r.stage.finisher) return 6;
    return move.skill === "hatsu" ? 5 : 1;
  }
  if (phase === "combo") return 6;
  if (phase === "breath") return r.hits % 2 ? 0 : 6;
  if (phase !== "cue") return 0;
  if (face === "chrollo" && move.stolen) return 4;
  if (move.icon === "coinShot") return 4;
  if (move.icon === "cards") return 1;
  if (move.icon === "gum" && move.skill === "gyo") return 0;
  if (move.weak) return face === "bisky" ? 0 : 3;
  if (move.skill === "hatsu") return 5;
  if (move.skill === "gyo" || move.skill === "zetsu") return 6;
  return move.skill === "ren" ? 4 : 1;
}
const demonstrations = { ten: "punch", ken: "punch", hatsu: "invite", zetsu: "track", ren: "charge" };

function lessonPose({ stage, phase, move, last }) {
  if (stage.face !== "bisky" || !move) return;
  if (move.quiz) {
    if (phase === "cue") return "point";
    if (phase === "combo") return "glance";
    if (phase === "number") return "watch";
    if ((phase === "echo" || phase === "explain") && last.number) {
      return last.number === "right" ? "approve" : "glance";
    }
  } else if (livePhases.includes(phase) && !move.weak) {
    return demonstrations[move.skill];
  }
}

// Key the follow-through to a real press. A missed first input never advances
// to combo, and invisible moves must stay hidden until the search is over.
function combatPose(r, impact, tone) {
  const { stage, phase, move, last } = r;
  if (impact) return;
  if (stage.face === "bisky") return lessonPose(r);
  if (phase === "ready") return openingPose(stage);
  if (phase === "cue" || phase === "combo") {
    if (!move.invisible) return move.poses?.[r.presses.length] ?? move.poses?.[0];
    return;
  }
  if (phase === "cards" || phase === "deal") {
    if (!r.won) return openingPose(stage);
    return { hisoka: "ponder", chrollo: "close", genthru: "adjust", razor: "salute" }[stage.face];
  }
  if (phase !== "echo" || tone === "warning" || last.absorbed) return;
  switch (stage.face) {
    case "hisoka":
      if (!last.ok) return "fan";
      if (last.skill === "gyo" || last.skill === "en") return "ponder";
      break;
    case "chrollo":
      if (!last.ok) return "open";
      if (move.stolen) return "close";
      break;
    case "genthru":
      if (!last.ok && move.icon === "bomb") return "blast";
      if (last.ok && (last.skill === "gyo" || last.skill === "en")) return "adjust";
      break;
    case "razor":
      if (!last.ok) return "call";
      if (move === stage.finisher || move.icon === "fusion") return "salute";
      break;
  }
}

// Short preparations for single strokes. The prompt and controls are live
// on the first frame, independent of this purely decorative transition.
const windup = {
  flick: "fan", knife: "close", spine: "close", palm: "offer",
  blast: "spark", serve: "hold", call: "card",
};

// Percentage coordinates within the square portrait, measured at the prop
// or palm. The trail is launched from the pad before React draws the next beat.
const auraTargets = {
  flick: [25, 84], coin: [16, 56], thread: [73, 68], sling: [17, 76],
  open: [49, 79], turn: [31, 70], knife: [19, 76], fish: [20, 62],
  ignite: [21, 73], puppet: [30, 68], spine: [28, 73],
  spark: [23, 55], blast: [21, 70], twin: [50, 76], palm: [26, 62],
  spike: [20, 20], serve: [24, 84], hold: [19, 52], card: [25, 42],
  call: [17, 47], brace: [49, 80],
};

function Actor({ r, trial, impact }) {
  const { stage, move, phase, last } = r;
  const live = livePhases.includes(phase);
  const vanished = live && move.invisible;
  const speech = combatSpeech(r, trial, impact);
  const pose = combatPose(r, impact, speech?.tone);
  const lead = phase === "cue" ? windup[pose] : undefined;
  const hand = pose && move?.quiz;
  const target = live && !vanished && auraTargets[move.poses?.[r.presses.length + 1] ?? pose];
  const digit = hand ? r.quiz?.digit : undefined;
  const reacting = (phase === "echo" || phase === "explain") && last.ok;
  const strike = live && (move.skill === "ten" || move.skill === "ken" || move.skill === "return");
  const ult = live && Boolean(move?.ability);
  const accent = BOSS_ACCENTS[stage.face] || undefined;
  return (
    <div
      className={
        "na-action" +
        (hand ? " hand" : "") +
        (vanished ? " vanished" : "") +
        (strike ? " striking" : "") +
        (ult ? " ult" : "")
      }
      data-accent={accent}
    >
      {speech && (
        <div
          key={speech.tone + ":" + speech.text}
          className={"na-bubble tone-" + speech.tone}
          data-accent={accent}
          role="status"
          aria-live="polite"
        >
          {speech.tone === "stolen" && <em>盗贼的极意</em>}
          <span>{speech.text}</span>
        </div>
      )}
      <div
        className={"na-actor teacher-card" + (reacting && !pose && !r.guide ? " countered" : "")}
        data-return={live && move.skill === "return" ? r.presses.length : undefined}
      >
        {!hand && !target && <span className="station" aria-hidden="true" />}
        {!vanished && (
          <Face who={stage} pose={pose} lead={lead} digit={digit} frame={pose ? undefined : mood(r, impact, speech?.tone)}>
            {(hand || target) && (
              <span className="station" aria-hidden="true"
                style={target ? { left: target[0] + "%", top: target[1] + "%" } : undefined} />
            )}
            {hand && phase === "combo" && <span className="na-focus" aria-hidden="true" />}
            {digit != null && <GyoFigure digit={digit} />}
          </Face>
        )}
        {vanished && (
          <span className="na-afterimage">
            <ArenaSticker kind="vanish" />
          </span>
        )}
        {live && !hand && !vanished && <Tell move={move} />}
        {reacting && !r.guide && (
          <span className={"na-damage" + (last.damage > 1 ? " boosted" : "")} data-damage={last.damage}>
            −{last.damage}
          </span>
        )}
        {reacting && !hand && (
          <div aria-hidden="true" className={"na-fx fx-" + last.used}>
            <i />
            <i />
            <i />
            {last.skill === "return" ? (
              <CourtSticker kind="return" />
            ) : (
              SEQUENCES[last.used].length > 1 && <Glyph name={last.used} size={56} />
            )}
          </div>
        )}
      </div>
    </div>
  );
}

const success = {
  ten: "挡住了",
  zetsu: "甩开追踪",
  ren: "气量上升",
  hatsu: "击中破绽",
  gyo: "看穿了",
  ken: "挡下重击",
  en: "感知到了",
  return: "打回去了",
};
const guideText = {
  ten: "看见 1 攻了吗？用「缠」护好身体，接我一拳。",
  zetsu: "我在追踪你的气。用「绝」藏好气息，再脱身。",
  hatsu: "看，我的防守有空当。现在用「发」还击！",
  ren: "你的气快散了！试着用「练」增加气量。",
  gyo: "我一竖起食指，就连按两次「练」使出「凝」！",
  ken: "这拳有 2 攻！先按「缠」，再接「练」使出「坚」。",
  en: "找不到我了吧？先按「练」，紧接着按「缠」。",
};

function feedback(last) {
  if (last.effect === "085") return "替身之铠！";
  if (last.short) return last.ok ? "念气不足 · 已用缠挡住" : "念气不足 · 只挡 1 攻";
  if (last.waste) return "挡住了 · 多耗 1 格念气";
  if (last.partial && !last.absorbed) return "只挡住 1 攻";
  if (last.effect === "094") return "盗贼之剑 · 窃盗可指定";
  if (last.damage > 1) return card(last.effect).name + " · " + last.damage + " 点伤害";
  if (!last.ok)
    return last.absorbed
      ? "气护住了你"
      : last.reason === "late"
        ? last.combo
          ? "慢了一步"
          : "错过时机"
        : "判断失误";
  if (last.number) return last.number === "right" ? "答对了！" : last.number === "skip" ? "慢了一步" : "再看一眼";
  if (last.weak) return "潜入卡袋";
  if (last.refund && last.power === 2) return "挡满 2 攻 · 返还 1 格";
  if (last.refund) return "气量上升 · 回气 1 格";
  return success[last.used];
}

function announce(r) {
  const { phase, move, last } = r;
  switch (phase) {
    case "cue":
    case "combo":
      if (move.skill === "return" && r.presses.length) return r.presses.length === 1 ? "接住了！" : "稳住了！";
      return move.label;
    case "number":
      return "凝！";
    case "ready":
      return r.guide ? "看我的动作" : r.stage.boss ? r.stage.title : r.hits === 0 ? "准备" : "下一招";
    case "breath":
      return r.progress === r.stage.need - 1 ? "破防在即" : r.guardLeft === 1 ? "稳住防线" : "蓄势";
    case "echo":
    case "explain":
      return last.ok ? SKILLS[last.used].name + "！" : feedback(last);
    case "trained":
      return "试试看！";
    case "deal":
    case "cards":
      return r.won ? "破防！" : "失守！";
  }
}

function Prompt({ r }) {
  const { phase, last, move, guide } = r;
  const echo = phase === "echo" || phase === "explain";
  const isHit = echo && last.ok;
  const active = phase === "cue" || phase === "combo";
  const power = active ? attackPower(move) : 0;
  const ability = active ? move?.ability : null;
  const accent = BOSS_ACCENTS[r.stage.face] || undefined;
  return (
    <div className="na-signal" role="status" aria-live="polite">
      <div className="na-call-wrap">
        {ability && (
          <div
            key={"cutin:" + r.opened}
            className={"na-cutin" + (move.stolen ? " stolen" : "")}
            data-accent={accent}
            data-stolen={r.stolenDebut ? "debut" : move.stolen ? "true" : undefined}
          >
            <FinaleGlyph name="spark" size={16} />
            <b>{ability}</b>
            <i aria-hidden="true" />
          </div>
        )}
        <div
          key={active ? "move:" + r.opened : phase}
          className={
            "na-call" +
            (isHit || phase === "number" ? " hit" : echo && !last.absorbed ? " miss" : active ? " move" : "") +
            (ability ? " super" : "")
          }
          data-accent={ability ? accent : undefined}
        >
          {power > 0 && (
            <span className="na-power" data-power={power} aria-label={"攻击力 " + power}>
              <b>{power}</b>攻
            </span>
          )}
          <strong>{announce(r)}</strong>
        </div>
      </div>
      {active && r.hint && (
        <span className="na-outcome na-hint">
          <FinaleGlyph name="spark" size={19} /> 记忆之盔 · {recipe(move.skill)}
        </span>
      )}
      {phase === "combo" && !r.hint && (
        <div className="na-chain">
          {r.presses.map((p, i) => (
            <React.Fragment key={i}>
              <span>{BASE[p.key].name}</span>
              <NenGlyph name="next" size={15} />
            </React.Fragment>
          ))}
          <i />
        </div>
      )}
      {isHit && !guide && (
        <span className="na-outcome">
          {feedback(last)}
          {last.number && last.number !== "right"
            ? " · 是 " + r.quiz.digit
            : last.perfect && !last.waste && !last.short && " · 合拍"}
        </span>
      )}
      {echo && !guide && !last.ok && (
        <span className="na-outcome">
          {last.effect === "085" ? "铠甲破碎 · 防线无损" : last.absorbed ? "气防已消耗" : "防线 −" + last.guardDamage + (last.refund ? " · 回气 1 格" : "")}
        </span>
      )}
      {guide && active && (
        <div className="na-coach">
          {move.quiz && phase === "combo" ? "再按一次「练」！把气集中到眼睛上！"
            : move.weak ? "我的卡袋松了。现在用「绝」潜入，就能指定窃盗目标。" : guideText[move.skill]}
        </div>
      )}
      {phase === "number" && guide && <div className="na-coach">看清楚了？快选出我指尖上的数字！</div>}
      {guide && phase === "explain" && (
        <div className="na-coach">
          {last.ok
            ? last.weak
              ? "藏好气息后，下一张「窃盗」可以指定目标。"
              : last.number
                ? last.number === "right"
                  ? "答对了！下次一看见我举手，就要马上用「凝」哦！"
                  : "是 " + r.quiz.digit + "！「凝」已经用对了，再仔细看看我的指尖。"
                : SKILLS[last.skill].tip
            : (last.reason === "late" ? "第二下要跟紧。" : "再试一次。") + "这次用「" + recipe(last.skill) + "」。"}
        </div>
      )}
    </div>
  );
}

function Pulse({ r }) {
  const timed = Number.isFinite(r.until);
  return (
    <div className="na-pulse" aria-hidden="true">
      <div className="na-notes">
        {Array.from({ length: 9 }, (_, i) => (
          <i key={i} className={i === 4 ? "center" : ""} />
        ))}
      </div>
      <div className="na-center-beat">
        <GreedRingGlyph size={35} />
      </div>
      <div className={"na-time" + (timed ? "" : " held")}>
        <i />
      </div>
    </div>
  );
}

function Pad({ app, r }) {
  const { phase, stage } = r;
  const number = phase === "number";
  const keys = number ? r.quiz.options : buttonsFor(stage);
  const guided = phase === "explain";
  if (phase === "trained")
    return (
      <div className="na-again">
        <p>接下来自己判断。打掉对手 {stage.need} 点体力，就能打出一张咒语卡。</p>
        <Primary action="challenge" onClick={app.challenge}>
          开始考验
        </Primary>
      </div>
    );
  if (guided)
    return (
      <div className="na-again">
        <Primary action="teach-next" onClick={app.advance}>
          {!r.last.ok ? "再试一次" : r.step === stage.teach.length - 1 ? "完成示范" : "学下一招"}
        </Primary>
      </div>
    );
  return (
    <div className={"na-pad" + (number ? " digits" : "")} data-count={keys.length}>
      {keys.map((id, i) => (
        <button
          key={id}
          className={"na-key tone-" + (number ? "digit" : id)}
          data-key={id}
          aria-label={number ? "数字 " + id : BASE[id].name}
          disabled={!livePhases.includes(phase) && !r.canReinforce}
          onPointerDown={(e) => {
            if (e.pointerType !== "touch" && e.button === 0) {
              e.preventDefault();
              app.press(id);
            }
          }}
          onClick={(e) => {
            if (e.detail === 0) app.press(id);
          }}
        >
          {!number && <Glyph name={id} size={31} />}
          <b>{number ? id : BASE[id].name}</b>
          <kbd>{number ? ["A", "S", "D"][i] : BASE[id].key}</kbd>
        </button>
      ))}
    </div>
  );
}

function Handoff({ r, trial }) {
  return (
    <div className={"na-opening" + (r.won ? "" : " defend")}>
      <strong>{r.won ? "体力耗尽" : "我方失守"}</strong>
      <span>
        {r.won ? "你获得一次出牌机会" : trial.stage.name + " 正在发动「" + card(THREATS[trial.threat]).name + "」"}
      </span>
    </div>
  );
}

function SpellRail({ app, r }) {
  const { trial } = app;
  const sneaking = r.sneak;
  const finalBossWave = trial.stage.boss && trial.wins + 1 >= trial.goal;
  const label = {
    1007: trial.stage.boss
      ? finalBossWave
        ? "窃取一张管理员卡"
        : "趁势试探窃盗"
      : sneaking
        ? r.targetedBySword
          ? "盗贼之剑 · 指定"
          : "潜行 · 指定夺取"
        : "随机夺取一张",
    1011: "随机复制一张",
    1021: "指定夺取一张",
    1003: "抵挡本次攻击",
    1004: "还给对手",
    hard: "承受一次攻击",
  };
  return (
    <div className="na-spells">
      {trial.options.map((id, i) => (
        <button
          key={id}
          disabled={!!app.flight}
          data-spell={id}
          className={"na-spell " + (id === "hard" ? "hard" : "")}
          onClick={(e) => app.cast(id, e.currentTarget)}
        >
          {id === "hard" ? (
            <span className="na-no-spell">
              <ArenaSticker kind="smash" />
            </span>
          ) : (
            <span className="spell-picture">
              <img src={cardArt(id)} alt="" />
            </span>
          )}
          <span className="na-spell-name">
            {id === "hard" ? "硬接" : card(id).name}
            {id !== "hard" && trial.practice ? (
              <small className="na-unlimited" role="img" aria-label="无限使用">∞</small>
            ) : !trial.stage.boss && trial.stock[id] > 1 && <small> ×{trial.stock[id]}</small>}
          </span>
          <small>{label[id]}</small>
          <kbd>{i + 1}</kbd>
        </button>
      ))}
    </div>
  );
}

function Pocket({ app, r }) {
  const { trial } = app;
  const { target } = app.state;
  const id = THREATS[trial.threat];
  const canAim = !trial.stage.boss && ((r.sneak && trial.stock["1007"]) || trial.stock["1021"]);
  if (!r.won)
    return (
      <div className="na-attack incoming-spell">
        <img src={cardArt(id)} alt="" />
        <div>
          <small>{r.stage.name} 发动咒语</small>
          <b>{card(id).name}</b>
          <span>
            {trial.practice
              ? "硬接两次出局，不丢卡"
              : trial.mode === "lesson"
                ? "教学借牌，硬接也不会丢卡"
                : trial.loot.length ? "硬接将失去一张卡，承受一次攻击" : "硬接将承受一次攻击"}
          </span>
        </div>
      </div>
    );
  return (
    <div className={"na-pocket" + (trial.stage.boss ? " gm-hand" : "")}>
      <strong>
        {trial.practice && "练习道具 · "}
        {trial.stage.boss
          ? trial.wins + 1 >= trial.goal
            ? "磊扎的手牌 · 窃取一张管理员卡"
            : "磊扎的手牌 · 试探窃盗（即将进入二阶段）"
          : r.sneak && trial.stock["1007"]
          ? r.targetedBySword
            ? "盗贼之剑 · 窃盗可指定目标"
            : "潜行成功 · 窃盗可指定目标"
          : canAim
            ? trial.practice ? "选中后可强夺" : "选中目标后可用强夺"
            : "对手的卡袋"}
      </strong>
      <div>
        {trial.pocket.map((id, i) => (
          <button
            className="pocket-card"
            key={id}
            aria-pressed={!!canAim && target === i}
            disabled={!canAim || !!app.flight}
            onClick={() => app.target(i)}
          >
            <img src={cardArt(id)} alt="" />
            <span>{card(id).name}</span>
            {trial.stage.boss ? <b>GM</b> : <Grade id={id} />}
          </button>
        ))}
      </div>
    </div>
  );
}

function Impact({ app }) {
  const { id, gained, lost, promoted, threat } = app.state.impact;
  const trial = app.trial;
  const bossPromote = trial.stage.boss && promoted;
  const detail = bossPromote
    ? "「想拿管理员卡？接住二阶段再说！」"
    : gained
      ? trial.stage.boss
        ? "窃得管理员卡「" + card(gained).name + "」"
        : trial.practice
          ? "练习道具「" + card(gained).name + "」已归还"
          : "获得 " + card(gained).rank + "「" + card(gained).name + "」"
      : lost
        ? "失去 " + card(lost).rank + "「" + card(lost).name + "」"
        : id === "hard"
          ? "承受攻击 " + trial.damage + " / 2"
          : id === "1004"
            ? trial.stage.boss ? "弹开了磊扎的进攻" : "凶弹击中了对手的卡袋"
            : "已挡下" + card(THREATS[threat]).name;
  const title = bossPromote ? "窃盗被拦下！" : id === "hard" ? "硬接！" : card(id).name + "！";
  return (
    <div className="na-impact" role="status">
      {(gained || lost) && <img src={cardArt(gained || lost)} alt="" />}
      <div>
        <b>{title}</b>
        <span>{detail}</span>
      </div>
      {promoted && (
        <strong>
          {trial.stage.boss ? "二阶段 · 游戏管理员卡" : "晋级 · 下一擂 " + byId(LADDER[trial.wins]).name}
        </strong>
      )}
    </div>
  );
}

function Pause({ app, r, trial }) {
  const bowArrows = trial.mode === "live" ? Math.max(0, Number(app.props.duel?.view?.player?.bowArrows) || 0) : 0;
  return (
    <Panel label="对战暂停" close={app.pause}>
      <p>
        {r.stage.name} · 每招有 {r.stage.read / 1000} 秒判断
        {r.stage.moves.some((m) => SEQUENCES[m.skill].length > 1) &&
          "，连招需在起手后 " + r.stage.combo / 1000 + " 秒内接上"}
        。
      </p>
      {r.gear && (
        <div className="na-pause-gear">
          <img src={cardArt(r.gear)} alt="" />
          <p>
            <b>{card(r.gear).name} </b>
            {r.gear === "085" && r.armorUsed ? "本场已挡过一次失误。" : EQUIPMENT.find((e) => e.id === r.gear).text}
            {r.gear === "086" && bowArrows > 0 ? ` 亦可耗 1 支箭安全脱身（余 ${bowArrows} 支）。` : ""}
          </p>
        </div>
      )}
      <Reference stage={r.stage} />
      <p>正确应对造成 1 点基础伤害，击溃对手后出一张进攻牌。失守时可防守或硬接。{trial.practice ? "练习咒语无限，不扣库存。硬接两次结束练习。" : "硬接两次出局。"}</p>
      <div className="na-pause-actions">
        <button className="na-link" disabled={app.props.duel?.pending} onClick={() => app.go("map")}>
          <Glyph name="map" size={18} />
          {trial.mode === "live" ? "返回小岛" : "回地图"}
        </button>
        <SoulEscapeButton className="na-link" player={app.props.duel?.view?.player} onAttempt={app.props.duel?.fleeSoul} pending={app.props.duel?.pending} />
        {bowArrows > 0 && (
          <button
            className="na-link"
            disabled={app.props.duel?.pending}
            onClick={(e) => app.props.duel?.fleeBow?.(e.currentTarget)}
          >
            挫折之箭脱身（×{bowArrows}）
          </button>
        )}
        {trial.mode !== "live" && (
          <button className="na-link" onClick={app.restart}>
            <Glyph name="retry" size={18} />
            {trial.mode === "ladder" ? "重打三擂" : trial.mode === "boss" ? "重新挑战" : "重新开始"}
          </button>
        )}
        <Primary action="resume" onClick={app.pause}>
          继续
        </Primary>
      </div>
    </Panel>
  );
}

export function Combat({ app }) {
  const duel = app.props?.duel;
  const statusDetail = app.statusDetail || null;
  const setStatusDetail = (next) => {
    app.statusDetail = next;
    app.forceUpdate?.();
  };
  const r = app.rally,
    trial = app.trial;
  const { phase } = r;
  const { paused, impact } = app.state;
  const dealing = phase === "deal" || (trial.mode === "live" && phase === "cards"),
    cards = phase === "cards" && trial.mode !== "live";
  const casting = cards || dealing;
  const arena = trial.mode === "ladder" || (!r.stage.lesson && r.stage.band === 2);
  return (
    <article
      className={
        "na-combat" + (paused ? " paused" : "") + (casting ? " casting" : "") + (r.guide ? " guiding" : "")
      }
      style={{
        backgroundImage: "url(" + (r.stage.boss ? lighthouse : arena ? stadium : canyon) + ")",
        "--period": r.beatMs + "ms",
      }}
      data-phase={impact ? "impact" : app.flight ? "cast" : phase}
      data-guide={r.guide}
      data-stage={r.stage.id}
      data-practice={trial.practice || undefined}
      data-wave={r.stage.wave}
      data-guard={r.guardLeft}
      data-capacity={r.capacity}
      data-reserve={r.reserve}
      data-waste={r.waste}
      data-paused={paused}
    >
      {phase === "ready" && nextPortraitSheets(r.stage).map((url) => (
        <link key={url} rel="preload" as="image" href={url} />
      ))}
      <Status app={app} r={r} trial={trial} onStatus={setStatusDetail} />
      <section className="na-field">
        <Actor r={r} trial={trial} impact={impact} />
        {impact ? (
          <Impact app={app} />
        ) : cards ? (
          <Pocket app={app} r={r} />
        ) : dealing ? (
          <Handoff r={r} trial={trial} />
        ) : (
          <Prompt r={r} />
        )}
      </section>
      <div className="na-dock">
        {casting ? (
          <div className="na-turn">
            {app.flight
              ? "咒语发动！"
              : impact
                ? trial.done
                  ? "对决结束"
                  : impact.promoted
                    ? "准备登擂"
                    : "回到节拍"
                : trial.practice
                  ? (r.won ? "进攻练习" : "防守练习") + " · 咒语无限，不扣库存"
                  : r.won
                    ? "你的进攻 · 限一张"
                    : "对方进攻 · 防守或硬接"}
          </div>
        ) : (
          <Pulse r={r} />
        )}
        {casting ? (
          cards && !impact ? (
            <SpellRail app={app} r={r} />
          ) : (
            <div className="na-deal" aria-hidden="true">
              {!impact && [0, 1, 2].map((i) => <img key={i} src={back} alt="" />)}
            </div>
          )
        ) : (
          <Pad app={app} r={r} />
        )}
      </div>
      <canvas className="flow" aria-hidden="true" />
      <div className="cast-overlay" aria-hidden="true" />
      {statusDetail && (
        <BattleStatusDetails
          status={statusDetail}
          sideLabel={statusDetail?.side === "npc" ? "对手状态" : "我方状态"}
          onClose={() => setStatusDetail(null)}
        />
      )}
      {duel?.reviewOpen && (
        <BattleReview
          lines={duel.reviewHistory}
          title="念战回顾"
          subtitle="按时间顺序查看本场念战战报。"
          labels={{ you: "你", npc: duel.view?.name || "对手", sys: "战报" }}
          onClose={duel.onCloseReview}
        />
      )}
      {paused && <Pause app={app} r={r} trial={trial} />}
    </article>
  );
}
