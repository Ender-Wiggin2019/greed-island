import { Grade, Outcome, Inbox, Stakes } from "./Records.jsx";
import { bossMedals, hasClean } from "./achievements.js";
import React, { useState } from "react";
import { ArenaGlyph as Glyph, NenGlyph, FinaleGlyph } from "../../src/components/IslandGlyphs.jsx";
import { BASE, SKILLS, SEQUENCES, LESSONS, byId, LADDER, RAZOR_PHASES, recipe } from "./roster.js";
import { resultQuote } from "./dialogue.js";
import { logo, map, stadium, canyon, meeting, card, cardArt, fullArt, moodsFor, lighthouse, poses, openingPose } from "./art.js";
import { Face, Sound, Primary, Skill, Recipe, Reference, Panel } from "./Shared.jsx";
import { canChallengeRazor, canEnterLadder, unlocked, locations, collected, PRIZES } from "./progress.js";
import { BossMedalCelebration, GearButton, Rewards, CourtTicket } from "./Finale.jsx";

const ladderLength = LADDER.length;

function goTournament(app) {
  if (canEnterLadder(app.state.profile)) app.go("tournament");
  else app.go("map");
}

export function Nav({ app }) {
  const { page } = app.state;
  const ladderReady = canEnterLadder(app.state.profile);
  return (
    <header className="na-nav">
      <button
        className="na-logo"
        onClick={app.props.host?.exit || (() => app.go("map"))}
        aria-label={app.props.host?.exitLabel || "贪婪之岛 · 念力修行"}
      >
        {app.props.host ? (
          <span className="na-exit">
            <NenGlyph name="next" size={19} />
            {app.props.host.exitLabel}
          </span>
        ) : (
          <>
            <img src={logo} alt="GREED ISLAND" />
            <strong>念力修行</strong>
          </>
        )}
      </button>
      <nav aria-label="模式">
        {[
          ["map", "map", "比斯吉教学"],
          ["roster", "trainer", app.state.profile.journey ? "梦境演练" : "自由对练"],
          ["tournament", "trophy", "三人连擂"],
          ["album", "album", "卡册"],
        ].map(([id, icon, name]) => (
          <button
            key={id}
            data-nav={id}
            disabled={id === "tournament" && !ladderReady}
            aria-disabled={id === "tournament" && !ladderReady ? "true" : undefined}
            title={id === "tournament" && !ladderReady ? "先等待旅途中的相遇" : undefined}
            onClick={() => (id === "tournament" ? goTournament(app) : app.go(id))}
            aria-current={page === id ? "page" : undefined}
          >
            {id === "album" ? <FinaleGlyph name={icon} size={21} /> : <Glyph name={icon} size={21} />}
            {name}
          </button>
        ))}
      </nav>
      <GearButton app={app} compact />
      <Sound app={app} />
    </header>
  );
}
function LessonTicket({ app, index }) {
  const profile = app.state.profile;
  const area = locations(profile)[index];
  if (!area) return null;
  if (area.id === "razor") return <CourtTicket app={app} />;
  const lesson = LESSONS.find((s) => s.id === area.id);
  const done = profile.done.includes(area.id);
  if (area.id === "arena" && !canEnterLadder(profile)) return <LockedArenaTicket app={app} />;
  return (
    <aside key={area.id} className="na-ticket na-paper" data-place={area.id}>
      <div
        className={"na-ticket-art" + (lesson ? "" : " arena")}
        style={{ backgroundImage: "url(" + (lesson ? canyon : stadium) + ")" }}
      >
        {lesson ? <Face who={lesson} frame={[0, 4, 6][index]} /> : <Trio />}
        <span className="na-tag">{lesson ? "修行 " + lesson.code : "安多奇拔"}</span>
        <span className="na-castname">{lesson ? "比斯吉" : "月例悬赏"}</span>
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
          onClick={() => (lesson ? app.start(lesson, { guide: app.props.guide !== false }) : goTournament(app))}
        >
          {lesson ? (done ? "再练一次" : "跟比斯吉学习") : "前往擂台"}
        </Primary>
      </div>
    </aside>
  );
}

function LockedArenaTicket({ app }) {
  const met = LADDER.filter((id) => app.state.profile.known?.includes(id)).length;
  return (
    <aside className="na-ticket na-paper na-locked-ticket" data-place="arena" data-locked="true">
      <div className="na-ticket-art" style={{ backgroundImage: "url(" + stadium + ")" }}>
        <div className="na-locked-art" aria-hidden="true">
          <Glyph name="trophy" size={54} />
          <b>等待旅途中的相遇</b>
        </div>
        <span className="na-tag">安多奇拔</span>
        <span className="na-castname">尚未开放</span>
      </div>
      <div className="na-ticket-body">
        <div className="na-place">
          <Glyph name="arena" size={19} />
          安多奇拔
        </div>
        <h2>等待旅途中的相遇</h2>
        <p>已结识 {met} / {LADDER.length} 位擂主。回到商店推进岛屿旅途，遇见三位擂主后就能参赛。</p>
        <Primary action="arena-wait" onClick={() => app.go("roster")}>
          查看自由对练
        </Primary>
      </div>
    </aside>
  );
}

export function Journey({ app }) {
  const { selected, profile } = app.state;
  const { done } = profile;
  const places = locations(profile);
  return (
    <section className="na-journey">
      <div className="na-map-board">
        <div className="na-map-head">
          <h1>修行地图</h1>
          <div className="na-map-progress" aria-label={"已完成 " + done.length + " 个地点"}>
            {places.map((g) => (
              <i key={g.id} className={done.includes(g.id) ? "filled" : ""} />
            ))}
            <b>
              {done.length} / {places.length}
            </b>
          </div>
        </div>
        {app.props.host && app.match && !app.match.finished && (
          <button className="na-link na-continue" data-action="continue-trial" onClick={() => app.resumeMatch()}>
            <Glyph name="retry" size={18} />
            {app.match.practice ? "继续练习" : "继续上次修行"} · {app.match.stageId === "arena" ? "三人连擂" : byId(app.match.stageId).name}
          </button>
        )}
        <Inbox app={app} />
        <div className="na-map">
          <img src={map} loading="eager" alt="从岩石荒地出发，途经玛莎多拉山道与石柱高地，前往安多奇拔的海岛路线" />
          {places.map((g, i) => {
            const arenaLocked = g.id === "arena" && !canEnterLadder(profile);
            return (
            <button
              key={g.id}
              className={
                "na-pin pin-" + i +
                (hasClean(profile, g.id) ? " clean" : "") +
                (arenaLocked ? " locked" : "")
              }
              data-pin={g.id}
              data-locked={arenaLocked ? "true" : undefined}
              onClick={() => app.choose(i)}
              aria-label={arenaLocked ? g.theme + " · 等待旅途中的相遇" : g.theme + " · " + g.name}
              aria-pressed={selected === i}
            >
              <span>
                {hasClean(profile, g.id) ? (
                  <FinaleGlyph name="medal" size={21} />
                ) : done.includes(g.id) ? (
                  <NenGlyph name="check" size={22} />
                ) : g.id === "razor" ? (
                  <FinaleGlyph name="lighthouse" size={24} />
                ) : g.id === "arena" ? (
                  <Glyph name="trophy" size={21} />
                ) : (
                  i + 1
                )}
              </span>
              <strong>{g.id === "arena" ? "安多奇拔 · 擂台" : g.name}</strong>
            </button>
            );
          })}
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
      <FinaleGlyph name="medal" size={32} />
      <span>
        {ladderLength} 人连擂全胜<b>赢得安多奇拔冠军</b>
      </span>
    </div>
  );
}
export function Tournament({ app }) {
  if (!canEnterLadder(app.state.profile)) return <LockedTournament app={app} />;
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
        <h2>一套限量咒语卡，连赢{ladderLength}人</h2>
        <p>击溃一人，出一张进攻牌就能晋级。失守时可以用防守牌挡下攻击，硬接两次就会出局。冠军会收到灯塔球场的邀请。</p>
        <div className="na-brief-tools">
          <Prize />
          <GearButton app={app} />
        </div>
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

function LockedTournament({ app }) {
  return (
    <section className="na-locked-bracket na-paper" data-page-lock="tournament">
      <div className="na-locked-bracket-art" style={{ backgroundImage: "url(" + stadium + ")" }}>
        <div className="na-locked-art">
          <Glyph name="trophy" size={64} />
          <b>等待旅途中的相遇</b>
        </div>
      </div>
      <div className="na-bracket-info">
        <div className="na-place">
          <Glyph name="arena" size={21} />
          安多奇拔 · 月例悬赏
        </div>
        <h1>擂台还在等你</h1>
        <p>在商店推进岛屿旅途。等你遇见三位擂主，安多奇拔的擂台就会开放。</p>
        <Primary action="tournament-locked" onClick={() => app.go("map")}>
          回到修行地图
        </Primary>
        <button className="na-link" onClick={() => app.go("roster")}>
          先练习念
          <NenGlyph name="next" size={17} />
        </button>
      </div>
    </section>
  );
}

const isDreamSpecialStage = (stage) => Boolean(stage?.lesson || stage?.boss || stage?.id === "hisoka" || stage?.id === "chrollo");

export function Roster({ app }) {
  const [filter, setFilter] = useState(-1);
  const profile = app.state.profile;
  const dreamLocked = Boolean(profile.journey && !profile.dreamMirror);
  const pool = unlocked(profile);
  const specials = pool.filter((s) => isDreamSpecialStage(s));
  const lessonsDone = LESSONS.every((lesson) => profile.done.includes(lesson.id));
  const bands = new Set(pool.map((s) => s.band));
  return (
    <section className="na-roster">
      <div className="na-list-head">
        <h1>{profile.journey ? "梦境演练" : "自由对练"}</h1>
        {!dreamLocked && bands.size > 1 && (
          <div className="na-tabs">
            {["全部", "入门", "进阶", "高手"].map(
              (level, i) =>
                (i === 0 || bands.has(i - 1)) && (
                  <button key={level} aria-pressed={filter === i - 1} onClick={() => setFilter(i - 1)}>
                    {level}
                  </button>
                ),
            )}
          </div>
        )}
      </div>
      {dreamLocked ? (
        <>
          <div className="na-empty na-paper" data-testid="dream-mirror-locked">
            <Face who={LESSONS[0]} frame={4} />
            <div>
              <h2>常规对手梦境演练尚未开启</h2>
              <p>
                除比斯吉的三课教学与特殊强敌幻影外，其余猎人均为真实咒语实战（在地图战斗场的「正式战书」赴约）。
                前往地图「安多奇拔交换店 · 道具商店」购入「S03 幻梦演武镜」后，即可在梦境中无损模拟所有已结识对手的招式与节奏。
              </p>
              <Primary action="dream-return-map" onClick={() => app.go("map")}>
                先跟比斯吉练习三课
              </Primary>
            </div>
          </div>
          {specials.length > 0 && (
            <div className="na-rivals" style={{ marginTop: 14 }}>
              {specials.map((s, i) => (
                <button key={s.id} className="na-opponent na-paper" data-stage={s.id} onClick={() => app.brief(s)}>
                  <div>
                    <Face who={s} frame={s.id === "hisoka" ? 0 : [0, 6, 4, 1][i % 4]} />
                    <span className={"na-level band-" + s.band}>特殊对手</span>
                  </div>
                  <b>{s.name}</b>
                  {hasClean(profile, s.id) ? (
                    <i className="na-cleared gold" aria-label="无伤达成">
                      <FinaleGlyph name="medal" size={18} />
                    </i>
                  ) : (
                    (s.boss || profile.wins.includes(s.id)) && (
                      <i className="na-cleared" aria-label="已战胜">
                        <NenGlyph name="check" size={16} />
                      </i>
                    )
                  )}
                  <span>
                    {s.boss ? "两阶段 · " + RAZOR_PHASES.map((p) => p.need).join(" + ") + " 体力" : s.moves.length + " 招 · " + s.need + " 体力"}
                  </span>
                </button>
              ))}
            </div>
          )}
        </>
      ) : !pool.length ? (
        <div className="na-empty na-paper">
          <Face who={LESSONS[0]} frame={4} />
          <div>
            <h2>{lessonsDone ? "旅途中等待新的相遇" : "先跟我练一场吧！"}</h2>
            <p>
              {profile.journey
                ? "回商店拆包、照料秘宝，点旅途条出发。路上遇到的新对手会在这里等你。"
                : "跟比斯吉练习念，完成每一课后会有新的对手加入。"}
            </p>
            <Primary action={lessonsDone ? "return-map" : "first-lesson"} onClick={() => (lessonsDone ? app.go("map") : app.brief(LESSONS[0]))}>
              {lessonsDone ? "回到修行地图" : "跟比斯吉学念"}
            </Primary>
          </div>
        </div>
      ) : (
        <div className="na-rivals">
          {pool
            .filter((s) => filter === -1 || s.band === filter)
            .map((s, i) => (
              <button key={s.id} className="na-opponent na-paper" data-stage={s.id} onClick={() => app.brief(s)}>
                <div>
                  <Face who={s} frame={s.id === "hisoka" ? 0 : [0, 6, 4, 1][i % 4]} />
                  <span className={"na-level band-" + s.band}>{["入门", "进阶", "高手"][s.band]}</span>
                </div>
                <b>{s.name}</b>
                {hasClean(profile, s.id) ? (
                  <i className="na-cleared gold" aria-label="无伤达成">
                    <FinaleGlyph name="medal" size={18} />
                  </i>
                ) : (
                  (s.boss || profile.wins.includes(s.id)) && (
                    <i className="na-cleared" aria-label="已战胜">
                      <NenGlyph name="check" size={16} />
                    </i>
                  )
                )}
                <span>
                  {s.boss ? "两阶段 · " + RAZOR_PHASES.map((p) => p.need).join(" + ") + " 体力" : s.moves.length + " 招 · " + s.need + " 体力"}
                </span>
              </button>
            ))}
        </div>
      )}
      <footer className="na-list-foot">
        <button className="na-link" onClick={() => app.go("expressions")}>
          <Glyph name="book" size={19} />
          角色图鉴
        </button>
        <button className="na-link" onClick={() => app.go("map")}>
          <Glyph name="map" size={19} />
          {lessonsDone ? "修行地图" : "跟比斯吉学念"}
        </button>
      </footer>
    </section>
  );
}

export function Brief({ app, stage }) {
  const lesson = stage.lesson;
  const guide = lesson && app.props.guide !== false;
  const dreamLocked = Boolean(!isDreamSpecialStage(stage) && app.state.profile.journey && !app.state.profile.dreamMirror);
  return (
    <section className="na-brief na-paper">
      <div className="na-brief-scene" style={{ backgroundImage: "url(" + (lesson ? canyon : stadium) + ")" }}>
        <span className="na-tag">
          {lesson ? "比斯吉 · 第 " + stage.code + " 课" : stage.moves.length + " 种招式"}
        </span>
        {lesson === 1 ? (
          <img className="na-meeting" src={meeting} alt="奇犽和小杰在旅途中遇见比斯吉" />
        ) : (
          <Face who={stage} pose={lesson === 2 ? "point" : lesson === 3 ? "charge" : openingPose(stage)} />
        )}
        <p>{stage.line}</p>
      </div>
      <div className="na-brief-info">
        <div className="na-place">
          <Glyph name={lesson ? "trainer" : "arena"} size={21} />
          {lesson ? stage.place : (app.state.profile.journey ? "梦境演练 · " : "自由对练 · ") + ["入门", "进阶", "高手"][stage.band]}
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
        {!lesson && <Stakes stage={stage} />}
        <p className="na-rules">
          {lesson
            ? "先跟着比斯吉试一遍，再看她的动作独立应对。"
            : "看招后有 " +
              stage.read / 1000 +
              " 秒起手。正确应对造成 1 点基础伤害，击溃后出一张牌。率先进攻两次即胜。"}
        </p>
        <p className="na-training-reward">
          {dreamLocked ? (
            <><strong>梦境演练未解锁</strong> · 需在安多奇拔道具商店购入「S03 幻梦演武镜」开启无损模拟演练；正式交锋请从战斗场战书赴约。</>
          ) : (
            <>
              <strong>{lesson ? "比斯吉教学" : app.state.profile.journey ? "梦境演练" : "练习模式"}</strong> · 咒语无限，不扣库存。练习夺卡不计入战利品。
              {lesson && "首胜可收录本课卡页、解锁装备。"}
            </>
          )}
        </p>
        {!lesson && !dreamLocked && <GearButton app={app} />}
        {dreamLocked ? (
          <Primary action="dream-locked-back" onClick={() => app.go("map")}>
            返回比斯吉教学
          </Primary>
        ) : (
          <Primary action="begin" onClick={() => app.start(stage, { guide: Boolean(guide) })}>
            {guide ? "开始教学" : lesson ? "开始考验" : "开始演练"}
          </Primary>
        )}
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
  const profile = app.state.profile;
  const pool = [LESSONS[0], ...unlocked(profile)];
  const [who, setWho] = useState(pool.find((s) => s.id === app.props.stageId) || pool[0]);
  const [showActions, setShowActions] = useState(false);
  const actions = poses[who.face];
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
        {pool.map((s) => (
          <button key={s.id} onClick={() => setWho(s)} aria-pressed={s.face === who.face}>
            {s.name}
          </button>
        ))}
      </div>
      {actions && (
        <div className="na-tabs" role="group" aria-label="图鉴内容">
          <button aria-pressed={!showActions} onClick={() => setShowActions(false)}>神态</button>
          <button aria-pressed={showActions} onClick={() => setShowActions(true)}>动作</button>
        </div>
      )}
      <div className="na-grid">
        {showActions && actions
          ? Object.entries(actions).map(([pose, [, , label]]) => (
              <div key={pose} className="na-paper">
                <Face who={who} pose={pose} />
                <b>{label}</b>
              </div>
            ))
          : moodsFor(who.face).map((m, i) => (
              <div key={m} className="na-paper">
                <Face who={who} frame={i} />
                <b>{m}</b>
              </div>
            ))}
      </div>
    </section>
  );
}

function Review({ history, close }) {
  const secs = (ms) => (ms === null ? "—" : (ms / 1000).toFixed(2) + " 秒");
  const actualNote = (attempt) =>
    [
      attempt.waste && "多耗 1 格念气",
      attempt.partial && "只挡 1 攻",
      attempt.short && "念气不足",
      attempt.guardDamage > 0 && "防线 -" + attempt.guardDamage,
    ]
      .filter(Boolean)
      .join(" · ");
  return (
    <Panel label="招式复盘" close={close}>
      <p>起手从招式出现时算起，连招分别记录相邻两次按键的间隔。读数练习不计入判定。</p>
      {history?.[0]?.round > 1 && <p>前 {history[0].round - 1} 段已计入总成绩，逐招记录从第 {history[0].round} 段开始。</p>}
      <div className="na-reviews">
        {(history || []).map(({ stage, round, attempts = [], id }, i) => (
          <section key={i}>
            <h3>
              {stage.name} · {stage.boss ? (stage.title || "灯塔挑战") + " · " : ""}第 {round} 段{" "}
              <span>{id === "hard" ? "硬接" : card(id)?.name || id}</span>
            </h3>
            <div className="na-limits">
              起手 {(stage.read || 0) / 1000} 秒
              {stage.moves?.some((m) => SEQUENCES[m.skill].length > 1) && " · 连招 " + stage.combo / 1000 + " 秒"}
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
                    <td>{x.label}{x.power > 0 && <small>{x.power} 攻</small>}</td>
                    <td>
                      {x.keys.length ? x.keys.map((key) => BASE[key].name).join(" → ") : "未按键"}
                      {x.ok ? (
                        <NenGlyph name="check" size={15} />
                      ) : (
                        <small>
                          {x.absorbed ? (x.effect === "085" ? "铠甲保护 · " : "气护身 · ") : ""}应为
                          {recipe(x.skill)}
                        </small>
                      )}
                      {x.used && x.used !== x.skill && (
                        <small className="na-assisted">使出「{SKILLS[x.used].name}」</small>
                      )}
                      {actualNote(x) && <small className="na-assisted">{actualNote(x)}</small>}
                      {x.hinted && <small className="na-assisted">记忆之盔提示</small>}
                      {x.ok && x.effect && (
                        <small className="na-assisted">
                          {card(x.effect)?.name || x.effect}
                          {x.damage > 1 ? " · " + x.damage + " 点伤害" : ""}
                        </small>
                      )}
                    </td>
                    <td>{x.reaction === null ? "超时" : secs(x.reaction)}</td>
                    <td>
                      {x.reaction !== null && x.reason === "late" && x.follow == null ? "超时" : secs(x.follow)}
                      {x.third != null ? (
                        <>
                          <br />
                          {secs(x.third)}
                        </>
                      ) : x.reason === "late" && x.follow != null ? (
                        <>
                          <br />
                          超时
                        </>
                      ) : null}
                    </td>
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

function BossReward({ id, duplicate, profile }) {
  const item = card(id);
  if (!item) return null;
  return (
    <section className="na-boss-reward" aria-label={"本局窃得管理员卡 " + item.name}>
      <div className="na-boss-reward-head">
        <FinaleGlyph name="medal" size={22} />
        <b>{duplicate ? "又窃得一张管理员卡" : "窃得管理员卡"}</b>
        <small>{id}</small>
      </div>
      <div className="na-boss-reward-card">
        <img src={fullArt(id)} alt={"管理员卡 " + item.name} />
        <div>
          <h3>{item.name}</h3>
          <p>亲手窃得 {profile.gmStolen.length} / 4 种
            {profile.gmStolen.length < 4 && " · 下次获胜必得新的管理员卡"}
          </p>
        </div>
      </div>
    </section>
  );
}

export function Results({ app }) {
  const [review, setReview] = useState(false);
  const trial = app.trial;
  const { stage, won, mode, stats } = trial;
  const profile = app.state.profile;
  const beforeProfile = app.before || profile;
  const loot = new Map();
  for (const id of trial.loot || []) {
    if (!PRIZES.includes(id)) loot.set(id, (loot.get(id) || 0) + 1);
  }
  const boss = mode === "boss";
  const rewardId = boss && won ? trial.history.at(-1)?.gained : null;
  const duplicateReward = !!rewardId && beforeProfile.gmStolen.includes(rewardId);
  const firstInvitation = won && canChallengeRazor(profile) && !canChallengeRazor(beforeProfile);
  const firstFinish = collected(profile) && !collected(beforeProfile);
  const firstBoss = won && boss && !beforeProfile.done.includes("razor");
  const lesson = mode === "lesson";
  const ladder = mode === "ladder";
  const ladderReady = canEnterLadder(profile);
  const visibleMedals = bossMedals(profile);
  const beforeMedals = new Map(bossMedals(beforeProfile).map((medal) => [medal.id, medal]));
  const newMedals = visibleMedals.filter((medal) => medal.earned && !beforeMedals.get(medal.id)?.earned);
  const title = won ? (boss ? "赢下灯塔挑战" : lesson ? "通过考验" : ladder ? "擂台冠军" : "对练获胜") : "惜败";
  const quote = !boss ? resultQuote(stage, won) : null;
  const next = lesson ? LESSONS[stage.lesson] : null;
  const cta = firstFinish
    ? "读一封作者的信"
    : firstInvitation
      ? "拆开赛后的信"
      : firstBoss
        ? "查看暗域卡册"
        : won && lesson
          ? next
            ? "下一课 · " + next.sub
            : ladderReady
              ? "前往三人连擂"
              : "回到修行地图"
            : "再来一次";
  const proceed = () =>
    firstFinish
      ? app.go("farewell")
      : firstInvitation
        ? app.go("invitation")
        : firstBoss
          ? app.go("album")
          : won && lesson
            ? next
              ? app.brief(next)
              : ladderReady
                ? app.go("tournament")
                : app.go("map")
            : app.restart();
  return (
    <section className="na-result na-paper">
      <div
        className="na-end-art"
        style={{ backgroundImage: "url(" + (boss ? lighthouse : lesson ? canyon : stadium) + ")" }}
      >
        {lesson && won ? (
          <img className="na-meeting" src={meeting} alt="小杰、奇犽和比斯吉围着卡册庆祝" />
        ) : (
          <Face who={stage} frame={won || lesson ? 7 : 4} />
        )}
        <span className="na-tag">
          {trial.practice && "练习 · "}
          {ladder ? "安多奇拔" : boss ? "磊扎 · 灯塔球场" : stage.name + (stage.title ? " · " + stage.title : "")}
        </span>
      </div>
      <div className="na-summary">
        <h1>{title}</h1>
        {quote && !lesson && <p className="na-quote">{quote}</p>}
        <p>
          {!won
            ? lesson
              ? (quote ? quote + " " : "") + LESSONS.length + " 课修行随时都能重练。这次失误不扣卡，也不影响已解锁的内容。"
              : trial.practice
                ? "硬接了两次攻击，练习结束。没有损失卡牌，随时可以再试。"
                : "这次硬接了两次攻击。对手会留在地图上，休息好了再来。"
            : lesson
              ? quote || [
                  "很好！下一次，别只相信自己的眼睛。",
                  "看得见气了！接下来试试变换次序。",
                  "能看、能防、能追踪。去城里挑战一下吧！",
                ][stage.lesson - 1]
              : ladder
                ? firstInvitation
                  ? "欢呼声渐渐散去。奖杯下面，压着一封寄给冠军的信。"
                  : ladderLength + " 擂全胜！你的名字又一次留在了安多奇拔。"
                : boss
                  ? rewardId
                    ? duplicateReward
                      ? "「眼力不错！不过这张你已经有了吧？再来一球？」"
                      : "「好球！这次带走的管理员卡，记在你的卡册里。」"
                    : "「你还是那么会接球。下次见，老朋友！」"
                  : trial.practice ? "两次进攻成功！战绩已记录，练习道具已归还。" : "你先抢到了两次进攻机会。"}
        </p>
        <div className="na-stats">
          {[
            ["应对成功", stats.hits],
            ["造成伤害", trial.dealt],
            ["合拍", stats.perfect],
            ["失误", stats.misses],
            ...(stats.saved ? [["抵挡失误", stats.saved]] : []),
            ...(stats.seen ? [["读对数字", stats.read + "/" + stats.seen]] : []),
          ].map(([s, v]) => (
            <span key={s}>
              <b>{v}</b>
              {s}
            </span>
          ))}
        </div>
        <Rewards app={app} hideBossCard={boss && won} />
        {rewardId && <BossReward id={rewardId} duplicate={duplicateReward} profile={profile} />}
        {newMedals.length > 0 && <BossMedalCelebration medals={newMedals} />}
        <Outcome app={app} />
        {loot.size > 0 && !firstInvitation && !firstFinish && (
          <div className="na-winnings" aria-label="本局收获">
            {[...loot].map(([id, count]) => (
              <div key={id}>
                <img src={cardArt(id)} alt="" />
                <span>{card(id)?.name || id}</span>
                {card(id) && <Grade id={id} />}
                {count > 1 && <small className="na-loot-count">{count} 张</small>}
              </div>
            ))}
          </div>
        )}
        <Primary action="next" onClick={proceed}>
          {(firstFinish || firstInvitation) && <FinaleGlyph name="envelope" size={22} />}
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
