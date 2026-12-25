import React, { useEffect, useRef, useState } from "react";
import { assetUrl } from "../../shared/pwa/assets.js";
import { TRADE_ITEMS, tradeShelfReady } from "../domain/trade-shop.js";
import { tradeDay, nextTradeReset } from "../domain/trade-shelf.ts";
import { useI18n } from "../i18n/react.jsx";
import { TEN_DRAW_PACK } from "../game-rules.js";
import { ILLUSTRATED_CARD_BACK_URL } from "../card-frames.js";
import { playClick, playCoinSpend, playCardFlip } from "../utils/sound";
import CardFace from "./CardFace";
import { AdvCardBackGlyph, TradeReturnGlyph } from "./IslandGlyphs";
import { Coins } from "./Coin";
import Dialog from "./Dialog";
import "../styles/trade-shop.css";

const art = id => assetUrl("/art/trade/" + id + ".webp");
const products = Object.entries(TRADE_ITEMS);
const summaries = {
  S01: "永久装备 · 开包快进",
  S02: "永久解锁全卡池十连",
  S03: "永久解锁 · 梦境模拟演练",
};
const timer = ms => [3600, 60, 1].map(n => String(Math.floor(ms / 1000 / n) % 60).padStart(2, "0")).join(":");

// Reuse the exact printed backs from the opening stage, including on the map.
export function AntokibaScene() {
  return (
    <div className="trade-scene" aria-hidden="true">
      <img src={art("banner")} alt="" draggable="false" />
      <div className="trade-spread">
        {[0, 1, 2].map(i => <img key={i} src={ILLUSTRATED_CARD_BACK_URL} alt="" draggable="false" />)}
      </div>
    </div>
  );
}

function TradeDetail({ view, onClose, onSubmit, busy, error, shop, coins, byId, onGoToPack, onGoToArena }) {
  const { lang, t } = useI18n();
  const { itemId, offer, received, use, reward } = view;
  const item = TRADE_ITEMS[itemId];
  const cost = offer?.price ?? item?.price;
  const card = item ? {
    ...item, id: itemId, number: itemId, type: "item", language: lang,
    name: t(item.name), description: t(item.description),
  } : byId.get((offer || reward)?.cardId);
  const variant = (offer || reward)?.variant || "normal";
  const buy = !received && !use;
  const sold = offer && shop.offers.find(o => o.cardId === offer.cardId)?.sold;
  const canUse = !buy && item && shop.stock[itemId];
  const pass = itemId === "S02";
  const mirror = itemId === "S03";
  const action = pass ? "去魔法商店选购" : mirror ? "前往梦境演练" : shop.heavenEquipped ? "卸下" : "装备";
  const title = received ? t(pass ? "十连抽卡包已永久解锁" : mirror ? "梦境演练已永久开启" : "交易成功") : use ? t("我的道具") : t("确认购买");
  function doUse() {
    if (pass) onGoToPack();
    else if (mirror) onGoToArena?.();
    else onSubmit("trade/use", { itemId });
  }
  return (
    <Dialog title={title} className="trade-dialog" onClose={busy ? undefined : onClose}
      footer={<>
        {error && <span className="trade-error" role="alert">{error}</span>}
        {buy ? <>
          <span className="trade-wallet">{t("余额")} <Coins value={coins} /></span>
          <button className="gi-btn" type="button" disabled={busy || coins < cost || sold}
            onClick={() => onSubmit("trade/buy", { itemId, cardId: offer?.cardId, variant: offer?.variant, expectedCost: cost })}>
            {t(sold ? "已售罄" : coins < cost ? "金币不足" : (pass || mirror) ? "永久解锁" : "购买")} <Coins value={cost} />
          </button>
        </> : <>
          <button type="button" className="gi-btn gi-btn--night" disabled={busy} onClick={onClose}>{t("返回交换店")}</button>
          {canUse && <button type="button" className="gi-btn" disabled={busy} onClick={doUse}>{t(action)}</button>}
        </>}
      </>}>
      {card ? (
        <div className="trade-inspect" key={card.id}>
          <div className="trade-inspect-card"><CardFace card={card} variant={variant} tilt autoShimmer /></div>
          <h3>{card.name}</h3>
          <p>{item ? t(item.description) : t(variant === "alt" ? "全幅异画" : "通常版")}</p>
          {pass && <div className="trade-pack-price">{t("卡包原价")} <Coins value={TEN_DRAW_PACK.cost} /> {t("每包 10 张")}</div>}
          {view.series?.map(r => <p key={r.seriesId}>{t("系列收齐 · 额外获得全幅异画")} {byId.get(r.cardId)?.name}</p>)}
        </div>
      ) : null}
    </Dialog>
  );
}

export default function TradeShop({ userId, book, byId, now, coins, onAction, onGoToPack, onGoToArena, onSeries, onClose }) {
  const { t, tx } = useI18n();
  const [view, setView] = useState(null);
  const [issue, setIssue] = useState("");
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);
  const lock = useRef(false);
  const day = tradeDay(now);
  const shop = book.tradeShop;
  const ready = tradeShelfReady(shop, day);
  const stock = shop?.stock || {};

  useEffect(() => {
    if (ready) return;
    let cancelled = false;
    setView(v => v?.received ? v : null);
    setIssue("");
    onAction("trade/visit", { expectedUserId: userId }, null, { quiet: true })
      .catch(e => { if (!cancelled) setIssue(e.message); });
    return () => { cancelled = true; };
  }, [day, ready, onAction, userId, retry]);

  function inspect(next) {
    playClick();
    setIssue("");
    setView({ ...next, revision: shop.revision });
  }

  function close() {
    if (view?.series?.length) onSeries(view.series);
    setView(null);
    setIssue("");
  }

  async function submit(route, params) {
    if (!ready || lock.current) return;
    lock.current = true;
    setBusy(true);
    setIssue("");
    try {
      const result = await onAction(route, {
        ...params, day, revision: view.revision, expectedUserId: userId,
      }, null, { quiet: true });
      if (result.coinDelta < 0) playCoinSpend();
      else playCardFlip();
      const next = result.session.bookState.tradeShop;
      const draw = result.cards?.[0];
      if (params.itemId === "S01" && route === "trade/use") {
        setView(null);
      } else {
        setView({
          revision: next.revision, received: true, itemId: result.itemId,
          reward: draw && { cardId: draw.id, variant: draw.variant },
          series: result.seriesCompletionRewards,
        });
      }
    } catch (e) {
      setIssue(e.message);
      if (e.code === "TRADE_STALE") setView(null);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return (
    <section className="trade-page">
      <div className="trade-hero">
        <AntokibaScene />
        <div className="trade-heading">
          <button type="button" onClick={() => { playClick(); onClose(); }}><TradeReturnGlyph />{t("返回地图")}</button>
          <span>ANTOKIBA</span>
          <h1 className="gi-title">{t("安多奇拔交换店")}</h1>
        </div>
      </div>
      {issue && !view && <p className="trade-notice" role="alert">{tx(issue)} {!ready &&
        <button type="button" className="gi-btn gi-btn--sm" onClick={() => setRetry(n => n + 1)}>{t("重试")}</button>}</p>}
      {!ready && !issue && <p role="status">{t("店主正在摆货…")}</p>}
      {ready && <>
        <div className="trade-counter">
          <section className="trade-daily gi-panel">
            <header>
              <h2><AdvCardBackGlyph size={24} />{t("今日单卡")}</h2>
              <span className="trade-clock">{t("换货倒计时")} <b>{timer(nextTradeReset(now) - now)}</b></span>
            </header>
            <div className="trade-shelf">
              {shop.offers.map(offer => {
                const { cardId, variant, sold, price } = offer;
                const card = byId.get(cardId);
                if (!card) return null;
                const alt = variant === "alt";
                const fresh = !(alt ? book.catalogAltUnlocked : book.catalogUnlocked).includes(cardId);
                return (
                  <button type="button" key={cardId} className={"trade-single" + (alt ? " is-full" : "")}
                    disabled={sold || busy} onClick={() => inspect({ offer })}>
                    <div className="trade-face">
                      <CardFace card={card} variant={variant} thumbnail lite />
                      {sold && <em>{t("已售罄")}</em>}
                    </div>
                    <strong>{card.name}</strong>
                    <span className="trade-edition">{t(alt ? "全幅异画" : "通常版")}{fresh && !sold && <i>{t("未收录")}</i>}</span>
                    <span className="gi-btn gi-btn--sm">{sold ? t("已售罄") : <Coins value={price} size="sm" />}</span>
                  </button>
                );
              })}
            </div>
          </section>
          <section className="trade-items gi-paper">
            <header>
              <h2><img src={assetUrl("/art/icons/trade.webp")} alt="" width="24" height="24" />{t("道具商店")}</h2>
              <div className="trade-balance">{t("余额")} <Coins value={coins} size="sm" /></div>
            </header>
            {products.map(([id, item]) => {
              const owned = Boolean(stock[id]);
              const status = id === "S02" || id === "S03" ? "已解锁" : shop.heavenEquipped ? "已装备" : "装备";
              return (
                <button type="button" className="trade-product" key={id} disabled={busy}
                  onClick={() => inspect({ itemId: id, use: owned })}>
                  <img className="trade-art" src={art(id)} alt="" />
                  <span>
                    <strong>{t(item.name)}</strong>
                    <small>{id} · {t(summaries[id])}</small>
                    {id === "S02" && <small className="trade-unit-price">{t("卡包原价")} <Coins value={TEN_DRAW_PACK.cost} size="sm" /></small>}
                  </span>
                  <span className="gi-btn gi-btn--sm">
                    {owned ? t(status) : <Coins value={item.price} size="sm" />}
                  </span>
                </button>
              );
            })}
            <p>{t("S 系列单独保管，不占指定口袋，不计入全收集。")}</p>
          </section>
        </div>
        {view && <TradeDetail view={view} onClose={close} onSubmit={submit} busy={busy} error={tx(issue)}
          shop={shop} byId={byId} coins={coins} onGoToPack={onGoToPack} onGoToArena={onGoToArena} />}
      </>}
    </section>
  );
}
