import React, { useEffect, useRef, useState } from "react";
import { ArenaGlyph as Glyph, NenGlyph, SoundGlyph } from "../../src/components/IslandGlyphs.jsx";
import { BASE, SKILLS, SEQUENCES, GUIDES, LESSONS, RIVALS, byId, responses, LADDER, recipe } from "./roster.js";
import { PRIZE } from "./trial.js";
import { logo, portraits, map, stadium, canyon, meeting, card, cardArt, moodNames } from "./art.js";

export function Face({ who, frame = 0, className = "" }) {
  return (
    <span
      role="img"
      aria-label={who.name + " · " + moodNames[frame]}
      className={"na-face " + className}
      data-face={who.face}
      data-mood={frame}
    >
      <i
        style={{
          backgroundImage: "url(" + portraits[who.face] + ")",
          backgroundPosition: ((frame % 4) * 100) / 3 + "% " + (frame > 3 ? 100 : 0) + "%",
        }}
      />
    </span>
  );
}

export function Sound({ app }) {
  return (
    <button
      className="na-icon"
      title="音乐和音效 (M)"
      onClick={app.mute}
      aria-label={app.state.muted ? "开启声音" : "关闭声音"}
    >
      <SoundGlyph muted={app.state.muted} size={23} />
    </button>
  );
}
export function Primary({ children, onClick, action }) {
  return (
    <button data-action={action} className="na-primary" onClick={onClick}>
      {children}
      <Glyph name="arrow" size={23} />
    </button>
  );
}
export function Nav({ app }) {
  const { page } = app.state;
  return (
    <header className="na-nav">
      <button className="na-logo" onClick={() => app.go("map")} aria-label="贪婪之岛 · 念力修行">
        <img src={logo} alt="GREED ISLAND" />
        <strong>念力修行</strong>
      </button>
      <nav aria-label="模式">
        {[
          ["map", "map", "修行地图"],
          ["roster", "trainer", "自由对练"],
          ["tournament", "trophy", "三人连擂"],
        ].map(([id, icon, name]) => (
          <button key={id} data-nav={id} onClick={() => app.go(id)} aria-current={page === id ? "page" : undefined}>
            <Glyph name={icon} size={21} />
            {name}
          </button>
        ))}
      </nav>
      <Sound app={app} />
    </header>
  );
}
export function Skill({ id, short = false }) {
  return (
    <span className={"na-skill tone-" + id}>
      <Glyph name={id} size={20} />
      <strong>{SKILLS[id].name}</strong>
      {!short && <small>{SKILLS[id].what}</small>}
    </span>
  );
}
export function Recipe({ skill }) {
  return (
    <span className="na-recipe">
      {SEQUENCES[skill].map((id, i) => (
        <React.Fragment key={i}>
          {i > 0 && <NenGlyph name="next" size={14} />}
          <Skill id={id} short />
        </React.Fragment>
      ))}
    </span>
  );
}

function LessonTicket({ app, index }) {
  const area = GUIDES[index];
  const lesson = LESSONS[index];
  const done = app.state.done.includes(area.id);
  return (
    <aside key={area.id} className="na-ticket na-paper" data-place={area.id}>
      <div
        className={"na-ticket-art" + (lesson ? "" : " arena")}
        style={{ backgroundImage: "url(" + (lesson ? canyon : stadium) + ")" }}
      >
        {lesson ? <Face who={lesson} frame={[0, 4, 6][index]} /> : <Trio />}
        <span className="na-tag">{lesson ? "修行 " + lesson.code : "安多奇拔"}</span>
        <span className="na-castname">{lesson ? "比司吉" : "月例悬赏"}</span>
      </div>
      <div className="na-ticket-body">
        <div className="na-place">
          <Glyph name={lesson ? "map" : "arena"} size={19} />
          {area.name}
          {done && (
            <strong>
              <NenGlyph name="check" size={17} />
              已完成
            </strong>
          )}
        </div>
        <h2>{area.lesson}</h2>
        <p>{lesson ? lesson.line : "安多奇拔的月度大赛开场了！带上同一套咒语卡，连续挑战三名对手。"}</p>
        <div className="na-topics">
          {lesson ? lesson.teach.map((m) => <Skill key={m.skill} id={m.skill} short />) : <Prize />}
        </div>
        <Primary
          action="map-start"
          onClick={() => (lesson ? app.start(lesson, { guide: app.props.guide !== false }) : app.go("tournament"))}
        >
          {lesson ? (done ? "再练一次" : "跟比司吉学习") : "前往擂台"}
        </Primary>
      </div>
    </aside>
  );
}

export function Journey({ app }) {
  const { selected, done } = app.state;
  return (
    <section className="na-journey">
      <div className="na-map-board">
        <div className="na-map-head">
          <h1>修行地图</h1>
          <div className="na-map-progress" aria-label={"已完成 " + done.length + " 个地点"}>
            {GUIDES.map((g) => (
              <i key={g.id} className={done.includes(g.id) ? "filled" : ""} />
            ))}
            <b>{done.length} / 4</b>
          </div>
        </div>
        <div className="na-map">
          <img src={map} loading="eager" alt="从岩石荒地出发，途经玛莎多拉山道与石柱高地，前往安多奇拔的海岛路线" />
          {GUIDES.map((g, i) => (
            <button
              key={g.id}
              className={"na-pin pin-" + i}
              data-pin={g.id}
              onClick={() => app.choose(i)}
              aria-label={g.theme + " · " + g.name}
              aria-pressed={selected === i}
            >
              <span>
                {done.includes(g.id) ? (
                  <NenGlyph name="check" size={22} />
                ) : i === 3 ? (
                  <Glyph name="trophy" size={21} />
                ) : (
                  i + 1
                )}
              </span>
              <strong>{i === 3 ? "安多奇拔 · 擂台" : g.name}</strong>
            </button>
          ))}
        </div>
        <div className="na-map-foot">
          <span>
            <Glyph name="route" size={17} />
            选一处地点，开始修行
          </span>
          <button className="na-link" onClick={() => app.go("expressions")}>
            <Glyph name="book" size={18} />
            角色图鉴
            <NenGlyph name="next" size={16} />
          </button>
        </div>
      </div>
      <LessonTicket app={app} index={selected} />
    </section>
  );
}

function Trio() {
  return (
    <div className="na-trio">
      {LADDER.map((id, i) => (
        <Face key={id} who={byId(id)} frame={[4, 0, 6][i]} />
      ))}
    </div>
  );
}
function Prize() {
  return (
    <div className="na-prize">
      <img src={cardArt(PRIZE)} alt="" />
      <span>
        优胜奖品{" "}
        <b>
          #{PRIZE} {card(PRIZE).name}
        </b>
      </span>
    </div>
  );
}
export function Tournament({ app }) {
  return (
    <section className="na-bracket na-paper">
      <div className="na-grand" style={{ backgroundImage: "url(" + stadium + ")" }}>
        <div className="na-event">
          <span className="na-tag">安多奇拔 · 月例悬赏</span>
          <h1>三人连擂</h1>
        </div>
        <div className="na-versus">
          {LADDER.map((id, i) => (
            <div key={id} className="na-fighter">
              <Face who={byId(id)} frame={[4, 0, 6][i]} />
              <b>{byId(id).name}</b>
              <em>{["首擂", "次擂", "决胜"][i]}</em>
            </div>
          ))}
        </div>
      </div>
      <div className="na-bracket-info">
        <h2>一套咒语卡，连赢三人</h2>
        <p>击溃一人，出一张进攻牌就能晋级。失守时可以用防守牌挡下攻击，硬接两次就会出局。</p>
        <Prize />
        <Primary action="tournament-start" onClick={() => app.start(byId(LADDER[0]), { tournament: true })}>
          上擂台
        </Primary>
        <button className="na-link" onClick={() => app.go("roster")}>
          先找对手练习
          <NenGlyph name="next" size={17} />
        </button>
      </div>
    </section>
  );
}

export function Roster({ app }) {
  const [filter, setFilter] = useState(-1);
  return (
    <section className="na-roster">
      <div className="na-list-head">
        <h1>自由对练</h1>
        <div className="na-tabs">
          {["全部", "入门", "进阶", "高手"].map((level, i) => (
            <button key={level} aria-pressed={filter === i - 1} onClick={() => setFilter(i - 1)}>
              {level}
            </button>
          ))}
        </div>
      </div>
      <div className="na-rivals">
        {RIVALS.filter((s) => filter === -1 || s.band === filter).map((s, i) => (
          <button key={s.id} className="na-opponent na-paper" data-stage={s.id} onClick={() => app.brief(s)}>
            <div>
              <Face who={s} frame={s.id === "hisoka" ? 0 : [0, 6, 4, 1][i % 4]} />
              <span className={"na-level band-" + s.band}>{["入门", "进阶", "高手"][s.band]}</span>
            </div>
            <b>{s.name}</b>
            <span>{s.moves.length} 种招式</span>
          </button>
        ))}
      </div>
      <footer className="na-list-foot">
        <button className="na-link" onClick={() => app.go("expressions")}>
          <Glyph name="book" size={19} />
          角色图鉴
        </button>
        <button className="na-link" onClick={() => app.go("map")}>
          <Glyph name="map" size={19} />
          跟比司吉学念
        </button>
      </footer>
    </section>
  );
}

export function Reference({ stage }) {
  return (
    <div className="na-reference">
      {responses(stage).map((group) => (
        <div key={group.name}>
          <span>{group.tells.join("、")}</span>
          {group.name !== SKILLS[group.skill].name || SEQUENCES[group.skill].length > 1 ? (
            <b>{group.name}</b>
          ) : null}
          <span className="na-inputs">
            <Recipe skill={group.skill} />
            {BASE[group.skill] && <kbd>{BASE[group.skill].key}</kbd>}
          </span>
        </div>
      ))}
    </div>
  );
}

export function Brief({ app, stage }) {
  const lesson = stage.lesson;
  const guide = lesson && app.props.guide !== false;
  return (
    <section className="na-brief na-paper">
      <div className="na-brief-scene" style={{ backgroundImage: "url(" + (lesson ? canyon : stadium) + ")" }}>
        <span className="na-tag">
          {lesson ? "比司吉 · 第 " + stage.code + " 课" : stage.moves.length + " 种招式"}
        </span>
        {lesson === 1 ? (
          <img className="na-meeting" src={meeting} alt="奇犽和小杰在旅途中遇见比司吉" />
        ) : (
          <Face who={stage} frame={lesson ? 4 : 0} />
        )}
        <p>{stage.line}</p>
      </div>
      <div className="na-brief-info">
        <div className="na-place">
          <Glyph name={lesson ? "trainer" : "arena"} size={21} />
          {lesson ? stage.place : "自由对练 · " + ["入门", "进阶", "高手"][stage.band]}
        </div>
        <h1>{lesson ? stage.title : stage.name}</h1>
        {lesson ? (
          <div className="na-syllabus">
            {stage.teach.map((m) => (
              <div key={m.label}>
                <Skill id={m.skill} short />
                <span>
                  {m.quiz ? "看见食指，找出隐藏的气" : m.weak ? "趁对手虚弱潜入卡袋" : SKILLS[m.skill].what}
                </span>
                {SEQUENCES[m.skill].length > 1 && <Recipe skill={m.skill} />}
              </div>
            ))}
          </div>
        ) : (
          <Reference stage={stage} />
        )}
        <p className="na-rules">
          {lesson
            ? "先跟着比司吉试一遍，再看她的动作独立应对。"
            : "看招后有 " +
              stage.read / 1000 +
              " 秒起手。应对成功 " +
              stage.need +
              " 次，打出一张进攻牌。率先进攻两次即胜。"}
        </p>
        <Primary action="begin" onClick={() => app.start(stage, { guide: Boolean(guide) })}>
          {guide ? "开始教学" : lesson ? "开始考验" : "开始对练"}
        </Primary>
        {guide ? (
          <button className="na-link" onClick={() => app.start(stage)}>
            跳过教学，直接考验
          </button>
        ) : (
          <button className="na-link" onClick={() => app.go(lesson ? "map" : "roster")}>
            {lesson ? "返回修行地图" : "换个对手"}
          </button>
        )}
      </div>
    </section>
  );
}

export function Expressions({ app }) {
  const [who, setWho] = useState(byId(app.props.stageId));
  return (
    <section className="na-gallery">
      <div className="na-list-head">
        <h1>角色图鉴</h1>
        <button className="na-link" onClick={() => app.brief(who)}>
          和{who.name}
          {who.lesson ? "学习" : "对练"}
          <NenGlyph name="next" size={18} />
        </button>
      </div>
      <div className="na-tabs">
        {[LESSONS[0], ...RIVALS].map((s) => (
          <button key={s.id} onClick={() => setWho(s)} aria-pressed={s.face === who.face}>
            {s.name}
          </button>
        ))}
      </div>
      <div className="na-grid">
        {moodNames.map((m, i) => (
          <div key={m} className="na-paper">
            <Face who={who} frame={i} />
            <b>{m}</b>
          </div>
        ))}
      </div>
    </section>
  );
}

export function Panel({ children, label, close }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      className="na-modal na-paper"
      ref={ref}
      aria-label={label}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <div className="na-modal-head">
        <h2>{label}</h2>
        <button className="na-icon" aria-label="关闭" onClick={close}>
          <NenGlyph name="close" />
        </button>
      </div>
      {children}
    </dialog>
  );
}

function Review({ history, close }) {
  const secs = (ms) => (ms === null ? "—" : (ms / 1000).toFixed(2) + " 秒");
  return (
    <Panel label="招式复盘" close={close}>
      <p>起手从招式出现时算起，连招只算两下之间的时间。读数练习不计入判定。</p>
      <div className="na-reviews">
        {history.map(({ stage, round, attempts, id }, i) => (
          <section key={i}>
            <h3>
              {stage.name} · 第 {round} 段 <span>{id === "hard" ? "硬接" : card(id).name}</span>
            </h3>
            <div className="na-limits">
              起手 {stage.read / 1000} 秒
              {stage.moves.some((m) => SEQUENCES[m.skill].length > 1) && " · 连招 " + stage.combo / 1000 + " 秒"}
            </div>
            <table>
              <thead>
                <tr>
                  <th>招式</th>
                  <th>你的应对</th>
                  <th>起手</th>
                  <th>连招</th>
                </tr>
              </thead>
              <tbody>
                {attempts.map((x, k) => (
                  <tr key={k} className={x.ok ? "" : "na-error"}>
                    <td>{x.label}</td>
                    <td>
                      {x.keys.length ? x.keys.map((key) => BASE[key].name).join(" → ") : "未按键"}
                      {x.ok ? (
                        <NenGlyph name="check" size={15} />
                      ) : (
                        <small>
                          {x.absorbed ? "气护身 · " : ""}应为{recipe(x.skill)}
                        </small>
                      )}
                    </td>
                    <td>{x.reaction === null ? "超时" : secs(x.reaction)}</td>
                    <td>{x.reaction !== null && x.reason === "late" ? "超时" : secs(x.follow)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        ))}
      </div>
    </Panel>
  );
}
export function Results({ app }) {
  const [review, setReview] = useState(false);
  const trial = app.trial;
  const { stage, won, mode, loot, stats } = trial;
  const lesson = mode === "lesson";
  const ladder = mode === "ladder";
  const title = won ? (lesson ? "通过考验" : ladder ? "擂台冠军" : "对练获胜") : "惜败";
  const next = lesson ? LESSONS[stage.lesson] : null;
  const cta = won && lesson ? (next ? "下一课 · " + next.sub : "去安多奇拔打擂") : "再来一次";
  const proceed = () => (won && lesson ? (next ? app.brief(next) : app.go("tournament")) : app.restart());
  return (
    <section className="na-result na-paper">
      <div className="na-end-art" style={{ backgroundImage: "url(" + (lesson ? canyon : stadium) + ")" }}>
        {lesson && won ? (
          <img className="na-meeting" src={meeting} alt="小杰、奇犽和比司吉围着卡册庆祝" />
        ) : (
          <Face who={stage} frame={won ? 7 : 4} />
        )}
        <span className="na-tag">{ladder ? "安多奇拔" : stage.name + " · " + stage.title}</span>
      </div>
      <div className="na-summary">
        <h1>{title}</h1>
        <p>
          {!won
            ? "硬接了两次攻击，本次收获已归还。"
            : lesson
              ? [
                  "很好！下一次，别只相信自己的眼睛。",
                  "看得见气了！接下来试试变换次序。",
                  "能看、能防、能追踪。去城里挑战一下吧！",
                ][stage.lesson - 1]
              : ladder
                ? "拿下三场连胜，赢得了真实之剑！"
                : "你先抢到了两次进攻机会。"}
        </p>
        <div className="na-stats">
          {[
            ["应对成功", stats.hits],
            ["合拍", stats.perfect],
            ["失误", stats.misses],
            ...(stats.seen ? [["读对数字", stats.read + "/" + stats.seen]] : []),
          ].map(([s, v]) => (
            <span key={s}>
              <b>{v}</b>
              {s}
            </span>
          ))}
        </div>
        {loot.length > 0 && (
          <div className="na-winnings" aria-label="本局收获">
            {loot.map((id, i) => (
              <div key={i}>
                <img src={cardArt(id)} alt="" />
                <span>{card(id).name}</span>
              </div>
            ))}
          </div>
        )}
        <Primary action="next" onClick={proceed}>
          {cta}
        </Primary>
        {review && <Review history={trial.history} close={() => setReview(false)} />}
        <div className="na-summary-links">
          <button className="na-link" onClick={() => app.go("map")}>
            修行地图
          </button>
          <button className="na-link" data-action="review" onClick={() => setReview(true)}>
            招式复盘
          </button>
          {lesson && won ? (
            <button className="na-link" onClick={app.restart}>
              重温本课
            </button>
          ) : (
            <button className="na-link" onClick={() => app.go("roster")}>
              自由对练
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
