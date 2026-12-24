import React, { useEffect, useRef } from "react";
import { AffixGlyphV4, GrowthSproutGlyph } from "./IslandGlyphs";
import { CoinText } from "./CoinText";
import { acquireScrollLock } from "../utils/scroll-lock";
import {
  AFFIX_RARITIES,
  GROWTH_DEFS,
  MAX_TRIGGERS_PER_CARD,
  universalAffixLadder,
  universalAffixOdds,
} from "../book-engine";
import { playAffixPeek } from "../utils/sound";
import { useI18n } from "../i18n/react.jsx";
import { BuffRelationList } from "./CardKeywords";
import { getCardBuffRelations } from "../utils/card-buff-relations.js";
import "../i18n/dict-ui-book.js";
import "../styles/affix-detail.css";

/* ============================================================================
 * AFFIX CODEX — the game-styled detail card every affix opens on click.
 * Exact numbers live here (colour-keyed like a scoring sheet); the line on the
 * card stays one short sentence. Universal affixes: rank ladder + roll odds.
 * Exclusive affixes of growth cards: the level ladder (or the egg's hatch).
 *
 * <AffixDetail affix context onClose />
 *   affix    describeUniversalAffix() / describeExclusiveAffix() shape
 *   context  { cardName, cardId, questStacks, growth (growthView), equipped,
 *              onToggle, toggleHint, toggleDisabled }
 * ============================================================================ */

export const AFFIX_LORE = {
  expand: "指定口袋的格数是死的——除非它学会挤进书页的夹缝。",
  gilt: "玛莎多拉的工匠在卡面压了一层金粉，连指纹都值钱。",
  radiance: "同一束光，从越右边照进来，折出的颜色越多。",
  crystal: "越透亮越容易碎；碎掉的那一刻，反倒最值钱。",
  resound: "同一句话说两遍，岛上的规则也得再算一遍。",
  extra_draw: "撕开封口时，指缝里多夹出来一张。",
  encore: "卡包店老板眨了眨眼：这一包，算我请的。",
  foil: "印刷机偶尔走神，世上就多了一张全幅异画。",
  quest: "比司吉说过：修行没有捷径，只有一层一层叠上去。",
  breaker: "强化系的拳头不讲道理，防壁也不过是一层纸。",
  ward: "「缠」——把气留在身上，就是最朴素的盔甲。",
  keen: "「凝」——把气聚在眼里，对手藏起的牌无所遁形。",
  exclusive: "这张卡与生俱来的能力，只属于它自己。",
};

const KEYWORDS = [
  { id: "base", test: /底金/, term: "底金", text: "开库时先累加底金，最后再乘倍率。垫底金的卡放左边。" },
  { id: "mult", test: /倍率\s?[+\-]/, term: "+倍率", text: "直接加在倍率上。" },
  { id: "xmult", test: /×/, term: "×倍率", text: "把此刻的倍率整体放大——放得越靠右越值钱。" },
  { id: "trigger", test: /再触发/, term: "再触发", text: "开库时这张卡再结算一次（每张最多 {max} 次）。", vars: { max: MAX_TRIGGERS_PER_CARD } },
  { id: "page", test: /页/, term: "页", text: "Book! 的容量。不占页的卡不消耗页数。" },
  { id: "voucher", test: /券/, term: "卡包券", text: "免费再开一包对应的卡包。" },
  { id: "alt", test: /异画/, term: "异画", text: "全幅异画版本：可同时装备 2 条通用词条。" },
  { id: "rank", test: /阶/, term: "升阶", text: "D → B → A → S → SS，按更高一阶的数值生效。" },
  { id: "shatter", test: /碎/, term: "碎裂", text: "只有这条词条消失，卡牌本身保留。" },
  { id: "quest", test: /层/, term: "历练层", text: "每次开库 / 胜战 / 事件 +1 层，永久记在这张卡上。" },
  { id: "battle", test: /对决|逃跑|防盾/, term: "对决", text: "用咒语卡与 NPC 交手，抢夺对方口袋里的金币和卡。" },
];

/* ---------- Rich effect text (Balatro-style keyword chips) ---------- */

const TOKEN_RE = new RegExp(
  [
    "(?<xmult>(?:倍率|Mult)\\s?×\\s?[\\d.]+|×\\s?[\\d.]+(?=\\s|；|，|。|,|;|\\.|$))",
    "(?<mult>(?:倍率|Mult)\\s?[+\\-]\\s?[\\d.]+)",
    "(?<xbase>(?:已累计)?(?:底金|基数|ベース|Base)\\s?×\\s?[\\d.]+)",
    "(?<base>(?:底金|基数|ベース|Base)\\s?[+\\-]\\s?[\\d.]+|[+\\-]\\s?[\\d.]+\\s?(?:底金|基数|ベース|Base))",
    "(?<luck>(?:每包)?(?:奇运|底运|奇運|Fortune|Luck)\\s?[+\\-]?\\s?[\\d.]*%?)",
    "(?<coin>[+＋]?\\d[\\d,]*\\s?(?:金币|コイン|Coins?))",
    "(?<discount>(?:卡包|パック|Packs?)\\s?-\\s?[\\d.]+%)",
    "(?<voucher>\\d+%\\s?赠[^；，]*券|[\\d.]+%\\s?概率获赠[^；，]*|卡包券|パック券|Pack Tickets?)",
    "(?<alt>(?:异画|フルアート|Full Art)(?:概率|率)?\\s?×\\s?[\\d.]+)",
    "(?<page>(?:页数|ページ|Pages?)\\s?\\+\\s?\\d+|不占用?页数?|只?占\\s?[\\d½.]+\\s?页|0頁|半頁|0 Pages?)",
    "(?<trigger>(?:再触发|再発動)\\s?\\d+\\s?(?:次|回)|Retrigger\\s?\\d+x)",
    "(?<chance>1\\/\\d+\\s?(?:概率|の確率)?|[\\d.]+%\\s?(?:概率|chance)|[\\d.]+%)",
    "(?<rank>\\+\\d\\s?(?:阶|ランク|Rank))",
  ].join("|"),
  "g",
);

export function RichEffect({ text, className = "" }) {
  const { tx } = useI18n();
  if (!text) return null;
  const display = tx(text);
  const parts = [];
  let last = 0;
  let m;
  TOKEN_RE.lastIndex = 0;
  while ((m = TOKEN_RE.exec(display))) {
    if (m.index > last) parts.push(display.slice(last, m.index));
    const kind = Object.keys(m.groups).find((k) => m.groups[k] !== undefined) || "plain";
    parts.push(
      <b key={m.index} className={`rx rx-${kind}`}>
        {kind === "coin" ? <CoinText text={m[0]} /> : m[0]}
      </b>,
    );
    last = m.index + m[0].length;
    if (m[0].length === 0) TOKEN_RE.lastIndex += 1;
  }
  if (last < display.length) parts.push(display.slice(last));
  return <span className={"rich-effect " + className}>{parts}</span>;
}

/* ---------- Shared popup shell ---------- */

function CodexShell({ rank = "D", onClose, children, label }) {
  const { t } = useI18n();
  const dialogRef = useRef(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const el = dialogRef.current;
    if (el && !el.open) el.showModal();
    const release = acquireScrollLock();
    return () => {
      if (el?.open) el.close();
      release();
    };
  }, []);

  return (
    <dialog
      ref={dialogRef}
      className="axd-dialog"
      aria-label={label}
      onCancel={(e) => {
        e.preventDefault();
        closeRef.current?.();
      }}
      onPointerDown={(e) => {
        e.stopPropagation();
        if (e.target === dialogRef.current) closeRef.current?.();
      }}
      onClick={(e) => e.stopPropagation()}
    >
      <div className={`axd-card rank-${rank}`}>
        <button type="button" className="axd-close" onClick={onClose} aria-label={t("关闭")}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M6 6 18 18M18 6 6 18" />
          </svg>
        </button>
        {children}
      </div>
    </dialog>
  );
}

function Medallion({ id, rank, large = false, badge = true }) {
  return (
    <span className={"axd-medal" + (large ? " is-large" : "")} aria-hidden="true">
      <svg className="axd-medal-gem" viewBox="0 0 64 64">
        <path d="M32 3 57 17.5v29L32 61 7 46.5v-29Z" />
        <path className="axd-medal-rim" d="M32 9 51.6 20.5v23L32 55 12.4 43.5v-23Z" />
      </svg>
      <AffixGlyphV4 id={id} size={large ? 30 : 24} />
      {badge && <b className={rank === "SS" ? "is-double" : ""}>{rank}</b>}
    </span>
  );
}

function Keywords({ text }) {
  const { t } = useI18n();
  const hits = KEYWORDS.filter((k) => k.test.test(text || ""));
  if (hits.length === 0) return null;
  return (
    <dl className="axd-keys">
      {hits.slice(0, 4).map((k) => (
        <div key={k.id}>
          <dt className={`rx rx-${k.id === "shatter" || k.id === "battle" ? "chance" : k.id === "quest" ? "rank" : k.id}`}>{t(k.term)}</dt>
          <dd>{t(k.text, k.vars)}</dd>
        </div>
      ))}
    </dl>
  );
}

const QUEST_STEP = 8;
const QUEST_MULT = 1.15;
const fmt2 = (n) => String(Math.round(n * 100) / 100);

function LiveState({ affix, context }) {
  const { t } = useI18n();
  const rows = [];
  const v = affix.value;
  if (affix.id === "quest" && v != null) {
    const n = Math.max(0, Math.floor(Number(context?.questStacks) || 0));
    const steps = Math.floor(n / QUEST_STEP);
    rows.push(
      t("已历练 {n} 层 · 开库底金 +{base}", { n, base: n * v }) +
        (steps > 0 ? t(" · 倍率 ×{mult}", { mult: fmt2(QUEST_MULT ** steps) }) : ""),
    );
    rows.push(t("再 {need} 层突破：倍率再 ×{mult}", { need: QUEST_STEP - (n % QUEST_STEP), mult: QUEST_MULT }));
  }
  if (affix.id === "crystal" && v) {
    rows.push(t("开库后约 1/{odds} 碎裂 · 碎时爆出 +{burst} 金币 · 只碎词条", { odds: v.odds, burst: v.burst }));
  }
  if (affix.boosted && affix.baseRank) {
    rows.push(t("被邻近效果升了阶：{from} → {to}", { from: affix.baseRank, to: affix.rank }));
  }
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

/** Level ladder of a growth card's exclusive effect (eggs: whole → hatched). */
function GrowthLadder({ cardId, level, exp }) {
  const { t, tx } = useI18n();
  const def = GROWTH_DEFS[cardId];
  if (!def) return null;
  const unit = def.auto ? t("种") : def.coinExp ? t("金币") : t("点");
  const rows = def.egg
    ? [
        { key: "egg", tag: t("蛋"), need: t("孵化 {n} {unit}", { n: def.levels[1], unit }), text: tx(def.perLevel?.[0] || ""), here: level < 2, past: level >= 2 },
        { key: "hatch", tag: t("破壳"), need: t("觉醒"), text: tx(def.awakenText || def.perLevel?.[1] || ""), here: level >= 2, past: false },
      ]
    : def.levels.map((need, i) => ({
        key: i,
        tag: `Lv.${i + 1}`,
        need: i === 0 ? t("起始") : `${need} ${unit}`,
        text: tx(def.perLevel?.[i] || ""),
        here: level === i + 1,
        past: level > i + 1,
      }));
  return (
    <section className="axd-sec">
      <h4>
        <GrowthSproutGlyph size={14} />
        {def.egg ? t("孵化") : t("成长")}
        <small>{exp != null ? t("当前 {exp} {unit}", { exp, unit }) : t("放在 Book! 出战页才会成长")}</small>
      </h4>
      <ol className="axd-ladder is-growth">
        {rows.map((r) => (
          <li key={r.key} className={(r.here ? "is-here " : "") + (r.past ? "is-past" : "")}>
            <b>{r.tag}</b>
            <span>
              <em>{r.need}</em>
              {r.text}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/**
 * Detail card for one affix. `context`:
 *   cardName, cardId, questStacks, growth (growthView), equipped (bool),
 *   onToggle (fn), toggleHint (string), toggleDisabled (bool)
 */
export function AffixDetail({ affix, context = {}, onClose }) {
  const { t, tx, lang, cardName } = useI18n();
  const locale = lang === "ja" ? "ja-JP" : lang === "en" ? "en-US" : "zh-CN";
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
  const exCardId = exclusive ? context.cardId || String(affix.id || "").replace(/^ex-/, "") : null;
  const affixName = tx(affix.name);
  const relationCardId = context.cardId || exCardId;
  const buffRelations = relationCardId ? getCardBuffRelations(relationCardId, context.pipeline) : null;
  const hasBuffRelations = Boolean(
    buffRelations?.rule || buffRelations?.incoming?.length || buffRelations?.outgoing?.length,
  );

  return (
    <CodexShell rank={affix.rank} onClose={onClose} label={t("{name} 词条详情", { name: affixName })}>
      <header className="axd-head">
        <Medallion id={glyphId} rank={affix.rank} large badge={false} />
        <div className="axd-title">
          <span className="axd-kicker">
            <em className={exclusive ? "is-ex" : ""}>{exclusive ? t("专属效果") : t("通用词条")}</em>
            {context.cardName && <span>· {cardName(context.cardName)}</span>}
          </span>
          <h3>{affixName}</h3>
          <span className="axd-rank-pill">
            <b>{affix.rank}</b>
            {tx(rarity.label)}
          </span>
        </div>
      </header>

      <p className="axd-flavor-line">{tx(affix.text)}</p>
      <div className="axd-effect">
        <RichEffect text={affix.detail || affix.text} />
      </div>
      <LiveState affix={affix} context={context} />
      {hasBuffRelations && (
        <section className="axd-relations" aria-label={t("增益关系") }>
          <h4>{t("实际增益关系")}</h4>
          <BuffRelationList cardId={relationCardId} pipeline={context.pipeline} compact />
        </section>
      )}

      {exclusive ? (
        <>
          <section className="axd-odds">
            <div>
              <small>{t("稀有度")}</small>
              <b>{tx(rarity.label)}</b>
            </div>
            <p>{t("专属效果与卡牌同级，每张卡只有这一条，放进 Book! 出战页即生效。")}</p>
          </section>
          {affix.growth && <GrowthLadder cardId={exCardId} level={affix.level || 1} exp={context.growth?.exp ?? null} />}
        </>
      ) : (
        <>
          <section className="axd-odds">
            <div>
              <small>{t("出现概率")}</small>
              <b>
                1<i>/</i>
                {odds?.oneIn ? odds.oneIn.toLocaleString(locale) : "—"}
              </b>
            </div>
            <p>
              {t("约每 {n} 条词条出现一次这一阶的「{name}」，同名词条约占 {pct}%。", {
                n: odds?.oneIn?.toLocaleString(locale) || "—",
                name: affixName,
                pct: Math.round((odds?.share || 0) * 100),
              })}
            </p>
          </section>
          {ladder.length > 1 && (
            <section className="axd-sec">
              <h4>
                {t("阶位")}
                <small>{t("再抽到同一张卡，可能拓印出更高阶")}</small>
              </h4>
              <ol className="axd-ladder">
                {ladder.map((l, i) => (
                  <li key={l.rank} className={`rank-${l.rank}${i === at ? " is-here" : ""}${i < at ? " is-past" : ""}`}>
                    <b>{l.rank}</b>
                    <span>{tx(l.text)}</span>
                  </li>
                ))}
              </ol>
              {next && (
                <p className="axd-next">
                  {t("下一阶")} <b className={`rank-${next.rank}`}>{next.rank}</b>
                  <RichEffect text={next.detail} />
                </p>
              )}
            </section>
          )}
        </>
      )}

      <Keywords text={`${affix.detail || ""} ${affix.text || ""}`} />

      <blockquote className="axd-lore">{t(AFFIX_LORE[exclusive ? "exclusive" : affix.id] || AFFIX_LORE.exclusive)}</blockquote>

      {context.onToggle && (
        <footer className="axd-actions">
          {context.toggleHint && <small>{tx(context.toggleHint)}</small>}
          <button
            type="button"
            className={"axd-btn" + (context.equipped ? " is-off" : " is-on")}
            disabled={context.toggleDisabled}
            onClick={() => {
              context.onToggle();
              onClose?.();
            }}
          >
            {context.equipped ? t("卸下词条") : t("装备词条")}
          </button>
        </footer>
      )}
    </CodexShell>
  );
}

/* ---------- Removed in v4 ----------
 * Card synergies and affix resonances are gone. These two no-op chips stay
 * exported only so a stale import elsewhere never breaks the build. */

/** @deprecated v4 has no affix resonances; renders nothing. */
export function ResonanceChip() {
  return null;
}

/** @deprecated v4 has no card synergies; renders nothing. */
export function SynergyChip() {
  return null;
}

export default AffixDetail;
