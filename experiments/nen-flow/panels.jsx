import { SoulEscapeButton } from "../../src/components/duel/SoulEscapeButton.jsx";
import React from "react";
import {
  NenGlyph,
  LessonHand,
  SoundGlyph,
  GreedRingGlyph,
  StreakFlameGlyph,
  BeatSticker as StickerArt,
  TrophyCupGlyph,
} from "../../src/components/IslandGlyphs.jsx";
import { STAGES, SKILLS, ORDERS, NUMBER_KEYS, ACTION } from "./engine.js";
import { art, sheets } from "./art.js";
import { sharedPortraits, portraitStyle } from "../nen-arena/portrait-sheets.js";

const BeatSticker = React.memo(StickerArt);
const GRADE = {
  perfect: "完美！",
  good: "好！",
  miss: "错过了",
  wrong: "按错了",
  correct: "答对了！",
  wrongNumber: "差一点",
  skip: "下次再试",
  early: "稍等",
};
function KeyHint({ children }) {
  return <kbd>{children}</kbd>;
}
function Control({ label, onClick, children, className = "", ...attrs }) {
  return (
    <button
      type="button"
      className={"toolbar-key " + className}
      onClick={onClick}
      aria-label={label}
      title={label}
      {...attrs}
    >
      {children}
    </button>
  );
}
export function Top({
  state,
  choose,
  mute,
  help,
  pause,
  game,
  roster,
  live,
  home,
  onPractice,
  onExitPractice,
  overrideStage,
  onOpenReview,
}) {
  const { level, screen, muted } = state;
  const stage = overrideStage || STAGES[level],
    playing = screen !== "home";
  return (
    <header className={"top " + (playing ? "in-song" : "")}>
      <div className="brand">
        <img alt="GREED ISLAND" src={art("brand/greed-island-512")} />
        <span>节奏对决</span>
      </div>
      {!playing &&
        (live ? (
          <nav className="stages live-nav">
            <button onClick={home}>
              <NenGlyph name="next" size={17} className="reverse" />
              返回小岛
            </button>
            {!state.view.rhythm && onPractice ? (
              <button className="try-first" onClick={onPractice}>
                先练一场
              </button>
            ) : (
              <span>第 {state.view.turn} / 3 段</span>
            )}
          </nav>
        ) : (
          <nav className="stages" aria-label="选择对手">
            <button aria-label="上一位对手" onClick={() => choose(level - 1)}>
              <NenGlyph name="next" className="reverse" size={18} />
            </button>
            <button className="open-roster" onClick={roster} aria-haspopup="dialog">
              选择对手{" "}
              <span>
                {String(level + 1).padStart(2, "0")} / {STAGES.length}
              </span>
            </button>
            <button aria-label="下一位对手" onClick={() => choose(level + 1)}>
              <NenGlyph name="next" size={18} />
            </button>
          </nav>
        ))}
      {playing && (
        <div className="song-name">
          <span className="round-tag">第 {screen === "impact" ? state.event.turn : state.view.turn} / 3 段</span>
          <span>{stage.person}</span>
          <span className="mini-bpm">
            <NenGlyph name="music" size={16} />
            {stage.bpm}
          </span>
        </div>
      )}
      <div className="tools">
        {!playing && onExitPractice && (
          <button className="back-live" onClick={onExitPractice}>
            回实战
          </button>
        )}
        <Control label={muted ? "开启声音" : "关闭声音"} aria-pressed={!muted} className="mute-btn" onClick={mute}>
          <SoundGlyph muted={muted} size={22} />
        </Control>
        {playing ? (
          <>
            {onOpenReview && (
              <Control label="战斗回顾" onClick={onOpenReview} className="review-btn">
                <GreedRingGlyph size={20} />
              </Control>
            )}
            <Control label="暂停" onClick={pause} className="pause-btn">
              <NenGlyph name="pause" size={21} />
            </Control>
          </>
        ) : (
          <Control label="玩法说明" onClick={help} className="help-btn">
            <NenGlyph name="help" size={24} />
          </Control>
        )}
      </div>
      {playing && <StanceBars state={state} game={game} stage={stage} />}
    </header>
  );
}

function Stance({ name, max, left, side }) {
  const state = left === 0 ? "broken" : left === 1 ? "critical" : "steady";
  return (
    <div className={"stance " + side + " " + state}>
      <div className="stance-label">
        <span>{name}</span>
        <b>
          {left === 0 ? "破防！" : left === 1 ? (side === "foe" ? "再中一招" : "即将失守") : left + " / " + max}
        </b>
      </div>
      <div
        className="hp-rail"
        role="meter"
        aria-label={name}
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={left}
      >
        {Array.from({ length: max }, (_, i) => (
          <span className={"hp-bit" + (i >= left ? " spent" : "")} key={i}>
            <i />
          </span>
        ))}
      </div>
    </div>
  );
}
function StanceBars({ state, game: g, stage }) {
  const score =
    state.screen === "impact" ? state.event.score : state.screen === "choice" ? state.view.rhythm.score : g.score;
  const foe = Math.max(0, stage.need - (score.progress ?? score.hits)),
    me = stage.limit - score.misses;
  const opening = foe === 0 || me === 0;
  const close = foe === 1 || me === 1;
  return (
    <div
      className={"stance-bars" + (opening ? " broken" : close ? " near" : "")}
      data-lead={foe === 0 ? "attack" : me === 0 ? "guard" : ""}
    >
      <Stance side="foe" name={stage.person} max={stage.need} left={foe} />
      <span className="card-gate">
        <NenGlyph name="deal" size={20} />
        {foe === 0 ? "进攻" : me === 0 ? "防守" : "出牌"}
      </span>
      <Stance side="me" name="我的架势" max={stage.limit} left={me} />
    </div>
  );
}

export function Handoff({ game: g, beat, pending }) {
  const left = Math.max(0, g.endBeat - beat);
  return (
    <div className={"handoff " + (g.passed ? "won" : "defend")} role="status">
      <div className="incoming-card">
        <img src={art("book/card-back")} alt="" />
      </div>
      <div className="handoff-copy">
        <span>
          命中 {g.hits} / {g.total} 招
        </span>
        <strong>{pending ? "正在结算…" : g.passed ? "对手破防 · 轮到你出牌" : "对手追击 · 准备防守"}</strong>
        <div className="tail-beats" aria-hidden="true">
          {[1, 2].map((n) => (
            <i key={n} className={n <= left ? "on" : ""} />
          ))}
        </div>
      </div>
    </div>
  );
}

export function Face({ stage, frame = 0 }) {
  const sheet = stage.portrait || sharedPortraits[stage.id] || art("duel/" + sheets[stage.id]);
  return (
    <span
      role="img"
      className="foe-sheet"
      aria-label={stage.person}
      style={portraitStyle(sheet, frame)}
    />
  );
}
function Avatar({ level, kind, home = false, palm = false, fingers = 0, frame = 0, stage = STAGES[level] }) {
  return (
    <div className={"cast-art " + (home ? "home-art" : "")}>
      {home && (
        <>
          <div className="friend gon">
            <img src={art("intro/gon")} alt="小杰" />
          </div>
          <div className="friend killua">
            <img src={art("intro/killua")} alt="奇犽" />
          </div>
        </>
      )}
      <div className="teacher-card">
        <Face stage={stage} frame={frame} />
        <div className="card-tab">
          <GreedRingGlyph size={17} />
          {stage.person}
        </div>
        <i className="shine" />
      </div>
      <div className="poster-star star-a" />
      <div className="poster-star star-b" />
      {kind && (
        <div className={"gesture g-" + kind} key={kind}>
          <BeatSticker kind={kind} />
        </div>
      )}
      {palm && (
        <div className={"hand-scene" + (fingers ? " focused" : "")}>
          <LessonHand value={fingers} />
        </div>
      )}
    </div>
  );
}

export function HomeHero({ level, sample, record }) {
  const s = STAGES[level];
  const accent = s.title.length > 5 && !s.title.endsWith("特训") ? -3 : -2;
  const demo = sample && Object.entries(s.calls).find(([k]) => ACTION[k] === sample.key);
  return (
    <section className="encounter" key={level} aria-label={s.story}>
      <Avatar level={level} home kind={demo?.[0] === "Q" ? undefined : demo?.[1][1]} palm={demo?.[0] === "Q"} />
      <div className="encounter-text">
        <div className="level-strip">
          <b>{level === 0 ? "新手特训" : s.tips.length + " 键对决"}</b>
          <i />
          <span>架势 {s.need} 格</span>
          <i />
          <span className="bpm">
            <NenGlyph name="music" size={16} /> {s.bpm} BPM
          </span>
        </div>
        <h1 className="gi-title">
          {s.title.slice(0, accent)}
          <span>{s.title.slice(accent)}</span>
        </h1>
        <div className="talk">
          <p>
            {demo ? (
              <>
                <strong>{demo[1][0]}</strong>
                <br />
                {SKILLS[sample.key].use}
              </>
            ) : (
              s.line
            )}
          </p>
        </div>
        {record?.hits > 0 && (
          <span className="home-record">
            <TrophyCupGlyph size={16} />
            最佳 {record.hits} 次命中
          </span>
        )}
      </div>
    </section>
  );
}

export function Pad({ stage, quiz = false, home = false, press, lit }) {
  const keys = quiz ? NUMBER_KEYS : ORDERS.slice(0, stage.tips.length);
  return (
    <div
      className={"keys" + (keys.length === 4 ? " four" : "") + (quiz ? " numeric" : "")}
      role="group"
      aria-label={quiz ? "报出数字" : "念的按键"}
    >
      {keys.map((key, i) => {
        const id = ORDERS[i],
          s = SKILLS[id];
        const on = lit?.key === key;
        return (
          <button
            type="button"
            data-key={key}
            className={"pad " + id + (on ? " down" : "")}
            key={id}
            aria-label={quiz ? "数字 " + key : s.name + " · " + s.use}
            onPointerDown={(event) => {
              if (event.button === 0 && (event.isPrimary || event.pointerType === "touch")) {
                event.preventDefault();
                press(key);
              }
            }}
            onClick={(event) => {
              if (event.detail === 0) press(key);
            }}
          >
            <div className="pad-face">
              {quiz ? (
                <strong className="digit-face">{key}</strong>
              ) : (
                <>
                  <NenGlyph name={s.icon} size={35} />
                  <strong>{s.name}</strong>
                </>
              )}
              <KeyHint>{s.key}</KeyHint>
            </div>
            {home && <span className="meaning">{stage.tips[i]}</span>}
          </button>
        );
      })}
    </div>
  );
}

export function HomeDock({ stage, start, press, sample, view, pending }) {
  return (
    <div className="dock home-dock">
      <div className="lesson">
        <span className="lesson-rule" />
        <span>
          出招就能按 · 命中 <span className="text-gold">{stage.need}</span> 次可出牌
        </span>
        <span className="lesson-rule" />
      </div>
      <Pad stage={stage} home press={press} lit={sample} />
      <button className="gi-btn start" onClick={start} disabled={pending}>
        <NenGlyph name="play" size={23} />
        {pending ? "正在准备" : view?.rhythm ? "继续对决" : "开始对决"}
        <KeyHint>Enter</KeyHint>
      </button>
    </div>
  );
}
export function Cue({ game: g, level, children, flash, mood, stage }) {
  const note = g?.current,
    last = g?.last;
  const reading = g?.reading;
  const palm = !children && !!(g?.open && (note?.sign || reading));
  const kind = !children && g?.open && !palm ? note?.icon : null;
  let title = "听鼓点";
  if (g?.open) title = note.label;
  else if (g?.done) title = g.passed ? "破防了！" : "看招！";
  else if (last)
    title =
      last.note.action === "number"
        ? last.ok
          ? "答对了！"
          : "再来！"
        : !last.ok
          ? "再来！"
          : last.note.action === "guard"
            ? "挡住了！"
            : last.note.action === "attack"
              ? "击中！"
              : "稳住了！";
  const frame = mood ?? (g?.open ? { guard: 1, attack: 5, focus: 6, ten: 4 }[note.action] : last?.ok ? 2 : 0);
  return (
    <section className={"challenge" + (palm ? " hand-lesson" : "")}>
      <Avatar
        level={level}
        stage={stage}
        kind={kind}
        frame={frame}
        palm={palm}
        fingers={reading ? note.digit : 0}
      />
      {flash && <div className="contact-flash" key={flash.id} data-grade={flash.grade} aria-hidden="true" />}
      {children ||
        (!palm && (
          <div className="call" key={g.index + "-" + Number(g.open) + "-" + Number(g.closing)}>
            <div className="speech" aria-live="polite">
              <strong>{title}</strong>
            </div>
          </div>
        ))}
    </section>
  );
}

export function Status({ game: g, beat, view }) {
  return (
    <div className="status">
      <span className="count-score">
        <GreedRingGlyph size={21} />
        战利品 <strong>{view.loot.cards.length}</strong> 张
      </span>
      <div className="pulses" aria-hidden="true">
        {[0, 1, 2, 3].map((i) => (
          <i key={i} className={beat >= 0 && beat % 4 === i ? "active" : ""} />
        ))}
      </div>
      <span className="combo">
        <StreakFlameGlyph size={21} />
        <strong>{g.combo}</strong> 连击
      </span>
    </div>
  );
}

export function Rail({ game: g, notice, beat }) {
  const firstBeats = beat >= 0 && g.index === 0 && !g.open;
  return (
    <div className={"beat-field" + (g.inRing ? " open" : "")}>
      <div className="fence top-fence" />
      <div className="fence bottom-fence" />
      <div className="rail" aria-label="节拍轨道">
        <div className="tempo-line" />
        <div className="station">
          <div className="target-aura" />
          <div className="gold-ring" />
          <svg viewBox="0 0 100 100" aria-hidden="true" className={"read-clock" + (g.open ? " visible" : "")}>
            <circle cx="50" cy="50" r="45" pathLength="100" />
          </svg>
          <div className="ring-arrow" />
        </div>
        <div className="conveyor">
          {Array.from({ length: g.endBeat + 6 }, (_, i) => (
            <i key={i} className={"tick-mark" + (i % 4 === 0 ? " strong" : "")} style={{ left: i * 100 + "%" }} />
          ))}
          {g.chart.map((note, i) => {
            const answer = note.action === "number";
            const skipped = answer && !g.reading;
            if (g.done || i < g.index || skipped) return null;
            return (
              <div key={"n-" + i} className="note" style={{ left: note.beat * 100 + "%" }} aria-hidden="true" />
            );
          })}
        </div>
        <div className="rim" />
        <div className="hit-clip">
          {notice && (
            <div key={notice.id} className={"feedback " + notice.grade}>
              <strong>{GRADE[notice.grade]}</strong>
              {notice.grade === "perfect" && (
                <div className="sparkles">
                  {Array.from({ length: 9 }, (_, i) => (
                    <i key={i} style={{ "--a": i * 40 + "deg" }} />
                  ))}
                </div>
              )}
            </div>
          )}
          {!notice && firstBeats && (
            <div className="precount" key={beat}>
              {4 - beat}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
export function Modal({ paused, close, retry, home, level, live, view, fleeBow, fleeSoul, pending }) {
  const d = React.useRef(null);
  React.useLayoutEffect(() => {
    const el = d.current;
    el.showModal();
    return () => el.close();
  }, []);
  const s = STAGES[level];
  return (
    <dialog
      ref={d}
      className="gi-paper dialog"
      aria-label={paused ? "暂停" : "玩法说明"}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === d.current) close();
      }}
    >
      <div className="dialog-content">
        <h2>{paused ? "暂停一下" : "跟着节拍用念"}</h2>
        <p className="dialog-info">
          看清出招就能按，踩准鼓点是完美。命中 {s.need} 次，对手破防，你能出一张牌。失误 {s.limit} 次，就要防守。
        </p>
        <div className="mappings">
          {s.tips.map((tip, i) => {
            const key = ORDERS[i],
              skill = SKILLS[key];
            return (
              <p key={key} className={key}>
                <span>{tip}</span>
                <b>{skill.name}</b>
                <span>{skill.use}</span>
                <KeyHint>{skill.key}</KeyHint>
              </p>
            );
          })}
        </div>
        {level === 0 && (
          <p className="dialog-info">比司吉举手时按「凝」，数清伸出的手指，点对应的数字键。答错也不影响成绩。</p>
        )}
        <p className="dialog-info">
          用防御卡挡下攻击，也可以硬接。两次失守会失去本场战利品，撑过三段就能带走剩下的卡。
          {live ? "离开后可从这一段继续。" : "试用卡仅在本场有效。"}
        </p>
        <div className="modal-actions">
          {paused && (
            <>
              <button className="gi-btn gi-btn--paper home-btn" disabled={pending} onClick={home}>
                {live ? "返回小岛" : "选对手"}
              </button>
              <SoulEscapeButton className="gi-btn gi-btn--sea" player={view?.player} onAttempt={fleeSoul} pending={pending} />
              {live && fleeBow && Number(view?.player?.bowArrows) > 0 && (
                <button
                  className="gi-btn gi-btn--sea"
                  disabled={pending}
                  onClick={(e) => fleeBow(e.currentTarget)}
                >
                  挫折之箭脱身（×{view.player.bowArrows}）
                </button>
              )}
              {!live && (
                <button className="gi-btn gi-btn--paper retry" onClick={retry}>
                  重来
                </button>
              )}
            </>
          )}
          <button className="gi-btn resume" onClick={close}>
            {paused ? "继续" : "知道了"}
          </button>
        </div>
      </div>
    </dialog>
  );
}
