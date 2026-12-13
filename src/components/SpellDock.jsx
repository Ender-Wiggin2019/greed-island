import React, { useEffect, useMemo, useRef, useState } from "react";
import { Search } from "lucide-react";
import Dialog from "./Dialog";
import { Coins } from "./Coin";
import { CoinText } from "./CoinText";
import { SubAffixRow } from "./SubAffixUI.tsx";
import { describeSubAffix, isSubAffixId, upgradeSubAffixRank } from "../domain/sub-affixes.ts";
import {
  AdvTicketGlyph,
  GenieLampGlyph,
  RelicGlyph,
  SpellGroupGlyph,
} from "./IslandGlyphs";
import { series, thumbURL } from "../game";
import { RESERVED_CARD_IDS, SPELLS, isBattleSpellDef } from "../spell-engine";
import { UNIVERSAL_AFFIXES, isGameDeckCard, upgradeAffixRank } from "../book-engine";
import { playClick, playGainMaterialize, playLockedTap } from "../utils/sound";
import "../styles/adventure.css";

/* ============================================================================
 * 咒语与旅途 · SpellDock (shop, contract §9 / §9.1)
 *   - usable spells grouped by phase (tool / start), battle spells folded into
 *     one 「对决手牌 ×N」 strip (they only work inside a duel)
 *   - tap a spell → one-line sheet (+ target picker) → 【施放】
 *   - relic bar (≤ 3 slots), genie lamp (015), resume sticker for an active
 *     duel / event. Coins are never animated here: the fromEl goes up.
 * ========================================================================== */

const MAX_RELIC_SLOTS = 3;
const DECK_TYPES = new Set(["slot", "item"]);

const RELIC_UNITS = {
  gold_dust_bag: (v, m) => `${v}/${m} 克`,
  bounty: (v, m) => `${v}/${m} 胜`,
  bisky_notes: (v, m) => `${v}/${m} 次开库`,
  sealed_wine: (v, m) => `${v}/${m} 包`,
  countdown: (v) => `剩 ${v} 包`,
};

const TARGET_HINT = {
  ownedCard: "选一张你已有的卡",
  duplicateCard: "选一张有重复副本的卡",
  regularCard: "选一张常规卡（可以是未收录的）",
};

function spellDef(id) {
  return SPELLS[String(id)] || null;
}

function phaseOf(spell) {
  return spell?.phase || spellDef(spell?.id)?.phase || "tool";
}

/** Glyph group for a spell tile: tool | start (开战) | voyage (奇遇) | peek | steal | guard. */
export function spellGlyphGroup(spell) {
  const def = spellDef(spell?.id);
  const phase = phaseOf(spell);
  if (phase === "start") return def?.starts === "event" ? "voyage" : "start";
  if (phase === "battle") return spell?.group || def?.group || "steal";
  return "tool";
}

function cardNumber(card) {
  const n = Number.parseInt(card?.number ?? card?.id, 10);
  return Number.isFinite(n) ? n : 1e9;
}

function copiesOf(owned, id, variant) {
  if (!owned) return 0;
  const get = (key) => Number((owned instanceof Map ? owned.get(key) : owned[key]) || 0);
  if (variant) return get(`${id}-${variant}`);
  return get(`${id}-normal`) + get(`${id}-alt`);
}

function cardsOf(byId) {
  if (!byId) return [];
  if (byId instanceof Map) return [...byId.values()];
  return Object.values(byId);
}

function packTitle(packId) {
  return series[packId]?.title || "卡包";
}

/* ---------------------------------------------------------------------------
 * Small shared bits
 * ------------------------------------------------------------------------- */

function MiniCardArt({ id, variant = "normal", alt = "" }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [id, variant]);
  return (
    <span className="adv-art">
      {!failed && (
        <img
          src={thumbURL(id, variant)}
          alt={alt}
          loading="lazy"
          draggable="false"
          onError={() => setFailed(true)}
        />
      )}
    </span>
  );
}

function dualUseTagOf(spell) {
  const def = spellDef(spell?.id);
  if (!def?.battleGroup) return null;
  if (def.battleGroup === "escape") return "战内必逃";
  if (def.battleGroup === "steal") return "战内锁敌";
  return "战内可用";
}

function SpellTile({ spell, disabled, onPick, tileRef }) {
  const group = spellGlyphGroup(spell);
  const rank = String(spell.rank || spellDef(spell.id)?.rank || "").toUpperCase();
  const dualTag = dualUseTagOf(spell);
  return (
    <button
      ref={tileRef}
      type="button"
      className={"sd-spell is-" + group + (dualTag ? " is-dual" : "")}
      disabled={disabled}
      onClick={(e) => onPick(spell, e.currentTarget)}
      aria-label={`${spell.name}（${rank} 级）×${spell.count}：${spell.text || ""}`}
    >
      <MiniCardArt id={spell.id} />
      {rank && <span className="sd-spell-rank" data-rank={rank} aria-hidden="true">{rank}</span>}
      <span className="sd-spell-count" aria-hidden="true">×{spell.count}</span>
      {dualTag && <span className="sd-spell-dual">{dualTag}</span>}
      <span className="sd-spell-name">
        <SpellGroupGlyph group={group} size={13} />
        <b>{spell.name}</b>
      </span>
    </button>
  );
}

function RelicSlot({ relic, open, onToggle }) {
  if (!relic) {
    return (
      <li className="sd-relic is-empty" aria-label="空信物槽">
        <span className="sd-relic-icon" aria-hidden="true" />
      </li>
    );
  }
  const value = Math.max(0, Number(relic.progress?.value) || 0);
  const max = Math.max(1, Number(relic.progress?.max) || 1);
  const pct = Math.round((Math.min(value, max) / max) * 100);
  const unit = RELIC_UNITS[relic.id] || ((v, m) => `${v}/${m}`);
  const segmented = max <= 10;
  return (
    <li className={"sd-relic" + (relic.danger ? " is-danger" : "") + (open ? " is-open" : "")}>
      <button
        type="button"
        className="sd-relic-btn"
        aria-expanded={open}
        onClick={onToggle}
        title={relic.text}
      >
        <span className="sd-relic-icon" aria-hidden="true">
          <RelicGlyph id={relic.id} size={22} />
        </span>
        <span className="sd-relic-body">
          <b className="sd-relic-name">{relic.name}</b>
          <span
            className={"sd-relic-bar" + (segmented ? " is-segmented" : "")}
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={max}
            aria-valuenow={value}
            aria-label={`${relic.name} ${unit(value, max)}`}
            style={{ "--seg": max }}
          >
            {segmented ? (
              Array.from({ length: max }, (_, i) => <i key={i} className={i < value ? "is-on" : ""} />)
            ) : (
              <i className="sd-relic-fill" style={{ transform: `scaleX(${pct / 100})` }} />
            )}
          </span>
          <small className="sd-relic-num">{unit(value, max)}</small>
        </span>
      </button>
      {open && relic.text && <p className="sd-relic-text"><CoinText text={relic.text} /></p>}
    </li>
  );
}

/* ---------------------------------------------------------------------------
 * Target picker (owned card / duplicate card / any regular card)
 * ------------------------------------------------------------------------- */

function TargetPicker({ kind, spellId, byId, ownedCardIds, owned, value, onChange }) {
  const [query, setQuery] = useState("");
  const noReserved = spellId === "1010" || spellId === "1030";
  const candidates = useMemo(() => {
    const list = [];
    for (const card of cardsOf(byId)) {
      if (!card || !DECK_TYPES.has(card.type)) continue;
      if (spellId === "1024" && !isGameDeckCard(card)) continue;
      const id = String(card.id);
      if (noReserved && RESERVED_CARD_IDS.has(id)) continue;
      const have = ownedCardIds?.has?.(id) || copiesOf(owned, id) > 0;
      if (kind === "ownedCard" && !have) continue;
      let extra = 0;
      if (kind === "duplicateCard") {
        const normal = copiesOf(owned, id, "normal");
        const alt = copiesOf(owned, id, "alt");
        extra = Math.max(0, normal - 1) + Math.max(0, alt - 1);
        if (extra <= 0) continue;
      }
      list.push({ card, id, have, extra, variant: copiesOf(owned, id, "alt") > 0 && copiesOf(owned, id, "normal") === 0 ? "alt" : "normal" });
    }
    list.sort((a, b) => cardNumber(a.card) - cardNumber(b.card) || String(a.id).localeCompare(String(b.id)));
    return list;
  }, [byId, kind, noReserved, owned, ownedCardIds]);

  const q = query.trim();
  const shown = useMemo(() => {
    if (!q) return candidates.slice(0, 120);
    return candidates
      .filter(({ card, id }) => String(card.name || "").includes(q) || String(card.number || id).startsWith(q))
      .slice(0, 120);
  }, [candidates, q]);

  return (
    <div className="sd-picker">
      <div className="sd-picker-head">
        <span className="sd-picker-hint">{TARGET_HINT[kind] || "选一张卡"}</span>
        {candidates.length > 8 && (
          <label className="sd-search">
            <Search size={15} aria-hidden="true" />
            <input
              type="search"
              value={query}
              placeholder="卡名或编号"
              onChange={(e) => setQuery(e.target.value)}
              aria-label="搜索卡牌"
            />
          </label>
        )}
      </div>
      {candidates.length === 0 ? (
        <p className="sd-picker-empty">
          {kind === "duplicateCard" ? "没有带重复副本的卡。" : "还没有可选的卡。"}
        </p>
      ) : (
        <ul className="sd-picker-grid" role="listbox" aria-label="选择目标卡">
          {shown.map(({ card, id, have, extra, variant }) => (
            <li key={id}>
              <button
                type="button"
                role="option"
                aria-selected={value === id}
                className={"sd-pick" + (value === id ? " is-on" : "") + (!have ? " is-unowned" : "")}
                onClick={() => {
                  playClick();
                  onChange(value === id ? null : id);
                }}
              >
                <MiniCardArt id={id} variant={variant} />
                <span className="sd-pick-no">{card.number || id}</span>
                <span className="sd-pick-name">{card.name}</span>
                {kind === "duplicateCard" && <em className="sd-pick-tag">多余 ×{extra}</em>}
                {kind === "regularCard" && !have && <em className="sd-pick-tag is-new">未收录</em>}
              </button>
            </li>
          ))}
          {shown.length === 0 && <li className="sd-picker-empty">没有找到「{q}」。</li>}
        </ul>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------------------
 * Spell sheet
 * ------------------------------------------------------------------------- */

function SpellSheet({ spell, byId, ownedCardIds, owned, busy, onCast, onInspectCard, onClose, onDone }) {
  const def = spellDef(spell.id);
  const needs = spell.needsTarget ?? def?.needsTarget ?? null;
  const group = spellGlyphGroup(spell);
  const [target, setTarget] = useState(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const castRef = useRef(null);
  const phase = phaseOf(spell);
  const verb = phase === "start" ? (def?.starts === "event" ? "出发" : "开战") : "施放";

  async function cast() {
    if (pending || busy) return;
    if (needs && !target) {
      setError("先选一张目标卡。");
      playLockedTap();
      return;
    }
    playClick();
    setPending(true);
    setError("");
    try {
      const payload = { spellId: spell.id };
      if (needs && target) payload.cardId = target;
      const res = await onCast?.(payload, castRef.current);
      onDone?.(spell, res);
    } catch (err) {
      setError(err?.message || "咒语没有生效，请稍后再试。");
      setPending(false);
    }
  }

  const card = byId?.get?.(String(spell.id));
  return (
    <Dialog
      title={`${spell.name} · ${phase === "start" ? (def?.starts === "event" ? "奇遇" : "开战") : "工具"}`}
      onClose={pending ? null : onClose}
      footer={
        <>
          {error && <span className="sd-sheet-error" role="alert">{error}</span>}
          <button type="button" className="gi-btn gi-btn--ghost" onClick={onClose} disabled={pending}>
            取消
          </button>
          <button
            ref={castRef}
            type="button"
            className="gi-btn sd-cast-btn"
            onClick={cast}
            disabled={pending || busy || (needs && !target)}
          >
            <SpellGroupGlyph group={group} size={18} />
            {pending ? `${verb}中…` : `${verb}「${spell.name}」`}
          </button>
        </>
      }
    >
      <div className={"sd-sheet is-" + group}>
        <button
          type="button"
          className="sd-sheet-card"
          onClick={() => card && onInspectCard?.(card, "normal")}
          disabled={!card || !onInspectCard}
          aria-label={`查看「${spell.name}」卡牌`}
        >
          <MiniCardArt id={spell.id} alt={spell.name} />
          <span className="sd-sheet-count">余 {spell.count}</span>
        </button>
        <div className="sd-sheet-copy">
          <span className="sd-sheet-tag">
            <SpellGroupGlyph group={group} size={14} />
            {phase === "start" ? (def?.starts === "event" ? "奇遇" : "开战") : "日常工具"}
            <i>{spell.id}</i>
          </span>
          <p className="sd-sheet-text"><CoinText text={spell.text || def?.text || ""} /></p>
          {def?.battleText && (
            <p className="sd-sheet-dual">
              <b>对决内用途：</b>
              <CoinText text={def.battleText} />
            </p>
          )}
        </div>
      </div>
      {needs && (
        <TargetPicker
          kind={needs}
          spellId={String(spell.id)}
          byId={byId}
          ownedCardIds={ownedCardIds}
          owned={owned}
          value={target}
          onChange={(id) => {
            setTarget(id);
            setError("");
          }}
        />
      )}
    </Dialog>
  );
}

/* ---------------------------------------------------------------------------
 * Genie sheet (015 · three wishes, pick one)
 * ------------------------------------------------------------------------- */

function GenieSheet({ wishes, book, byId, owned, busy, onWish, onClose, onDone }) {
  const [choice, setChoice] = useState(null);
  const [cardId, setCardId] = useState(null);
  const [affixId, setAffixId] = useState(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const wishRef = useRef(null);
  const bigCoins = copiesOf(owned, "015", "alt") > 0 ? 520 : 260;

  const affixCards = useMemo(() => {
    const out = [];
    const seen = new Set();
    for (const [id, entry] of Object.entries(book?.v5Affixes || {})) {
      const equipped = Array.isArray(entry?.equipped) ? entry.equipped : [];
      const unlocked = Array.isArray(entry?.unlocked) ? entry.unlocked : [];
      const lines = equipped
        .map((aid) => unlocked.find((a) => a?.id === aid))
        .filter((a) => a && isSubAffixId(a.id) && String(a.rank || "A").toUpperCase() !== "SS")
        .map((a) => ({ id: a.id, rank: String(a.rank || "A").toUpperCase(), isV5: true }));
      const card = byId?.get?.(String(id));
      if (lines.length && card && copiesOf(owned, id) > 0) {
        out.push({ id: String(id), card, lines });
        seen.add(String(id));
      }
    }
    for (const [id, entry] of Object.entries(book?.cardAffixes || {})) {
      if (seen.has(String(id))) continue;
      const equipped = Array.isArray(entry?.equipped) ? entry.equipped : [];
      const unlocked = Array.isArray(entry?.unlocked) ? entry.unlocked : [];
      const lines = equipped
        .map((aid) => unlocked.find((a) => a?.id === aid))
        .filter((a) => a && String(a.rank || "D").toUpperCase() !== "SS")
        .map((a) => ({ id: a.id, rank: String(a.rank || "D").toUpperCase(), isV5: false }));
      const card = byId?.get?.(String(id));
      if (lines.length && card && copiesOf(owned, id) > 0) out.push({ id: String(id), card, lines });
    }
    out.sort((a, b) => cardNumber(a.card) - cardNumber(b.card));
    return out;
  }, [book?.cardAffixes, book?.v5Affixes, byId, owned]);

  const picked = affixCards.find((c) => c.id === cardId) || null;
  const ready = choice === "coins" || choice === "pack" || (choice === "affix" && picked && affixId);

  async function wish() {
    if (!ready || pending || busy) return;
    playClick();
    setPending(true);
    setError("");
    try {
      const payload = { choice };
      if (choice === "affix") Object.assign(payload, { cardId, affixId });
      const res = await onWish?.(payload, wishRef.current);
      onDone?.(res, payload);
    } catch (err) {
      setError(err?.message || "魔神打了个哈欠，没有回应。");
      setPending(false);
    }
  }

  const options = [
    { id: "coins", title: "巨款", body: <Coins value={bigCoins} sign="+" size="sm" /> },
    { id: "pack", title: "稀世卡包", body: <span className="sd-wish-line"><AdvTicketGlyph size={14} />稀有包券 · 20% 全幅包券</span> },
    {
      id: "affix",
      title: "词条升阶",
      body: <span className="sd-wish-line">已装备词条 +1 阶</span>,
      disabled: affixCards.length === 0,
      reason: "没有可升阶的已装备词条",
    },
  ];

  return (
    <Dialog
      title="任性魔神 · 许愿"
      onClose={pending ? null : onClose}
      footer={
        <>
          {error && <span className="sd-sheet-error" role="alert">{error}</span>}
          <span className="sd-genie-left">剩 {wishes} 次</span>
          <button
            ref={wishRef}
            type="button"
            className="gi-btn sd-cast-btn"
            onClick={wish}
            disabled={!ready || pending || busy}
          >
            <GenieLampGlyph size={18} />
            {pending ? "许愿中…" : "许愿"}
          </button>
        </>
      }
    >
      <div className="sd-genie" role="radiogroup" aria-label="三选一">
        {options.map((opt) => (
          <button
            key={opt.id}
            type="button"
            role="radio"
            aria-checked={choice === opt.id}
            className={"sd-wish" + (choice === opt.id ? " is-on" : "")}
            disabled={opt.disabled}
            onClick={() => {
              playClick();
              setChoice(opt.id);
              setError("");
            }}
          >
            <b className="sd-wish-title">{opt.title}</b>
            {opt.body}
            {opt.disabled && <small className="sd-wish-reason">{opt.reason}</small>}
          </button>
        ))}
      </div>

      {choice === "affix" && (
        <div className="sd-affix-pick">
          <ul className="sd-picker-grid is-compact" role="listbox" aria-label="选择卡牌">
            {affixCards.map(({ id, card }) => (
              <li key={id}>
                <button
                  type="button"
                  role="option"
                  aria-selected={cardId === id}
                  className={"sd-pick" + (cardId === id ? " is-on" : "")}
                  onClick={() => {
                    playClick();
                    setCardId(id);
                    setAffixId(null);
                  }}
                >
                  <MiniCardArt id={id} />
                  <span className="sd-pick-no">{card.number || id}</span>
                  <span className="sd-pick-name">{card.name}</span>
                </button>
              </li>
            ))}
          </ul>
          {picked && (
            <div className="sd-affix-lines" role="radiogroup" aria-label="选择词条">
              {picked.lines.map((line) => {
                if (line.isV5) {
                  const next = upgradeSubAffixRank(line.rank, 1);
                  const desc = describeSubAffix({ id: line.id, rank: line.rank });
                  return (
                    <SubAffixRow
                      key={line.id}
                      affix={desc || { id: line.id, rank: line.rank }}
                      mode="select"
                      compact
                      selected={affixId === line.id}
                      status="upgraded"
                      previousRank={line.rank}
                      cardName={picked.card?.name}
                      onSelect={() => setAffixId(line.id)}
                      className={`genie-next-${next}`}
                    />
                  );
                }
                const next = upgradeAffixRank(line.rank, 1);
                return (
                  <button
                    key={line.id}
                    type="button"
                    role="radio"
                    aria-checked={affixId === line.id}
                    className={"sd-affix" + (affixId === line.id ? " is-on" : "")}
                    onClick={() => {
                      playClick();
                      setAffixId(line.id);
                    }}
                  >
                    <b>{UNIVERSAL_AFFIXES[line.id]?.name || line.id}</b>
                    <span className="sd-affix-rank" data-rank={line.rank}>{line.rank}</span>
                    <i aria-hidden="true">→</i>
                    <span className="sd-affix-rank" data-rank={next}>{next}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </Dialog>
  );
}

function wishText(res, payload, byId) {
  const w = res?.wish || null;
  if (res?.text) return res.text;
  if (!w) return "";
  if (w.choice === "coins") return `魔神打了个响指，${w.coins || 0} 金币从天而降。`;
  if (w.choice === "pack") return `魔神变出一张${packTitle(w.packId)}券。`;
  if (w.choice === "affix" && w.affix) {
    const name = byId?.get?.(String(w.affix.cardId))?.name || w.affix.cardId;
    return `「${name}」的「${UNIVERSAL_AFFIXES[w.affix.id]?.name || w.affix.id}」升到了 ${w.affix.rank} 阶。`;
  }
  return payload?.choice ? "愿望实现了。" : "";
}

/* ---------------------------------------------------------------------------
 * Dock
 * ------------------------------------------------------------------------- */

export default function SpellDock({
  adventure,
  byId,
  ownedCardIds,
  owned,
  book,
  busy = false,
  onCast,
  onWish,
  onResume,
  onInspectCard,
}) {
  const spells = Array.isArray(adventure?.spells) ? adventure.spells.filter((s) => s && Number(s.count) > 0) : [];
  const relics = Array.isArray(adventure?.relics) ? adventure.relics.filter(Boolean).slice(0, MAX_RELIC_SLOTS) : [];
  const wishes = Math.max(0, Number(adventure?.genie?.wishes) || 0);
  const genieInWorkbench = Array.isArray(book?.deck) && book.deck.includes("015");
  const battle = adventure?.battle || null;
  const event = adventure?.event || null;
  const activeTrip = Boolean(battle || event);

  const tools = spells.filter((s) => phaseOf(s) === "tool");
  const starts = spells.filter((s) => phaseOf(s) === "start");
  const battleHand = spells.filter((s) => isBattleSpellDef(spellDef(s.id) || s));
  const battleCount = battleHand.reduce((sum, s) => sum + (Number(s.count) || 0), 0);

  const [sheet, setSheet] = useState(null); // { kind: "spell", spell } | { kind: "genie" }
  const [openRelic, setOpenRelic] = useState(null);
  const [toast, setToast] = useState(null);
  const toastTimer = useRef(null);

  useEffect(() => () => clearTimeout(toastTimer.current), []);

  function showToast(text, tone = "ok") {
    if (!text) return;
    clearTimeout(toastTimer.current);
    setToast({ text, tone, id: Date.now() });
    toastTimer.current = setTimeout(() => setToast(null), 5200);
  }

  function pickSpell(spell) {
    if (busy) return;
    playClick();
    setSheet({ kind: "spell", spell });
  }

  const startLocked = activeTrip;
  const spellTotal = spells.reduce((sum, s) => sum + (Number(s.count) || 0), 0);
  const showLamp = wishes > 0 && !genieInWorkbench;

  // Nothing to show yet (new players): no empty boxes, no explanations.
  if (spells.length === 0 && relics.length === 0 && !showLamp && !activeTrip && !sheet && !toast) return null;

  return (
    <section className="spell-dock gi-panel" aria-label="咒语卡">
      <header className="sd-head">
        <div className="sd-heading">
          <h2 className="gi-title">
            咒语卡
            {spellTotal > 0 && <span className="sd-total">{spellTotal}</span>}
          </h2>
        </div>
        {showLamp && (
          <button
            type="button"
            className="sd-lamp"
            disabled={busy}
            onClick={() => {
              playClick();
              setSheet({ kind: "genie" });
            }}
            aria-label={`任性魔神：还能许愿 ${wishes} 次`}
          >
            <span className="sd-lamp-icon" aria-hidden="true"><GenieLampGlyph size={26} /></span>
            <span className="sd-lamp-copy">
              <b>神灯许愿</b>
              <small>剩 {wishes} 次</small>
            </span>
          </button>
        )}
      </header>

      {/* An active duel / event is resumed from the journey strip at the top
          of the shop (EventProgressBar), not duplicated here. */}
      <div className="sd-body">
        <div className="sd-spells">
          {spells.length === 0 ? (
            <div className="sd-empty">
              <SpellGroupGlyph group="tool" size={22} />
              <p>
                <b>咒语卡用完了</b>
                <small>拆「咒语包」补充。</small>
              </p>
            </div>
          ) : (
            <>
              {tools.length > 0 && (
                <div className="sd-group">
                  <span className="sd-group-label">随时可用</span>
                  <div className="sd-row">
                    {tools.map((s) => (
                      <SpellTile key={s.id} spell={s} disabled={busy} onPick={pickSpell} />
                    ))}
                  </div>
                </div>
              )}
              {starts.length > 0 && (
                <div className="sd-group">
                  <span className="sd-group-label">
                    发起对决 · 奇遇
                    {startLocked && <em>先结束眼前的旅途</em>}
                  </span>
                  <div className="sd-row">
                    {starts.map((s) => (
                      <SpellTile key={s.id} spell={s} disabled={busy || startLocked} onPick={pickSpell} />
                    ))}
                  </div>
                </div>
              )}
              {battleHand.length > 0 && (
                <div className="sd-group">
                  <span className="sd-group-label">对决中使用</span>
                  <div className="sd-hand" aria-label={`对决手牌 ${battleCount} 张，对决时才能打出`}>
                    <span className="sd-hand-fan" aria-hidden="true">
                      {battleHand.slice(0, 5).map((s, i) => (
                        <span key={s.id} className={"sd-hand-card is-" + spellGlyphGroup(s)} style={{ "--i": i }}>
                          <MiniCardArt id={s.id} />
                        </span>
                      ))}
                    </span>
                    <span className="sd-hand-copy">
                      <b>对决可用 {battleCount} 张</b>
                      <small>含偷窃 / 看牌 / 反射及同行等脱身咒语，对决内点选后确认施放</small>
                    </span>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {relics.length > 0 && (
          <div className="sd-relics">
            <span className="sd-group-label">
              旅途信物 <i>点开看效果</i>
            </span>
            <ul className="sd-relic-list">
              {relics.map((relic) => (
                <RelicSlot
                  key={relic.id}
                  relic={relic}
                  open={openRelic === relic.id}
                  onToggle={() => {
                    playClick();
                    setOpenRelic((cur) => (cur === relic.id ? null : relic.id));
                  }}
                />
              ))}
            </ul>
          </div>
        )}
      </div>

      {toast && (
        <p key={toast.id} className={"sd-toast gi-paper is-" + toast.tone} role="status">
          <CoinText text={toast.text} />
        </p>
      )}

      {sheet?.kind === "spell" && (
        <SpellSheet
          spell={sheet.spell}
          byId={byId}
          ownedCardIds={ownedCardIds}
          owned={owned}
          busy={busy}
          onCast={onCast}
          onInspectCard={onInspectCard}
          onClose={() => setSheet(null)}
          onDone={(spell, res) => {
            setSheet(null);
            if (phaseOf(spell) !== "start") {
              const text = res?.cast?.text || res?.text || "";
              if (text) {
                playGainMaterialize();
                showToast(text);
              }
            }
          }}
        />
      )}

      {sheet?.kind === "genie" && (
        <GenieSheet
          wishes={wishes}
          book={book}
          byId={byId}
          owned={owned}
          busy={busy}
          onWish={onWish}
          onClose={() => setSheet(null)}
          onDone={(res, payload) => {
            setSheet(null);
            playGainMaterialize();
            showToast(wishText(res, payload, byId));
          }}
        />
      )}
    </section>
  );
}
