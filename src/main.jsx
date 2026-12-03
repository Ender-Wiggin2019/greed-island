import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createRoot } from "react-dom/client";
import {
  BarChart3,
  BookOpen,
  BookMarked,
  ChevronRight,
  CircleHelp,
  Crown,
  Layers3,
  MapPin,
  PackageOpen,
  Sparkles,
  Store,
  UserRound,
  Volume2,
  VolumeX,
} from "lucide-react";
import Pack, { Coin } from "./components/Pack";
import Dialog from "./components/Dialog";
import Auth from "./components/Auth";
import Opening from "./components/Opening";
import PoolDialog from "./components/PoolDialog";
import { Catalog, CardDetail } from "./components/Collection";
import { AmbientField } from "./components/AmbientField";
import IslandSettings from "./components/IslandSettings";
import PlayerLicense from "./components/PlayerLicense";
import { getStorageScope, subscribeConfig } from "./storage/config";
import AdminDashboard from "./components/AdminDashboard";
import { CardLanguageContext } from "./components/CardLanguagePicker";
import { CardFrameProvider } from "./card-frame";
import { localizeCard, readCardLanguage, writeCardLanguage } from "./card-language";
import { api, getGameMode, requestKey, series } from "./game";
import { getRarityTier } from "./utils/rarity";
import { installGestureGuards } from "./utils/gestures";
import {
  isSoundMuted,
  playClick,
  playCoinSpend,
  subscribeSound,
  toggleSoundMuted,
} from "./utils/sound";
import "./style.css";
import "./styles/island-identity.css";

const basePages = {
  shop: { title: "魔法商店", art: "shop" },
  book: { title: "集卡书", art: "book" },
  history: { title: "开包手札", art: "journal" },
  license: { title: "通行证", art: "passport" },
};

const validPages = new Set([...Object.keys(basePages), "admin"]);

const parsePage = () => {
  const hash = window.location.hash.slice(1).replace(/^\/+|\/+$/g, "");
  return validPages.has(hash) ? hash : "shop";
};

const stamp = (n) => (typeof n === "string" ? Date.parse(n) : Number(n));
const fmt = (n) => Number(n || 0).toLocaleString("zh-CN");
const asTime = (ms) =>
  [Math.floor(ms / 60000), Math.floor(ms / 1000) % 60]
    .map((v) => String(Math.max(0, v)).padStart(2, "0"))
    .join(":");

function Wordmark() {
  return (
    <a
      className="wordmark"
      href="#shop"
      aria-label="贪婪之岛魔法商店"
      onClick={() => playClick()}
    >
      <img className="island-wordmark" src="/art/brand/greed-island-256.webp"
        srcSet="/art/brand/greed-island-256.webp 256w, /art/brand/greed-island-512.webp 512w, /art/brand/greed-island-768.webp 768w"
        sizes="(max-width: 580px) 118px, 188px" width="188" height="43" alt="GREED ISLAND" />
    </a>
  );
}

function Game() {
  const [page, setPage] = useState(parsePage);
  const [rawCards, setCards] = useState([]);
  const [language, setLanguage] = useState(readCardLanguage);
  const cards = useMemo(
    () => rawCards.map((card) => localizeCard(card, language)),
    [rawCards, language],
  );
  const selectLanguage = useCallback((value) => {
    writeCardLanguage(value);
    setLanguage(value);
  }, []);

  const [packs, setPacks] = useState([]);
  const [session, setSession] = useState(null);
  const [collection, setCollection] = useState([]);
  const [history, setHistory] = useState([]);
  const [modal, setModal] = useState(null);
  const [detail, setDetail] = useState(null);
  const [opening, setOpening] = useState(null);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState("");
  const [init, setInit] = useState("loading");
  const [attempt, setAttempt] = useState(0);
  const [muted, setMuted] = useState(isSoundMuted);
  const [now, setNow] = useState(Date.now);

  const offset = useRef(0);
  const buyLock = useRef(false);
  const syncSeq = useRef(0);
  const lastIdentity = useRef(null);

  useEffect(() => installGestureGuards(), []);
  useEffect(() => subscribeSound(setMuted), []);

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
      const id = lastIdentity.current;
      const ver = syncSeq.current;
      try {
        const s = await api("auth/me");
        if (cancelled || buyLock.current || ver !== syncSeq.current) return;
        if (!s.user || s.user.id !== id) await refresh();
        else acceptSession(s);
      } catch {
        /* retain last server-confirmed balance until next tick */
      }
    }
    const wait = Number.isFinite(next)
      ? Math.max(800, next - Date.now() - offset.current + 250)
      : session.coinRate.intervalMs;
    const timer = setTimeout(sync, wait);
    const backup = setInterval(sync, 30000);
    document.addEventListener("visibilitychange", sync);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      clearInterval(backup);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [next, session?.user?.id, init, refresh, acceptSession]);

  const byId = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards]);
  const packsById = useMemo(() => new Map(packs.map((p) => [p.id, p])), [packs]);
  const owned = useMemo(
    () =>
      new Map(collection.map((c) => [c.card.id + "-" + c.variant, c.copies])),
    [collection],
  );

  const ownedTypes = useMemo(
    () =>
      new Set(
        collection.filter((c) => c.card.type !== "gm").map((c) => c.card.id),
      ).size,
    [collection],
  );
  const ownedAltTypes = useMemo(
    () =>
      new Set(
        collection
          .filter((c) => c.card.type !== "gm" && c.variant === "alt")
          .map((c) => c.card.id),
      ).size,
    [collection],
  );
  const collectibleCount = useMemo(
    () => cards.filter((c) => c.type !== "gm").length,
    [cards],
  );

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
    const storage = "gi:purchase:" + getStorageScope() + ":" + session.user.id + ":" + pack.id;
    const key = safeSessionStorage((s) => s.getItem(storage)) || requestKey();
    safeSessionStorage((s) => s.setItem(storage, key));
    try {
      const result = await api("packs/" + pack.id + "/open", {
        method: "POST",
        headers: { "Idempotency-Key": key },
        body: { expectedUserId: session.user.id },
      });
      safeSessionStorage((s) => s.removeItem(storage));
      playCoinSpend();
      setOpening(result);
      setSession((s) => ({ ...s, coins: result.coins }));
      await refresh();
    } catch (e) {
      if (e.code === "SESSION_CHANGED" || e.status === 401) {
        await refresh().catch(() => {});
      }
      if (e.status && e.status < 500) {
        safeSessionStorage((s) => s.removeItem(storage));
      }
      setError(e.message);
    } finally {
      buyLock.current = false;
      setBusy(null);
    }
  }

  const showDetail = useCallback((card, variant) => setDetail({ card, variant }), []);
  const close = useCallback(() => setModal(null), []);
  const closeOpening = useCallback(() => setOpening(null), []);

  const rate = session?.coinRate;
  const remaining = next == null ? 0 : Math.max(0, next - now);
  const coinProgress =
    rate?.intervalMs > 0
      ? Math.max(0, Math.min(1, 1 - remaining / rate.intervalMs))
      : 0;
  const bookPct =
    collectibleCount > 0
      ? Math.round((ownedTypes / collectibleCount) * 100)
      : 0;

  const navItems = useMemo(() => {
    const items = Object.entries(basePages);
    if (session?.user?.isAdmin) {
      items.push(["admin", { title: "管理看板", icon: BarChart3 }]);
    }
    return items;
  }, [session?.user?.isAdmin]);

  return (
    <CardLanguageContext.Provider value={{ language, selectLanguage }}>
      <div className="shell">
        <AmbientField paused={Boolean(opening || detail || modal)} />

        <header className="topbar">
          <div className="topbar-in">
            <Wordmark />
            <nav aria-label="主导航">
              {navItems.map(([id, { title, art, icon: Icon }]) => (
                <a
                  key={id}
                  href={"#" + id}
                  aria-current={page === id ? "page" : undefined}
                  onClick={() => playClick()}
                >
                  {art ? <img className="island-ui-icon" width="22" height="22" src={"/art/icons/" + art + ".webp"} alt="" /> : <Icon size={15} />}
                  <span>{title}</span>
                  {id === "book" && collectibleCount > 0 && (
                    <em className="nav-badge">{ownedTypes}</em>
                  )}
                </a>
              ))}
            </nav>

            <div className="user-actions">
              <button
                type="button"
                className="balance"
                title={
                  session
                    ? `金币余额 · 下次到账 ${asTime(remaining)}`
                    : "金币收入"
                }
                onClick={() => {
                  playClick();
                  setModal({ type: "wallet" });
                }}
                disabled={!session}
              >
                <Coin size="md" />
                <strong>{session ? fmt(session.coins) : "—"}</strong>
                {session && (
                  <span className="balance-tick" aria-hidden="true">
                    <svg viewBox="0 0 20 20">
                      <circle className="tick-bg" cx="10" cy="10" r="7.5" />
                      <circle
                        className="tick-fg"
                        cx="10"
                        cy="10"
                        r="7.5"
                        strokeDasharray={47.12}
                        strokeDashoffset={(47.12 * (1 - coinProgress)).toFixed(2)}
                      />
                    </svg>
                  </span>
                )}
              </button>

              <button
                type="button"
                className="hud-icon-btn"
                title={muted ? "开启游戏音效" : "静音游戏音效"}
                aria-label={muted ? "开启游戏音效" : "静音游戏音效"}
                onClick={() => toggleSoundMuted()}
              >
                {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
              </button>

              <button className="hud-icon-btn island-settings-btn" type="button" aria-label="游戏设置"
                title="游戏设置" disabled={Boolean(busy)} onClick={() => setModal({ type: "settings" })}>
                <img className="island-ui-icon" src="/art/icons/settings.webp" alt="" width="22" height="22" />
              </button>

              <button
                type="button"
                className={"access" + (session?.user?.isAdmin ? " is-admin" : "")}
                disabled={!session || Boolean(busy)}
                onClick={() => {
                  playClick();
                  setModal({ type: "auth" });
                }}
              >
                {session?.user?.isAdmin ? <Crown size={15} /> : <UserRound size={15} />}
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
                <div className="hero-glow" aria-hidden="true" />
                <div className="hero-copy">
                  <div className="location">
                    <MapPin size={12} /> 玛莎多拉 <i /> MASADORA
                  </div>
                  <h1 id="shop-heading">魔法商店</h1>
                  <p>
                    指尖撕开烫金封口，发掘 166 张未知的贪婪之岛秘宝、咒语与全幅浮雕异画。
                  </p>
                  <div className="hero-sign">
                    <span /> <b>GREED ISLAND</b> <i>✦</i> <b>MAGIC CARD SHOP</b>
                  </div>
                </div>
                {init === "ready" && (
                  <div className="hero-status-card">
                    <div className="hsc-row">
                      <span>集卡书发掘</span>
                      <strong>
                        {ownedTypes} / {collectibleCount}
                      </strong>
                    </div>
                    <div className="hsc-bar">
                      <i style={{ width: `${bookPct}%` }} />
                    </div>
                    <div className="hsc-foot">
                      <span>
                        <Sparkles size={11} /> 异画 {ownedAltTypes}
                      </span>
                      <a href="#book" onClick={() => playClick()}>
                        打开 BOOK ↗
                      </a>
                    </div>
                  </div>
                )}
              </section>

              <section className="inventory">
                <div className="section-header">
                  <div>
                    <div className="eyebrow">
                      <i /> BOOSTER PACK SHOWCASE
                    </div>
                    <h2>在售卡包</h2>
                  </div>
                  <button
                    type="button"
                    className="text-btn"
                    onClick={() => {
                      playClick();
                      setModal({ type: "guide" });
                    }}
                  >
                    <CircleHelp size={15} />
                    商店指南与稀有度说明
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
                        preview={(pack) => setModal({ type: "pool", pack })}
                      />
                    ))}
                  </div>
                )}
              </section>
            </>
          )}

          {init === "loading" && (
            <div role="status" className="loading">
              正在点亮玛莎多拉魔法灯火…
            </div>
          )}

          {error && (
            <div className="error-strip" role="alert">
              <span>{error}</span>
              <button
                type="button"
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
              <div className="strip-left">
                <img className="island-ui-icon" src="/art/icons/clock.webp" alt="" width="20" height="20" />
                <span>岛上津贴</span>
                <b>
                  每 {rate.intervalMs / 60000} 分钟自动结算 +{rate.amount} 金币（支持离线累积）
                </b>
              </div>
              <div className="strip-right">
                <span>下次到账</span>
                <time>{asTime(remaining)}</time>
              </div>
            </div>
          )}

          {init === "ready" && page === "book" && (
            <section className="inner-page book-page">
              <div className="book-hero-header">
                <div>
                  <div className="eyebrow">
                    <i /> GREED ISLAND · COLLECTOR BOOK
                  </div>
                  <h1>集卡书 · BOOK</h1>
                </div>

                <div className="book-stats-panel">
                  <div className="bsp-item">
                    <span className="bsp-label">
                      <BookMarked size={14} /> 图鉴发掘
                    </span>
                    <strong>
                      {ownedTypes} <small>/ {collectibleCount}</small>
                    </strong>
                    <div className="bsp-bar">
                      <i style={{ width: `${bookPct}%` }} />
                    </div>
                  </div>
                  <div className="bsp-divider" />
                  <div className="bsp-item bsp-alt">
                    <span className="bsp-label">
                      <Sparkles size={14} /> 全幅异画
                    </span>
                    <strong>
                      {ownedAltTypes} <small>/ {collectibleCount}</small>
                    </strong>
                  </div>
                </div>
              </div>

              <Catalog cards={cards} owned={owned} onDetail={showDetail} />
            </section>
          )}

          {init === "ready" && page === "license" && (
          <PlayerLicense user={session.user} cards={cards} collection={collection} />
        )}

        {init === "ready" && page === "history" && (
            <section className="inner-page">
              <div className="eyebrow">
                <i /> OPENING LEDGER
              </div>
              <div className="section-header">
                <h1>开包手札</h1>
                <span className="stat">共 {history.length} 次拆封记录</span>
              </div>
              {history.length === 0 ? (
                <div className="empty">
                  <PackageOpen />
                  <h3>还没有开包记录</h3>
                  <p>在魔法商店撕开第一包卡牌后，每一次收获都会铭刻于此。</p>
                  <a className="secondary" href="#shop">
                    前往魔法商店
                  </a>
                </div>
              ) : (
                <div className="history-list">
                  {history.map((o, i) => (
                    <article key={o.openingId ?? i} className={"ledger-row theme-" + o.pack.id}>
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
                        {o.cards.map((c, k) => {
                          const cardObj = byId.get(c.id) || {
                            ...c,
                            name: "未收录卡牌",
                            number: c.id,
                            rank: "—",
                            type: "item",
                          };
                          const tier = getRarityTier(cardObj);
                          return (
                            <button
                              key={k}
                              type="button"
                              className={
                                "ledger-chip " +
                                tier.key +
                                (c.variant === "alt" ? " is-alt" : "")
                              }
                              onClick={() => {
                                playClick();
                                showDetail(cardObj, c.variant);
                              }}
                            >
                              {c.variant === "alt" ? (
                                <img className="island-ui-icon" src="/art/icons/gem.webp" alt="" width="15" height="15" />
                              ) : tier.id === "mythic" ? (
                                <Crown size={12} />
                              ) : null}
                              <span className="lc-rank">{cardObj.rank}</span>
                              <span>{cardObj.name}</span>
                              {c.variant === "alt" && <em>异画</em>}
                              <ChevronRight size={12} />
                            </button>
                          );
                        })}
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          )}

          {init === "ready" && page === "admin" && (
            <AdminDashboard
              session={session}
              onOpenAuth={() => setModal({ type: "auth" })}
            />
          )}
        </main>

        <footer className="site-footer">
          <span>
            <img className="island-ui-icon" src="/art/icons/compass.webp" alt="" width="18" height="18" /> GREED ISLAND · MASADORA
          </span>
          <small>
            猎人 × 猎人 · 同人集卡游戏 ·{" "}
            <a href="#admin/debug" onClick={() => playClick()}>边框调试</a> ·{" "}
            <a href="#admin" onClick={() => playClick()}>
              管理看板
            </a>
          </small>
        </footer>

        {/* Full-Screen Booster Opening Stage */}
        {opening && (
          <Opening
            opening={opening}
            packConfig={packsById.get(opening.pack.id)}
            coins={session?.coins ?? 0}
            busy={Boolean(busy)}
            byId={byId}
            onBuyAgain={buy}
            onInspect={showDetail}
            onClose={closeOpening}
          />
        )}

        {/* Top-Layer Native <dialog> Modals */}
        {detail ? (
          <Dialog title="卡牌鉴赏档案" wide onClose={() => setDetail(null)}>
            <CardDetail
              key={detail.card.id + "-" + detail.variant}
              card={byId.get(detail.card.id) || detail.card}
              initialVariant={detail.variant}
              owned={owned}
            />
          </Dialog>
        ) : !opening && modal?.type === "settings" ? (
          <IslandSettings onClose={close} />
        ) : !opening && modal?.type === "auth" && session ? (
          <Auth user={session.user} local={getGameMode() === "local"} changed={refresh} onClose={close} />
        ) : !opening && modal?.type === "pool" ? (
          <PoolDialog
            pack={modal.pack}
            cards={cards}
            owned={owned}
            onClose={close}
          />
        ) : !opening && modal?.type === "wallet" && session ? (
          <Dialog title="金币钱包" onClose={close}>
            <div className="wallet-value">
              <Coin size="lg" />
              {fmt(session.coins)}
            </div>
            <p>
              每 {rate.intervalMs / 60000} 分钟自动到账 {rate.amount}{" "}
              金币（离线也会按整分钟累积）。下次到账还有 {asTime(remaining)}。
            </p>
          </Dialog>
        ) : !opening && modal?.type === "guide" ? (
          <Dialog title="玛莎多拉商店指南" onClose={close}>
            <div className="guide">
              <article>
                <Store />
                <div>
                  <h3>撕开烫金卡包</h3>
                  <p>
                    点击任意卡包即可购买进入拆包舞台。沿顶部封口横向滑动即可亲手撕开烫金箔，再逐张翻开 5 张卡牌，翻开后可点击单卡 3D 放大鉴赏。
                  </p>
                </div>
              </article>
              <article>
                <Crown />
                <div>
                  <h3>等级工艺与未知探索</h3>
                  <p>
                    未获得的卡牌与全幅异画在集卡书中均保持未知状态，唯有亲自开包发掘后才会点亮。按原作难度呈现五阶实时 WebGL 箔面折射工艺。
                  </p>
                </div>
              </article>
              <article>
                <Sparkles />
                <div>
                  <h3>双版并展与合并最稀有</h3>
                  <p>
                    若同时获得同一卡牌的通常版与全幅异画，集卡书默认按编号顺序并排展示两张；也可在顶部一键切换为「合并最稀有」仅展示最高规格。
                  </p>
                </div>
              </article>
              <article>
                <BookOpen />
                <div>
                  <h3>猎人通行证与集卡书</h3>
                  <p>
                    注册猎人通行证即可持久化保存进度；使用默认管理员账号 <b>Ender</b> 登录后可访问统计管理看板。
                  </p>
                </div>
              </article>
            </div>
          </Dialog>
        ) : null}
      </div>
    </CardLanguageContext.Provider>
  );
}

const FrameDebug = React.lazy(() => import("./components/FrameDebug"));

function isFrameDebug() {
  const route = (window.location.hash.slice(1) || window.location.pathname).replace(/^\/+|\/+$/g, "");
  return route === "admin/debug" || route === "debug";
}

function subscribeRoute(listener) {
  window.addEventListener("hashchange", listener);
  window.addEventListener("popstate", listener);
  return () => {
    window.removeEventListener("hashchange", listener);
    window.removeEventListener("popstate", listener);
  };
}

function AppEntry() {
  const debug = React.useSyncExternalStore(subscribeRoute, isFrameDebug);
  const scope = React.useSyncExternalStore(subscribeConfig, getStorageScope);
  return (
    <CardFrameProvider>
      {debug ? (
        <React.Suspense fallback={<main className="loading" role="status">正在打开边框调试…</main>}>
          <FrameDebug />
        </React.Suspense>
      ) : (
        <Game key={scope} />
      )}
    </CardFrameProvider>
  );
}

createRoot(document.getElementById("root")).render(<AppEntry />);
