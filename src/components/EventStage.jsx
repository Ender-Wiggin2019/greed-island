import React, { useEffect, useMemo, useRef, useState } from "react";
import { X } from "lucide-react";
import { Coin, Coins } from "./Coin";
import { CoinText } from "./CoinText";
import { acquireScrollLock } from "../utils/scroll-lock";
import {
  AdvCardBackGlyph,
  AdvClueGlyph,
  AdvTicketGlyph,
  FairyCrownGlyph,
  GreedRingGlyph,
  IcosahedronGlyph,
  IntentGlyph,
  PackSealGlyph,
  RelicGlyph,
  SpellGroupGlyph,
} from "./IslandGlyphs";
import { displayURL, series, thumbURL } from "../game";
import { RELICS, SPELLS } from "../spell-engine";
import {
  playBubbleMistake,
  playClick,
  playGainMaterialize,
  playLockedTap,
  playPageTurn,
} from "../utils/sound";
import "../styles/adventure.css";
import "../styles/adventure-event.css";

/* ============================================================================
 * 奇遇 · EventStage (contract §7.3 / §9.1) — Slay-the-Spire style event.
 * Illustration panel (the event's card art, else a patterned backdrop with a
 * glyph) · title sticker · 1–2 line narration · step dots · 2–3 choice cards
 * whose costs / rewards are icon chips. After a choice: outcome + gains, then
 * 【继续】 to the next scene or 【离开】 → onClose().
 * ========================================================================== */

const KIND_LABEL = { reserved: "原作剧情", daily: "岛上见闻", gamble: "赌一把", ambush: "伏击" };
const KIND_GLYPH = {
  reserved: (s) => <GreedRingGlyph size={s} />,
  daily: (s) => <SpellGroupGlyph group="voyage" size={s} />,
  gamble: (s) => <IcosahedronGlyph size={s} />,
  ambush: (s) => <IntentGlyph kind="break" size={s} />,
};
const MODE_LABEL = { accompany: "同行抵达", drift: "漂流抵达", revisit: "旧地重游" };

function packTitle(packId) {
  return series[packId]?.title || "卡包";
}

function cardName(byId, id) {
  return byId?.get?.(String(id))?.name || SPELLS[String(id)]?.name || String(id);
}

function Thumb({ id, variant = "normal" }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [id, variant]);
  return (
    <span className="adv-art">
      {!failed && <img src={thumbURL(id, variant)} alt="" loading="lazy" draggable="false" onError={() => setFailed(true)} />}
    </span>
  );
}

/* One cost / reward chip. `side` is "cost" | "reward". */
function TagChip({ tag, side, byId }) {
  const sign = side === "cost" ? "−" : "+";
  const lose = side === "cost" && tag.penalty;
  const cls = "ev-tag is-" + side + " k-" + tag.kind + (lose ? " is-penalty" : "");
  switch (tag.kind) {
    case "coins":
      return (
        <span className={cls}>
          {lose && <em>失手</em>}
          <Coin size="xs" />
          <b>
            {sign}
            {Number(tag.amount || 0).toLocaleString("zh-CN")}
          </b>
          {tag.consolation && <em>已持有·改赠</em>}
        </span>
      );
    case "luck":
      return (
        <span className={cls}>
          {lose && <em>失手</em>}
          <GreedRingGlyph size={13} />
          奇运 <b>{sign}{tag.amount}</b>
        </span>
      );
    case "card":
      return (
        <span className={cls + " has-thumb" + (tag.reserved ? " is-reserved" : "")}>
          <Thumb id={tag.cardId} />
          <span className="ev-tag-name">{cardName(byId, tag.cardId)}</span>
          {tag.reserved && <em>限定</em>}
        </span>
      );
    case "randomCard":
      return (
        <span className={cls}>
          <AdvCardBackGlyph size={13} />
          随机 <b>{(tag.ranks || []).join("/")}</b> 级卡
        </span>
      );
    case "pack":
      return (
        <span className={cls}>
          <AdvTicketGlyph size={13} />
          {packTitle(tag.packId)}券
        </span>
      );
    case "spell":
      if (!tag.spellId) {
        return (
          <span className={cls}>
            <AdvCardBackGlyph size={13} />
            随机咒语
          </span>
        );
      }
      return (
        <span className={cls + " has-thumb"}>
          <Thumb id={tag.spellId} />
          <span className="ev-tag-name">
            {side === "cost" ? "消耗" : ""}「{SPELLS[tag.spellId]?.name || cardName(byId, tag.spellId)}」
          </span>
        </span>
      );
    case "relic":
      return (
        <span className={cls}>
          <RelicGlyph id={tag.relicId} size={13} />
          {RELICS[tag.relicId]?.name || "信物"}
        </span>
      );
    case "clue":
      return (
        <span className={cls}>
          <AdvClueGlyph size={13} />
          限定卡线索
        </span>
      );
    case "extraCard":
      return (
        <span className={cls}>
          <AdvCardBackGlyph size={13} />
          下一包 +{tag.amount} 张
        </span>
      );
    case "battle":
      return (
        <span className={cls + " is-battle"}>
          <SpellGroupGlyph group="start" size={13} />
          开战
        </span>
      );
    default:
      return null;
  }
}

function ChoiceCard({ choice, index, byId, disabled, onPick }) {
  const costs = Array.isArray(choice.costs) ? choice.costs : [];
  const rewards = Array.isArray(choice.rewards) ? choice.rewards : [];
  const enabled = choice.enabled !== false && !choice.disabled;
  const reason = choice.reason || choice.disabledReason || null;
  const chance = choice.chance;
  return (
    <li className="ev-choice-item" style={{ "--i": index }}>
      <button
        type="button"
        className={
          "ev-choice" +
          (!enabled ? " is-locked" : "") +
          (choice.recommended ? " is-recommended" : "") +
          (rewards.some((t) => t.kind === "battle") ? " is-battle" : "")
        }
        disabled={disabled || !enabled}
        onClick={(e) => onPick(choice, e.currentTarget)}
        aria-describedby={!enabled && reason ? `ev-reason-${choice.id}` : undefined}
      >
        <span className="ev-choice-head">
          <span className="ev-choice-key" aria-hidden="true">{index + 1}</span>
          <b className="ev-choice-label"><CoinText text={choice.label || ""} /></b>
          {chance != null && chance < 100 && (
            <span className="ev-chance" aria-label={`成功率 ${chance}%`}>
              <small className="ev-chance-label">成功率</small>
              {chance}
              <small>%</small>
            </span>
          )}
        </span>
        {(costs.length > 0 || rewards.length > 0) && (
          <span className="ev-tags">
            {costs.map((t, i) => (
              <TagChip key={`c${i}`} tag={t} side="cost" byId={byId} />
            ))}
            {rewards.map((t, i) => (
              <TagChip key={`r${i}`} tag={t} side="reward" byId={byId} />
            ))}
          </span>
        )}
        {rewards
          .filter((t) => t.kind === "relic" && RELICS[t.relicId]?.text)
          .map((t) => (
            <span key={t.relicId} className="ev-note">
              <RelicGlyph id={t.relicId} size={13} />
              <span><CoinText text={RELICS[t.relicId].text} /></span>
            </span>
          ))}
        {choice.continues && enabled && <span className="ev-continues">→ 下一幕</span>}
        {!enabled && reason && (
          <span className="ev-reason" id={`ev-reason-${choice.id}`}>
            <PackSealGlyph size={13} />
            <CoinText text={reason} />
          </span>
        )}
        {choice.recommended && (
          <span className="ev-fairy" title="011 黄金天秤：最优抉择">
            <FairyCrownGlyph size={14} />
            黄金天秤
          </span>
        )}
      </button>
    </li>
  );
}

/* Gains from an outcome (API outcome = { text, delta, won } or a flat delta). */
function outcomeGains(outcome) {
  const d = outcome?.delta || outcome || {};
  const coins = Number(d.coins) || 0;
  const luck = Number(d.luck) || 0;
  const cards = Array.isArray(d.cards) ? d.cards : [];
  let packs = Array.isArray(d.packs) ? d.packs : [];
  if (!packs.length && d.freePacks && typeof d.freePacks === "object") {
    packs = Object.entries(d.freePacks).flatMap(([id, n]) => Array.from({ length: Math.max(0, Number(n) || 0) }, () => id));
  }
  return { coins, luck, cards, packs };
}

function OutcomePanel({ result, byId, onNext }) {
  const btnRef = useRef(null);
  useEffect(() => {
    const raf = requestAnimationFrame(() => btnRef.current?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(raf);
  }, []);
  const { outcome, ended, battle } = result;
  const won = outcome?.won;
  const g = outcomeGains(outcome);
  const hasGain = g.coins !== 0 || g.luck !== 0 || g.cards.length || g.packs.length;
  const label = !ended ? "继续" : battle ? "迎战" : "离开";
  return (
    <div className={"ev-outcome gi-paper" + (won === true ? " is-won" : won === false ? " is-lost" : "")} role="status">
      {won != null && <span className="ev-outcome-stamp">{won ? "成功" : "失手"}</span>}
      <p className="ev-outcome-text">
        <CoinText text={outcome?.text || "什么也没有发生。"} />
      </p>
      {hasGain ? (
        <div className="ev-gains">
          {g.coins !== 0 && (
            <span className={"ev-gain is-coins" + (g.coins < 0 ? " is-minus" : "")}>
              <Coins value={Math.abs(g.coins)} sign={g.coins > 0 ? "+" : "−"} size="sm" />
            </span>
          )}
          {g.luck !== 0 && (
            <span className={"ev-gain" + (g.luck < 0 ? " is-minus" : "")}>
              <GreedRingGlyph size={15} />
              奇运 {g.luck > 0 ? "+" : "−"}
              {Math.abs(g.luck)}
            </span>
          )}
          {g.packs.map((p, i) => (
            <span key={`p${i}`} className="ev-gain">
              <AdvTicketGlyph size={15} />
              {packTitle(p)}券
            </span>
          ))}
          {g.cards.map((c, i) => (
            <span key={`c${i}`} className="ev-gain is-card" style={{ "--i": i }}>
              <Thumb id={c.id} variant={c.variant} />
              <small>{cardName(byId, c.id)}</small>
            </span>
          ))}
        </div>
      ) : null}
      <button ref={btnRef} type="button" className={"gi-btn gi-btn--lg ev-next-btn" + (battle ? " gi-btn--coral" : "")} onClick={onNext}>
        {battle && <SpellGroupGlyph group="start" size={20} />}
        {label}
      </button>
    </div>
  );
}

export default function EventStage({ event, byId, coins = null, onChoose, onClose }) {
  const [view, setView] = useState(event || null);
  const [phase, setPhase] = useState("choose"); // choose | pending | outcome
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [artFailed, setArtFailed] = useState(false);
  const phaseRef = useRef("choose");
  const closeRef = useRef(null);
  const listRef = useRef(null);
  phaseRef.current = phase;

  /* Adopt a new prop only while choosing (an ended event keeps its view). */
  useEffect(() => {
    if (!event) return;
    setView((cur) => {
      if (!cur || cur.id !== event.id) return event;
      return phaseRef.current === "choose" ? event : cur;
    });
  }, [event]);

  useEffect(() => {
    setArtFailed(false);
  }, [view?.cardId]);

  useEffect(() => {
    const prevFocus = document.activeElement;
    const release = acquireScrollLock();
    const raf = requestAnimationFrame(() => {
      const first = listRef.current?.querySelector("button:not(:disabled)");
      (first || closeRef.current)?.focus({ preventScroll: true });
    });
    return () => {
      cancelAnimationFrame(raf);
      release();
      if (prevFocus instanceof HTMLElement && prevFocus !== document.body && prevFocus.isConnected) {
        prevFocus.focus({ preventScroll: true });
      }
    };
  }, []);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== "Escape" || phaseRef.current === "pending") return;
      e.preventDefault();
      playClick();
      onClose?.();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const steps = Math.max(1, Number(view?.steps) || 1);
  const step = Math.max(1, Math.min(steps, Number(view?.step) || 1));
  const choices = useMemo(() => (Array.isArray(view?.choices) ? view.choices : []), [view?.choices]);

  if (!view) return null;

  async function pick(choice, el) {
    if (phase !== "choose" || choice.enabled === false || !onChoose) return;
    playClick();
    setError("");
    setPhase("pending");
    try {
      const res = await onChoose(choice.id, el);
      const outcome = res?.outcome || null;
      const ended = Boolean(res?.ended);
      const battle = res?.battle || (ended && (choice.rewards || []).some((t) => t.kind === "battle")) || null;
      setResult({ outcome, ended, next: res?.event || null, battle, choiceId: choice.id });
      setPhase("outcome");
      const g = outcomeGains(outcome);
      if (outcome?.won === false || g.coins < 0) playBubbleMistake();
      else if (g.coins > 0 || g.cards.length || g.packs.length || g.luck > 0) playGainMaterialize();
      else playPageTurn();
    } catch (err) {
      setError(err?.message || "这条路走不通，请稍后再试。");
      playLockedTap();
      setPhase("choose");
    }
  }

  function next() {
    playClick();
    if (!result || result.ended) {
      onClose?.();
      return;
    }
    const nextView = result.next || event;
    if (nextView) setView(nextView);
    setResult(null);
    setPhase("choose");
    playPageTurn();
    requestAnimationFrame(() => listRef.current?.querySelector("button:not(:disabled)")?.focus({ preventScroll: true }));
  }

  const kind = view.kind || "daily";
  const glyph = (KIND_GLYPH[kind] || KIND_GLYPH.daily)(64);
  const hasArt = Boolean(view.cardId) && !artFailed;
  const card = view.cardId ? byId?.get?.(String(view.cardId)) : null;

  return (
    <div className={"ev-stage is-" + kind} role="dialog" aria-modal="true" aria-label={`奇遇 · ${view.title}`}>
      <div className="ev-backdrop" aria-hidden="true" />

      <header className="ev-top">
        <div className="ev-top-left">
          <span className="gi-eyebrow">{(view.mode && MODE_LABEL[view.mode]) || "奇遇"}</span>
          <span className="ev-kind">
            {(KIND_GLYPH[kind] || KIND_GLYPH.daily)(14)}
            {KIND_LABEL[kind] || "奇遇"}
          </span>
        </div>
        <ol className={"ev-steps" + (steps <= 1 ? " is-single" : "")} aria-label={`第 ${step} / ${steps} 幕`}>
          {Array.from({ length: steps }, (_, i) => (
            <li key={i} className={i < step - 1 ? "is-past" : i === step - 1 ? "is-now" : ""} />
          ))}
        </ol>
        <div className="ev-top-right">
          <span className="adv-purse" data-coin-target="pulse" aria-label={coins == null ? "钱包" : `当前金币 ${coins}`}>
            <Coin size="sm" />
            {coins != null && <b>{Number(coins).toLocaleString("zh-CN")}</b>}
          </span>
          <button
            ref={closeRef}
            type="button"
            className="adv-close"
            disabled={phase === "pending"}
            onClick={() => {
              playClick();
              onClose?.();
            }}
            aria-label={result?.ended ? "离开" : "暂离（可在商店旅途条继续）"}
          >
            <X size={16} aria-hidden="true" />
            <span>{result?.ended ? "离开" : "暂离"}</span>
          </button>
        </div>
      </header>

      <div className="ev-layout">
        <figure className={"ev-art" + (hasArt ? " has-art" : " is-pattern")}>
          {hasArt ? (
            <img src={displayURL(view.cardId, "normal")} alt={card?.name || ""} draggable="false" onError={() => setArtFailed(true)} />
          ) : (
            <span className="ev-art-glyph" aria-hidden="true">{glyph}</span>
          )}
          {card && (
            <figcaption className="ev-art-tag">
              <i>№ {card.number || card.id}</i>
              {card.name}
            </figcaption>
          )}
        </figure>

        <section className="ev-story" key={`${view.id}-${step}`}>
          <h2 className="gi-title ev-title">{view.title}</h2>
          <p className="ev-narration"><CoinText text={view.narration || ""} /></p>

          {phase === "outcome" && result ? (
            <OutcomePanel result={result} byId={byId} onNext={next} />
          ) : (
            <>
              <ol className="ev-choices" ref={listRef} aria-label="你的选择">
                {choices.map((c, i) => (
                  <ChoiceCard key={c.id} choice={c} index={i} byId={byId} disabled={phase !== "choose"} onPick={pick} />
                ))}
              </ol>
              {error && <p className="ev-error" role="alert">{error}</p>}
            </>
          )}
        </section>
      </div>
    </div>
  );
}
