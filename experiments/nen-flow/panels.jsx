import React from "react";
import {
  NenGlyph,
  LessonHand,
  SoundGlyph,
  GreedRingGlyph,
  StreakFlameGlyph,
  BeatSticker as StickerArt,
  TrophyCupGlyph,
  UndoArcGlyph,
} from "../../src/components/IslandGlyphs.jsx";
import { STAGES, SKILLS, ORDERS, NUMBER_KEYS, ACTION } from "./engine.js";
import island from "../../public/art/brand/greed-island-512.webp";
import bisky from "./art/bisky-v2.webp";
import hisoka from "./art/hisoka.webp";
import genthru from "./art/genthru.webp";
import gon from "../../public/art/intro/gon.webp";
import killua from "../../public/art/intro/killua.webp";
import back from "../../public/art/book/card-back.webp";
import steal from "../../public/art/island-thumbs/1021-full.webp";
import dragon from "../../public/art/island-thumbs/051-full.webp";
import planet from "../../public/art/island-thumbs/081-full.webp";
import angel from "../../public/art/island-thumbs/017-full.webp";

const BeatSticker = React.memo(StickerArt);
const PORTRAITS = [bisky, hisoka, genthru];
const LOOT = [dragon, planet, angel];
const STEAL = { id: "1021", name: "强夺", rank: "S" };
const SCENE_LABELS = ["初遇", "试炼", "决战"];
const GRADE = {
  perfect: "完美！",
  good: "好！",
  miss: "错过了",
  wrong: "按错了",
  correct: "答对了！",
  wrongNumber: "差一点",
  skip: "下次再试",
  early: "等金圈",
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
export function Top({ state, choose, mute, help, pause, game, records }) {
  const { level, screen, muted } = state;
  const stage = STAGES[level],
    playing = screen === "play";
  return (
    <header className={"top " + (playing ? "in-song" : "")}>
      <div className="brand">
        <img alt="GREED ISLAND" src={island} />
        <span>念力节拍</span>
      </div>
      {!playing && (
        <nav className="stages" aria-label="选择关卡">
          {STAGES.map((s, i) => (
            <button key={i} data-stage={i} aria-pressed={level === i} onClick={() => choose(i)}>
              <span className="chapter-num">{records[i]?.clear ? <NenGlyph name="check" size={18} /> : i + 1}</span>
              <span>{s.person}</span>
            </button>
          ))}
        </nav>
      )}
      {playing && (
        <div className="song-name">
          <span className="chapter-num">{level + 1}</span>
          <span>{stage.title}</span>
          <span className="mini-bpm">
            <NenGlyph name="music" size={16} />
            {stage.bpm}
          </span>
        </div>
      )}
      <div className="tools">
        <Control label={muted ? "开启声音" : "关闭声音"} aria-pressed={!muted} className="mute-btn" onClick={mute}>
          <SoundGlyph muted={muted} size={22} />
        </Control>
        {playing ? (
          <Control label="暂停" onClick={pause} className="pause-btn">
            <NenGlyph name="pause" size={21} />
          </Control>
        ) : (
          <Control label="玩法说明" onClick={help} className="help-btn">
            <NenGlyph name="help" size={24} />
          </Control>
        )}
      </div>
      {playing && (
        <div className="progress-rail">
          <i className="progress-fill" />
        </div>
      )}
    </header>
  );
}

function Avatar({ level, kind, home = false, palm = false, fingers = 0 }) {
  const stage = STAGES[level];
  return (
    <div className={"cast-art " + (home ? "home-art" : "")}>
      {home && (
        <>
          <div className="friend gon">
            <img src={gon} alt="小杰" />
          </div>
          <div className="friend killua">
            <img src={killua} alt="奇犽" />
          </div>
        </>
      )}
      <div className="teacher-card">
        <img src={PORTRAITS[level]} alt={stage.person} fetchPriority="high" draggable="false" />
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
  const demo = sample && Object.entries(s.calls).find(([k]) => ACTION[k] === sample.key);
  return (
    <section className="encounter" key={level} aria-label={s.story}>
      <Avatar level={level} home kind={demo?.[1][1]} />
      <div className="encounter-text">
        <div className="level-strip">
          <b>第 {level + 1} 关</b>
          <i />
          <span>{SCENE_LABELS[level]}</span>
          <i />
          <span className="bpm">
            <NenGlyph name="music" size={16} /> {s.bpm} BPM
          </span>
        </div>
        <h1 className="gi-title">
          {s.title.slice(0, -(level === 0 ? 2 : 3))}
          <span>{s.title.slice(-(level === 0 ? 2 : 3))}</span>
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
            {home && <span className="meaning">{s.use}</span>}
          </button>
        );
      })}
    </div>
  );
}

export function HomeDock({ stage, start, press, sample }) {
  return (
    <div className="dock home-dock">
      <div className="lesson">
        <span className="lesson-rule" />
        <span>
          看对手，光点进<span className="text-gold">金圈</span>时按键
        </span>
        <span className="lesson-rule" />
      </div>
      <Pad stage={stage} home press={press} lit={sample} />
      <button className="gi-btn start" onClick={start}>
        <NenGlyph name="play" size={23} />
        开始挑战<KeyHint>Enter</KeyHint>
      </button>
    </div>
  );
}
export function Cue({ game: g, beat }) {
  const { current: note, last, reading, level } = g;
  const count = beat < 2;
  const skipped = note?.action === "number" && !reading;
  const earlyDone = last?.note.action === "number" && note?.beat - g.position > 2.4;
  const palm = !count && !earlyDone && (note?.sign || reading);
  const kind = count || skipped || earlyDone || palm ? null : note?.icon;
  let title = note?.label;
  if (count) title = "听鼓点";
  else if (!note) title = g.passed ? "漂亮！" : "再接再厉";
  else if (skipped) title = "再来！";
  else if (earlyDone) title = last.ok ? "答对了！" : "再试一次";

  return (
    <section className={"challenge" + (palm ? " hand-lesson" : "")}>
      <Avatar level={level} kind={kind} palm={palm} fingers={reading ? note.digit : 0} />
      {!palm && (
        <div className="call" key={count ? "count" : g.index + "-" + Number(earlyDone)}>
          <div className="speech" aria-live="polite">
            <strong>{title}</strong>
          </div>
        </div>
      )}
    </section>
  );
}

export function Status({ game: g, beat }) {
  const ready = g.hits >= g.stage.need;
  return (
    <div className="status">
      <span className={"count-score" + (ready ? " met" : "")}>
        <GreedRingGlyph size={21} />
        {ready ? "达标" : "命中"}
        <strong>{g.hits}</strong>
        {!ready && <> / {g.stage.need}</>}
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
  const firstBeats = beat >= 0 && beat < 4 && !g.open;
  return (
    <div className={"beat-field" + (g.open ? " open" : "")}>
      <div className="fence top-fence" />
      <div className="fence bottom-fence" />
      <div className="rail" aria-label="节拍轨道">
        <div className="tempo-line" />
        <div className="station">
          <div className="target-aura" />
          <div className="gold-ring" />
          <div className="ring-arrow" />
        </div>
        <div className="conveyor">
          {Array.from({ length: g.endBeat + 6 }, (_, i) => (
            <i key={i} className={"tick-mark" + (i % 4 === 0 ? " strong" : "")} style={{ left: i * 100 + "%" }} />
          ))}
          {g.chart.map((note, i) => {
            const answer = note.action === "number";
            const skipped = answer && g.index === i && !g.reading;
            if (i < g.index || skipped) return null;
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
function RewardArt({ level, reverse = false, spell = false }) {
  const reward = spell ? STEAL : STAGES[level].reward;
  return (
    <span className={"gift" + (reverse ? " back" : " face")}>
      {reverse ? (
        <img src={back} alt="卡背" />
      ) : (
        <>
          <img src={spell ? steal : LOOT[level]} alt={reward.name} />
          <span className="rank">
            <b>{reward.id}</b>
            <b>{reward.rank}</b>
          </span>
          <b className="card-name">{reward.name}</b>
        </>
      )}
    </span>
  );
}

export function Finish({ game: g, screen, draw, retry, home, next }) {
  const { level, passed, hits, total, perfect, bestCombo, numbers } = g;
  const reward = screen === "reward";
  const cast = level > 0;
  const prompt = cast ? "打出「强夺」" : "翻开卡牌";
  if (reward)
    return (
      <main className="end-screen reward">
        <h1 className="gi-title">{cast ? "轮到你出牌！" : "特训成功！"}</h1>
        <div className="draw-spot">
          <button className="draw-card" onClick={draw} aria-label={prompt}>
            <span className="fans">
              <RewardArt level={level} reverse={!cast} spell={cast} />
            </span>
            <span className="gi-btn">
              {prompt}
              <NenGlyph name="next" size={18} />
            </span>
          </button>
        </div>
      </main>
    );
  return (
    <main className={"end-screen result" + (passed ? " won" : " lost")}>
      {passed && (
        <div className="pull">
          <RewardArt level={level} />
        </div>
      )}
      <div className="record-sheet">
        <span className="result-stage">
          {level + 1} / 3　{g.stage.title}
        </span>
        <h1 className="gi-title">{!passed ? "再试一次" : level === 2 ? "挑战完成！" : "过关！"}</h1>
        <div className="scores">
          <div>
            <b>
              {hits}
              <small> / {total}</small>
            </b>
            命中
          </div>
          <div>
            <b>{perfect}</b>完美
          </div>
          <div>
            <b>{bestCombo}</b>最高连击
          </div>
        </div>
        <p className="after-note">
          {!passed
            ? "命中 " + g.stage.need + " 次就能过关，等光点进金圈再按。"
            : level === 0
              ? "趣味报数　" + numbers + " / 3　·　不计入成绩"
              : "夺得「" + g.stage.reward.name + "」"}
        </p>
        <div className="end-actions">
          <button className="gi-btn gi-btn--paper home-btn" onClick={home}>
            选关
          </button>
          <button className={"gi-btn retry" + (passed && level < 2 ? " gi-btn--paper" : "")} onClick={retry}>
            <UndoArcGlyph size={18} />
            再来一次
          </button>
          {passed && level < 2 && (
            <button className="gi-btn next" onClick={next}>
              下一关
              <NenGlyph name="next" size={16} />
            </button>
          )}
        </div>
      </div>
    </main>
  );
}
export function Modal({ paused, close, retry, home, level }) {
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
        <p className="dialog-info">观察对手的动作，光点进入金圈时按键。命中 {s.need} 次就能过关。</p>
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
        <div className="modal-actions">
          {paused && (
            <>
              <button className="gi-btn gi-btn--paper home-btn" onClick={home}>
                选关
              </button>
              <button className="gi-btn gi-btn--paper retry" onClick={retry}>
                重来
              </button>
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
