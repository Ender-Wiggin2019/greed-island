import React, { useState } from "react";
import { useI18n } from "../i18n/react.jsx";
import { playClick } from "../utils/sound";
import { CONSUMABLE_SPECS } from "../domain/consumables.ts";
import { getPrimaryAffixView } from "../domain/widgets-engine.ts";
import { SPELLS } from "../spell-engine";
import { thumbURL } from "../game";
import { CoinText } from "./CoinText";
import CardFace from "./CardFace";
import Dialog from "./Dialog";
import { RelicSlot, SpellSheet } from "./SpellDock";
import { HelpSealGlyph, JourneyCompassGlyph, SpellGroupGlyph } from "./IslandGlyphs";
import { FieldGuide } from "./FieldGuide";
import "../styles/travel-tools.css";

function jumpTo(target) {
  const el = document.querySelector(target);
  if (!el) return;
  el.focus({ preventScroll: true });
  el.scrollIntoView({ block: "start", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
}

function Satchel({ adventure, byId, ownedCardIds, bookState, onInspectCard }) {
  const { t, tx, cardNameById } = useI18n();
  const relics = adventure.relics || [];
  const [folded, setFolded] = useState([]);
  const items = Object.values(CONSUMABLE_SPECS).filter(({ cardId }) => ownedCardIds.has(cardId));
  return <div className="gi-satchel">
    <h3>{t("旅途信物")} · {relics.length}/3</h3>
    {relics.length ? <ul className="sd-relic-list">
      {relics.map((r) => <RelicSlot key={r.id} relic={r} open={!folded.includes(r.id)}
        onToggle={() => setFolded((ids) => ids.includes(r.id) ? ids.filter((id) => id !== r.id) : [...ids, r.id])} />)}
    </ul> : <p>{t("旅途中接下悬赏、封存生酒或遇到炸弹魔，信物和进度会记在这里。")}</p>}
    <h3>{t("消耗道具")} · {items.length}</h3>
    <p>{t("点道具看详情。放入主卡组后，可在工作台或对战中使用。用空后可送到 036 回收屋。")}</p>
    {items.map(({ cardId, name, effectLine, baseMax, unitLabel }) => {
      const stock = bookState?.consumables?.[cardId];
      const card = byId.get(cardId);
      if (!card) return null;
      return <button className="gi-satchel-item" key={cardId} onClick={() => onInspectCard(card, "normal")}>
        <img src={thumbURL(cardId, "normal")} alt="" />
        <span><strong>{cardNameById(cardId, name)} · {stock?.remaining ?? baseMax}/{stock?.max ?? baseMax} {tx(unitLabel)}</strong>
          <small><CoinText text={tx(effectLine)} /></small></span>
      </button>;
    })}
  </div>;
}

export function TravelTools({ adventure, byId, ownedCardIds, owned, bookState, busy, onCast, onInspectCard, onResume, onMap }) {
  const { t } = useI18n();
  const [panel, setPanel] = useState(null);
  const accompany = adventure?.spells?.find((s) => String(s.id) === "1039" && s.count > 0);
  const active = adventure?.battle || adventure?.event || adventure?.pendingDesignatedTrial;
  const hasDock = adventure?.spells?.some((s) => s.count > 0);
  const relics = adventure?.relics || [];
  const close = () => setPanel(null);
  const open = (id) => { playClick(); setPanel(id); };
  const canTravel = Boolean(accompany && !active);
  return <>
    <nav className="gi-travel-shortcuts" aria-label={t("旅途快捷入口")}>
      <button type="button" className={"gi-btn gi-btn--sm" + (canTravel ? "" : " gi-btn--paper")} disabled={busy}
        onClick={() => open(canTravel ? "cast" : "travel")}>
        <JourneyCompassGlyph size={16} />{t("同行")}{accompany ? <b>×{accompany.count}</b> : null}
      </button>
      <button type="button" className="gi-btn gi-btn--sm gi-btn--night" onClick={() => { playClick(); jumpTo("[data-workbench]"); }}>{t("工作台")}</button>
      <button type="button" className="gi-btn gi-btn--sm gi-btn--night" onClick={() => {
        if (!hasDock) return open("spells");
        playClick(); jumpTo(".spell-dock");
      }}><SpellGroupGlyph group="tool" size={15} />{t("咒语")}</button>
      <button type="button" className={"gi-btn gi-btn--sm " + (relics.some((r) => r.danger) ? "gi-btn--coral" : "gi-btn--night")}
        onClick={() => open("items")}>{t("道具")}{relics.length > 0 && <b>{relics.length}</b>}</button>
      <button type="button" className="gi-btn gi-btn--sm gi-btn--sea" onClick={() => open("guide")}><HelpSealGlyph size={16} />{t("帮助")}</button>
    </nav>
    {panel === "cast" && canTravel && <SpellSheet spell={accompany} travelRoster={adventure.travelRoster?.["1039"]}
      {...{ byId, ownedCardIds, owned, busy, onCast, onInspectCard }} onClose={close} onDone={close} />}
    {panel === "items" && <Dialog title={t("随身道具")} onClose={close}>
      <Satchel {...{ adventure, byId, ownedCardIds, bookState, onInspectCard }} />
    </Dialog>}
    {panel === "guide" && <Dialog title={t("爱莲娜的登岛指南")} onClose={close}><FieldGuide adventure={adventure} /></Dialog>}
    {(panel === "travel" || panel === "spells" || (panel === "cast" && !canTravel && !busy)) &&
      <Dialog title={panel === "spells" ? t("咒语卡") : t("同行 · 选择目的地")} onClose={close}>
        <div className="gi-travel-hint">
          <img src={thumbURL("1039", "normal")} alt="" />
          <p>{t("拆咒语包可以获得 1039 同行。拿到后，在旅途条下点「同行」，直接选玩家或地点。确认出发才消耗一张。")}</p>
          {active && <button className="gi-btn" onClick={() => { close(); onResume(); }}>{t("先继续当前旅途或对战")}</button>}
          {!active && adventure?.islandMap?.unlocked && <button className="gi-btn" onClick={() => { close(); onMap(); }}>{t("查看已发现的地图地点")}</button>}
        </div>
      </Dialog>}
  </>;
}

// Render only actual, confirmed awards. A coin fallback or an unselected
// parcel's preview never creates a card receipt.
export function AwardedCards({ cards, byId, onInspect, exp }) {
  const { t, tx, cardNameById } = useI18n();
  if (!cards?.length) return null;
  return <div className="gi-award-cards">
    {cards.map(({ id, variant = "normal" }, index) => {
      const card = byId.get(String(id));
      if (!card) return null;
      const effect = SPELLS[id]?.text || getPrimaryAffixView(card, { exp: exp?.[id] || 0 })?.effectLine || card.gameDescription || card.description;
      return <article className="gi-award-row gi-paper" key={id + "-" + index}>
        <button className="gi-award-face" type="button" aria-label={t("查看卡牌详情")} onClick={() => onInspect(card, variant)}>
          <CardFace card={card} variant={variant} lite />
        </button>
        <div><small>№ {card.number ?? id} · {card.rank} {variant === "alt" && t("全幅异画")}</small>
          <h3>{cardNameById(id, card.name)}</h3>
          <p><CoinText text={tx(effect || "")} /></p>
          <button type="button" className="gi-btn gi-btn--sm gi-btn--night" onClick={() => onInspect(card, variant)}>{t("查看详情")}</button>
        </div>
      </article>;
    })}
  </div>;
}
