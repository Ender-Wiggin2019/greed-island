import { SoulEscapeButton } from "../../src/components/duel/SoulEscapeButton.jsx";
import React, { useLayoutEffect, useRef, useState } from "react";
import { NenGlyph, TrophyCupGlyph, GreedRingGlyph } from "../../src/components/IslandGlyphs.jsx";
import { Coins } from "../../src/components/Coin.jsx";
import { STAGES, THREATS } from "./engine.js";
import { Face, Cue, Rail, Status, Handoff, Pad } from "./panels.jsx";
import { cardFace } from "./art.js";
import { BattleStatusDetails, BattleStatusList } from "../../src/components/duel/BattleStatusDetails.jsx";

export function Roster({ level, choose, close, records }) {
  const dialog = useRef(null);
  useLayoutEffect(() => {
    const el = dialog.current;
    el.showModal();
    el.querySelector('[aria-current="true"]')?.scrollIntoView({ block: "nearest" });
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={dialog}
      className="gi-paper dialog roster"
      aria-label="选择对手"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === dialog.current) close();
      }}
    >
      <div className="roster-head">
        <div>
          <h2>选择对手</h2>
          <p>每场最多三段 · 试用卡随开局补齐</p>
        </div>
        <button aria-label="关闭" className="toolbar-key" onClick={close}>
          <NenGlyph name="close" />
        </button>
      </div>
      <div className="lineup">
        {STAGES.map((s) => (
          <button
            key={s.id}
            data-stage={s.index}
            className="rival"
            aria-current={s.index === level}
            onClick={() => choose(s.index)}
          >
            <div className="rival-photo">
              <Face stage={s} />
              {records[s.id]?.clear && (
                <i>
                  <NenGlyph name="check" size={14} />
                </i>
              )}
            </div>
            <span>
              <strong>{s.person}</strong>
              <small>
                {s.tips.length} 键 · {s.bpm} BPM
              </small>
            </span>
          </button>
        ))}
      </div>
    </dialog>
  );
}

const lines = {
  1006: "随机偷一张",
  1007: "偷一张口袋卡",
  1021: "优先抢稀有卡",
  1018: "夺卡和半袋钱",
  1011: "复制一张卡",
  1005: "吸走一张卡",
  1008: "用低阶卡交换",
  1029: "震晕并夺金",
  1028: "破壁或翻暗牌",
  1022: "打断下次进攻",
  1003: "挡下这一次",
  1004: "反抢卡并震晕",
  1019: "挡下两次攻击",
  1025: "躲过本次偷袭",
  1026: "挡下三次攻击",
  1035: "全场护住卡袋",
  1039: "带战利品脱身",
};
function CardImage({ card }) {
  return <img src={cardFace(card)} alt={card.hidden ? "暗牌" : card.name || card.id} draggable="false" />;
}
function Pouch({ cards, select, target, blind }) {
  return (
    <div className="pouch-pile">
      {cards.map((card, i) => {
        const enabled = !!select && (!card.hidden || blind);
        const affix = !card.hidden ? card.v5SubAffix : null;
        const affixLabel = affix ? `（副词条：${affix.rank} ${affix.name}）` : "";
        const label = (card.hidden ? "暗牌 " + (i + 1) : card.name) + affixLabel;
        return (
          <button
            key={i}
            className="pocket-card"
            disabled={!enabled}
            title={label}
            aria-pressed={target === i}
            aria-label={(enabled ? "指定" : "") + label}
            onClick={() => select(target === i ? null : i)}
          >
            <CardImage card={card} />
            <i>{card.rank || card.auraRank}</i>
            {!card.hidden && card.isNew && <span className="pocket-new">NEW</span>}
            {affix && (
              <em className={`pocket-affix rank-${affix.rank}`}>
                {affix.rank} {affix.name}
              </em>
            )}
            {target === i && (
              <span className="target-tick">
                <NenGlyph name="check" size={15} />
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

function spellHint(id, view) {
  if (view.player.wallToReflect && ["1003", "1019"].includes(id)) return "出战加成 · 反射";
  if (id === "1039" || view.rhythm.phase !== "attack") return lines[id];
  if (id === "1028") {
    if (view.npcStatus.wall) return "击碎防壁";
    return view.pouch.cards.some((c) => c.hidden) ? "翻开暗牌" : "击落金币";
  }
  if (id === "1029" && view.pouch.coins === 0) return "震晕对手";
  if (!view.pouch.cards.length && !["1029", "1022"].includes(id)) return "夺取口袋金币";
  if (id === "1007" && view.rhythm.sneak)
    return view.rhythm.score?.targetedBySword ? "瞄准 · 指定暗牌" : "潜行 · 指定暗牌";
  if (id === "1008" && !view.loot.cards.length) return "换一张口袋卡";
  return lines[id];
}
function SpellCard({ spell, i, play, disabled, view }) {
  const help = spellHint(spell.id, view);
  return (
    <button
      className="spell-card"
      data-spell={spell.id}
      data-slot={i + 1}
      disabled={disabled}
      onClick={(e) => play(spell, e.currentTarget)}
      aria-label={spell.name + "，" + help + "，剩余 " + spell.count + " 张"}
    >
      <div className="spell-top">
        <b>{spell.id}</b>
        <strong>{spell.name}</strong>
        <i>{spell.rank}</i>
      </div>
      <div className="spell-picture">
        <CardImage card={spell} />
        <span>×{spell.count}</span>
      </div>
      <span className="spell-use">{help}</span>
      <span className="cast-footer">
        打出 <kbd>{i + 1}</kbd>
      </span>
    </button>
  );
}

// Keep the exact same portrait, HUD, scenery and hand area throughout
// the rally. Only the contents of the speech bubble and the dock change.
export function Battle({ stage, view, screen, g, beat, press, notice, use, fleeBow, fleeSoul, pending, event, outcome, next, onOpenReview }) {
  const [page, setPage] = useState(0);
  const [target, setTarget] = useState(null);
  const [statusDetail, setStatusDetail] = useState(null);
  const playing = screen === "play",
    impact = screen === "impact";
  React.useEffect(() => {
    setTarget(null);
    setPage(0);
  }, [view.turn]);
  const { choices, threat, protection, phase, damage } = view.rhythm;
  const spells = choices.map((id) => view.spells.find((spell) => spell.id === id)).filter(Boolean);
  const playerStatuses = Array.isArray(view.player?.buffs)
    ? view.player.buffs
    : Array.isArray(view.player?.status)
      ? view.player.status
      : [];
  const npcStatuses = Array.isArray(view.npcBuffs) ? view.npcBuffs : [];
  const pages = Math.ceil(spells.length / 3);
  const shown = spells.slice(page * 3, page * 3 + 3);
  const offense = phase === "attack",
    enemy = THREATS[threat];
  const canTarget = (spell, card) =>
    spell.canTargetPouch &&
    (!card.hidden || view.player.stealChooseCard || (view.rhythm.sneak && spell.id === "1007"));
  const canAim = offense && shown.some((spell) => view.pouch.cards.some((card) => canTarget(spell, card)));
  const blind = view.player.stealChooseCard || (view.rhythm.sneak && shown.some((spell) => spell.id === "1007"));
  const selected = view.pouch.cards[target];
  const play = (spell, from) => {
    const action = { spellId: spell.id };
    if (selected && canTarget(spell, selected)) action.targetPouchIndex = target;
    use(action, from);
  };
  const subtitle = offense
    ? selected
      ? "已锁定「" + (selected.name || "暗牌") + "」"
      : canAim
        ? "可先点口袋卡指定目标"
        : spells.length
          ? "选一张牌，立即生效"
          : "没有进攻咒语，试试空手奇袭"
    : protection
      ? protection + "已就绪"
      : damage
        ? "再失守就会失去战利品"
        : view.loot.cards.length
          ? enemy.effect
          : "防守或硬接这一击";
  const face = playing ? undefined : impact ? (event.effect === "hurt" ? 4 : 2) : offense ? 3 : 1;
  return (
    <>
      <Cue level={stage.index} stage={stage} game={g} mood={face} flash={playing ? notice : null}>
        {!playing &&
          (impact ? (
            <ImpactCall event={event} />
          ) : (
            <div className="call cast-call">
              <div className="speech" aria-live="polite">
                <strong>{offense ? "露出破绽！" : <>「{enemy.name}」！</>}</strong>
              </div>
              {offense ? (
                <div className="pocket">
                  <div className="pocket-label">
                    对手口袋{view.pouch.coins != null && <Coins value={view.pouch.coins} />}
                  </div>
                  <Pouch
                    cards={view.pouch.cards}
                    select={canAim && !pending ? setTarget : null}
                    target={target}
                    blind={blind}
                  />
                </div>
              ) : (
                <div className="incoming-spell" aria-hidden="true">
                  <CardImage card={{ id: enemy.id }} />
                </div>
              )}
            </div>
          ))}
      </Cue>
      <div className={"play-dock dock" + (playing ? "" : " cast-dock " + (impact ? "impact" : phase))}>
        <div className="rhythm-battle-statuses" aria-label="双方战斗状态">
          <BattleStatusList statuses={playerStatuses} side="player" ariaLabel="我方状态" onSelect={setStatusDetail} compact />
          <BattleStatusList statuses={npcStatuses} side="npc" ariaLabel="对手状态" onSelect={setStatusDetail} compact />
        </div>
        {playing ? (
          <>
            <Rail game={g} beat={beat} notice={notice} />
            <canvas className="flow" aria-hidden="true" />
            <Status game={g} beat={beat} view={view} />
            <Pad stage={stage} quiz={g.reading} press={press} lit={notice} />
            {g.closing && <Handoff game={g} beat={beat} pending={pending} />}
          </>
        ) : impact ? (
          <ImpactDock view={view} event={event} outcome={outcome} next={next} />
        ) : (
          <div className="cards-in-hand">
            <div className="hand-summary">
              <b>{offense ? "进攻 · 出一张牌" : "防守 · 挡下攻击"}</b>
              <span>{subtitle}</span>
            </div>
            {shown.length > 0 ? (
              <div className="spell-row" data-size={shown.length}>
                {shown.map((spell, i) => (
                  <SpellCard
                    key={spell.id}
                    spell={spell}
                    i={i}
                    play={play}
                    disabled={pending || (!!selected && !canTarget(spell, selected))}
                    view={view}
                  />
                ))}
              </div>
            ) : (
              <div className="fallback-art">
                <NenGlyph name={offense ? "strike" : "guard"} size={76} />
              </div>
            )}
            <div className="decision-foot">
              <span className="loot-flag">
                <GreedRingGlyph size={15} />
                {view.loot.cards.length} 张 <i /> 失守 {damage}/2
              </span>
              {pages > 1 && (
                <div className="pages">
                  <button
                    aria-label="上一页"
                    className="page-prev"
                    disabled={pending}
                    onClick={() => {
                      setPage((page + pages - 1) % pages);
                      setTarget(null);
                    }}
                  >
                    <NenGlyph name="next" className="reverse" size={16} />
                  </button>
                  {page + 1} / {pages}
                  <button
                    aria-label="下一页"
                    className="page-next"
                    disabled={pending}
                    onClick={() => {
                      setPage((page + 1) % pages);
                      setTarget(null);
                    }}
                  >
                    <NenGlyph name="next" size={16} />
                  </button>
                </div>
              )}
              <button
                data-choice={offense ? "strike" : "endure"}
                className={"fallback " + (!shown.length ? "gi-btn" : "")}
                disabled={pending}
                onClick={(e) => use({ choice: offense ? "strike" : "endure" }, e.currentTarget)}
              >
                {offense ? (
                  <>
                    <NenGlyph name="strike" size={18} />
                    空手奇袭
                  </>
                ) : protection ? (
                  <>
                    <NenGlyph name="guard" size={18} />
                    {protection === "对手眩晕" ? "趁机避开" : protection + " · 挡下"}
                  </>
                ) : damage ? (
                  "硬接 · 再失守即败"
                ) : (
                  "硬接 · 可能失守"
                )}
              </button>
              <SoulEscapeButton className="gi-btn gi-btn--sea" player={view?.player} onAttempt={fleeSoul} pending={pending} />
              {fleeBow && Number(view.player?.bowArrows) > 0 && (
                <button
                  type="button"
                  data-choice="bow_arrow"
                  className="fallback bow-escape"
                  disabled={pending}
                  title="消耗 1 支挫折之弓箭矢施放「离开」，100% 带着已得战利品安全脱身"
                  onClick={(e) => fleeBow(e.currentTarget)}
                >
                  挫折之箭 ×{view.player.bowArrows}
                </button>
              )}
            </div>
          </div>
        )}
      </div>
      <BattleStatusDetails
        status={statusDetail}
        sideLabel={statusDetail?.side === "npc" ? "对手状态" : "我方状态"}
        onClose={() => setStatusDetail(null)}
      />
    </>
  );
}

function Spoils({ cards }) {
  return (
    <div className="spoils" data-many={cards.length > 3}>
      {cards.map((card, i) => (
        <div key={i} className="prize" style={{ "--i": i }}>
          <div className="prize-img">
            <CardImage card={card} />
            {card.rank && <i>{card.rank}</i>}
            {card.isNew && <span className="prize-new">NEW</span>}
          </div>
          <b>{card.name || "No. " + card.id}</b>
          {card.v5SubAffix && (
            <em className={`prize-affix rank-${card.v5SubAffix.rank}`}>
              {card.v5SubAffix.rank} {card.v5SubAffix.name}
            </em>
          )}
        </div>
      ))}
    </div>
  );
}

function ImpactCall({ event }) {
  const { effect, sid, gained, lost, spellName } = event;
  const title = {
    take: sid === "1011" ? "复制成功！" : "得手了！",
    reflect: "反射成功！",
    hurt: "失守了！",
    block: "挡住了！",
    strike: "奇袭命中！",
    escape: "带战利品脱身！",
    spell: spellName + "生效！",
  }[effect];
  const cards = gained.length ? gained : lost;
  return (
    <div className={"call impact-call " + effect}>
      <div className="speech" aria-live="polite">
        <strong>{title}</strong>
      </div>
      {cards.length ? (
        <Spoils cards={cards} />
      ) : (
        <div className="impact-icon">
          <NenGlyph name={effect === "block" ? "guard" : effect === "spell" ? "focus" : "strike"} size={57} />
        </div>
      )}
    </div>
  );
}
function ImpactDock({ view, event, outcome, next }) {
  const { gained, lost, coins, effect, sid, spellName, protection } = event;
  const detail =
    effect === "hurt"
      ? lost.length
        ? (event.enemy === "break" ? "被击落 " : "被夺走 ") + lost.length + " 张战利品"
        : "对手突破了防守"
      : effect === "block"
        ? (protection || spellName || "出战防御") + " · 战利品安全"
        : sid === "1008" && lost.length
          ? "交换 · 换出一张战利品"
          : gained.length
            ? (spellName || "反击") + " · 收入 " + gained.length + " 张战利品"
            : sid
              ? spellName + " · 命中"
              : coins
                ? "击落金币"
                : "对手眩晕";
  return (
    <div className={"impact-dock " + effect} role="status">
      <p>
        {detail}
        {!!coins && <Coins value={coins} sign={coins > 0 ? "+" : ""} />}
      </p>
      <span>
        战利品 {outcome ? outcome.cards.length : view.loot.cards.length} 张　·　失守{" "}
        {outcome ? outcome.rhythm.damage : view.rhythm.damage}/2
      </span>
      <button onClick={next} className="skip">
        {outcome ? "查看结算" : "下一段"}
        <NenGlyph name="next" size={16} />
      </button>
    </div>
  );
}

export function Finish({ stage, outcome, home, retry, next, live, onReview }) {
  const { history, damage, kept } = outcome.rhythm;
  const hits = history.reduce((n, x) => n + x.score.hits, 0),
    total = history.reduce((n, x) => n + x.score.total, 0);
  const loss = outcome.result === "lost_loot";
  const escaped = outcome.result === "escaped";
  const more = stage.index < STAGES.length - 1;
  const title = loss
    ? "两次失守"
    : outcome.result === "win"
      ? "对决胜利！"
      : escaped
        ? kept.length > 0
          ? "带卡脱身！"
          : "安全脱身！"
        : outcome.cards.length
          ? "带卡归来！"
          : "对决结束";
  const n = history.reduce((n, e) => n + e.score.numbers, 0);
  return (
    <main className={"duel-screen finish-screen" + (loss ? " lost" : "")}>
      <section className="finish-body">
        <div className="finish-head">
          <div className="result-avatar">
            <Face stage={stage} frame={loss ? 4 : 7} />
          </div>
          <div>
            <span>
              {history.length > 0 ? `${stage.person} · ${history.length} 段对决` : `${stage.person} · 拔箭脱身`}
            </span>
            <h1>{title}</h1>
            {outcome.medal && <strong>首领印记 · {outcome.medal}</strong>}
          </div>
        </div>
        {history.length > 0 && (
          <div className="recap">
            <div className="recap-row">
              {history.map((event, i) => (
                <div key={i} data-effect={event.effect}>
                  <span>
                    第 {event.turn} 段 · {event.score.hits}/{event.score.total}
                  </span>
                  <b>
                    {event.spellName ||
                      event.protection ||
                      (event.score.passed ? "奇袭" : event.effect === "hurt" ? "失守" : "闪避")}
                  </b>
                </div>
              ))}
            </div>
            <p>
              命中 {hits}/{total}　·　失守 {damage}/2{stage.id === "bisky" && <>　·　手势答对 {n} 次</>}
            </p>
          </div>
        )}
        {kept.length > 0 && <Spoils cards={kept} />}
        <p className="take-home">
          {loss ? (
            "本场战利品已失去"
          ) : escaped && kept.length === 0 && !(outcome.coins > 0) ? (
            "已借挫折之箭安全脱身"
          ) : (
            <>
              <TrophyCupGlyph size={20} />
              {live ? "已收入卡册" : "本场试练"}　{kept.length} 张 <Coins value={outcome.coins} />
            </>
          )}
        </p>
        {onReview && (
          <button className="gi-btn gi-btn--paper finish-review" type="button" onClick={onReview}>
            <GreedRingGlyph size={16} />
            查看战斗回顾
          </button>
        )}
        <div className="finish-actions">
          <button className={"gi-btn home-btn" + (live ? "" : " gi-btn--paper")} onClick={home}>
            {live
              ? Array.isArray(outcome?.newCards) && outcome.newCards.length > 0
                ? `拆封新卡（${outcome.newCards.length}）`
                : "返回小岛"
              : "选对手"}
          </button>
          {!live && (
            <>
              <button className={"gi-btn retry" + (loss || !more ? "" : " gi-btn--paper")} onClick={retry}>
                再来一场
              </button>
              {!loss && more && (
                <button className="gi-btn next" onClick={next}>
                  下一位 <NenGlyph name="next" size={17} />
                </button>
              )}
            </>
          )}
        </div>
      </section>
    </main>
  );
}

export function ChoicesError({ error, retry, home, live, pending }) {
  return (
    <main className="duel-screen">
      <div className="finish-body">
        <h1>{retry ? "对决暂缓" : "卡册已同步"}</h1>
        <p role="alert">{error}</p>
        <div className="finish-actions">
          <button className="gi-btn gi-btn--paper" disabled={pending} onClick={home}>
            {live ? "返回小岛" : "选对手"}
          </button>
          {retry && (
            <button className="gi-btn" onClick={retry} disabled={pending}>
              重试
            </button>
          )}
        </div>
      </div>
    </main>
  );
}
