import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AffixGlyph } from "./IslandGlyphs";
import { CoinText } from "./CoinText";
import {
  AFFIX_RARITIES,
  UNIVERSAL_AFFIXES,
  resonancesForAffix,
  universalAffixLadder,
  universalAffixOdds,
} from "../book-engine";
import { playAffixPeek } from "../utils/sound";
import "../styles/affix-detail.css";

/* ============================================================================
 * AFFIX CODEX — the game-styled detail card every affix opens on click.
 * Exact numbers live here (colour-keyed like a scoring sheet); the line on the
 * card stays fuzzy. Also: rank ladder, roll odds, resonance recipes, lore.
 * ============================================================================ */

export const AFFIX_LORE = {
  gild: "金粉压进卡面里，连指纹都值钱。",
  laser: "换个角度看，它就多亮一点。",
  prism: "一束光进去，七种颜色出来——倍率也是。",
  glass: "越透亮，越容易碎。",
  echo: "同一句话，说两遍才算数。",
  growth: "每拆一包，它就长高一点。耐心是最便宜的肥料。",
  interest: "钱包越鼓，它越精神。",
  invite: "某天信箱里会多出一张卡包券。署名：不明。",
  omen: "流星划过的那一包，存折会记住。",
  iris: "看见异画的眼睛，会比别人多眨一下。",
  bargain: "老板，再便宜一点？",
  negative: "冲洗前的底片——在 Book! 里没有重量。",
  exclusive: "这张卡与生俱来的能力，只属于它自己。",
};

const KEYWORDS = [
  { id: "base", test: /基数/, term: "基数", text: "每包先累加基数，最后再乘倍率。32 基数 × 1 倍率 = 回本 100%。" },
  { id: "mult", test: /倍率\s?[+\-]/, term: "+倍率", text: "直接加在倍率上，越早越好。" },
  { id: "xmult", test: /倍率\s?×/, term: "×倍率", text: "放大此刻已有的倍率——放在越右边越值钱。" },
  { id: "luck", test: /奇运|底运/, term: "奇运", text: "存进幸运存折，提高高稀有度出现的概率。" },
  { id: "page", test: /页/, term: "页", text: "Book! 的容量。负片与不占页的卡不消耗页数。" },
  { id: "voucher", test: /卡包券|赠券/, term: "卡包券", text: "免费再开一包同款卡包。" },
  { id: "alt", test: /异画/, term: "异画", text: "全幅异画版本：可同时装备 2 条通用词条。" },
  { id: "trigger", test: /再触发|再结算/, term: "再结算", text: "这张卡按顺序再结算一次（每张最多 3 次）。" },
  { id: "rank", test: /阶/, term: "升阶", text: "D → B → A → S → SS，词条按更高一阶的数值生效。" },
  { id: "shatter", test: /碎/, term: "碎裂", text: "只有这条词条消失，卡牌本身保留。" },
];

/* ---------- Rich effect text (Balatro-style keyword chips) ---------- */

const TOKEN_RE = new RegExp(
  [
    "(?<xmult>倍率\\s?×\\s?[\\d.]+|×\\s?[\\d.]+(?=\\s|；|，|$))",
    "(?<mult>倍率\\s?[+\\-]\\s?[\\d.]+)",
    "(?<xbase>基数\\s?×\\s?[\\d.]+)",
    "(?<base>基数\\s?[+\\-]\\s?[\\d.]+|[+\\-]\\s?[\\d.]+\\s?基数)",
    "(?<luck>(?:每包)?(?:奇运|底运)\\s?[+\\-]?\\s?[\\d.]*%?)",
    "(?<coin>[+＋]?\\d[\\d,]*\\s?金币)",
    "(?<discount>卡包\\s?-\\s?[\\d.]+%)",
    "(?<voucher>\\d+%\\s?赠券|[\\d.]+%\\s?概率获赠[^；，]*|卡包券)",
    "(?<alt>异画(?:概率)?\\s?×\\s?[\\d.]+)",
    "(?<page>页数\\s?\\+\\s?\\d+|不占用?页数?|占\\s?\\d+\\s?页)",
    "(?<trigger>再触发\\s?\\d+\\s?次)",
    "(?<chance>1\\/\\d+\\s?概率|[\\d.]+%\\s?概率)",
    "(?<rank>\\+\\d\\s?阶)",
  ].join("|"),
  "g",
);

export function RichEffect({ text, className = "" }) {
  if (!text) return null;
  const parts = [];
  let last = 0;
  let m;
  TOKEN_RE.lastIndex = 0;
  while ((m = TOKEN_RE.exec(text))) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    const kind = Object.keys(m.groups).find((k) => m.groups[k] !== undefined) || "plain";
    parts.push(
      <b key={m.index} className={`rx rx-${kind}`}>
        {kind === "coin" ? <CoinText text={m[0]} /> : m[0]}
      </b>,
    );
    last = m.index + m[0].length;
    if (m[0].length === 0) TOKEN_RE.lastIndex += 1;
  }
  if (last < text.length) parts.push(text.slice(last));
  return <span className={"rich-effect " + className}>{parts}</span>;
}

/* ---------- Shared popup shell ---------- */

function useEscapeCapture(onClose) {
  const ref = useRef(onClose);
  ref.current = onClose;
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== "Escape") return;
      e.stopImmediatePropagation();
      e.preventDefault();
      ref.current?.();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);
}

function CodexShell({ rank = "D", tone = null, onClose, children, label }) {
  useEscapeCapture(onClose);
  const cardRef = useRef(null);
  useEffect(() => {
    const prev = document.activeElement;
    cardRef.current?.focus({ preventScroll: true });
    return () => prev?.focus?.({ preventScroll: true });
  }, []);
  const stop = (e) => e.stopPropagation();
  return createPortal(
    <div
      className="axd-layer"
      onPointerDown={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget) onClose?.();
      }}
      onClick={stop}
    >
      <div
        ref={cardRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        className={`axd-card rank-${rank}${tone ? ` tone-${tone}` : ""}`}
      >
        <button type="button" className="axd-close" onClick={onClose} aria-label="关闭">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M6 6 18 18M18 6 6 18" />
          </svg>
        </button>
        {children}
      </div>
    </div>,
    document.body,
  );
}

function Medallion({ id, rank, large = false, badge = true }) {
  return (
    <span className={"axd-medal" + (large ? " is-large" : "")} aria-hidden="true">
      <svg className="axd-medal-gem" viewBox="0 0 64 64">
        <path d="M32 3 57 17.5v29L32 61 7 46.5v-29Z" />
        <path className="axd-medal-rim" d="M32 9 51.6 20.5v23L32 55 12.4 43.5v-23Z" />
      </svg>
      <AffixGlyph id={id} size={large ? 30 : 24} />
      {badge && <b className={rank === "SS" ? "is-double" : ""}>{rank}</b>}
    </span>
  );
}

function Keywords({ text }) {
  const hits = KEYWORDS.filter((k) => k.test.test(text || ""));
  if (hits.length === 0) return null;
  return (
    <dl className="axd-keys">
      {hits.slice(0, 4).map((k) => (
        <div key={k.id}>
          <dt className={`rx rx-${k.id === "shatter" ? "chance" : k.id}`}>{k.term}</dt>
          <dd>{k.text}</dd>
        </div>
      ))}
    </dl>
  );
}

function ResonanceList({ affixId, activeIds }) {
  const list = resonancesForAffix(affixId);
  if (list.length === 0) return null;
  const active = activeIds instanceof Set ? activeIds : new Set(activeIds || []);
  return (
    <section className="axd-sec">
      <h4>
        <AffixGlyph id="resonance" size={14} />
        共鸣
        <small>出战时与这些词条同在，触发额外效果</small>
      </h4>
      <ul className="axd-res">
        {list.map((r) => {
          const on = active.has(r.id);
          const partners = r.kind === "twin" ? Array.from({ length: r.need }, () => r.affixes[0]) : r.affixes;
          return (
            <li key={r.id} className={(on ? "is-on " : "") + `tone-${r.tone}`}>
              <span className="axd-res-glyphs" aria-hidden="true">
                {partners.map((pid, i) => (
                  <i key={pid + i} className={pid === affixId ? "is-self" : ""}>
                    <AffixGlyph id={pid} size={13} />
                  </i>
                ))}
              </span>
              <span className="axd-res-name">
                <b>{r.name}</b>
                <small>
                  {r.kind === "twin"
                    ? `${r.need} 张卡带「${UNIVERSAL_AFFIXES[r.affixes[0]]?.name}」`
                    : r.affixes.map((a) => UNIVERSAL_AFFIXES[a]?.name).join(" + ")}
                </small>
              </span>
              <RichEffect text={r.detail} className="axd-res-fx" />
              {on && <em className="axd-res-on">共鸣中</em>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function LiveState({ affix, context }) {
  const rows = [];
  const v = affix.value;
  if (affix.id === "growth" && v) {
    const stacks = Number(context?.growthStacks) || 0;
    rows.push(`已成长 ${stacks} 层 · 当前 +${Math.min(v.cap, Math.round(stacks * v.per * 100) / 100)} 基数（上限 ${v.cap}）`);
  }
  if (affix.id === "interest" && v && context?.walletCoins != null) {
    const g = Math.min(v.cap, Math.floor(Math.max(0, context.walletCoins) / v.per));
    rows.push(`按当前钱包 ${Math.max(0, Math.floor(Number(context.walletCoins) || 0))} 金币：+${g} 基数`);
  }
  if (affix.id === "glass" && v) rows.push(`每包约 1/${v.odds} 碎裂 · 只碎词条，不碎卡牌`);
  if (affix.boosted && affix.baseRank) rows.push(`被邻近效果升了阶：${affix.baseRank} → ${affix.rank}`);
  if (rows.length === 0) return null;
  return (
    <ul className="axd-live">
      {rows.map((r) => (
        <li key={r}>
          <CoinText text={r} />
        </li>
      ))}
    </ul>
  );
}

/**
 * Detail card for one affix. `context`:
 *   cardName, growthStacks, walletCoins, activeResonanceIds,
 *   equipped (bool), onToggle (fn), toggleHint (string)
 */
export function AffixDetail({ affix, context = {}, onClose }) {
  useEffect(() => {
    playAffixPeek(affix?.rank);
  }, [affix?.rank]);
  if (!affix) return null;
  const exclusive = affix.kind === "exclusive";
  const rarity = AFFIX_RARITIES[affix.rank] || AFFIX_RARITIES.D;
  const ladder = exclusive ? [] : universalAffixLadder(affix.id);
  const at = ladder.findIndex((l) => l.rank === affix.rank);
  const next = at >= 0 ? ladder[at + 1] : null;
  const odds = exclusive ? null : universalAffixOdds(affix.id, affix.rank);
  const glyphId = exclusive ? "exclusive" : affix.id;

  return (
    <CodexShell rank={affix.rank} onClose={onClose} label={`${affix.name} 词条详情`}>
      <header className={"axd-head" + (affix.id === "negative" ? " is-negative" : "")}>
        <Medallion id={glyphId} rank={affix.rank} large badge={false} />
        <div className="axd-title">
          <span className="axd-kicker">
            <em className={exclusive ? "is-ex" : ""}>{exclusive ? "专属词条" : "通用词条"}</em>
            {context.cardName && <span>· {context.cardName}</span>}
          </span>
          <h3>{affix.name}</h3>
          <span className="axd-rank-pill">
            <b>{affix.rank}</b>
            {rarity.label}
          </span>
        </div>
      </header>

      <p className="axd-flavor-line">{affix.text}</p>
      <div className="axd-effect">
        <RichEffect text={affix.detail || affix.text} />
      </div>
      <LiveState affix={affix} context={context} />

      {exclusive ? (
        <section className="axd-odds">
          <div>
            <small>稀有度</small>
            <b>{rarity.label}</b>
          </div>
          <p>专属词条与卡牌同级，永不改变。每张卡只有一条，出战即生效。</p>
        </section>
      ) : (
        <>
          <section className="axd-odds">
            <div>
              <small>出现概率</small>
              <b>
                1<i>/</i>
                {odds?.oneIn ? odds.oneIn.toLocaleString("zh-CN") : "—"}
              </b>
            </div>
            <p>
              约每 <strong>{odds?.oneIn?.toLocaleString("zh-CN") || "—"}</strong> 条词条中出现一次这一阶的「{affix.name}」。
              同名词条约占全部词条的 {Math.round((odds?.share || 0) * 100)}%。
            </p>
          </section>
          {ladder.length > 1 && (
            <section className="axd-sec">
              <h4>
                阶位
                <small>再抽到同一张卡，可能拓印出更高阶</small>
              </h4>
              <ol className="axd-ladder">
                {ladder.map((l, i) => (
                  <li key={l.rank} className={`rank-${l.rank}${i === at ? " is-here" : ""}${i < at ? " is-past" : ""}`}>
                    <b>{l.rank}</b>
                    <span>{l.text}</span>
                  </li>
                ))}
              </ol>
              {next && (
                <p className="axd-next">
                  下一阶 <b className={`rank-${next.rank}`}>{next.rank}</b>
                  <RichEffect text={next.detail} />
                </p>
              )}
            </section>
          )}
          <ResonanceList affixId={affix.id} activeIds={context.activeResonanceIds} />
        </>
      )}

      <Keywords text={`${affix.detail || ""} ${affix.text || ""}`} />

      <blockquote className="axd-lore">{AFFIX_LORE[exclusive ? "exclusive" : affix.id]}</blockquote>

      {context.onToggle && (
        <footer className="axd-actions">
          {context.toggleHint && <small>{context.toggleHint}</small>}
          <button
            type="button"
            className={"axd-btn" + (context.equipped ? " is-off" : " is-on")}
            disabled={context.toggleDisabled}
            onClick={() => {
              context.onToggle();
              onClose?.();
            }}
          >
            {context.equipped ? "卸下词条" : "装备词条"}
          </button>
        </footer>
      )}
    </CodexShell>
  );
}

/** Detail card for an active resonance (chips in Book! / rail). */
export function ResonanceDetail({ resonance, onClose }) {
  useEffect(() => {
    playAffixPeek(resonance?.strong ? "S" : "A");
  }, [resonance?.strong]);
  if (!resonance) return null;
  const rank = resonance.strong ? "S" : "A";
  return (
    <CodexShell rank={rank} tone={resonance.tone} onClose={onClose} label={`${resonance.name} 共鸣详情`}>
      <header className="axd-head">
        <Medallion id="resonance" rank={resonance.strong ? "强" : "共"} large />
        <div className="axd-title">
          <span className="axd-kicker">
            <em className="is-res">{resonance.strong ? "强共鸣" : "词条共鸣"}</em>
          </span>
          <h3>{resonance.name}</h3>
          <span className="axd-res-recipe">
            {resonance.affixes.map((a, i) => (
              <span key={a + i}>
                <AffixGlyph id={a} size={13} />
                {UNIVERSAL_AFFIXES[a]?.name}
              </span>
            ))}
            {resonance.kind === "twin" && <em>× {resonance.count}</em>}
          </span>
        </div>
      </header>
      <p className="axd-flavor-line">{resonance.text}</p>
      <div className="axd-effect">
        <RichEffect text={resonance.detail} />
      </div>
      <p className="axd-note">
        共鸣在所有卡结算完之后、羁绊之前生效。
        {resonance.strong ? "参与的词条都在 S 阶以上，效果 ×1.5。" : "让参与的词条都达到 S 阶，可升为「强共鸣」。"}
      </p>
      <Keywords text={resonance.detail} />
    </CodexShell>
  );
}

/** Detail card for a canon card synergy (羁绊). */
export function SynergyDetail({ synergy, onClose }) {
  useEffect(() => {
    playAffixPeek("SS");
  }, []);
  if (!synergy) return null;
  const [lead, fx] = String(synergy.desc || "").split("：");
  return (
    <CodexShell rank="SS" tone={synergy.tone} onClose={onClose} label={`${synergy.name} 羁绊详情`}>
      <header className="axd-head">
        <Medallion id="synergy" rank="羁" large />
        <div className="axd-title">
          <span className="axd-kicker">
            <em className="is-res">卡牌羁绊</em>
          </span>
          <h3>{synergy.name}</h3>
        </div>
      </header>
      <p className="axd-flavor-line">{lead}</p>
      {fx && (
        <div className="axd-effect">
          <RichEffect text={fx} />
        </div>
      )}
      <p className="axd-note">羁绊是原作里的组合：指定的几张卡同时出战即成立，在全部结算的最后登场。</p>
      <Keywords text={fx} />
    </CodexShell>
  );
}

/* ---------- Clickable chips (Book! / rail) ---------- */

export function ResonanceChip({ resonance, className = "" }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className={`bks-chip is-res tone-${resonance.tone}${resonance.strong ? " is-strong" : ""} ${className}`}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          setOpen(true);
        }}
      >
        <span className="bks-chip-glyphs" aria-hidden="true">
          {resonance.affixes.map((a, i) => (
            <AffixGlyph key={a + i} id={a} size={12} />
          ))}
        </span>
        {resonance.strong ? "强共鸣" : "共鸣"} · {resonance.name}
      </button>
      {open && <ResonanceDetail resonance={resonance} onClose={() => setOpen(false)} />}
    </>
  );
}

export function SynergyChip({ synergy, className = "" }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className={`bks-chip is-syn tone-${synergy.tone} ${className}`}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          setOpen(true);
        }}
      >
        <AffixGlyph id="synergy" size={12} />
        {synergy.name}
      </button>
      {open && <SynergyDetail synergy={synergy} onClose={() => setOpen(false)} />}
    </>
  );
}

export default AffixDetail;
