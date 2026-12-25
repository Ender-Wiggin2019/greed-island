import { isTradeCard, makeTradeShelf, repriceTradeShelf, tradeDay } from "./trade-shelf.ts";

// S-series items are permanent entitlements, separate from the playable catalog.
export const TRADE_ITEMS = Object.freeze({
  S03: { name: "幻梦演武镜", en: "Dream Sparring Mirror", rank: "A", description: "获得后自动生效。在岩石荒地战斗场开启「梦境演练」，可与已结识对手无损模拟切磋（不耗咒语，不计实战战利品）。", price: 220 },
  S02: { name: "十连抽卡包解锁券", en: "Ten-Draw Pack Pass", rank: "B", description: "获得后自动生效。永久解锁魔法商店的十连抽卡包，每包从指定卡、道具卡和咒语卡中随机抽取 10 张。卡包需另购。", price: 680 },
  S01: { name: "天堂制造", en: "Made in Heaven", rank: "SS", description: "装备后，点击开包右上角的快进键，直接查看整包结果。可反复装备。", price: 1680 },
});

export const DREAM_MIRROR_ITEM_ID = "S03";
export const hasDreamMirror = (book) => book?.tradeShop?.stock?.[DREAM_MIRROR_ITEM_ID] === 1;

const PRICE_VERSION = 2;
export const tradeShelfReady = (shop, day) => shop?.day === day && shop.priceVersion === PRICE_VERSION;

const count = n => Number.isSafeInteger(n) && n > 0 ? n : 0;
export function normalizeTradeShop(raw) {
  const stock = {};
  for (const id of Object.keys(TRADE_ITEMS)) {
    // A legacy stack of tickets also unlocks the permanent pack.
    if (count(raw?.stock?.[id])) stock[id] = 1;
  }
  const offers = Array.isArray(raw?.offers) ? raw.offers.slice(0, 3)
    .filter(o => typeof o?.cardId === "string" && ["normal", "alt"].includes(o.variant) && count(o.price))
    .map(({ cardId, variant, price, sold }) => ({ cardId, variant, price, sold: Boolean(sold) })) : [];
  return {
    day: typeof raw?.day === "string" ? raw.day : "",
    revision: count(raw?.revision),
    priceVersion: count(raw?.priceVersion),
    offers,
    stock,
    heavenEquipped: Boolean(stock.S01 && raw?.heavenEquipped),
  };
}

function conflict(code, message) {
  throw Object.assign(new Error(message), { code, status: 409, isRuleError: true });
}

// The first visit freezes both draws and prices. A revision protects repeat requests.
export function tradeAction(route, input, { bookState, catalog, now, random, buffs, coins, severed }) {
  if (!bookState.islandMap?.unlocked || !bookState.islandMap?.unlockedSites?.includes("antokiba_trade")) {
    conflict("TRADE_LOCKED", "请先在岛屿旅途中发现安多奇拔交换店。");
  }
  const day = tradeDay(now);
  const shop = normalizeTradeShop(bookState.tradeShop);
  const { stock } = shop;
  let cost = 0;
  let card = null;
  let itemId = null;
  if (route === "trade/visit") {
    if (tradeShelfReady(shop, day)) return { changed: false };
    const slots = buffs.pipeline.slots;
    shop.offers = shop.day === day && shop.offers.length
      ? repriceTradeShelf(shop.offers, catalog, slots)
      : makeTradeShelf({ bookState: { ...bookState, severed }, catalog, now, random, slots });
    shop.day = day;
    shop.priceVersion = PRICE_VERSION;
  } else {
    if (input.revision !== shop.revision || input.day !== day || !tradeShelfReady(shop, day)) {
      conflict("TRADE_STALE", "货架已更新，请重新确认。");
    }
    const id = input.itemId;
    if (route === "trade/buy") {
      const offer = shop.offers.find(o => o.cardId === input.cardId && o.variant === input.variant);
      if (offer && !id && !offer.sold && catalog.some(c => c.id === offer.cardId && isTradeCard(c))) {
        cost = offer.price;
        card = { id: offer.cardId, variant: offer.variant };
        offer.sold = true;
      } else if (!input.cardId && typeof id === "string" && Object.hasOwn(TRADE_ITEMS, id) && !stock[id]) {
        cost = TRADE_ITEMS[id].price;
      } else {
        conflict("TRADE_UNAVAILABLE", "这件商品已售罄或未上架。");
      }
      if (input.expectedCost !== cost) conflict("TRADE_STALE", "货架已更新，请重新确认。");
      if (coins < cost) conflict("INSUFFICIENT_COINS", "金币不足，请稍候再来。");
      if (!card) {
        itemId = id;
        stock[itemId] = 1;
      }
    } else if (route === "trade/use" && id === "S01" && stock.S01) {
      shop.heavenEquipped = !shop.heavenEquipped;
    } else {
      conflict("TRADE_INVALID_ITEM", "没有可装备的道具。");
    }
  }
  shop.revision += 1;
  bookState.tradeShop = shop;
  return { changed: true, cost, card, itemId };
}
