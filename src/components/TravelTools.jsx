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
import { RelicSlot } from "./SpellDock";
import { HelpSealGlyph, SpellGroupGlyph } from "./IslandGlyphs";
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

export function TravelTools({ adventure, byId, ownedCardIds, bookState, onInspectCard }) {
  const { t } = useI18n();
  const [panel, setPanel] = useState(null);
  const hasDock = adventure?.spells?.some((s) => s.count > 0);
  const relics = adventure?.relics || [];
  const close = () => setPanel(null);
  const open = (id) => { playClick(); setPanel(id); };
  return <>
    <nav className="gi-travel-shortcuts" aria-label={t("旅途快捷入口")}>
      <button type="button" className="gi-btn gi-btn--sm gi-btn--night" onClick={() => { playClick(); jumpTo("[data-workbench]"); }}>{t("工作台")}</button>
      <button type="button" className="gi-btn gi-btn--sm gi-btn--night" onClick={() => {
        if (!hasDock) return open("spells");
        playClick(); jumpTo(".spell-dock");
      }}><SpellGroupGlyph group="tool" size={15} />{t("咒语")}</button>
      <button type="button" className={"gi-btn gi-btn--sm " + (relics.some((r) => r.danger) ? "gi-btn--coral" : "gi-btn--night")}
        onClick={() => open("items")}>{t("道具")}{relics.length > 0 && <b>{relics.length}</b>}</button>
      <button type="button" className="gi-btn gi-btn--sm gi-btn--sea" onClick={() => open("guide")}><HelpSealGlyph size={16} />{t("帮助")}</button>
    </nav>
    {panel === "items" && <Dialog title={t("随身道具")} onClose={close}>
      <Satchel {...{ adventure, byId, ownedCardIds, bookState, onInspectCard }} />
    </Dialog>}
    {panel === "guide" && <Dialog title={t("爱莲娜的登岛指南")} onClose={close}><FieldGuide adventure={adventure} /></Dialog>}
    {panel === "spells" && <Dialog title={t("咒语卡")} onClose={close}>
      <p>{t("还没有可以使用的咒语。拆开咒语包，获得的咒语卡会出现在这里。")}</p>
    </Dialog>}
  </>;
}

export function AccompanyGuide({ onFinish }) {
  const { t } = useI18n();
  const [saving, setSaving] = useState(false);
  async function finish(visit) {
    if (saving) return;
    playClick();
    setSaving(true);
    await onFinish(visit);
  }
  return <Dialog title={t("第一次获得「同行」")} onClose={() => finish(false)}
    footer={<>
      <button type="button" className="gi-btn gi-btn--paper" disabled={saving} onClick={() => finish(false)}>{t("知道了")}</button>
      <button type="button" className="gi-btn" disabled={saving} onClick={() => finish(true)}>{t("看看同行名单")}</button>
    </>}>
    <div className="gi-guide-welcome gi-accompany-welcome">
      <img src="/art/intro/attendant.webp" alt={t("爱莲娜")} />
      <p>{t("拿到「同行」啦！用它能发现许多神秘的新地点，还能去找见过的猎人。一定要好好利用哦！")}</p>
    </div>
    <div className="gi-accompany-how">
      <img src={thumbURL("1039", "normal")} alt={t("同行")} />
      <div>
        <strong>{t("魔法商店 → 咒语 → 同行")}</strong>
        <p>{t("不必等旅途条走满。选一个名字，或随机前往未探索之地。")}</p>
        <small>{t("查看名单不耗卡，确认出发才使用 1 张。")}</small>
      </div>
    </div>
  </Dialog>;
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
