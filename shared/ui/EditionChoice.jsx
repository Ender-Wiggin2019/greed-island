import React, { useEffect, useState } from "react";
import { pickLang, useSharedLang } from "../i18n/ui.js";
import "./edition-choice.css";

const localeOf = (lang) => (lang === "ja" ? "ja-JP" : lang === "en" ? "en-US" : "zh-CN");
const fmt = (n, lang) => Number(n || 0).toLocaleString(localeOf(lang));

const COPY = {
  zh: {
    serverSave: "服务器存档",
    unreadable: "暂时无法读取，已暂停切换",
    empty: "尚未创建存档",
    collected: (n) => `已收录 ${n} 种`,
    savedAt: (dt) => `最近保存 ${dt}`,
    baseGrant: "基础礼金",
    catalogRarity: (n) => `图鉴稀有度 · ${n} 种`,
    altArt: (n) => `全幅异画 · ${n} 种`,
    duplicateCap: "重复卡 · 最多 160",
    walletPart: (n) => `余额 ${n} 的 20% · 最多 100`,
    v2Gift: "V2 启程礼",
    viewBreakdown: "查看换算明细",
    giftMin: "合计最低",
    giftMax: "，最高",
    giftNote: "。仅首次加入时发放，不扣除 V1 金币。",
    readFailed: "记忆卡读取失败，请重试。",
    v2Title: "V2 冒险版",
    v1Title: "V1 经典版",
    switchFailed: "暂时无法切换，请重试。",
    regionAria: "版本与存档",
    currentSuffix: " · 当前游玩",
    v2FeatureTitle: "V2 · 让藏卡加入冒险",
    v2FeatureBody: "把秘宝放进集卡书，收取金币、孵化奇兽。解锁新卡包，还能施放咒语，踏上岛屿旅途。",
    createV2Note: "V1 的藏卡和余额完整保留。V2 从新图鉴开始，两个版本独立保存。",
    createV1Note: "将创建独立的经典版存档，V2 进度保留。",
    switchBothNote: "两版各自保存进度，切换不会覆盖存档或重复发放启程礼。",
    switchHint: "随时可从右上角「游戏设置与记忆卡」切换版本。",
    reading: "正在读取存档…",
    reload: "重新读取",
    switching: "正在切换…",
    joinV2: "加入 V2 冒险版",
    createV2: "创建 V2 存档",
    createV1: "创建 V1 存档",
    switchTo: (title) => `切换至 ${title}`,
    stayV1: "继续游玩 V1",
  },
  ja: {
    serverSave: "サーバーセーブ",
    unreadable: "一時的に読み込めないため切り替えを停止中",
    empty: "セーブ未作成",
    collected: (n) => `収録 ${n} 種`,
    savedAt: (dt) => `最終保存 ${dt}`,
    baseGrant: "基本ボーナス",
    catalogRarity: (n) => `図鑑レア度 · ${n} 種`,
    altArt: (n) => `フルアート · ${n} 種`,
    duplicateCap: "重複カード · 最大 160",
    walletPart: (n) => `残高 ${n} の 20% · 最大 100`,
    v2Gift: "V2 旅立ちギフト",
    viewBreakdown: "換算内訳を見る",
    giftMin: "合計最低",
    giftMax: "、最大",
    giftNote: "。初回参加時のみ付与され、V1 コインは減りません。",
    readFailed: "メモリーカードの読み込みに失敗しました。再試行してください。",
    v2Title: "V2 アドベンチャー版",
    v1Title: "V1 クラシック版",
    switchFailed: "現在切り替えできません。再試行してください。",
    regionAria: "バージョンとセーブ",
    currentSuffix: " · プレイ中",
    v2FeatureTitle: "V2 · カードと共に冒険へ",
    v2FeatureBody: "秘宝を集カード帳に編成してコインを集め、奇獣を孵化。新パック解放や呪文発動で島の旅路へ出発しよう。",
    createV2Note: "V1 のカードと残高はそのまま保持されます。V2 は新しい図鑑から始まり、両バージョンは独立して保存されます。",
    createV1Note: "独立したクラシック版セーブを作成します。V2 の進行はそのまま残ります。",
    switchBothNote: "両バージョンの進行は別々に保存され、切り替えても上書きやギフト重複は起きません。",
    switchHint: "右上の「ゲーム設定＆メモリーカード」からいつでもバージョン切替できます。",
    reading: "セーブを読み込み中…",
    reload: "再読み込み",
    switching: "切り替え中…",
    joinV2: "V2 アドベンチャー版に参加",
    createV2: "V2 セーブを作成",
    createV1: "V1 セーブを作成",
    switchTo: (title) => `${title}へ切替`,
    stayV1: "V1 を続ける",
  },
  en: {
    serverSave: "Server save",
    unreadable: "Temporarily unreadable; switching paused",
    empty: "No save yet",
    collected: (n) => `${n} collected`,
    savedAt: (dt) => `Saved ${dt}`,
    baseGrant: "Base Bonus",
    catalogRarity: (n) => `Binder Rarity · ${n} cards`,
    altArt: (n) => `Full Art · ${n} cards`,
    duplicateCap: "Duplicates · up to 160",
    walletPart: (n) => `20% of ${n} balance · up to 100`,
    v2Gift: "V2 Departure Gift",
    viewBreakdown: "View breakdown",
    giftMin: "Minimum total",
    giftMax: ", max",
    giftNote: ". Granted once on first join—V1 coins are untouched.",
    readFailed: "Failed to read Memory Card. Please retry.",
    v2Title: "V2 Adventure",
    v1Title: "V1 Classic",
    switchFailed: "Unable to switch right now. Please retry.",
    regionAria: "Edition & Saves",
    currentSuffix: " · Current",
    v2FeatureTitle: "V2 · Bring Your Cards to Adventure",
    v2FeatureBody: "Slot treasures into your binder to earn coins and hatch rare beasts. Unlock new packs, cast spells, and journey across the island.",
    createV2Note: "Your V1 cards and balance stay completely intact. V2 starts a fresh binder, and both editions save independently.",
    createV1Note: "Creates a separate Classic edition save while keeping your V2 progress intact.",
    switchBothNote: "Both editions save independently—switching never overwrites saves or double-grants departure gifts.",
    switchHint: "Switch editions anytime from Settings & Memory Card at the top right.",
    reading: "Reading save data...",
    reload: "Retry Read",
    switching: "Switching...",
    joinV2: "Join V2 Adventure",
    createV2: "Create V2 Save",
    createV1: "Create V1 Save",
    switchTo: (title) => `Switch to ${title}`,
    stayV1: "Keep Playing V1",
  },
};

function CardSummary({ card, Coin, lang, c }) {
  if (card.server) return <>{c.serverSave}</>;
  if (card.kind === "unreadable") return <>{c.unreadable}</>;
  if (card.kind === "empty") return <>{c.empty}</>;
  return <>
    {card.name && <b>{card.name} · </b>}{c.collected(card.uniqueCards)} · <Coin size="sm" /> {fmt(card.coins, lang)}
    {card.updatedAt > 0 && <small>{c.savedAt(new Date(card.updatedAt).toLocaleString(localeOf(lang), {
      month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit",
    }))}</small>}
  </>;
}

function GrantDetails({ legacy, Coin, lang, c }) {
  const { grant, uniqueCards, altCards } = legacy;
  const bd = grant.breakdown;
  const parts = [
    [c.baseGrant, bd.baseGrant], [c.catalogRarity(uniqueCards), bd.catalogRarityPart],
    [c.altArt(altCards), bd.altArtPart], [c.duplicateCap, bd.duplicatePart], [c.walletPart(fmt(legacy.coins, lang)), bd.walletPart],
  ];
  return <div className="ed-gift">
    <div className="ed-total">
      <strong>{c.v2Gift}</strong>
      <strong><Coin size="lg" />{fmt(grant.total, lang)}</strong>
    </div>
    <details>
      <summary>{c.viewBreakdown}</summary>
      {parts.map(([label, amount]) => <div key={label}><span>{label}</span><b><Coin size="sm" /> +{fmt(amount, lang)}</b></div>)}
      <small>{c.giftMin} <Coin size="sm" /> {fmt(grant.minFloor, lang)}{c.giftMax} <Coin size="sm" /> {fmt(grant.maxCap, lang)}{c.giftNote}</small>
    </details>
  </div>;
}

/** Only the root launcher reads the other edition. The two clients receive
 * summaries, never the other game's writable API, credentials or profile. */
export default function EditionChoice({ Coin, onLater, beforeChange, revision, translateError = null, lang: explicitLang }) {
  const lang = useSharedLang(explicitLang);
  const c = pickLang(lang, COPY);
  const trErr = (msg) => (typeof translateError === "function" ? translateError(msg) : msg);
  const editions = typeof window !== "undefined" && window.giEditions;
  const [cards, setCards] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [attempt, retry] = useState(0);
  useEffect(() => {
    if (!editions) return;
    let active = true;
    setCards(null);
    editions.inspect().then((result) => {
      if (!active) return;
      setCards(result);
    }, () => { if (active) setError(c.readFailed); });
    return () => { active = false; };
  }, [editions, attempt, revision, onLater, c.readFailed]);
  if (!editions) return null;
  const classic = editions.current === "v1";
  const next = classic ? "v2" : "v1";
  const target = cards?.[next];
  if (target?.kind === "reserved") return null;
  const creating = target?.kind === "empty" && !target.server;
  const unavailable = !target || (target.kind === "unreadable" && !target.server);
  const joining = classic && (creating || target?.unstarted);
  const gift = joining ? cards.legacy : null;
  const title = classic ? c.v2Title : c.v1Title;

  async function change() {
    if (busy || unavailable || beforeChange?.() === false) return;
    setBusy(true);
    setError("");
    try { await editions.change(cards); }
    catch (err) {
      setBusy(false);
      setError(err?.message ? trErr(err.message) : c.switchFailed);
      retry((n) => n + 1);
    }
  }

  return <section className={onLater ? "ed-choice ed-invite" : "ed-choice"} aria-label={c.regionAria}>
    {cards ? <>
      {!onLater && <div className="ed-saved">
        <strong>{classic ? c.v1Title : c.v2Title}{c.currentSuffix}</strong>
        <span><CardSummary card={cards[editions.current]} Coin={Coin} lang={lang} c={c} /></span>
      </div>}
      {joining ? <>
        <div className="ed-feature">
          <img src="/art/icons/book.webp" width="62" height="62" alt="" />
          <div><strong>{c.v2FeatureTitle}</strong>
            <p>{c.v2FeatureBody}</p>
          </div>
        </div>
        {gift && <GrantDetails legacy={gift} Coin={Coin} lang={lang} c={c} />}
      </> : <div className="ed-saved">
        <strong>{title}</strong>
        <span><CardSummary card={target} Coin={Coin} lang={lang} c={c} /></span>
      </div>}
      <p>{creating || joining
        ? (classic ? c.createV2Note : c.createV1Note)
        : c.switchBothNote}</p>
      {onLater && <p>{c.switchHint}</p>}
    </> : !error && <p role="status">{c.reading}</p>}
    {error && <p role="alert">{error}</p>}
    <div className="ed-actions">
      {unavailable && (target || error)
        ? <button type="button" className="secondary" onClick={() => { setError(""); retry((n) => n + 1); }}>{c.reload}</button>
        : cards && <button type="button" className={onLater ? "gold-btn" : "secondary"} onClick={change} disabled={busy}>
          {busy ? c.switching : joining && !creating ? c.joinV2 : creating ? (classic ? c.createV2 : c.createV1) : c.switchTo(title)}
        </button>}
      {onLater && <button type="button" className="secondary" onClick={onLater} disabled={busy}>{c.stayV1}</button>}
    </div>
  </section>;
}
