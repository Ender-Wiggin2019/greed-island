import React, { useEffect, useState } from "react";
import "./edition-choice.css";

const fmt = (n) => Number(n || 0).toLocaleString("zh-CN");

function CardSummary({ card, Coin }) {
  if (card.server) return <>服务器存档</>;
  if (card.kind === "unreadable") return <>暂时无法读取，已暂停切换</>;
  if (card.kind === "empty") return <>尚未创建存档</>;
  return <>
    {card.name && <b>{card.name} · </b>}已收录 {card.uniqueCards} 种 · <Coin size="sm" /> {fmt(card.coins)}
    {card.updatedAt > 0 && <small>最近保存 {new Date(card.updatedAt).toLocaleString("zh-CN", {
      month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit",
    })}</small>}
  </>;
}

function GrantDetails({ legacy, Coin }) {
  const { grant, uniqueCards, altCards } = legacy;
  const bd = grant.breakdown;
  const parts = [
    ["基础礼金", bd.baseGrant], [`图鉴稀有度 · ${uniqueCards} 种`, bd.catalogRarityPart],
    [`全幅异画 · ${altCards} 种`, bd.altArtPart], ["重复卡 · 最多 160", bd.duplicatePart], [`余额 ${fmt(legacy.coins)} 的 20% · 最多 100`, bd.walletPart],
  ];
  return <div className="ed-gift">
    <div className="ed-total">
      <strong>V2 启程礼</strong>
      <strong><Coin size="lg" />{fmt(grant.total)}</strong>
    </div>
    <details>
      <summary>查看换算明细</summary>
      {parts.map(([label, amount]) => <div key={label}><span>{label}</span><b><Coin size="sm" /> +{fmt(amount)}</b></div>)}
      <small>合计最低 <Coin size="sm" /> {fmt(grant.minFloor)}，最高 <Coin size="sm" /> {fmt(grant.maxCap)}。仅首次加入时发放，不扣除 V1 金币。</small>
    </details>
  </div>;
}

/** Only the root launcher reads the other edition. The two clients receive
 * summaries, never the other game's writable API, credentials or profile. */
export default function EditionChoice({ Coin, onLater, beforeChange, revision }) {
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
    }, () => { if (active) setError("记忆卡读取失败，请重试。"); });
    return () => { active = false; };
  }, [editions, attempt, revision, onLater]);
  if (!editions) return null;
  const classic = editions.current === "v1";
  const next = classic ? "v2" : "v1";
  const target = cards?.[next];
  if (target?.kind === "reserved") return null;
  const creating = target?.kind === "empty" && !target.server;
  const unavailable = !target || (target.kind === "unreadable" && !target.server);
  const joining = classic && (creating || target?.unstarted);
  const gift = joining ? cards.legacy : null;
  const title = classic ? "V2 冒险版" : "V1 经典版";

  async function change() {
    if (busy || unavailable || beforeChange?.() === false) return;
    setBusy(true);
    setError("");
    try { await editions.change(cards); }
    catch (err) {
      setBusy(false);
      setError(err?.message || "暂时无法切换，请重试。");
      retry((n) => n + 1);
    }
  }

  return <section className={onLater ? "ed-choice ed-invite" : "ed-choice"} aria-label="版本与存档">
    {cards ? <>
      {!onLater && <div className="ed-saved">
        <strong>{classic ? "V1 经典版" : "V2 冒险版"} · 当前游玩</strong>
        <span><CardSummary card={cards[editions.current]} Coin={Coin} /></span>
      </div>}
      {joining ? <>
        <div className="ed-feature">
          <img src="/art/icons/book.webp" width="62" height="62" alt="" />
          <div><strong>V2 · 让藏卡加入冒险</strong>
            <p>把秘宝放进集卡书，收取金币、孵化奇兽。解锁新卡包，还能施放咒语，踏上岛屿旅途。</p>
          </div>
        </div>
        {gift && <GrantDetails legacy={gift} Coin={Coin} />}
      </> : <div className="ed-saved">
        <strong>{title}</strong>
        <span><CardSummary card={target} Coin={Coin} /></span>
      </div>}
      <p>{creating || joining
        ? (classic ? "V1 的藏卡和余额完整保留。V2 从新图鉴开始，两个版本独立保存。" : "将创建独立的经典版存档，V2 进度保留。")
        : "两版各自保存进度，切换不会覆盖存档或重复发放启程礼。"}</p>
      {onLater && <p>随时可从右上角「游戏设置与记忆卡」切换版本。</p>}
    </> : !error && <p role="status">正在读取存档…</p>}
    {error && <p role="alert">{error}</p>}
    <div className="ed-actions">
      {unavailable && (target || error)
        ? <button type="button" className="secondary" onClick={() => { setError(""); retry((n) => n + 1); }}>重新读取</button>
        : cards && <button type="button" className={onLater ? "gold-btn" : "secondary"} onClick={change} disabled={busy}>
          {busy ? "正在切换…" : joining && !creating ? "加入 V2 冒险版" : creating ? (classic ? "创建 V2 存档" : "创建 V1 存档") : `切换至 ${title}`}
        </button>}
      {onLater && <button type="button" className="secondary" onClick={onLater} disabled={busy}>继续游玩 V1</button>}
    </div>
  </section>;
}
