import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createRoot } from "react-dom/client";
import {
  BookOpen,
  BookMarked,
  ChevronRight,
  CircleHelp,
  Clock3,
  Compass,
  Gem,
  History,
  Layers3,
  MapPin,
  PackageOpen,
  ScrollText,
  Store,
  UserRound,
} from "lucide-react";
import Pack, { Coin } from "./components/Pack";
import Dialog from "./components/Dialog";
import Auth from "./components/Auth";
import Opening from "./components/Opening";
import PoolDialog from "./components/PoolDialog";
import { Catalog, CardDetail } from "./components/Collection";
import { api, requestKey, series } from "./game";
import "./style.css";

const pages = {
  shop: { title: "魔法商店", icon: Store },
  book: { title: "集卡书", icon: BookOpen },
  history: { title: "开包记录", icon: History },
};
const parsePage = () =>
  Object.hasOwn(pages, window.location.hash.slice(1))
    ? window.location.hash.slice(1)
    : "shop";
const stamp = (n) => (typeof n === "string" ? Date.parse(n) : Number(n));
const fmt = (n) => Number(n || 0).toLocaleString("zh-CN");
const asTime = (ms) =>
  [Math.floor(ms / 60000), Math.floor(ms / 1000) % 60]
    .map((v) => String(Math.max(0, v)).padStart(2, "0"))
    .join(":");
function Wordmark() {
  return (
    <a className="wordmark" href="#shop" aria-label="贪婪之岛魔法商店">
      <img src="/compass.svg" alt="" />
      <div>
        <b>GREED ISLAND</b>
        <span>贪 婪 之 岛</span>
      </div>
    </a>
  );
}

function Game() {
  const [page, setPage] = useState(parsePage),
    [cards, setCards] = useState([]),
    [packs, setPacks] = useState([]),
    [session, setSession] = useState(null),
    [collection, setCollection] = useState([]),
    [history, setHistory] = useState([]);
  const [modal, setModal] = useState(null),
    [detail, setDetail] = useState(null),
    [opening, setOpening] = useState(null),
    [busy, setBusy] = useState(null),
    [error, setError] = useState(""),
    [init, setInit] = useState("loading"),
    [attempt, setAttempt] = useState(0);
  const [now, setNow] = useState(Date.now),
    offset = useRef(0),
    buyLock = useRef(false),
    syncSeq = useRef(0),
    lastIdentity = useRef(null);
  const acceptSession = useCallback((s) => {
    if (s.serverTime) offset.current = stamp(s.serverTime) - Date.now();
    setNow(Date.now() + offset.current);
    setSession(s);
    lastIdentity.current = s.user?.id;
  }, []);
  const refresh = useCallback(async () => {
    const seq = ++syncSeq.current;
    const state = await api("auth/me");
    const s = state.user ? state : await api("auth/guest", { method: "POST" });
    const [c, h] = await Promise.all([api("collection"), api("history")]);
    if (seq === syncSeq.current) {
      acceptSession(s);
      setCollection(c.cards);
      setHistory(h.openings);
    }
  }, [acceptSession]);
  useEffect(() => {
    let dead = false;
    setInit("loading");
    setError("");
    Promise.all([api("cards"), api("packs"), refresh()])
      .then(([c, p]) => {
        if (!dead) {
          setCards(c.cards);
          setPacks(p.packs);
          setInit("ready");
        }
      })
      .catch((e) => {
        if (!dead) {
          setError(e.message);
          setInit("error");
        }
      });
    return () => {
      dead = true;
    };
  }, [attempt, refresh]);
  useEffect(() => {
    const f = () => {
      setPage(parsePage());
      setModal(null);
      setDetail(null);
      setError("");
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", f);
    return () => window.removeEventListener("hashchange", f);
  }, []);
  useEffect(() => {
    if (!session) return;
    const tick = setInterval(() => setNow(Date.now() + offset.current), 1000);
    return () => clearInterval(tick);
  }, [Boolean(session)]);
  const next = session
    ? stamp(session.lastCoinAt) + session.coinRate.intervalMs
    : null;
  useEffect(() => {
    if (init !== "ready" || !session) return;
    let cancelled = false;
    async function sync() {
      if (buyLock.current || document.hidden) return;
      const id = lastIdentity.current,
        ver = syncSeq.current;
      try {
        const s = await api("auth/me");
        if (cancelled || buyLock.current || ver !== syncSeq.current) return;
        if (!s.user || s.user.id !== id) await refresh();
        else acceptSession(s);
      } catch {
        /* retain the last server-confirmed balance until the next tick */
      }
    }
    const wait = Number.isFinite(next)
      ? Math.max(800, next - Date.now() - offset.current + 250)
      : session.coinRate.intervalMs;
    const timer = setTimeout(sync, wait),
      backup = setInterval(sync, 30000);
    document.addEventListener("visibilitychange", sync);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      clearInterval(backup);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [next, session?.user?.id, init, refresh, acceptSession]);
  const byId = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards]);
  const owned = useMemo(
    () =>
      new Map(collection.map((c) => [c.card.id + "-" + c.variant, c.copies])),
    [collection],
  );
  const ownedTypes = new Set(
    collection.filter((c) => c.card.type !== "gm").map((c) => c.card.id),
  ).size;
  const collectibleCount = cards.filter((c) => c.type !== "gm").length;
  const safeSessionStorage = (fn) => {
    try {
      return fn(sessionStorage);
    } catch {
      return null;
    }
  };
  async function buy(pack) {
    if (buyLock.current || !session) return;
    buyLock.current = true;
    setBusy(pack.id);
    setError("");
    const storage = "gi:purchase:" + session.user.id + ":" + pack.id;
    const key = safeSessionStorage((s) => s.getItem(storage)) || requestKey();
    safeSessionStorage((s) => s.setItem(storage, key));
    try {
      const result = await api("packs/" + pack.id + "/open", {
        method: "POST",
        headers: { "Idempotency-Key": key },
        body: { expectedUserId: session.user.id },
      });
      safeSessionStorage((s) => s.removeItem(storage));
      setOpening(result);
      setSession((s) => ({ ...s, coins: result.coins }));
      await refresh();
    } catch (e) {
      if (e.code === "SESSION_CHANGED" || e.status === 401) await refresh().catch(() => {});
      if (e.status && e.status < 500)
        safeSessionStorage((s) => s.removeItem(storage));
      setError(e.message);
    } finally {
      buyLock.current = false;
      setBusy(null);
    }
  }
  const showDetail = (card, variant) => setDetail({ card, variant });
  const close = () => setModal(null);
  const rate = session?.coinRate,
    remaining = next == null ? 0 : Math.max(0, next - now);
  return (
    <div className="shell">
      <header className="topbar">
        <div className="topbar-in">
          <Wordmark />
          <nav aria-label="主导航">
            {Object.entries(pages).map(([id, { title, icon: I }]) => (
              <a
                key={id}
                href={"#" + id}
                aria-current={page === id ? "page" : undefined}
              >
                <I size={16} />
                {title}
              </a>
            ))}
          </nav>
          <div className="user-actions">
            <button
              className="balance"
              title="金币收入"
              onClick={() => setModal({ type: "wallet" })}
              disabled={!session}
            >
              <Coin />
              <strong>{session ? fmt(session.coins) : "—"}</strong>
            </button>
            <i className="nav-divider" />
            <button
              className="access"
              disabled={!session || busy}
              onClick={() => setModal({ type: "auth" })}
            >
              <UserRound size={16} />
              <span>
                {session?.user?.kind === "account"
                  ? session.user.username
                  : "游客登录"}
              </span>
            </button>
          </div>
        </div>
      </header>
      <main>
        {page === "shop" && (
          <>
            <section className="hero" aria-labelledby="shop-heading">
              <div className="corner tl" />
              <div className="corner tr" />
              <div className="corner bl" />
              <div className="corner br" />
              <div className="hero-copy">
                <div className="location">
                  <MapPin size={13} /> 玛莎多拉 <i /> MASADORA
                </div>
                <h1 id="shop-heading">魔法商店</h1>
                <p>挑选卡包，将贪婪之岛的珍藏收入集卡书。</p>
                <div className="hero-sign">
                  <span /> <b>GREED ISLAND</b> <i>✦</i> <b>MAGIC SHOP</b>
                </div>
              </div>
            </section>
            <section className="inventory">
              <div className="section-header">
                <div>
                  <div className="eyebrow">
                    <i /> BOOSTER PACKS
                  </div>
                  <h2>在售卡包</h2>
                </div>
                <button
                  className="text-btn"
                  onClick={() => setModal({ type: "guide" })}
                >
                  <CircleHelp size={15} />
                  商店指南
                </button>
              </div>
              {packs.length > 0 && (
                <div className="products">
                  {packs.map((p) => (
                    <Pack
                      key={p.id}
                      pack={p}
                      coins={session?.coins ?? 0}
                      busy={Boolean(busy) || !session}
                      pending={busy === p.id}
                      buy={buy}
                      preview={(p) => setModal({ type: "pool", pack: p })}
                    />
                  ))}
                </div>
              )}
            </section>
          </>
        )}
        {init === "loading" && (
          <div role="status" className="loading">
            正在翻阅商店账本…
          </div>
        )}
        {error && (
          <div className="error-strip" role="alert">
            <span>{error}</span>
            <button
              onClick={() =>
                init === "error" ? setAttempt((n) => n + 1) : setError("")
              }
            >
              {init === "error" ? "重新连接" : "关闭"}
            </button>
          </div>
        )}
        {init === "ready" && page === "shop" && (
          <div className="shop-strip">
            <div>
              <Clock3 size={19} />
              <span>岛上津贴</span>
              <b>
                每 {rate.intervalMs / 60000} 分钟 +{rate.amount} 金币
              </b>
            </div>
            <div>
              <span>下次到账</span>
              <time>{asTime(remaining)}</time>
            </div>
          </div>
        )}
        {init === "ready" && page === "book" && (
          <section className="inner-page">
            <div className="eyebrow">
              <i /> CARD BINDER
            </div>
            <div className="section-header">
              <h1>集卡书</h1>
              <span className="stat">
                <BookMarked size={17} />
                已收集 {ownedTypes} / {collectibleCount} 种可抽取卡
              </span>
            </div>
            <Catalog cards={cards} owned={owned} onDetail={showDetail} />
          </section>
        )}
        {init === "ready" && page === "history" && (
          <section className="inner-page">
            <div className="eyebrow">
              <i /> OPENING LOG
            </div>
            <div className="section-header">
              <h1>开包记录</h1>
              <span className="stat">{history.length} 条记录</span>
            </div>
            {history.length === 0 ? (
              <div className="empty">
                <PackageOpen />
                <h3>还没有开包记录</h3>
                <p>购买第一包卡牌后，可在这里回看抽取结果。</p>
                <a className="secondary" href="#shop">
                  前往魔法商店
                </a>
              </div>
            ) : (
              <div className="history-list">
                {history.map((o, i) => (
                  <article key={o.openingId ?? i}>
                    <div className="history-head">
                      <span>
                        <Layers3 size={15} />
                        <b>{series[o.pack.id]?.title || o.pack.name}</b>
                      </span>
                      <small>
                        {new Date(o.createdAt).toLocaleString("zh-CN")}
                      </small>
                    </div>
                    <div className="history-cards">
                      {o.cards.map((c, k) => (
                        <button
                          key={k}
                          onClick={() =>
                            showDetail(
                              c.name
                                ? c
                                : byId.get(c.id) || {
                                    ...c,
                                    name: "未收录卡牌",
                                    number: c.id,
                                  },
                              c.variant,
                            )
                          }
                        >
                          {c.variant === "alt" && <Gem size={13} />}{" "}
                          {byId.get(c.id)?.name || c.id}
                          {c.variant === "alt" ? " · 异画" : ""}
                          <ChevronRight size={12} />
                        </button>
                      ))}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        )}
      </main>
      <footer className="site-footer">
        <span>
          <Compass size={15} /> GREED ISLAND
        </span>
        <small>猎人 × 猎人 · 同人集卡游戏</small>
      </footer>
      {detail ? (
        <Dialog title="卡牌档案" wide onClose={() => setDetail(null)}>
          <CardDetail
            key={detail.card.id}
            card={detail.card}
            initialVariant={detail.variant}
            owned={owned}
          />
        </Dialog>
      ) : opening ? (
        <Opening
          opening={opening}
          byId={byId}
          onClose={() => setOpening(null)}
        />
      ) : modal?.type === "auth" && session ? (
        <Auth user={session.user} changed={refresh} onClose={close} />
      ) : modal?.type === "pool" ? (
        <PoolDialog
          pack={modal.pack}
          cards={cards}
          owned={owned}
          onClose={close}
        />
      ) : modal?.type === "wallet" && session ? (
        <Dialog title="金币钱包" onClose={close}>
          <div className="wallet-value">
            <Coin />
            {fmt(session.coins)}
          </div>
          <p>
            每 {rate.intervalMs / 60000} 分钟自动到账 {rate.amount}{" "}
            金币。下次到账还有 {asTime(remaining)}。
          </p>
        </Dialog>
      ) : modal?.type === "guide" ? (
        <Dialog title="商店指南" onClose={close}>
          <div className="guide">
            <article>
              <Store />
              <div>
                <h3>在玛莎多拉购买卡包</h3>
                <p>
                  点击卡包旁的眼睛查看卡池，购买后沿封口滑动，再逐张翻开卡牌。
                </p>
              </div>
            </article>
            <article>
              <ScrollText />
              <div>
                <h3>通常版与全幅异画</h3>
                <p>
                  每张卡均有两种构图。全幅异画更稀有，卡池中可查看每包的具体概率。
                </p>
              </div>
            </article>
            <article>
              <BookOpen />
              <div>
                <h3>保存你的集卡书</h3>
                <p>
                  游客可直接开包。使用猎人通行证注册，即可将当前金币、卡牌和开包记录存入账号。
                </p>
              </div>
            </article>
          </div>
        </Dialog>
      ) : null}
    </div>
  );
}
createRoot(document.getElementById("root")).render(<Game />);
