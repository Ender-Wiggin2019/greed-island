import React from "react";
import {
  NenGlyph,
  SoundGlyph,
  GreedRingGlyph,
  StreakFlameGlyph,
  TrophyCupGlyph,
  BookDeckGlyph,
} from "../../src/components/IslandGlyphs.jsx";
import { ACTIONS, LEVELS, PRIZES, ROUNDS, VERBS } from "./engine.js";
import clash from "./art/clash.webp";
import island from "../../public/art/brand/greed-island-512.webp";
import bisky from "../../public/art/intro/bisky.webp";
import book from "../../public/art/icons/book.webp";
import steal from "../../public/art/island-thumbs/1021-normal.webp";
import sight from "../../public/art/island-thumbs/1015-normal.webp";
import reflect from "../../public/art/island-thumbs/1004-normal.webp";
import leave from "../../public/art/island-thumbs/1039-normal.webp";
import dragon from "../../public/art/island-thumbs/051-full.webp";
import planet from "../../public/art/island-thumbs/081-full.webp";
import angel from "../../public/art/island-thumbs/017-full.webp";

const ART = { 1021: steal, 1015: sight, 1004: reflect, 1039: leave, "051": dragon, "081": planet, "017": angel };
const HOTKEYS = ["A", "S", "D"];
const RESULT = { strike: "反击命中", guard: "挡住了", focus: "识破了", feint: "稳住了", sign: "答对了！" };
const MISSED = { strike: "错失破绽", guard: "没防住", focus: "被迷惑了", feint: "中了虚招", sign: "慢了一步" };

export function Circle({ label, onClick, children, ...props }) {
  return (
    <button className="circle" type="button" aria-label={label} title={label} onClick={onClick} {...props}>
      {children}
    </button>
  );
}
export function Toolbar({ muted, toggleSound, help, pause, active }) {
  return (
    <div className="toolbar">
      {!active && (
        <button className="guide-button" onClick={help}>
          <NenGlyph name="help" size={19} />
          玩法
        </button>
      )}
      <Circle label={muted ? "开启声音" : "关闭声音"} onClick={toggleSound} aria-pressed={!muted}>
        <SoundGlyph muted={muted} size={21} />
      </Circle>
      {active && (
        <Circle label="暂停" onClick={pause}>
          <NenGlyph name="pause" size={21} />
        </Circle>
      )}
    </div>
  );
}

export function Title({ level, choose, start, record }) {
  return (
    <main className="home">
      <div className="sky" />
      <div className="rays" />
      <div className="cover-art">
        <img fetchPriority="high" src={clash} alt="两名对手在峡谷中挥拳交锋" />
      </div>
      <div className="home-shade" />
      <img className="brand" alt="GREED ISLAND" src={island} />
      <div className="wordmark">
        <div className="streaks left" />
        <div className="streaks right" />
        <h1 className="gi-title">
          <span>念力</span>
          <span>交锋</span>
        </h1>
        <div className="wordmark-en">
          <i />
          NEN <GreedRingGlyph size={16} /> DUEL
          <i />
        </div>
      </div>
      <div className="launch">
        <div className="modes" role="group" aria-label="对练难度">
          {LEVELS.map((l, i) => (
            <button key={i} onClick={() => choose(i)} aria-pressed={level === i}>
              <span className="bars" aria-hidden="true">
                {Array.from({ length: i + 1 }, (_, k) => (
                  <i key={k} />
                ))}
              </span>
              {l.name}
            </button>
          ))}
        </div>
        <p className="mode-desc" aria-live="polite">
          {LEVELS[level].note}
        </p>
        <button className="gi-btn launch-btn" onClick={start}>
          <NenGlyph name="play" size={24} />
          开始对练<kbd>Enter</kbd>
        </button>
        {record && (
          <div className="best">
            <TrophyCupGlyph size={17} />
            最佳战绩　{record.cards} 张卡 · 命中 {record.accuracy}%
          </div>
        )}
      </div>
    </main>
  );
}

export function Dialog({ title, quit, children, type = "" }) {
  const ref = React.useRef(null);
  React.useLayoutEffect(() => {
    const el = ref.current;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={"panel-dialog " + type}
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault();
        quit();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) quit();
      }}
    >
      <div className="paper-body">
        <Circle label="关闭" onClick={quit}>
          <NenGlyph name="close" size={20} />
        </Circle>
        <h2>{title}</h2>
        {children}
      </div>
    </dialog>
  );
}
export function Help({ close }) {
  return (
    <Dialog title="比司吉的修行笔记" quit={close} type="help">
      <div className="teacher">
        <img src={bisky} alt="比司吉" />
        <p>
          看对手，把气聚到正确的位置。
          <br />
          每拍只出一招，慢慢来！
        </p>
      </div>
      <div className="lessons">
        {[
          ["strike", "攻", "对手露出破绽，聚气出拳。"],
          ["guard", "防", "挡拳脚。绯焰掌聚气时也要防。"],
          ["focus", "凝", "看见藏气或老师举指，凝聚双眼。"],
          ["hold", "坚", "虚晃或掌心散气时，别按键。"],
        ].map(([id, word, desc], i) => (
          <div key={id}>
            <b className={id}>{word}</b>
            <span>{desc}</span>
            <kbd>{HOTKEYS[i] || "不按"}</kbd>
          </div>
        ))}
      </div>
      <p>
        <strong>趣味抢答</strong>　举指时先按凝，再选 1、2、3。报数只记趣味成绩，答错不影响对战。
      </p>
      <p>
        <strong>翻书出牌</strong>　每轮接够招数就能安全强夺，没接够可用反射或念视。三轮内带走三张卡就能完胜。
      </p>
      <button className="gi-btn wide" onClick={close}>
        明白了
      </button>
    </Dialog>
  );
}
export function Pause({ resume, restart, home, help }) {
  return (
    <Dialog title="对练暂停" quit={resume} type="pause">
      <button className="gi-btn wide" onClick={resume}>
        <NenGlyph name="play" size={18} />
        继续对练
      </button>
      <button className="gi-btn gi-btn--paper wide" onClick={help}>
        查看玩法
      </button>
      <button className="gi-btn gi-btn--paper wide" onClick={restart}>
        重新开始
      </button>
      <button className="text-btn" onClick={home}>
        返回选难度
      </button>
    </Dialog>
  );
}

export function Hud({ game: g }) {
  return (
    <div className="hud">
      <div className="round">
        <span>{g.config.name}</span>第 {g.round} / {ROUNDS} 轮
      </div>
      <div className="beat-track">
        <div className="beat-icons">
          {g.moves.map(({ kind }, i) => {
            const result = g.results[i];
            const cls = result ? (result.ok ? "won" : "missed") : g.index === i ? "current" : "";
            return (
              <span key={i} className={cls + (kind === "sign" ? " extra" : "")}>
                {kind === "sign" ? (
                  <NenGlyph name="pointer" size={16} />
                ) : result ? (
                  <NenGlyph name={result.ok ? "check" : "close"} size={14} />
                ) : null}
              </span>
            );
          })}
        </div>
        <div className="track-label">
          {g.ready ? "已占先手" : "先手目标"}{" "}
          <strong>{g.ready ? <NenGlyph name="check" size={16} /> : g.roundHits + " / " + g.config.need}</strong>
          {g.sight && <em>念视</em>}
        </div>
      </div>
    </div>
  );
}

function cueInfo(g) {
  const kind = g.move.kind;
  if (g.phase === "count")
    return [
      Math.ceil(g.remaining / 600),
      g.sight ? "念视生效 · 招式提前显现" : "接对 " + g.config.need + " 招，抢下先手",
    ];
  if (g.phase === "resolve") {
    if (kind === "sign")
      return [g.ok ? "答对了！" : g.answer ? "再试一次！" : "慢了一步", "趣味抢答　" + g.numbers + " / " + g.quizzes];
    return [
      g.ok ? RESULT[kind] : MISSED[kind],
      g.ok
        ? g.combo >= 2
          ? g.combo + " 连击"
          : "漂亮！"
        : kind === "feint"
          ? "虚晃时别按键"
          : "这招用「" + VERBS[kind] + "」",
    ];
  }
  if (g.phase === "digit") return [g.move.digit, "报出看到的数字"];
  if (kind === "sign") return ["比司吉举指", g.pressed ? "下次记得用「凝」" : "用「凝」看数字"];
  if (g.masked) return ["绯焰掌", "观察气流"];
  if (g.level === 2 && !g.sight && (kind === "feint" || kind === "guard")) {
    return ["绯焰掌", kind === "feint" ? "掌心散气" : g.move.low ? "气转向腿部" : "掌心聚气"];
  }
  const title = {
    strike: "露出破绽",
    guard: g.move.low ? "扫腿来袭" : "直拳来袭",
    focus: "隐去气息",
    feint: "虚晃一招",
  }[kind];
  const detail = {
    strike: "攻 · 聚气出拳",
    guard: g.move.low ? "防 · 护住腹部" : "防 · 护住上身",
    focus: "凝 · 看穿对方",
    feint: "坚 · 无需按键",
  }[kind];
  return [
    title,
    g.showHelp
      ? detail
      : kind === "feint"
        ? "保持「坚」"
        : g.level === 1
          ? { strike: "中门大开", guard: "注意落点", focus: "看清她的身影" }[kind]
          : "",
  ];
}
export function Cue({ game: g }) {
  const [title, desc] = cueInfo(g);
  const result = g.phase === "resolve",
    count = g.phase === "count";
  const quiz = g.move.kind === "sign" && !count;
  const tone = result ? (g.ok ? "good" : "bad") : count ? "count" : g.masked ? "hold" : g.move.kind;
  return (
    <div
      className={"cue " + tone + (quiz ? " quiz" : "") + (g.phase === "digit" ? " show-digit" : "")}
      key={g.round + "-" + g.index + "-" + g.phase + "-" + (count ? title : g.masked)}
      aria-live="polite"
    >
      {quiz && (
        <div className="mentor">
          <img alt="比司吉" src={bisky} />
          <span>
            <NenGlyph name="pointer" size={26} />
          </span>
        </div>
      )}
      <div className="message">
        <strong className="gi-title">{title}</strong>
        {desc && <small>{desc}</small>}
      </div>
    </div>
  );
}

export function Pad({ game: g, press, timerRef }) {
  const quiz = g.phase === "digit" || (g.phase === "resolve" && g.move.kind === "sign" && g.pressed === "focus");
  const active = (g.phase === "cue" && !g.pressed) || g.phase === "digit";
  const tip = g.showHelp && g.phase === "cue" && !g.pressed ? (g.move.kind === "sign" ? "focus" : g.move.kind) : "";
  return (
    <div className="console">
      <div className="metrics">
        <span className="chain">
          <StreakFlameGlyph size={19} />
          <strong>{g.combo}</strong> 连击
        </span>
        <div className="clock-track">
          <i ref={timerRef} />
        </div>
        <span className="taken">
          <BookDeckGlyph size={19} /> 战利品 <strong>{g.loot.length}</strong>/3
        </span>
      </div>
      <div className="pad" role="group" aria-label={quiz ? "选择数字" : "念气按键"}>
        {ACTIONS.map((id, i) => {
          const command = quiz ? String(i + 1) : id;
          const picked = quiz ? g.answer === i + 1 : g.pressed === id;
          return (
            <button
              type="button"
              key={id}
              aria-label={quiz ? "数字 " + command : VERBS[id]}
              aria-disabled={!active}
              className={["key", id, picked ? "chosen" : "", tip === id ? "tip" : ""].join(" ")}
              onPointerDown={(e) => {
                if (e.button === 0 && e.isPrimary) {
                  e.preventDefault();
                  press(command);
                }
              }}
              onClick={(e) => {
                if (e.detail === 0) press(command);
              }}
            >
              {quiz ? (
                <strong className="quiz-number">{command}</strong>
              ) : (
                <>
                  <NenGlyph name={id} size={35} />
                  <strong>{VERBS[id]}</strong>
                </>
              )}
              <kbd>{quiz ? command : HOTKEYS[i]}</kbd>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function recommend(g) {
  const cards = g.offers();
  if (g.ready) return 0;
  if (!cards[2].blocked) return 2;
  if (!cards[1].blocked) return 1;
  return g.loot.length ? 3 : 0;
}
function Pocket({ loot, show = false }) {
  return (
    <div className="pocket" aria-label={"已得 " + loot.length + " 张卡"}>
      {PRIZES.map((p, i) => (
        <div key={p.id} className={i < loot.length ? "caught" : "empty"} title={p.name}>
          {i < loot.length ? <img src={ART[p.id]} alt={p.name} /> : <GreedRingGlyph size={27} />}
          {show && <span>{i < loot.length ? p.name : "未取得"}</span>}
        </div>
      ))}
    </div>
  );
}
export function SpellBook({ game: g, selected, select, cast, home }) {
  const cards = g.offers(),
    choice = cards[selected];
  return (
    <main className="book-screen scrim">
      <div className="book-panel">
        <div className="book-header">
          <img alt="" src={book} />
          <div>
            <h2 className="gi-title">BOOK!</h2>
            <p>第 {g.round} 轮结束 · 时间暂停</p>
          </div>
          <Pocket loot={g.loot} />
        </div>
        <div className="turn-note">
          <span className={g.ready ? "secure" : "danger"}>{g.ready ? "抢到先手" : "对手反抢"}</span>
          <p>
            接对 {g.roundHits} / {g.config.beats} 招，{g.ready ? "现在可以安全强夺。" : "选一张咒语应对。"}
          </p>
        </div>
        <div className="spells" role="group" aria-label="选择本轮咒语">
          {cards.map((card, i) => (
            <button
              className={"spell" + (selected === i ? " selected" : "") + (card.blocked ? " locked" : "")}
              key={card.id}
              onClick={() => select(i)}
              aria-pressed={selected === i}
              aria-label={card.name}
            >
              <span className="spell-top">
                <em>{card.id}</em>
                <b>{card.rank}</b>
              </span>
              <img src={ART[card.id]} alt="" />
              <strong>{card.name}</strong>
              <span className="spell-use">
                {card.blocked
                  ? "暂不可用"
                  : card.take > 0
                    ? "夺 " + card.take + " 张"
                    : card.id === "1015"
                      ? "看穿下轮"
                      : card.id === "1039"
                        ? "带牌离场"
                        : "有风险"}
              </span>
            </button>
          ))}
        </div>
        <div className="effect" aria-live="polite">
          <b>{choice.name}</b>
          <span>{choice.blocked || choice.effect}</span>
        </div>
        <div className="book-actions">
          <button className="text-btn" onClick={home}>
            退出对练
          </button>
          <span className="book-keys">
            <kbd>1–4</kbd> 选牌　<kbd>Enter</kbd> 施放
          </span>
          <button className="gi-btn" disabled={!!choice.blocked} onClick={cast}>
            施放「{choice.name}」<NenGlyph name="next" size={16} />
          </button>
        </div>
      </div>
    </main>
  );
}
export function Cast({ game: g }) {
  const { name, id, gained, lost } = g.lastCast;
  const msg = gained.length
    ? "获得 " + gained.map((p) => "「" + p.name + "」").join("")
    : lost
      ? "「" + lost.name + "」被抢回"
      : g.sight
        ? "下轮看穿招式，强夺可取两张"
        : g.escaped
          ? "带着战利品离开"
          : "被挡下了";
  return (
    <div className="cast scrim">
      <div className="cast-art">
        <img alt="" src={ART[id]} />
      </div>
      <h2 className="gi-title">{name} ON!</h2>
      <p>{msg}</p>
    </div>
  );
}
export function Results({ game: g, home, restart, next, record }) {
  const count = g.loot.length;
  return (
    <main className="results scrim">
      <div className="results-page">
        <div className="ribbon">
          <TrophyCupGlyph size={20} />
          {g.config.name} · 对练结束
        </div>
        <h2 className="gi-title">
          {count === 3 ? "完胜收网" : g.escaped ? "成功脱身" : count ? "带牌而归" : "再练一场"}
        </h2>
        <Pocket loot={g.loot} show />
        <div className="score">
          <div>
            接招
            <strong>
              {g.hits}
              <small> / {g.attempts}</small>
            </strong>
          </div>
          <div>
            最高连击<strong>{g.bestCombo}</strong>
          </div>
          <div>
            趣味抢答
            <strong>
              {g.numbers}
              <small> / {g.quizzes}</small>
            </strong>
          </div>
        </div>
        <p className="record">
          {record
            ? "刷新本地最佳战绩"
            : count
              ? "本场带回 " + count + " 张卡"
              : "看见破绽就攻，拳脚袭来就防，藏气时用凝。"}
        </p>
        <div className="result-actions">
          <button className="gi-btn gi-btn--paper" onClick={home}>
            选择难度
          </button>
          <button className="gi-btn" onClick={restart}>
            再来一局
          </button>
          {count === 3 && g.level < 2 && (
            <button className="gi-btn gi-btn--sea" onClick={next}>
              挑战{LEVELS[g.level + 1].name}
            </button>
          )}
        </div>
      </div>
    </main>
  );
}
