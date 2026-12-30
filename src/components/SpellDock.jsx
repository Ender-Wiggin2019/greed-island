import React, { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Search } from "lucide-react";
import Dialog from "./Dialog";
import CardSearchField from "./CardSearchField";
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
import { RESERVED_CARD_IDS, SPELLS, buildTravelRoster, isBattleSpellDef } from "../spell-engine";
import { UNIVERSAL_AFFIXES, isGameDeckCard, upgradeAffixRank } from "../book-engine";
import { useI18n } from "../i18n/react.jsx";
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

const BATTLE_GROUP_LABEL = {
  steal: "偷窃",
  peek: "看牌",
  shield: "防壁",
  guard: "防御",
  reflect: "反射",
  escape: "脱身",
  disrupt: "干扰",
  start: "双用 · 脱身",
};

const RELIC_UNITS = {
  gold_dust_bag: (v, m, t) => t("{v}/{m} 克", { v, m }),
  bounty: (v, m, t) => t("{v}/{m} 胜", { v, m }),
  bisky_notes: (v, m, t) => t("{v}/{m} 次照料", { v, m }),
  sealed_wine: (v, m, t) => t("{v}/{m} 包", { v, m }),
  countdown: (v, _m, t) => t("剩 {v} 包", { v }),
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
  if (def.battleGroup === "escape") return "对决必逃";
  if (def.battleGroup === "steal") return "对决牵制";
  return "对决可用";
}

function SpellTile({ spell, disabled, onPick, tileRef }) {
  const { t, tx, cardNameById } = useI18n();
  const group = spellGlyphGroup(spell);
  const rank = String(spell.rank || spellDef(spell.id)?.rank || "").toUpperCase();
  const dualTag = dualUseTagOf(spell);
  const spName = cardNameById(spell.id, spell.name);
  const spText = tx(spell.text || "");
  return (
    <button
      ref={tileRef}
      type="button"
      className={"sd-spell is-" + group + (dualTag ? " is-dual" : "")}
      disabled={disabled}
      onClick={(e) => onPick(spell, e.currentTarget)}
      aria-label={t("{name}（{rank} 级）×{count}：{text}", { name: spName, rank, count: spell.count, text: spText })}
    >
      <MiniCardArt id={spell.id} />
      {rank && <span className="sd-spell-rank" data-rank={rank} aria-hidden="true">{rank}</span>}
      <span className="sd-spell-count" aria-hidden="true">×{spell.count}</span>
      {dualTag && <span className="sd-spell-dual">{t(dualTag)}</span>}
      <span className="sd-spell-name">
        <SpellGroupGlyph group={group} size={13} />
        <b>{spName}</b>
      </span>
    </button>
  );
}

export function RelicSlot({ relic, open, onToggle }) {
  const { t, tx } = useI18n();
  if (!relic) {
    return (
      <li className="sd-relic is-empty" aria-label={t("空信物槽")}>
        <span className="sd-relic-icon" aria-hidden="true" />
      </li>
    );
  }
  const value = Math.max(0, Number(relic.progress?.value) || 0);
  const max = Math.max(1, Number(relic.progress?.max) || 1);
  const pct = Math.round((Math.min(value, max) / max) * 100);
  const unit = RELIC_UNITS[relic.id] || ((v, m) => `${v}/${m}`);
  const unitText = unit(value, max, t);
  const segmented = max <= 10;
  const rName = tx(relic.name);
  const rText = relic.text ? tx(relic.text) : "";
  return (
    <li className={"sd-relic" + (relic.danger ? " is-danger" : "") + (open ? " is-open" : "")}>
      <button
        type="button"
        className="sd-relic-btn"
        aria-expanded={open}
        onClick={onToggle}
        title={rText}
      >
        <span className="sd-relic-icon" aria-hidden="true">
          <RelicGlyph id={relic.id} size={22} />
        </span>
        <span className="sd-relic-body">
          <b className="sd-relic-name">{rName}</b>
          <span
            className={"sd-relic-bar" + (segmented ? " is-segmented" : "")}
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={max}
            aria-valuenow={value}
            aria-label={`${rName} ${unitText}`}
            style={{ "--seg": max }}
          >
            {segmented ? (
              Array.from({ length: max }, (_, i) => <i key={i} className={i < value ? "is-on" : ""} />)
            ) : (
              <i className="sd-relic-fill" style={{ transform: `scaleX(${pct / 100})` }} />
            )}
          </span>
          <small className="sd-relic-num">{unitText}</small>
        </span>
      </button>
      {open && rText && <p className="sd-relic-text"><CoinText text={rText} /></p>}
    </li>
  );
}

/* ---------------------------------------------------------------------------
 * Target picker (owned card / duplicate card / any regular card)
 * ------------------------------------------------------------------------- */

function TargetPicker({ kind, spellId, byId, ownedCardIds, owned, value, onChange }) {
  const { t, cardNameById } = useI18n();
  const [query, setQuery] = useState("");
  const noReserved = spellId === "1010" || spellId === "1030";
  const candidates = useMemo(() => {
    const list = [];
    for (const card of cardsOf(byId)) {
      if (!card || !DECK_TYPES.has(card.type)) continue;
      if (spellId === "1024" && !isGameDeckCard(card)) continue;
      if (spellId === "1010" && card.rank === "SS") continue;
      const id = String(card.id);
      if (noReserved && RESERVED_CARD_IDS.has(id)) continue;
      const have = copiesOf(owned, id) > 0 || (kind === "regularCard" && ownedCardIds?.has?.(id));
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
  }, [byId, kind, noReserved, owned, ownedCardIds, spellId]);

  const q = query.trim();
  const qLower = q.toLowerCase();
  const shown = useMemo(() => {
    if (!q) return candidates.slice(0, 120);
    return candidates
      .filter(({ card, id }) => {
        const hay = `${card.searchNames || ""} ${cardNameById(id, card.name || "")}`.toLowerCase();
        return hay.includes(qLower) || String(card.number || id).startsWith(q);
      })
      .slice(0, 120);
  }, [candidates, cardNameById, q, qLower]);

  return (
    <div className="sd-picker">
      <div className="sd-picker-head">
        <span className="sd-picker-hint">{t(TARGET_HINT[kind] || "选一张卡")}</span>
        {candidates.length > 8 && (
          <label className="sd-search">
            <Search size={15} aria-hidden="true" />
            <CardSearchField
              entries={candidates.map(({ card, have }) => ({ card, discovered: have }))}
              value={query}
              placeholder={t("卡名或编号")}
              onChange={(e) => setQuery(e.target.value)}
              aria-label={t("搜索卡牌")}
            />
          </label>
        )}
      </div>
      {candidates.length === 0 ? (
        <p className="sd-picker-empty">
          {kind === "duplicateCard" ? t("没有带重复副本的卡。") : t("还没有可选的卡。")}
        </p>
      ) : (
        <ul className="sd-picker-grid" role="listbox" aria-label={t("选择目标卡")}>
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
                <span className="sd-pick-name">{cardNameById(id, card.name)}</span>
                {kind === "duplicateCard" && <em className="sd-pick-tag">{t("多余 ×{count}", { count: extra })}</em>}
                {kind === "regularCard" && !have && <em className="sd-pick-tag is-new">{t("未收录")}</em>}
              </button>
            </li>
          ))}
          {shown.length === 0 && <li className="sd-picker-empty">{t("没有找到「{q}」。", { q })}</li>}
        </ul>
      )}
    </div>
  );
}

const TRAVEL_GROUP_LABEL = {
  special: "同行名单 · 玩家",
  npc: "曾相遇的猎人",
  event: "岛上人物与奇遇",
};

function TravelRosterPicker({ spellId, roster, value, onChange }) {
  const { t, tx } = useI18n();
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const filtered = useMemo(() => {
    if (!q) return roster;
    return roster.filter(
      (item) =>
        String(item.name || "").toLowerCase().includes(q) ||
        String(item.subtitle || "").toLowerCase().includes(q) ||
        String(item.badge || "").toLowerCase().includes(q),
    );
  }, [roster, q]);

  const groups = useMemo(() => {
    const order = ["special", "npc", "event"];
    return order
      .map((key) => ({ key, label: TRAVEL_GROUP_LABEL[key], items: filtered.filter((i) => i.group === key) }))
      .filter((g) => g.items.length > 0);
  }, [filtered]);

  return (
    <div className="sd-picker sd-travel-picker" data-testid="travel-roster">
      <div className="sd-picker-head">
        <span className="sd-picker-hint">
          {spellId === "1005" ? t("磁力名单 · 选定要飞往的猎人") : t("同行名单 · 选定要飞往的玩家或地点")}
        </span>
        {(typeof __GI_TOY_BUILD__ === "undefined" || !__GI_TOY_BUILD__) && roster.length > 6 && (
          <label className="sd-search">
            <Search size={15} aria-hidden="true" />
            <input
              type="search"
              value={query}
              placeholder={t("玩家或地点")}
              onChange={(e) => setQuery(e.target.value)}
              aria-label={t("搜索名单")}
            />
          </label>
        )}
      </div>
      <div className="sd-travel-scroll" role="listbox" aria-label={t("选择传送目标")}>
        {groups.length === 0 ? (
          <p className="sd-picker-empty">{t("名单里没有找到「{q}」。", { q: query.trim() })}</p>
        ) : (
          groups.map((grp) => (
            <div key={grp.key} className="sd-travel-group" data-group={grp.key}>
              <div className="sd-travel-group-label">{t(grp.label)}</div>
              <ul className="sd-travel-list">
                {grp.items.map((item) => {
                  const selected = value === item.id;
                  const isSpecial = item.group === "special";
                  const isChrollo = item.id === "player:chrollo" || item.id === "player:chrollo_alias";
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        role="option"
                        aria-selected={selected}
                        data-travel-id={item.id}
                        className={
                          "sd-travel-item" +
                          (selected ? " is-on" : "") +
                          (isSpecial ? " is-special" : "") +
                          (isChrollo ? " is-phantom" : "")
                        }
                        onClick={() => {
                          playClick();
                          onChange(item.id);
                        }}
                      >
                        <span className="sd-travel-copy">
                          <strong className="sd-travel-name">{tx(item.name)}</strong>
                          {item.subtitle && <small className="sd-travel-sub">{tx(item.subtitle)}</small>}
                        </span>
                        {item.badge && (
                          <em className={"sd-travel-badge is-" + item.kind}>{tx(item.badge)}</em>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------------------
 * Spell sheet
 * ------------------------------------------------------------------------- */

export function SpellSheet({ spell, travelRoster, byId, ownedCardIds, owned, busy, onCast, onInspectCard, onClose, onDone }) {
  const { t, tx, cardNameById } = useI18n();
  const def = spellDef(spell.id);
  const needs = spell.needsTarget ?? def?.needsTarget ?? null;
  const roster = Array.isArray(travelRoster) && travelRoster.length > 0 ? travelRoster : null;
  const isTravel = (String(spell.id) === "1039" || String(spell.id) === "1005") && Boolean(roster);
  const defaultTravel = useMemo(() => {
    if (!roster) return null;
    const rand = roster.find((item) => item.id === "random:event" || item.id === "random:battle");
    return (rand || roster[0])?.id ?? null;
  }, [roster]);
  const group = spellGlyphGroup(spell);
  const [target, setTarget] = useState(null);
  const [travelTarget, setTravelTarget] = useState(defaultTravel);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    setTravelTarget(defaultTravel);
    setTarget(null);
    setError("");
  }, [spell.id, defaultTravel]);
  const castRef = useRef(null);
  const phase = phaseOf(spell);
  const verbKey = phase === "start" ? (def?.starts === "event" ? "出发" : "开战") : "施放";
  const spName = cardNameById(spell.id, spell.name);
  const phaseTag = phase === "start" ? (def?.starts === "event" ? t("奇遇") : t("开战")) : t("工具");
  const pickedTravel = roster?.find((item) => item.id === travelTarget) || null;
  const actionPending = verbKey === "出发" ? t("出发中…") : verbKey === "开战" ? t("开战中…") : t("施放中…");
  const actionLabel = isTravel && pickedTravel
    ? `${spName} ON · ${pickedTravel.kind.startsWith("random") ? tx(pickedTravel.name) : t("飞往「{name}」", { name: tx(pickedTravel.name) })}`
    : verbKey === "出发"
      ? t("出发「{name}」", { name: spName })
      : verbKey === "开战"
        ? t("开战「{name}」", { name: spName })
        : t("施放「{name}」", { name: spName });

  async function cast() {
    if (pending || busy) return;
    if (needs && !target) {
      setError(t("先选一张目标卡。"));
      playLockedTap();
      return;
    }
    if (isTravel && !travelTarget) {
      setError(t("先在名单里选定目的地。"));
      playLockedTap();
      return;
    }
    playClick();
    setPending(true);
    setError("");
    try {
      const payload = { spellId: spell.id };
      if (needs && target) payload.cardId = target;
      if (isTravel && travelTarget) payload.travelTarget = travelTarget;
      const res = await onCast?.(payload, castRef.current);
      onDone?.(spell, res);
    } catch (err) {
      setError(err?.message ? tx(err.message) : t("咒语没有生效，请稍后再试。"));
      setPending(false);
    }
  }

  const card = byId?.get?.(String(spell.id));
  return (
    <Dialog
      title={t("{name} · {tag}", { name: spName, tag: phaseTag })}
      onClose={pending ? null : onClose}
      footer={
        <>
          {error && <span className="sd-sheet-error" role="alert">{tx(error)}</span>}
          <button type="button" className="gi-btn gi-btn--ghost" onClick={onClose} disabled={pending}>
            {t("取消")}
          </button>
          <button
            ref={castRef}
            type="button"
            className="gi-btn sd-cast-btn"
            onClick={cast}
            disabled={pending || busy || (needs && !target) || (isTravel && !travelTarget)}
          >
            <SpellGroupGlyph group={group} size={18} />
            {pending ? actionPending : actionLabel}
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
          aria-label={t("查看「{name}」卡牌", { name: spName })}
        >
          <MiniCardArt id={spell.id} alt={spName} />
          <span className="sd-sheet-count">{t("余 {count}", { count: spell.count })}</span>
        </button>
        <div className="sd-sheet-copy">
          <span className="sd-sheet-tag">
            <SpellGroupGlyph group={group} size={14} />
            {phase === "start" ? (def?.starts === "event" ? t("奇遇") : t("开战")) : t("日常工具")}
            <i>{spell.id}</i>
          </span>
          <p className="sd-sheet-text"><CoinText text={tx(spell.text || def?.text || "")} /></p>
          {def?.battleText && (
            <p className="sd-sheet-dual">
              <b>{t("对决内用途：")}</b>
              <CoinText text={tx(def.battleText)} />
            </p>
          )}
        </div>
      </div>
      {isTravel && (
        <TravelRosterPicker
          spellId={String(spell.id)}
          roster={roster}
          value={travelTarget}
          onChange={(id) => {
            setTravelTarget(id);
            setError("");
          }}
        />
      )}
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
  const { t, tx, cardNameById } = useI18n();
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
      setError(err?.message ? tx(err.message) : t("魔神打了个哈欠，没有回应。"));
      setPending(false);
    }
  }

  const options = [
    { id: "coins", title: t("巨款"), body: <Coins value={bigCoins} sign="+" size="sm" /> },
    { id: "pack", title: t("稀世卡包"), body: <span className="sd-wish-line"><AdvTicketGlyph size={14} />{t("稀有包券 · 20% 全幅包券")}</span> },
    {
      id: "affix",
      title: t("词条升阶"),
      body: <span className="sd-wish-line">{t("已装备词条 +1 阶")}</span>,
      disabled: affixCards.length === 0,
      reason: t("没有可升阶的已装备词条"),
    },
  ];

  return (
    <Dialog
      title={t("任性魔神 · 许愿")}
      onClose={pending ? null : onClose}
      footer={
        <>
          {error && <span className="sd-sheet-error" role="alert">{tx(error)}</span>}
          <span className="sd-genie-left">{t("剩 {count} 次", { count: wishes })}</span>
          <button
            ref={wishRef}
            type="button"
            className="gi-btn sd-cast-btn"
            onClick={wish}
            disabled={!ready || pending || busy}
          >
            <GenieLampGlyph size={18} />
            {pending ? t("许愿中…") : t("许愿")}
          </button>
        </>
      }
    >
      <div className="sd-genie" role="radiogroup" aria-label={t("三选一")}>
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
          <ul className="sd-picker-grid is-compact" role="listbox" aria-label={t("选择卡牌")}>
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
                  <span className="sd-pick-name">{cardNameById(id, card.name)}</span>
                </button>
              </li>
            ))}
          </ul>
          {picked && (
            <div className="sd-affix-lines" role="radiogroup" aria-label={t("选择词条")}>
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
                      cardId={picked.id}
                      cardName={cardNameById(picked.id, picked.card?.name)}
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
                    <b>{tx(UNIVERSAL_AFFIXES[line.id]?.name || line.id)}</b>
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

function wishText(res, payload, byId, { t, tx, cardNameById }) {
  const w = res?.wish || null;
  if (res?.text) return tx(res.text);
  if (!w) return "";
  if (w.choice === "coins") return t("魔神打了个响指，{coins} 金币从天而降。", { coins: w.coins || 0 });
  if (w.choice === "pack") return t("魔神变出一张{pack}券。", { pack: tx(packTitle(w.packId)) });
  if (w.choice === "affix" && w.affix) {
    const fallback = byId?.get?.(String(w.affix.cardId))?.name || w.affix.cardId;
    const card = cardNameById(w.affix.cardId, fallback);
    const affix = tx(UNIVERSAL_AFFIXES[w.affix.id]?.name || w.affix.id);
    return t("「{card}」的「{affix}」升到了 {rank} 阶。", { card, affix, rank: w.affix.rank });
  }
  return payload?.choice ? t("愿望实现了。") : "";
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
  const { t, tx, cardNameById } = useI18n();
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
  const [battleHandOpen, setBattleHandOpen] = useState(false);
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
  const isV6Book = Number(book?.schemaVersion) >= 6;
  const showLamp = !isV6Book && wishes > 0 && !genieInWorkbench;

  // Nothing to show yet (new players): no empty boxes, no explanations.
  if (spells.length === 0 && relics.length === 0 && !showLamp && !activeTrip && !sheet && !toast) return null;

  return (
    <section tabIndex={-1} className="spell-dock gi-panel" aria-label={t("咒语卡")}>
      <header className="sd-head">
        <div className="sd-heading">
          <h2 className="gi-title">
            {t("咒语卡")}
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
            aria-label={t("任性魔神：还能许愿 {count} 次", { count: wishes })}
          >
            <span className="sd-lamp-icon" aria-hidden="true"><GenieLampGlyph size={26} /></span>
            <span className="sd-lamp-copy">
              <b>{t("神灯许愿")}</b>
              <small>{t("剩 {count} 次", { count: wishes })}</small>
            </span>
          </button>
        )}
      </header>

      {battle && onResume && (
        <div className="sd-resume gi-paper">
          <span className="sd-resume-icon" aria-hidden="true"><SpellGroupGlyph group="start" size={24} /></span>
          <span className="sd-resume-copy">
            <b>{t("对决尚未结束")}</b>
            <small>{tx(battle.name || battle.npcName || "")}</small>
          </span>
          <button
            type="button"
            className="gi-btn gi-btn--sm"
            data-testid="spell-resume-duel"
            disabled={busy}
            onClick={() => { playClick(); onResume(); }}
          >
            {t("继续对决")}
          </button>
        </div>
      )}
      <div className="sd-body">
        <div className="sd-spells">
          {spells.length === 0 ? (
            <div className="sd-empty">
              <SpellGroupGlyph group="tool" size={22} />
              <p>
                <b>{t("咒语卡用完了")}</b>
                <small>{t("拆「咒语包」补充。")}</small>
              </p>
            </div>
          ) : (
            <>
              {tools.length > 0 && (
                <div className="sd-group">
                  <span className="sd-group-label">{t("随时可用")}</span>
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
                    {t("发起对决 · 奇遇")}
                    {startLocked && <em>{t(battle ? "对决进行中" : "先结束眼前的旅途")}</em>}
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
                  <span className="sd-group-label">{t("对决中使用")}</span>
                  <button
                    type="button"
                    className={"sd-hand" + (battleHandOpen ? " is-open" : "")}
                    aria-expanded={battleHandOpen}
                    aria-label={t("对决手牌 {count} 张，对决时才能打出", { count: battleCount })}
                    onClick={() => {
                      playClick();
                      setBattleHandOpen((v) => !v);
                    }}
                  >
                    <span className="sd-hand-fan" aria-hidden="true">
                      {battleHand.slice(0, 5).map((s, i) => (
                        <span key={s.id} className={"sd-hand-card is-" + spellGlyphGroup(s)} style={{ "--i": i }}>
                          <MiniCardArt id={s.id} />
                        </span>
                      ))}
                    </span>
                    <span className="sd-hand-copy">
                      <b>{t("对决可用 {count} 张", { count: battleCount })}</b>
                      <small>{t("含偷窃 / 看牌 / 反射及同行等脱身咒语，对决内点选后确认施放")}</small>
                    </span>
                    <span className="sd-hand-toggle" aria-hidden="true">
                      <span>{battleHandOpen ? t("收起") : t("查看全部")}</span>
                      <ChevronDown size={15} />
                    </span>
                  </button>
                  {battleHandOpen && (
                    <div className="sd-hand-drawer">
                      <ul className="sd-hand-list" role="list">
                        {battleHand.map((s) => {
                          const def = spellDef(s.id) || s;
                          const groupKey = String(def.group || "steal");
                          const groupLabel = BATTLE_GROUP_LABEL[groupKey] || "对决";
                          const cardObj = byId?.get?.(String(s.id)) || null;
                          const label = cardNameById(s.id, def.name || s.name);
                          return (
                            <li key={s.id} className="sd-hand-item">
                              <button
                                type="button"
                                className="sd-hand-item-btn"
                                onClick={() => {
                                  if (!cardObj || !onInspectCard) return;
                                  playClick();
                                  onInspectCard(cardObj, "normal");
                                }}
                              >
                                <span className={"sd-hand-item-art is-" + spellGlyphGroup(s)}>
                                  <MiniCardArt id={s.id} />
                                </span>
                                <span className="sd-hand-item-info">
                                  <span className="sd-hand-item-head">
                                    <strong>{label}</strong>
                                    <em className="sd-hand-item-tag">{t(groupLabel)}</em>
                                    <b className="sd-hand-item-cnt">×{s.count}</b>
                                  </span>
                                  <small><CoinText text={tx(def.battleText || def.text || s.text || "")} /></small>
                                </span>
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                      <p className="sd-hand-hint">
                        {t("发动方式：使用「磁力 / 冲突 / 追踪」或在岛屿旅途遭遇猎人后，即可在对决回合内点选施放。")}
                      </p>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        {relics.length > 0 && (
          <div className="sd-relics">
            <span className="sd-group-label">
              {t("旅途信物")} <i>{t("点开看效果")}</i>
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
          <CoinText text={tx(toast.text)} />
        </p>
      )}

      {sheet?.kind === "spell" && (
        <SpellSheet
          spell={sheet.spell}
          travelRoster={
            adventure?.travelRoster?.[String(sheet.spell.id)] ||
            (["1039", "1005"].includes(String(sheet.spell.id)) ? buildTravelRoster(book, sheet.spell.id) : null)
          }
          byId={byId}
          ownedCardIds={ownedCardIds}
          owned={owned}
          busy={busy}
          onCast={onCast}
          onInspectCard={onInspectCard}
          onClose={() => setSheet(null)}
          onDone={(spell, res) => {
            setSheet(null);
            const cast = res?.cast || {};
            if (phaseOf(spell) !== "start" || cast.arena || (!cast.battle && !cast.event)) {
              const text = cast.text || res?.text || "";
              if (text) {
                playGainMaterialize();
                showToast(tx(text));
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
            showToast(wishText(res, payload, byId, { t, tx, cardNameById }));
          }}
        />
      )}
    </section>
  );
}
