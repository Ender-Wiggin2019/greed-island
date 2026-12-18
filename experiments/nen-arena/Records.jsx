import React, { useState } from "react";
import { FinaleGlyph as Icon, NenGlyph } from "../../src/components/IslandGlyphs.jsx";
import { RAZOR, GUIDES, LADDER, byId } from "./roster.js";
import { Face, Panel } from "./Shared.jsx";
import { canEnterLadder, unlocked } from "./progress.js";
import { unseen } from "./catchup.js";
import { flawless, hasClean, labelFor, pending, RECORDS, recordId, returnsFor, SEAL } from "./achievements.js";
import { card, cardArt } from "./art.js";
import { lootLine } from "./spoils.js";

function challenge(app, id) {
  if (id === "arena") {
    if (canEnterLadder(app.state.profile)) app.go("tournament");
    else app.go("map");
  }
  else if (id === "razor") app.go("invitation");
  else app.brief(byId(id));
}
export function Grade({ id }) {
  const rank = card(id).rank;
  return (
    <b className="na-grade" data-rank={rank} aria-label={"稀有度 " + rank}>
      {rank}
    </b>
  );
}
export function Stakes({ stage }) {
  return (
    <span className="na-stakes">
      <b>体力 {stage.need}</b>
      <b>防线 {stage.limit}</b>
      <span>卡袋 · {lootLine(stage.band)}</span>
    </span>
  );
}
function RecordIcon({ id }) {
  if (id === "arena")
    return (
      <div className="na-cup-token">
        <Icon name="medal" size={24} />
      </div>
    );
  return <Face who={byId(id)} frame={0} />;
}
export function Inbox({ app }) {
  const [opened, open] = useState(false);
  const p = app.state.profile;
  const waiting = pending(p);
  const newCount = unseen(p).length;
  const requests = (p.invites || []).filter((id) => !waiting.some(([r]) => r === id));
  if (!waiting.length && !requests.length) return null;
  const read = () => {
    if (newCount) app.save({ ...p, read: p.invites });
  };
  return (
    <div className={"na-inbox" + (newCount ? " fresh" : "")}>
      <button
        className="na-mail"
        data-action="inbox"
        onClick={() => {
          read();
          open(true);
        }}
      >
        <Icon name="envelope" size={21} />
        <b>
          {newCount
            ? "补到 " + newCount + " 封挑战邀请"
            : waiting.length
              ? "等你再战 · " + waiting.length + " 场"
              : "保留的邀请 · " + requests.length + " 封"}
        </b>
        <span>{newCount ? "随时都能来" : waiting.some(([, r]) => r.cards.length) ? "取回卡牌" : "去看看"}</span>
        <NenGlyph name="next" size={16} />
      </button>
      {newCount > 0 && (
        <button className="na-later" data-action="later" onClick={read}>
          稍后
        </button>
      )}
      {opened && (
        <Panel close={() => open(false)} label="地图上的约定">
          <p>邀请会一直留在这里。挑一场想打的，或者先去做自己的事。</p>
          {!!waiting.length && <h3>等你再战</h3>}
          {waiting.map(([id, record]) => (
            <button className="na-contract" key={id} data-retry={id} onClick={() => challenge(app, id)}>
              <RecordIcon id={id} />
              <span>
                <b>{labelFor(id)}</b>
                <small>
                  {record.cards.length
                    ? "获胜取回 · " + record.cards.map((c) => card(c).rank + " " + card(c).name).join("、")
                    : "准备好后随时再来"}
                </small>
              </span>
              <NenGlyph name="next" size={16} />
            </button>
          ))}
          {!!requests.length && <h3>错过的邀请</h3>}
          {requests.map((id) => (
            <button className="na-contract" key={id} data-invite={id} onClick={() => challenge(app, id)}>
              <RecordIcon id={id} />
              <span>
                <b>{labelFor(id)}</b>
                <small>{id === "arena" ? "安多奇拔 · 挑战 " + LADDER.length + " 位擂主" : "比斯吉 · " + byId(id).place}</small>
              </span>
              <NenGlyph name="next" size={16} />
            </button>
          ))}
          <button className="na-link" onClick={() => open(false)}>
            先收下，改天再来
          </button>
        </Panel>
      )}
    </div>
  );
}

function Badge({ large = false }) {
  return (
    <div className={"na-clean-badge" + (large ? " large" : "")} aria-hidden="true">
      <Icon name="medal" size={large ? 57 : 24} />
      <Icon name="spark" size={large ? 27 : 13} />
      <Icon name="spark" size={large ? 21 : 10} />
    </div>
  );
}
export function CleanRecords({ app, close }) {
  const p = app.state.profile;
  const final = flawless(p);
  const ids = unlocked(p)
    .filter((s) => !s.boss)
    .map((s) => s.id);
  const courses = GUIDES.map((g) => g.id).filter((id) => id !== "arena" || canEnterLadder(p));
  if (p.done.includes("arena")) courses.push(RAZOR.id);
  return (
    <Panel label={final ? "稀有成就 · " + SEAL : "无伤战绩"} close={close}>
      {final && (
        <div className="na-master">
          <Badge large />
          <b>{SEAL}</b>
          <span>
            {p.legacySeal && !hasClean(p, "chrollo") ? "初代全岛无伤 · 17 项" : "全岛无伤 · " + RECORDS.length + " 项"}
          </span>
          <p>最后一球过网，场上安静了一瞬。你回头看向看台，比斯吉正笑着为你鼓掌。</p>
        </div>
      )}
      <p>整场获胜且一次也没有硬接，即为无伤。气、装备和咒语成功挡住的攻击都不算受伤。同一项只记录一次。</p>
      {[
        ["修行与擂台", courses],
        ["自由对练", ids],
      ].map(([title, group]) =>
        group.length ? (
          <section className="na-clean-list" key={title}>
            <h3>
              {title} · {group.filter((id) => hasClean(p, id)).length} / {group.length}
            </h3>
            <div>
              {group.map((id) => (
                <button
                  className={"na-contract" + (hasClean(p, id) ? " clear" : "")}
                  key={id}
                  data-clean={id}
                  onClick={() => challenge(app, id)}
                >
                  <RecordIcon id={id} />
                  <span>
                    <b>{labelFor(id)}</b>
                    <small>{hasClean(p, id) ? "无伤达成" : "去挑战"}</small>
                  </span>
                  {hasClean(p, id) ? <Icon name="medal" size={20} /> : <NenGlyph name="next" size={14} />}
                </button>
              ))}
            </div>
          </section>
        ) : null,
      )}
      <p>{LADDER.length} 人连擂单独计一项。自由对练需要在同一场里进攻两次。尚未相遇的对手会在解锁后加入。</p>
    </Panel>
  );
}
export function TrackRecord({ app }) {
  const [show, setShow] = useState(false);
  const p = app.state.profile;
  const final = flawless(p);
  return (
    <>
      <button
        className={"na-track-record" + (final ? " rare" : "")}
        data-action="clean"
        onClick={() => setShow(true)}
      >
        <Badge />
        <span>
          <small>{final ? "稀有成就 · 全岛无伤" : "整场无伤 · 不重复计数"}</small>
          <b>
            {final ? SEAL : "无伤战绩"} · {p.clean?.length || 0}
            {p.done.includes("arena") ? " / " + RECORDS.length : " 项"}
          </b>
        </span>
        <NenGlyph name="next" size={17} />
      </button>
      {show && <CleanRecords app={app} close={() => setShow(false)} />}
    </>
  );
}
export function Spoils({ p }) {
  const [show, setShow] = useState(false);
  const ids = p.finds || [];
  if (!ids.length) return null;
  return (
    <>
      <button className="na-raid" data-action="spoils" onClick={() => setShow(true)}>
        <div>
          {ids.slice(0, 3).map((id) => (
            <img src={cardArt(id)} key={id} alt="" />
          ))}
        </div>
        <span>战利品 · {ids.length} 种</span>
        <NenGlyph name="next" size={16} />
      </button>
      {show && (
        <Panel close={() => setShow(false)} label="我的战利品">
          <p>只保留获胜时带回或追回的卡，和相遇卡页合并计数。重复的卡只算一种。</p>
          <div className="na-folio">
            {ids.map((id) => (
              <figure key={id}>
                <img src={cardArt(id)} alt="" />
                <figcaption>
                  <Grade id={id} />
                  {card(id).name}
                </figcaption>
              </figure>
            ))}
          </div>
        </Panel>
      )}
    </>
  );
}
export function Outcome({ app }) {
  const [show, setShow] = useState(false);
  const { trial, before } = app,
    p = app.state.profile;
  const recovered = returnsFor(before, trial);
  const clean = trial.won && trial.damage === 0;
  const newClean = clean && !hasClean(before, recordId(trial));
  const rare = newClean && flawless(p);
  const debt = p.rematches?.[trial.stage.id];
  if (!trial.won)
    return (
      <button className="na-retry-later" data-action="return-map" onClick={() => app.go("map")}>
        <Icon name="envelope" size={19} />
        <span>
          {trial.mode === "lesson" || trial.stage?.lesson
            ? "修行课可反复练习 · 不扣卡牌，不退回解锁"
            : debt?.cards?.length
              ? "已留在地图 · 再战可取回 " + debt.cards.map((id) => card(id).rank + " " + card(id).name).join("、")
              : "先回地图，改天再战"}
        </span>
        <NenGlyph name="next" size={15} />
      </button>
    );
  return (
    <>
      {recovered.length > 0 && (
        <div className="na-reclaimed">
          <Icon name="album" size={19} />
          取回了{recovered.map((id) => "「" + card(id).rank + " " + card(id).name + "」").join("、")}
        </div>
      )}
      {clean && (
        <button
          className={"na-track-record on-result" + (rare ? " rare" : "")}
          data-action="clean"
          onClick={() => setShow(true)}
        >
          <Badge />
          <span>{rare ? "稀有成就 · " + SEAL : newClean ? "无伤通关 · 新增 1 项" : "无伤通关 · 已记录"}</span>
          <b>
            {p.clean?.length || 0}
            {p.done.includes("arena") ? " / " + RECORDS.length : " 项"}
          </b>
          <NenGlyph name="next" size={16} />
        </button>
      )}
      {show && <CleanRecords app={app} close={() => setShow(false)} />}
    </>
  );
}
