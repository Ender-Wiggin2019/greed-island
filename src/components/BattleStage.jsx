import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { X } from "lucide-react";
import { Coin, Coins } from "./Coin";
import { CoinText } from "./CoinText";
import {
  AdvCardBackGlyph,
  AdvLootBagGlyph,
  BattleStatusGlyph,
  HunterBustGlyph,
  IntentGlyph,
  NpcPortraitGlyph,
  SpellGroupGlyph,
} from "./IslandGlyphs";
import { thumbURL } from "../game";
import { prefersReducedMotion } from "../utils/coin-fx";
import {
  playBomberTick,
  playClick,
  playDiceUnlucky,
  playExtractFanfare,
  playLockedTap,
  playReflectExplosion,
  playSpellCast,
} from "../utils/sound";
import "../styles/adventure.css";
import "../styles/adventure-battle.css";

/* ============================================================================
 * 猎人咒语对决 · BattleStage (contract §7.2 / §9.1)
 * Pokémon layout: foe info card + bust top-right, the player's bust + loot
 * bag bottom-left, a paper text box that types the turn log line by line,
 * and a command bar (battle spell hand · 逃跑 xx% · 结束本回合).
 * The stage owns no rules: every turn goes through onAction() and the
 * returned BattleView replaces the shown one once the log has played.
 * ========================================================================== */

const TYPE_MS = 24;
const HOLD_MS = 1050;
const GROUP_LABEL = { peek: "窥探", steal: "偷窃", guard: "防御" };
const GROUP_ORDER = { peek: 0, steal: 1, guard: 2 };

const OUTCOMES = {
  win: { title: "胜利", tone: "win", sub: "对手气势全失，战利品归你" },
  escaped: { title: "逃脱", tone: "escape", sub: "你带着战利品脱身了" },
  left: { title: "对手离开", tone: "left", sub: "他走了，战利品归你" },
  truce: { title: "和解", tone: "truce", sub: "握手言和，各自离去" },
  lost_loot: { title: "战利品被夺回", tone: "lost", sub: "本场战利品没能带走" },
};

/* Sound + hit flavour for a cast, by spell. */
function castSound(spellId, group) {
  if (["1012", "1013", "1014"].includes(spellId)) return "warp";
  if (["1028", "1029", "1021"].includes(spellId)) return "break";
  if (spellId === "1004") return "reflect";
  if (group === "peek") return "scan";
  if (group === "guard") return "block";
  return "steal";
}

const RE = {
  npcHit: /抢回|顺走|毁掉|打散|送走了|揪住/,
  npcWall: /竖起了「防壁」/,
  npcHeal: /调整呼吸|气势回升/,
  npcPeek: /盯上/,
  npcCharge: /凝聚|蓄力|越聚越浓|解放/,
  npcStun: /震住|动弹不得/,
  npcBlocked: /挡下了你的/,
  youHit: /得手|摸走|偷走|夺走|命中|砸落|征收|复制出|换走|换来|看穿|愣在|一览无余|锁定|缠上|晃了晃|连退|被逐出|掉下/,
  youGuard: /防壁|城门|反射之光|暗幕|圣水|坚牢|化作/,
  youFlee: /转身就跑|甩开|送到了岛上/,
  youFail: /被他拦住|扑了个空|没有可|空空/,
  sysBlock: /挡下|护住|扑了个空|失效|替你|挡住/,
  sysReflect: /反射|反劈|反手/,
  sysHit: /破甲|无视|破盾|碎了|震住了|一锤|转嫁|叼来|射落|翻倍/,
};

/** Classify one log line into a visual/sound tone. */
function lineTone(line) {
  const t = line.text || "";
  if (line.who === "you") {
    if (t.startsWith("你施放了")) return "cast";
    if (RE.youFail.test(t)) return "miss";
    if (RE.youFlee.test(t)) return "flee";
    if (RE.youHit.test(t)) return "hitFoe";
    if (RE.youGuard.test(t)) return "guard";
    return "you";
  }
  if (line.who === "npc") {
    if (RE.npcBlocked.test(t)) return "foeBlock";
    if (RE.npcHit.test(t)) return "hitMe";
    if (RE.npcWall.test(t)) return "foeGuard";
    if (RE.npcHeal.test(t)) return "foeHeal";
    if (RE.npcCharge.test(t)) return "foeCharge";
    if (RE.npcStun.test(t)) return "foeStun";
    if (RE.npcPeek.test(t)) return "foePeek";
    return "npc";
  }
  if (RE.sysReflect.test(t)) return "reflect";
  if (RE.sysBlock.test(t)) return "block";
  if (RE.sysHit.test(t)) return "hitFoe";
  return "sys";
}

/* Card numbers are catalogue plumbing — 「1015 念视」 reads as 「念视」. */
function cleanText(text) {
  return String(text).replace(/「\d{3,5}\s*/g, "「");
}

function normalizeLog(log) {
  if (!Array.isArray(log)) return [];
  return log
    .map((l) => (typeof l === "string" ? { who: "sys", text: l } : l && l.text ? { who: l.who || "sys", text: String(l.text) } : null))
    .filter(Boolean)
    .map((l) => ({ ...l, text: cleanText(l.text) }))
    .map((l) => ({ ...l, tone: lineTone(l) }));
}

function rankKey(rank) {
  const r = String(rank || "").toUpperCase();
  return r && r !== "-" && r !== "—" ? r : "—";
}

/* ---------------------------------------------------------------------------
 * Pieces
 * ------------------------------------------------------------------------- */

function Art({ id, variant = "normal" }) {
  const [failed, setFailed] = useState(false);
  return (
    <span className="adv-art">
      {!failed && <img src={thumbURL(id, variant)} alt="" loading="lazy" draggable="false" onError={() => setFailed(true)} />}
    </span>
  );
}

function ResolveBar({ value, max }) {
  const safeMax = Math.max(1, Number(max) || 1);
  const v = Math.max(0, Math.min(safeMax, Number(value) || 0));
  return (
    <div
      className={"bt-resolve" + (v <= Math.ceil(safeMax / 4) ? " is-low" : v <= safeMax / 2 ? " is-mid" : "")}
      role="meter"
      aria-label={`气势 ${v} / ${safeMax}`}
      aria-valuemin={0}
      aria-valuemax={safeMax}
      aria-valuenow={v}
    >
      <span className="bt-resolve-label">气势</span>
      <span className="bt-resolve-track" style={{ "--seg": safeMax }}>
        {Array.from({ length: safeMax }, (_, i) => (
          <i key={i} className={i < v ? "is-on" : ""} />
        ))}
      </span>
      <b className="bt-resolve-num">{v}</b>
    </div>
  );
}

function PouchRow({ pouch, canChoose = false, chosenIndex = null, onChoose = null }) {
  const cards = Array.isArray(pouch?.cards) ? pouch.cards : [];
  const coins = pouch?.coins;
  const hasVisibleCard = cards.some((c) => c && !c.hidden);
  return (
    <div className="bt-pouch" aria-label="对手口袋">
      <span className={"bt-pouch-coins" + (coins == null ? " is-hidden" : "")}>
        <Coin size="xs" />
        <b>{coins == null ? "？" : Number(coins).toLocaleString("zh-CN")}</b>
      </span>
      <ul className="bt-pouch-cards">
        {cards.map((c, i) =>
          c?.hidden ? (
            <li key={`h${i}`} className="bt-mini is-back" aria-label="未看穿的口袋卡">
              <AdvCardBackGlyph size={14} />
            </li>
          ) : canChoose && onChoose ? (
            <li key={`${c.id}-${i}`}>
              <button
                type="button"
                className={"bt-mini" + (chosenIndex === i ? " is-chosen-target" : "")}
                data-rank={rankKey(c.rank)}
                title={`点击锁定偷窃目标：${c.name || c.id} · ${rankKey(c.rank)}`}
                aria-pressed={chosenIndex === i}
                onClick={() => {
                  playClick();
                  onChoose(chosenIndex === i ? null : i);
                }}
                style={{
                  cursor: "pointer",
                  outline: chosenIndex === i ? "2px solid var(--sun)" : undefined,
                  boxShadow: chosenIndex === i ? "0 0 10px rgba(242, 193, 78, 0.7)" : undefined,
                }}
              >
                <Art id={c.id} variant={c.variant} />
                <i className="bt-mini-rank">{chosenIndex === i ? "锁定" : rankKey(c.rank)}</i>
              </button>
            </li>
          ) : (
            <li key={`${c.id}-${i}`} className="bt-mini" data-rank={rankKey(c.rank)} title={`${c.name || c.id} · ${rankKey(c.rank)}`}>
              <Art id={c.id} variant={c.variant} />
              <i className="bt-mini-rank">{rankKey(c.rank)}</i>
            </li>
          ),
        )}
        {cards.length === 0 && <li className="bt-pouch-empty">空</li>}
      </ul>
      {pouch?.topRank && (
        <span className="bt-pouch-top" data-rank={rankKey(pouch.topRank)}>
          最高 {rankKey(pouch.topRank)}
        </span>
      )}
      {canChoose && hasVisibleCard && (
        <span style={{ fontSize: 11, color: "var(--sun)", width: "100%" }}>
          万能问卷：点击上方已看穿的卡牌，指定下次偷窃目标
        </span>
      )}
    </div>
  );
}

function IntentBubble({ intent, fx }) {
  const known = Boolean(intent);
  const kind = intent?.kind || "unknown";
  return (
    <div
      className={
        "bt-intent" +
        (known ? " is-" + kind : " is-unknown") +
        (intent?.charged ? " is-charged" : "") +
        (fx === "foeCharge" ? " is-flare" : "")
      }
      role="status"
      aria-label={known ? `对手下一步：${intent.label}` : "对手下一步：看不透"}
    >
      <span className="bt-intent-icon" aria-hidden="true">
        {known ? <IntentGlyph kind={kind} size={18} /> : <b>？</b>}
      </span>
      <span className="bt-intent-copy">
        <small>他的下一步</small>
        <span className="bt-intent-label">{known ? intent.label : "看不透"}</span>
      </span>
    </div>
  );
}

function StatusPips({ status }) {
  const list = Array.isArray(status) ? status : [];
  if (list.length === 0) return null;
  return (
    <ul className="bt-status" aria-label="你的防护">
      {list.map((s) => (
        <li key={s.kind} className={"bt-pip is-" + s.kind} title={s.label}>
          <BattleStatusGlyph kind={s.kind} size={15} />
          <span className="bt-pip-label">{s.label}</span>
          {s.kind !== "fortress" && <b>{s.count}</b>}
        </li>
      ))}
    </ul>
  );
}

function SpellCard({ spell, selected, disabled, onSelect, onCast, refCb }) {
  const group = spell.group || "steal";
  return (
    <li>
      <button
        ref={refCb}
        type="button"
        className={"bt-spell is-" + group + (selected ? " is-selected" : "") + (spell.count <= 0 ? " is-empty" : "")}
        disabled={disabled}
        aria-pressed={selected}
        aria-label={`${spell.name} ×${spell.count}：${spell.text || ""}`}
        onClick={(e) => (selected ? onCast(spell, e.currentTarget) : onSelect(spell))}
      >
        <Art id={spell.id} />
        {spell.count !== 1 && (
          <span className="bt-spell-count" aria-hidden="true">{spell.count > 0 ? `×${spell.count}` : "用完"}</span>
        )}
        <span className="bt-spell-name">
          <SpellGroupGlyph group={group} size={12} />
          {spell.name}
        </span>
      </button>
    </li>
  );
}

function OutcomeCard({ outcome, onClose }) {
  const btnRef = useRef(null);
  useEffect(() => {
    const raf = requestAnimationFrame(() => btnRef.current?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(raf);
  }, []);
  const meta = OUTCOMES[outcome?.result] || OUTCOMES.left;
  const coins = Math.max(0, Number(outcome?.coins) || 0);
  const cards = Array.isArray(outcome?.cards) ? outcome.cards : [];
  const lost = Math.max(0, Number(outcome?.walletLost) || 0);
  const nothing = coins <= 0 && cards.length === 0;
  /* Escaping empty-handed: the stock line says "带着战利品脱身", say it straight. */
  const text = nothing && outcome?.result === "escaped" ? "你成功脱身了。" : cleanText(outcome?.text || meta.sub);
  return (
    <div className="bt-outcome-veil" role="dialog" aria-modal="true" aria-label={`对决结束：${meta.title}`}>
      <div className={"bt-outcome gi-paper is-" + meta.tone}>
        <span className="bt-outcome-stamp">{meta.title}</span>
        <p className="bt-outcome-text">
          <CoinText text={text} />
        </p>
        <div className="bt-outcome-gains">
          {coins > 0 && (
            <span className="bt-gain-coins">
              <Coins value={coins} sign="+" size="md" />
            </span>
          )}
          {cards.map((c, i) => (
            <span key={`${c.id}-${i}`} className="bt-gain-card" style={{ "--i": i }}>
              <Art id={c.id} variant={c.variant} />
              {c.variant === "alt" && <i className="bt-gain-alt">全幅</i>}
            </span>
          ))}
          {nothing && <span className="bt-gain-none">这一场没带走战利品</span>}
        </div>
        {lost > 0 && (
          <p className="bt-outcome-lost">
            途中被顺走 <Coins value={lost} size="xs" />
          </p>
        )}
        <button ref={btnRef} type="button" className="gi-btn gi-btn--lg bt-outcome-btn" onClick={() => { playClick(); onClose?.(); }}>
          {nothing ? "离开" : "收下"}
        </button>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------------------
 * Stage
 * ------------------------------------------------------------------------- */

export default function BattleStage({ battle, byId, coins = null, onAction, onClose }) {
  const [view, setView] = useState(battle || null);
  const [phase, setPhase] = useState("idle"); // idle | pending | playing | ended
  const [lines, setLines] = useState([]);
  const [index, setIndex] = useState(0);
  const [chars, setChars] = useState(0);
  const [selectedId, setSelectedId] = useState(null);
  const [chosenPouchIndex, setChosenPouchIndex] = useState(null);
  const [outcome, setOutcome] = useState(null);
  const [error, setError] = useState("");
  const [fx, setFx] = useState({ foe: null, me: null, key: 0 });
  const [resolveOverride, setResolveOverride] = useState(null);
  const [lastLine, setLastLine] = useState(null);

  const pendingRef = useRef(null);
  const actingRef = useRef(false);
  const linesRef = useRef([]);
  const indexRef = useRef(0);
  const phaseRef = useRef("idle");
  const lootRef = useRef(null);
  const closeRef = useRef(null);
  const handRef = useRef(null);
  const seenSpellsRef = useRef(new Map());
  const reduced = useMemo(() => prefersReducedMotion(), []);
  phaseRef.current = phase;

  /* A new prop value is adopted only while idle; a finished duel (prop → null)
   * keeps its last view so the outcome card can stay up until 收下. */
  useEffect(() => {
    if (!battle) return;
    setView((cur) => {
      if (!cur || cur.id !== battle.id) return battle;
      return phaseRef.current === "idle" ? battle : cur;
    });
  }, [battle]);

  /* Scroll lock, focus in, focus back out. */
  useEffect(() => {
    const prev = document.body.style.overflow;
    const prevFocus = document.activeElement;
    document.body.style.overflow = "hidden";
    const raf = requestAnimationFrame(() => {
      const first = handRef.current?.querySelector("button:not(:disabled)");
      (first || closeRef.current)?.focus({ preventScroll: true });
    });
    return () => {
      cancelAnimationFrame(raf);
      document.body.style.overflow = prev;
      if (prevFocus instanceof HTMLElement && prevFocus !== document.body && prevFocus.isConnected) {
        prevFocus.focus({ preventScroll: true });
      }
    };
  }, []);

  /* Intro: replay the last couple of lines (greeting / where we left off). */
  useEffect(() => {
    const intro = normalizeLog(battle?.log).slice(-2);
    if (intro.length) startPlayback(intro, null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* Battle hand: keep spells seen this duel (count 0 → greyed, not gone). */
  const hand = useMemo(() => {
    const seen = seenSpellsRef.current;
    const now = new Map((view?.spells || []).map((s) => [s.id, s]));
    for (const s of now.values()) seen.set(s.id, s);
    return [...seen.values()]
      .map((s) => ({ ...s, count: now.get(s.id)?.count ?? 0 }))
      .sort(
        (a, b) =>
          (a.count > 0 ? 0 : 1) - (b.count > 0 ? 0 : 1) ||
          (GROUP_ORDER[a.group] ?? 9) - (GROUP_ORDER[b.group] ?? 9) ||
          String(a.id).localeCompare(String(b.id)),
      );
  }, [view?.spells]);

  const selected = hand.find((s) => s.id === selectedId && s.count > 0) || null;
  const castsLeft = Number(view?.castsLeft ?? 1);
  const canAct = phase === "idle" && Boolean(view) && !outcome;

  const finishPlayback = useCallback(() => {
    if (phaseRef.current === "ended") return;
    const pending = pendingRef.current;
    pendingRef.current = null;
    actingRef.current = false;
    setResolveOverride(null);
    setFx((f) => ({ foe: null, me: null, key: f.key + 1 }));
    if (!pending) {
      setPhase("idle");
      return;
    }
    if (pending.battle) setView(pending.battle);
    if (pending.ended) {
      const out = pending.outcome || { result: "left" };
      setOutcome(out);
      setPhase("ended");
      phaseRef.current = "ended";
      if (out.result === "win") playExtractFanfare(Math.max(1, (out.cards || []).length));
      else if (out.result === "lost_loot") playDiceUnlucky();
      else playSpellCast("warp");
    } else {
      setPhase("idle");
    }
  }, []);

  function startPlayback(nextLines, pending) {
    pendingRef.current = pending;
    if (!nextLines.length) {
      finishPlayback();
      return;
    }
    linesRef.current = nextLines;
    indexRef.current = 0;
    setLines(nextLines);
    setIndex(0);
    setChars(reduced ? nextLines[0].text.length : 0);
    setPhase("playing");
  }

  const advance = useCallback(() => {
    const next = indexRef.current + 1;
    if (next >= linesRef.current.length) {
      finishPlayback();
      return;
    }
    indexRef.current = next;
    setIndex(next);
    setChars(reduced ? linesRef.current[next].text.length : 0);
  }, [finishPlayback, reduced]);

  /* Typewriter + auto-advance. */
  useEffect(() => {
    if (phase !== "playing") return undefined;
    const line = lines[index];
    if (!line) return undefined;
    if (chars < line.text.length) {
      const t = setTimeout(() => setChars((c) => Math.min(line.text.length, c + 1)), TYPE_MS);
      return () => clearTimeout(t);
    }
    const t = setTimeout(advance, reduced ? 700 : HOLD_MS);
    return () => clearTimeout(t);
  }, [phase, lines, index, chars, advance, reduced]);

  /* Line entry: hit flashes + sounds. */
  useEffect(() => {
    if (phase !== "playing") return;
    const line = lines[index];
    if (!line) return;
    setLastLine(line);
    const pending = pendingRef.current;
    const tone = line.tone;
    let foe = null;
    let me = null;
    switch (tone) {
      case "cast": {
        me = "cast";
        const spell = pending?.spell;
        playSpellCast(castSound(spell?.id, spell?.group), -0.3);
        break;
      }
      case "hitFoe":
        foe = "hit";
        break;
      case "guard":
        me = "guard";
        break;
      case "flee":
        me = "flee";
        break;
      case "miss":
        me = "miss";
        break;
      case "foeBlock":
      case "foeGuard":
        foe = "guard";
        playSpellCast("block", 0.4);
        break;
      case "foeHeal":
        foe = "heal";
        break;
      case "foeCharge":
        foe = "charge";
        playBomberTick(1);
        break;
      case "foeStun":
        foe = "stun";
        break;
      case "foePeek":
        foe = "peek";
        playSpellCast("scan", 0.4);
        break;
      case "hitMe":
        me = "hit";
        playSpellCast("break", -0.3);
        break;
      case "block":
        me = "block";
        playSpellCast("block", -0.3);
        break;
      case "reflect":
        me = "reflect";
        foe = "hit";
        playReflectExplosion();
        break;
      default:
        break;
    }
    if (foe === "hit" || foe === "heal") {
      const nextResolve = pending?.battle
        ? pending.battle.resolve
        : pending?.ended && pending?.outcome?.result === "win" ? 0 : null;
      if (nextResolve != null) setResolveOverride(nextResolve);
    }
    if (foe || me) setFx((f) => ({ foe, me, key: f.key + 1 }));
  }, [phase, index, lines]);

  /* Keyboard: Esc steps away (duel stays open), Space/Enter skip the text box. */
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") {
        if (phase === "playing" || phase === "pending") return;
        e.preventDefault();
        playClick();
        onClose?.();
        return;
      }
      if (phase === "playing" && (e.key === " " || e.key === "Enter")) {
        e.preventDefault();
        tapText();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  function tapText() {
    if (phase !== "playing") return;
    const line = lines[index];
    if (line && chars < line.text.length) setChars(line.text.length);
    else advance();
  }

  function skipAll() {
    if (phase !== "playing") return;
    playClick();
    finishPlayback();
  }

  async function act(payload, spell) {
    if (!canAct || !onAction || actingRef.current) return;
    actingRef.current = true;
    setError("");
    setPhase("pending");
    try {
      const res = await onAction(payload, lootRef.current);
      const nextLines = normalizeLog(res?.log);
      const ended = Boolean(res?.ended);
      const pending = { battle: res?.battle || null, ended, outcome: res?.outcome || null, spell };
      if (selectedId && res?.battle) {
        const left = (res.battle.spells || []).find((s) => s.id === selectedId);
        if (!left || left.count <= 0 || (res.battle.castsLeft ?? 1) <= 0) setSelectedId(null);
      }
      startPlayback(nextLines, pending);
    } catch (err) {
      actingRef.current = false;
      setError(err?.message || "咒语受阻，请稍后再试。");
      playLockedTap();
      setPhase("idle");
    }
  }

  function selectSpell(spell) {
    if (!canAct || spell.count <= 0) return;
    playClick();
    setSelectedId(spell.id);
    setError("");
  }

  function castSpell(spell) {
    if (!canAct || spell.count <= 0 || castsLeft <= 0) return;
    setSelectedId(spell.id);
    const payload = { kind: "spell", spellId: spell.id };
    if (
      view?.player?.stealChooseCard &&
      typeof chosenPouchIndex === "number" &&
      ["1006", "1007", "1011", "1021"].includes(String(spell.id))
    ) {
      payload.targetPouchIndex = chosenPouchIndex;
      setChosenPouchIndex(null);
    }
    act(payload, spell);
  }

  function shootBowArrow() {
    if (!canAct || (Number(view?.player?.bowArrows) || 0) <= 0) return;
    playClick();
    act({ kind: "bow_arrow" }, null);
  }

  function tryFlee() {
    if (!canAct) return;
    playClick();
    act({ kind: "flee" }, null);
  }

  function pass() {
    if (!canAct || !view?.canPass) return;
    playClick();
    act({ kind: "pass" }, null);
  }

  if (!view) return null;

  const resolveShown = resolveOverride ?? view.resolve;
  const playing = phase === "playing";
  const line = playing ? lines[index] : null;
  const lootCards = Array.isArray(view.loot?.cards) ? view.loot.cards : [];
  const lootCoins = Math.max(0, Number(view.loot?.coins) || 0);
  const turn = Math.max(1, Number(view.turn) || 1);
  const maxTurns = Math.max(turn, Number(view.maxTurns) || 8);
  const fleePct = Math.max(0, Math.min(100, Number(view.fleeChance) || 0));

  let boxText = "";
  let boxWho = "sys";
  if (line) {
    boxText = line.text.slice(0, chars);
    boxWho = line.who;
  } else if (phase === "pending") {
    boxText = "……";
  } else if (selected) {
    boxText = `「${selected.name}」${selected.text || ""}`;
    boxWho = "hint";
  } else if (castsLeft > 1 && view.canPass) {
    boxText = "模型王加持：还能再打 1 张，或结束本回合。";
  } else if (view.canPass) {
    boxText = "还能再打 1 张咒语，或结束本回合。";
  } else {
    boxText =
      lastLine && lastLine.who === "npc"
        ? lastLine.text
        : turn <= 1
          ? "轮到你了：点一张咒语看效果，再点一次施放。打空他的气势就赢。"
          : "轮到你了：打出一张咒语，或者带着战利品逃跑。";
    boxWho = lastLine && lastLine.who === "npc" ? "npc" : "sys";
  }

  return (
    <div
      className={"bt-stage" + (phase === "ended" ? " is-ended" : "") + (playing ? " is-playing" : "")}
      role="dialog"
      aria-modal="true"
      aria-label={`猎人咒语对决 · ${view.name}`}
    >
      <div className="bt-backdrop" aria-hidden="true" />

      <header className="bt-top">
        <div className="bt-title">
          <span className="gi-eyebrow">SPELL DUEL</span>
          <b className="gi-title">猎人咒语对决</b>
        </div>
        <div className="bt-turn" aria-label={`第 ${turn} / ${maxTurns} 回合`}>
          <span className="bt-turn-text">
            第 <b>{turn}</b> / {maxTurns} 回合
          </span>
          <span className="bt-turn-pips" aria-hidden="true">
            {Array.from({ length: maxTurns }, (_, i) => (
              <i key={i} className={i < turn - 1 ? "is-past" : i === turn - 1 ? "is-now" : ""} />
            ))}
          </span>
        </div>
        <div className="bt-top-right">
          <span className="adv-purse" data-coin-target="pulse" aria-label={coins == null ? "钱包" : `当前金币 ${coins}`}>
            <Coin size="sm" />
            {coins != null && <b>{Number(coins).toLocaleString("zh-CN")}</b>}
          </span>
          <button
            ref={closeRef}
            type="button"
            className="adv-close"
            disabled={phase === "pending" || playing}
            onClick={() => {
              playClick();
              onClose?.();
            }}
            aria-label={phase === "ended" ? "离开对决" : "暂离对决（可在商店旅途条继续）"}
          >
            <X size={16} aria-hidden="true" />
            <span>{phase === "ended" ? "离开" : "暂离"}</span>
          </button>
        </div>
      </header>

      <div className="bt-arena">
        {/* Foe: info card (left) + bust on its platform (right) */}
        <section className="bt-foe" aria-label={`对手 ${view.name}`}>
          <div className={"bt-foe-card gi-paper" + (fx.foe === "hit" ? " is-hit" : "")} key={`fc-${fx.foe === "hit" ? fx.key : "s"}`}>
            <div className="bt-nameplate">
              <b className="bt-foe-name">{view.name}</b>
              <small className="bt-foe-title">{view.title}</small>
            </div>
            <ResolveBar value={resolveShown} max={view.maxResolve} />
            <p className="bt-goal">打空他的气势，钱袋和最好的一张卡就归你</p>
            <div className="bt-foe-flags">
              {view.npcStatus?.wall && (
                <span className="bt-flag is-wall">
                  <BattleStatusGlyph kind="wall" size={13} />
                  防壁
                </span>
              )}
              {view.npcStatus?.stunned && (
                <span className="bt-flag is-stun">
                  <IntentGlyph kind="stunned" size={13} />
                  震住
                </span>
              )}
            </div>
            <PouchRow
              pouch={view.pouch}
              canChoose={Boolean(canAct && view.player?.stealChooseCard)}
              chosenIndex={chosenPouchIndex}
              onChoose={setChosenPouchIndex}
            />
          </div>

          <div className={"bt-figure is-foe" + (fx.foe ? " fx-" + fx.foe : "")} key={`ff-${fx.foe ? fx.key : "s"}`}>
            <IntentBubble intent={view.intent} fx={fx.foe === "charge" ? "foeCharge" : null} />
            <span className="bt-platform" aria-hidden="true" />
            <span className={"bt-bust is-npc is-" + (view.portraitKey || "npc")} aria-hidden="true">
              <NpcPortraitGlyph portraitKey={view.portraitKey} size={112} />
            </span>
            <span className="bt-shield-ring" aria-hidden="true" />
            <span className="bt-burst" aria-hidden="true" />
          </div>
        </section>

        {/* Player: bust on platform (left) + status & loot card (right) */}
        <section className="bt-me" aria-label="你">
          <div className={"bt-figure is-me" + (fx.me ? " fx-" + fx.me : "")} key={`mf-${fx.me ? fx.key : "s"}`}>
            <span className="bt-platform" aria-hidden="true" />
            <span className="bt-bust is-player" aria-hidden="true">
              <HunterBustGlyph size={104} />
            </span>
            <span className="bt-shield-ring" aria-hidden="true" />
            <span className="bt-burst" aria-hidden="true" />
          </div>

          <div className={"bt-me-card gi-paper" + (fx.me === "hit" ? " is-hit" : "")} key={`mc-${fx.me === "hit" ? fx.key : "s"}`}>
            <div className="bt-nameplate">
              <b className="bt-me-name">你</b>
              <StatusPips status={view.player?.status} />
            </div>
            <div className="bt-loot" ref={lootRef} aria-label="本场战利品">
              <span className="bt-loot-bag" aria-hidden="true">
                <AdvLootBagGlyph size={26} />
              </span>
              <span className="bt-loot-coins">
                <Coins value={lootCoins} size="sm" />
              </span>
              <ul className="bt-loot-cards">
                {lootCards.map((c, i) => (
                  <li key={`${c.id}-${i}`} className="bt-mini" data-rank={rankKey(c.rank)} title={`${c.name || c.id} · ${rankKey(c.rank)}`}>
                    <Art id={c.id} variant={c.variant} />
                    <i className="bt-mini-rank">{rankKey(c.rank)}</i>
                  </li>
                ))}
                {lootCards.length === 0 && lootCoins <= 0 && <li className="bt-loot-empty">偷到的东西会装进这里</li>}
              </ul>
            </div>
            {Number(view.walletLost) > 0 && (
              <p className="bt-wallet-lost">
                被顺走 <Coins value={view.walletLost} size="xs" />
              </p>
            )}
          </div>
        </section>
      </div>

      {/* Text box: tap to finish the line / go on */}
      <div
        className={"bt-textbox gi-paper is-" + boxWho + (playing ? " is-live" : "")}
        onClick={playing ? tapText : undefined}
        role="log"
        aria-live="polite"
      >
        <p className="bt-text">
          {line && <span className="bt-speaker">{line.who === "you" ? "你" : line.who === "npc" ? view.name : "旁白"}</span>}
          <span className="bt-text-body">{boxText}</span>
        </p>
        {error && !playing && <p className="bt-error" role="alert">{error}</p>}
        {playing && (
          <span className="bt-text-ctrl">
            <i className="bt-next" aria-hidden="true" />
            <button
              type="button"
              className="bt-skip"
              onClick={(e) => {
                e.stopPropagation();
                skipAll();
              }}
            >
              跳过
            </button>
          </span>
        )}
      </div>

      {/* Command bar */}
      <footer className="bt-command">
        <div className="bt-hand-wrap">
          <span className="bt-hand-label">
            对决手牌
            {castsLeft > 1 && <em>本回合可打 {castsLeft} 张</em>}
          </span>
          {hand.length === 0 ? (
            <p className="bt-hand-empty">没有对决咒语了，只能逃跑或等他离开。</p>
          ) : (
            <ul className="bt-hand" ref={handRef} aria-label="对决手牌：选中后再点一次施放">
              {hand.map((s) => (
                <SpellCard
                  key={s.id}
                  spell={s}
                  selected={selected?.id === s.id}
                  disabled={!canAct || s.count <= 0 || castsLeft <= 0}
                  onSelect={selectSpell}
                  onCast={(spell) => castSpell(spell)}
                />
              ))}
            </ul>
          )}
        </div>
        <div className="bt-actions">
          <button
            type="button"
            className="gi-btn gi-btn--lg bt-cast-btn"
            disabled={!canAct || !selected || castsLeft <= 0}
            onClick={() => selected && castSpell(selected)}
          >
            <SpellGroupGlyph group={selected?.group || "steal"} size={20} />
            {selected ? `施放「${selected.name}」` : "先选一张咒语"}
          </button>
          <div className="bt-actions-row">
            {Number(view.player?.bowArrows) > 0 && (
              <button
                type="button"
                className="gi-btn gi-btn--sm"
                disabled={!canAct}
                onClick={shootBowArrow}
                title="消耗 1 支挫折之弓箭矢，击碎对手气势直接获胜"
              >
                射出挫折之箭（余 {view.player.bowArrows}）
              </button>
            )}
            <button type="button" className="gi-btn gi-btn--paper bt-flee-btn" disabled={!canAct} onClick={tryFlee}>
              <IntentGlyph kind="leave" size={18} />
              逃跑 <b>{fleePct >= 100 ? "100% 必成" : `${fleePct}%`}</b>
            </button>
            {view.canPass && (
              <button type="button" className="gi-btn gi-btn--ghost bt-pass-btn" disabled={!canAct} onClick={pass}>
                结束本回合
              </button>
            )}
          </div>
          {selected && <small className="bt-group-tag">{GROUP_LABEL[selected.group] || "咒语"}咒语 · 再点一次卡牌也能施放</small>}
        </div>
      </footer>

      {phase === "ended" && outcome && <OutcomeCard outcome={outcome} onClose={onClose} />}
    </div>
  );
}
