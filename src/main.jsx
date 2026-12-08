import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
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
  Music,
  PackageOpen,
  Sparkles,
  Store,
  UserRound,
  Volume2,
  VolumeX,
} from "lucide-react";
import PackCounter, { Coin } from "./components/Pack";
import Dialog from "./components/Dialog";
import Auth from "./components/Auth";
import Opening from "./components/Opening";
import PoolDialog from "./components/PoolDialog";
import LuckDock from "./components/LuckDock";
import BookDeckDock from "./components/BookDeckDock";
import BookStage from "./components/BookStage";
import BetaMigrationDialog from "./components/BetaMigrationDialog";
import VersionGateDialog from "./components/VersionGateDialog";
import { HelpSealGlyph } from "./components/IslandGlyphs";
import HelpPage from "../shared/ui/HelpPage.jsx";
import UpdateToast from "../shared/ui/UpdateToast.jsx";
import { AnnouncementDialog } from "../shared/ui/Announcements.jsx";
import { StorageAlert, VolatileBanner } from "../shared/ui/StorageNotices.jsx";
import { markAnnouncementsSeen, sortAnnouncements, unreadAnnouncements } from "../shared/ui/announcements.js";
import { assetUrl } from "../shared/pwa/assets.js";
import {
  createPrefetcher,
  isUpdateReady,
  loadPrefetchList,
  registerServiceWorker,
  requestPersistentStorageOnce,
  subscribeUpdateReady,
} from "../shared/pwa/client.js";
import { ANNOUNCEMENTS, ANNOUNCEMENTS_SEEN_KEY } from "./announcements";
import { copyTextToClipboard } from "./utils/share-export";
import PlayGuideBanner from "./components/PlayGuideBanner";
import RiskDiceStage, { getLiveDice } from "./components/RiskDiceStage";
import { Catalog, CardDetail } from "./components/Collection";
import { preloadBookArt } from "./components/BookCover";
import { AmbientField } from "./components/AmbientField";
import IslandSettings from "./components/IslandSettings";
import PlayerLicense from "./components/PlayerLicense";
import {
  formatPocketTime,
  getLivePocket,
  ToraemonPocketBar,
  ToraemonWalletDialog,
} from "./components/ToraemonPocket";
import {
  MILESTONE_PACKS,
  RISK_DICE_CARD_ID,
  STARTER_CARD_ID,
} from "./game-rules";
import { getStorageScope, subscribeConfig } from "./storage/config";
import {
  captureCurrentArchive,
  importCloudSave,
  joinFromLegacyV1,
  legacyJoinStatus,
  localStorageHealth,
  peekLegacyV1Save,
  peekLocalProgress,
} from "./storage/game-api";
import { autoSlotDue, writeAutoSlot } from "./storage/memory-slots";
import { noteRarePullForBackup, readBackupMeta } from "./storage/save-archive";
import AdminDashboard from "./components/AdminDashboard";
import RecoveryPage from "./components/RecoveryPage";
import { CardLanguageContext } from "./components/CardLanguagePicker";
import { CardFrameProvider, useCardFrame } from "./card-frame";
import { localizeCard, readCardLanguage, writeCardLanguage } from "./card-language";
import { api, displayURL, getGameMode, requestKey, series, thumbURL } from "./game";
import {
  getOpeningAssetKey,
  getOpeningAssetUrls,
  preloadCoreOpeningAssets,
  preloadOpeningAssets,
  releaseOpeningAssetRefs,
} from "./utils/opening-assets";
import { getRarityTier } from "./utils/rarity";
import { getStoryProgress } from "./utils/story-collections";
import { includeOpeningInCollection } from "./utils/collection";
import { installGestureGuards } from "./utils/gestures";
import {
  isMusicMuted,
  isSoundMuted,
  playClick,
  preloadBookVoice,
  playCoinClaim,
  playCoinSpend,
  setMusicScene,
  subscribeMusic,
  subscribeSound,
  toggleMusicMuted,
  toggleSoundMuted,
} from "./utils/sound";
import "./style.css";
import "./styles/island-identity.css";
import "../shared/ui/memory-card.css";
import "./styles/edition-gate.css";

const basePages = {
  shop: { title: "魔法商店", art: "shop" },
  book: { title: "Book!", art: "compass" },
  album: { title: "集卡册", art: "book" },
  history: { title: "开包手札", art: "journal" },
  license: { title: "通行证", art: "passport" },
};

const validPages = new Set([...Object.keys(basePages), "admin", "recover", "help"]);

const parsePage = () => {
  const hash = window.location.hash.slice(1).replace(/^\/+|\/+$/g, "");
  if (hash.startsWith("license/series/")) return "license";
  return validPages.has(hash) ? hash : "shop";
};

if (parsePage() === "album") preloadBookArt();

// Offline shell + content-addressed art cache (production builds only).
registerServiceWorker({ base: import.meta.env.BASE_URL, enabled: import.meta.env.PROD });
const artPrefetcher = createPrefetcher();
const SORTED_ANNOUNCEMENTS = sortAnnouncements(ANNOUNCEMENTS);
if (parsePage() === "book") preloadBookVoice();

const stamp = (n) => (typeof n === "string" ? Date.parse(n) : Number(n));
const fmt = (n) => Number(n || 0).toLocaleString("zh-CN");
const asTime = (ms) =>
  [Math.floor(ms / 60000), Math.floor(ms / 1000) % 60]
    .map((v) => String(Math.max(0, v)).padStart(2, "0"))
    .join(":");

const pendingOpeningStorageKey = (scope, userId, packId) =>
  "gi:pending-opening:" + scope + ":" + userId + ":" + packId;

const openingKeyOf = getOpeningAssetKey;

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
  const { frame } = useCardFrame();
  const [page, setPage] = useState(parsePage);
  const lastNonBookPage = useRef(parsePage() === "book" ? "shop" : parsePage());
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
  const [recentFloorEvent, setRecentFloorEvent] = useState(null);
  const [recentSettlement, setRecentSettlement] = useState(null);
  const [diceStageOpen, setDiceStageOpen] = useState(false);
  const [heldWelcomeCoins, setHeldWelcomeCoins] = useState(0);
  const [preloadState, setPreloadState] = useState(null);
  const [busy, setBusy] = useState(null);
  const [claimingPocket, setClaimingPocket] = useState(false);
  const [lastClaim, setLastClaim] = useState(null);
  const [error, setError] = useState("");
  const [init, setInit] = useState("loading");
  const [attempt, setAttempt] = useState(0);
  const [muted, setMuted] = useState(isSoundMuted);
  const [musicMuted, setMusicMutedState] = useState(isMusicMuted);
  const [backupMeta, setBackupMeta] = useState(readBackupMeta);
  const [localSaveCandidate, setLocalSaveCandidate] = useState(null);
  const [localSaveChecked, setLocalSaveChecked] = useState(() => getGameMode() === "local");
  const [syncingLocalSave, setSyncingLocalSave] = useState(false);
  // Boot-time storage trouble (unreadable / tampered memory card). Never
  // silently start a blank save on top of a save we merely failed to read.
  const [storageBlock, setStorageBlock] = useState(null);
  const [volatileStorage, setVolatileStorage] = useState(false);
  // First-edition (v1) save on this origin: idle -> checking -> pending|none|joined
  const [legacyGate, setLegacyGate] = useState({ status: "idle", legacy: null, userId: null });
  const [now, setNow] = useState(Date.now);
  const [unreadNotices, setUnreadNotices] = useState(() => unreadAnnouncements(SORTED_ANNOUNCEMENTS, ANNOUNCEMENTS_SEEN_KEY));
  const [updateDismissed, setUpdateDismissed] = useState(false);
  const updateReady = useSyncExternalStore(subscribeUpdateReady, isUpdateReady);

  const offset = useRef(0);
  const buyLock = useRef(false);
  const claimLock = useRef(false);
  const starterLock = useRef(false);
  const starterTriggeredRef = useRef({});
  const milestoneLock = useRef(false);
  const milestoneTriggeredRef = useRef({});
  const syncSeq = useRef(0);
  const lastIdentity = useRef(null);
  const openingPreloadRef = useRef({ seq: 0, key: null, controller: null });
  const pendingOpeningStorageRef = useRef(null);

  useEffect(() => installGestureGuards(), []);
  useEffect(() => subscribeSound(setMuted), []);
  useEffect(() => subscribeMusic(setMusicMutedState), []);

  useEffect(() => {
    if (page === "book" || page === "album") setMusicScene("book");
    else setMusicScene("shop");
  }, [page]);

  // Proactively prewarm all 4 booster packs, card back, frames, coin sprite & A-22 art!
  useEffect(() => {
    preloadCoreOpeningAssets({
      frame,
      includeStarter: Boolean(session && !session.starterClaimed),
    });
  }, [frame, session?.starterClaimed]);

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
          setStorageBlock(e?.code === "STORAGE_UNREADABLE" || e?.code === "SAVE_TAMPERED" ? { code: e.code, message: e.message } : null);
          setError(e.message);
          setInit("error");
        }
      });
    return () => {
      dead = true;
    };
  }, [attempt, refresh]);

  useEffect(() => {
    if (init === "ready") setStorageBlock(null);
  }, [init]);

  const startFreshMemoryCard = useCallback(async () => {
    playClick();
    try {
      await api("auth/guest", { method: "POST", body: { acceptFreshCard: true } });
      setStorageBlock(null);
      setError("");
      setAttempt((n) => n + 1);
    } catch (e) {
      setError(e?.message || "新建记忆卡失败。");
    }
  }, []);

  // Warn loudly when this browser cannot keep any data at all (blocked
  // storage / some in-app browsers): a refresh would wipe the run.
  useEffect(() => {
    if (init !== "ready" || getGameMode() !== "local") return;
    let cancelled = false;
    localStorageHealth()
      .then((h) => { if (!cancelled) setVolatileStorage(Boolean(h?.probe?.volatile)); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [init]);

  useEffect(() => {
    if (!session) return;
    const tick = setInterval(() => setNow(Date.now() + offset.current), 1000);
    return () => clearInterval(tick);
  }, [Boolean(session)]);

  const nextPocket = session?.pocket?.nextChargeAt
    ? stamp(session.pocket.nextChargeAt)
    : null;
  const nextDice = session?.dice?.ownsDice && session?.dice?.nextChargeAt
    ? stamp(session.dice.nextChargeAt)
    : null;
  const next = Number.isFinite(nextPocket) && Number.isFinite(nextDice)
    ? Math.min(nextPocket, nextDice)
    : Number.isFinite(nextPocket)
      ? nextPocket
      : nextDice;

  useEffect(() => {
    if (init !== "ready" || !session) return;
    let cancelled = false;
    async function sync() {
      if (buyLock.current || claimLock.current || starterLock.current || milestoneLock.current || document.hidden) return;
      const id = lastIdentity.current;
      const ver = syncSeq.current;
      try {
        const s = await api("auth/me");
        if (cancelled || buyLock.current || claimLock.current || starterLock.current || milestoneLock.current || ver !== syncSeq.current) return;
        if (!s.user || s.user.id !== id) await refresh();
        else acceptSession(s);
      } catch {
        /* retain last server-confirmed balance until next tick */
      }
    }
    const timer = Number.isFinite(next)
      ? setTimeout(sync, Math.max(1000, next - Date.now() - offset.current + 300))
      : null;
    const backup = setInterval(sync, 30000);
    document.addEventListener("visibilitychange", sync);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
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

  const ownedCardIds = useMemo(
    () => new Set(collection.filter(({ card }) => card.type !== "gm").map(({ card }) => card.id)),
    [collection],
  );
  const ownedTypes = ownedCardIds.size;
  const storyProgress = useMemo(() => getStoryProgress(ownedCardIds), [ownedCardIds]);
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

  const recordConfirmedOpening = useCallback((result) => {
    const userId = session?.user?.id;
    const packId = result?.pack?.id;
    if (!userId || packId == null) return;
    const storage = pendingOpeningStorageKey(getStorageScope(), userId, packId);
    const payload = JSON.stringify({ opening: result });
    safeSessionStorage((s) => s.setItem(storage, payload));
    pendingOpeningStorageRef.current = storage;
    if (lastIdentity.current === userId) {
      setCollection((previous) => includeOpeningInCollection(previous, result));
    }
  }, [session?.user?.id]);

  const clearPendingOpening = useCallback(() => {
    const storage = pendingOpeningStorageRef.current;
    if (storage) safeSessionStorage((s) => s.removeItem(storage));
    pendingOpeningStorageRef.current = null;
  }, []);

  const startOpeningPreload = useCallback((result) => {
    const key = openingKeyOf(result);
    const previous = openingPreloadRef.current;
    previous.controller?.abort();
    if (previous.key && previous.key !== key) releaseOpeningAssetRefs(previous.key);
    const controller = typeof AbortController === "function"
      ? new AbortController()
      : null;
    const seq = previous.seq + 1;
    openingPreloadRef.current = { seq, key, controller };
    const total = getOpeningAssetUrls(result, { frame }).length;
    setPreloadState({
      openingKey: key,
      frame,
      status: "loading",
      loaded: 0,
      total,
      error: null,
      failedUrls: [],
    });

    preloadOpeningAssets(result, {
      frame,
      signal: controller?.signal,
      onProgress: ({ completed }) => {
        const current = openingPreloadRef.current;
        if (current.seq !== seq || current.key !== key) return;
        setPreloadState((previousState) => ({
          ...previousState,
          openingKey: key,
          status: "loading",
          loaded: completed,
          total,
        }));
      },
    })
      .then(() => {
        const current = openingPreloadRef.current;
        if (current.seq !== seq || current.key !== key) return;
        setPreloadState({
          openingKey: key,
          frame,
          status: "ready",
          loaded: total,
          total,
          error: null,
          failedUrls: [],
        });
      })
      .catch((error) => {
        const current = openingPreloadRef.current;
        if (current.seq !== seq || current.key !== key) return;
        if (error?.code === "OPENING_ASSET_PRELOAD_ABORTED") return;
        setPreloadState((previousState) => ({
          ...previousState,
          openingKey: key,
          frame,
          status: "error",
          total,
          error,
          failedUrls: Array.isArray(error?.failedUrls) ? error.failedUrls : [],
        }));
      });
  }, [frame]);

  const cancelOpeningPreload = useCallback(() => {
    const current = openingPreloadRef.current;
    current.controller?.abort();
    if (current.key) releaseOpeningAssetRefs(current.key);
    openingPreloadRef.current = {
      seq: current.seq + 1,
      key: null,
      controller: null,
    };
    setPreloadState(null);
  }, []);

  const retryOpeningPreload = useCallback(() => {
    if (!opening) return;
    startOpeningPreload(opening);
  }, [opening, startOpeningPreload]);

  // A frame change from another tab must run the same opening through the
  // gate again; the selected frame's card-back/template assets are different.
  useEffect(() => {
    if (!opening) return;
    if (
      preloadState?.openingKey === openingKeyOf(opening) &&
      preloadState?.frame === frame
    ) return;
    startOpeningPreload(opening);
  }, [frame, opening, preloadState?.frame, preloadState?.openingKey, startOpeningPreload]);

  // Do not let an in-flight decode update an unmounted or refreshed Game.
  useEffect(() => () => {
    const current = openingPreloadRef.current;
    current.controller?.abort();
    if (current.key) releaseOpeningAssetRefs(current.key);
    openingPreloadRef.current = {
      ...current,
      seq: current.seq + 1,
      key: null,
      controller: null,
    };
  }, []);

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
      recordConfirmedOpening(result);
      if (
        Array.isArray(result?.cards) &&
        result.cards.some((c) => c?.variant === "alt" || c?.rank === "SS" || c?.rank === "S")
      ) {
        setBackupMeta(noteRarePullForBackup());
      }
      // A purchase may resolve after the user has navigated away. Keep the
      // committed result recoverable, but only mount the opening while the
      // current route is the shop; returning there before the response lands
      // should still show this exact idempotent result.
      if (parsePage() === "shop") {
        setOpening(result);
        startOpeningPreload(result);
      }
      if (result?.luckReset && Array.isArray(result.floorContributors) && result.floorContributors.length > 0) {
        setRecentFloorEvent({
          id: result.openingId,
          total: Number(result.floorTotal ?? result.luck ?? 0),
          contributors: result.floorContributors,
        });
      }
      if (result?.bookSettlement && (result.bookSettlement.steps?.length > 0 || result.bookSettlement.totalCoins > 0)) {
        setRecentSettlement({
          id: result.openingId,
          ...result.bookSettlement,
        });
      }
      setSession((s) => ({
        ...s,
        coins: result.coins,
        luck: result.luck ?? s?.luck ?? 0,
        book: result.book ?? s?.book,
      }));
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

  const openStarter = useCallback(async () => {
    if (starterLock.current || !session?.user?.id) return;
    starterLock.current = true;
    setBusy("starter");
    setError("");
    const storage = "gi:starter:" + getStorageScope() + ":" + session.user.id;
    const key = safeSessionStorage((s) => s.getItem(storage)) || requestKey();
    safeSessionStorage((s) => s.setItem(storage, key));
    try {
      const result = await api("starter/open", {
        method: "POST",
        headers: { "Idempotency-Key": key },
        body: { expectedUserId: session.user.id },
      });
      safeSessionStorage((s) => s.removeItem(storage));
      recordConfirmedOpening(result);
      if (parsePage() === "shop") {
        // Hold welcomeReward from displayed coins until A-22 Toraemon flips open & showers coins into the HUD!
        const reward = Number(result.welcomeReward) || 0;
        if (reward > 0) setHeldWelcomeCoins(reward);
        setOpening(result);
        startOpeningPreload(result);
      }
      setSession((s) =>
        s
          ? {
              ...s,
              coins: result.coins,
              starterClaimed: true,
              toraemonVariant: result.toraemonVariant ?? s.toraemonVariant,
              pocket: result.pocket ?? s.pocket,
            }
          : s,
      );
      await refresh();
    } catch (e) {
      if (e.code === "SESSION_CHANGED" || e.status === 401) {
        await refresh().catch(() => {});
      }
      setError(e.message);
    } finally {
      starterLock.current = false;
      setBusy(null);
    }
  }, [refresh, recordConfirmedOpening, session?.user?.id, startOpeningPreload]);

  const openMilestone = useCallback(async (milestoneId) => {
    if (milestoneLock.current || !session?.user?.id || !milestoneId) return;
    milestoneLock.current = true;
    setBusy(milestoneId);
    setError("");
    const storage = "gi:milestone:" + getStorageScope() + ":" + session.user.id + ":" + milestoneId;
    const key = safeSessionStorage((s) => s.getItem(storage)) || requestKey();
    safeSessionStorage((s) => s.setItem(storage, key));
    try {
      const result = await api("milestones/" + milestoneId + "/open", {
        method: "POST",
        headers: { "Idempotency-Key": key },
        body: { expectedUserId: session.user.id },
      });
      safeSessionStorage((s) => s.removeItem(storage));
      recordConfirmedOpening(result);
      if (parsePage() === "shop") {
        setOpening(result);
        startOpeningPreload(result);
      }
      setSession((s) =>
        s
          ? {
              ...s,
              coins: result.coins ?? s.coins,
              luck: result.luck ?? s.luck ?? 0,
              dice: result.dice ?? s.dice,
              paidPacksCount: result.paidPacksCount ?? s.paidPacksCount ?? 0,
              pendingMilestones: result.pendingMilestones ?? [],
            }
          : s,
      );
      await refresh();
    } catch (e) {
      if (e.code === "SESSION_CHANGED" || e.status === 401) {
        await refresh().catch(() => {});
      }
      if (e.status && e.status < 500) {
        safeSessionStorage((s) => s.removeItem(storage));
      }
      // Do not surface noisy error banners if the milestone was already claimed concurrently
      if (e.code !== "MILESTONE_NOT_ELIGIBLE") {
        setError(e.message);
      }
    } finally {
      milestoneLock.current = false;
      setBusy(null);
    }
  }, [refresh, recordConfirmedOpening, session?.user?.id, startOpeningPreload]);

  const claimPocket = useCallback(async () => {
    if (claimLock.current || !session?.user?.id) return null;
    claimLock.current = true;
    setClaimingPocket(true);
    setError("");
    try {
      const res = await api("pocket/claim", { method: "POST" });
      if (res.serverTime) offset.current = stamp(res.serverTime) - Date.now();
      setNow(Date.now() + offset.current);
      setSession((s) =>
        s
          ? {
              ...s,
              coins: res.coins,
              pocket: res.pocket ?? s.pocket,
            }
          : s,
      );
      if (res.claimed && res.earnedCoins > 0) {
        setLastClaim({ earnedCoins: res.earnedCoins, ts: Date.now() });
      }
      return res;
    } catch (e) {
      setError(e.message);
      return null;
    } finally {
      claimLock.current = false;
      setClaimingPocket(false);
    }
  }, [session?.user?.id]);

  const ownsRiskDice = Boolean(session?.book?.hasDice);
  const showDetail = useCallback((card, variant) => setDetail({ card, variant }), []);

  const saveBookDeck = useCallback(async (nextDeck) => {
    const nextSession = await api("book/deck", {
      method: "POST",
      body: { deck: nextDeck },
    });
    acceptSession(nextSession);
    return nextSession;
  }, [acceptSession]);

  const updateCardAffix = useCallback(async (cardId, equipped) => {
    const nextSession = await api("book/card-affix", {
      method: "POST",
      body: { cardId, equipped },
    });
    acceptSession(nextSession);
    return nextSession;
  }, [acceptSession]);

  const toggleBookDeckCard = useCallback(async (cardId, shouldAdd) => {
    const cur = Array.isArray(session?.book?.deck) ? session.book.deck.map(String) : [];
    const id = String(cardId);
    const next = shouldAdd
      ? (cur.includes(id) ? cur : [...cur, id])
      : cur.filter((x) => x !== id);
    return saveBookDeck(next);
  }, [saveBookDeck, session?.book?.deck]);

  const claimBetaMigration = useCallback(async () => {
    const res = await api("book/claim-migration", { method: "POST" });
    if (res?.session) acceptSession(res.session);
    else await refresh();
    return res;
  }, [acceptSession, refresh]);

  const claimGuideStep = useCallback(async (stepId) => {
    const res = await api("book/guide-step", {
      method: "POST",
      body: { stepId },
    });
    if (res?.session) acceptSession(res.session);
    else await refresh();
    return res;
  }, [acceptSession, refresh]);

  const consumeSettlement = useCallback((eventId) => {
    setRecentSettlement((cur) => (cur?.id === eventId ? null : cur));
  }, []);
  const openDiceStage = useCallback(() => {
    if (!ownsRiskDice) return;
    setDetail(null);
    setModal(null);
    setDiceStageOpen(true);
  }, [ownsRiskDice]);
  const handleLuckUpdated = useCallback(({ luck, coins, dice, serverTime }) => {
    if (serverTime) offset.current = stamp(serverTime) - Date.now();
    setNow(Date.now() + offset.current);
    setSession((s) =>
      s
        ? {
            ...s,
            luck: luck ?? s.luck ?? 0,
            coins: coins ?? s.coins,
            dice: dice ?? s.dice,
          }
        : s,
    );
  }, []);
  const visitCardById = useCallback(
    (cardId) => {
      const card = byId.get(String(cardId));
      if (!card) return;
      const preferAlt = owned.has(card.id + "-alt") && !owned.has(card.id + "-normal");
      showDetail(card, preferAlt ? "alt" : "normal");
    },
    [byId, owned, showDetail],
  );
  const consumeFloorEvent = useCallback((eventId) => {
    setRecentFloorEvent((cur) => (cur?.id === eventId ? null : cur));
  }, []);
  const visitToraemon = useCallback(
    (preferredVariant) => {
      const card = byId.get(STARTER_CARD_ID);
      if (!card) return;
      showDetail(card, preferredVariant || session?.toraemonVariant || "normal");
    },
    [byId, session?.toraemonVariant, showDetail],
  );
  const close = useCallback(() => setModal(null), []);
  const closeOpening = useCallback(() => {
    clearPendingOpening();
    cancelOpeningPreload();
    setHeldWelcomeCoins(0);
    setOpening(null);
  }, [cancelOpeningPreload, clearPendingOpening]);

  const handleWelcomeCoinsProgress = useCallback((credited) => {
    const total = Number(opening?.welcomeReward) || 0;
    setHeldWelcomeCoins(Math.max(0, total - Math.max(0, Number(credited) || 0)));
  }, [opening?.welcomeReward]);

  // Route changes intentionally dismiss the full-screen opening stage while
  // preserving its purchase-scoped recovery record. The recovery effect below
  // is shop-only, so navigating to the book/history page cannot immediately
  // reclaim the overlay; returning to the shop can still resume that exact,
  // idempotent opening if the refresh was interrupted.
  useEffect(() => {
    const onRouteChange = () => {
      if (opening) {
        cancelOpeningPreload();
        setHeldWelcomeCoins(0);
        setOpening(null);
      }
      const nextPage = parsePage();
      if (nextPage !== "book") lastNonBookPage.current = nextPage;
      setPage(nextPage);
      setModal(null);
      setDetail(null);
      setDiceStageOpen(false);
      // Preserve an initial API error across route changes so the new page
      // still exposes the retry action instead of appearing empty.
      if (init !== "error") setError("");
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", onRouteChange);
    return () => window.removeEventListener("hashchange", onRouteChange);
  }, [cancelOpeningPreload, init, opening]);

  // A response can be received and charged just before a tab refreshes. Keep
  // that exact opening recoverable so returning to the app never buys again.
  useEffect(() => {
    if (init !== "ready" || !session?.user?.id || opening || page !== "shop" || packs.length === 0) return;
    const scope = getStorageScope();
    const recoverableIds = ["starter", ...MILESTONE_PACKS.map((m) => m.id), ...packs.map((p) => p.id)];
    for (const packId of recoverableIds) {
      const storage = pendingOpeningStorageKey(scope, session.user.id, packId);
      const raw = safeSessionStorage((s) => s.getItem(storage));
      if (!raw) continue;

      let payload;
      try {
        payload = JSON.parse(raw);
      } catch {
        safeSessionStorage((s) => s.removeItem(storage));
        continue;
      }
      const restored = payload?.opening;
      if (
        !restored?.openingId ||
        restored.pack?.id !== packId ||
        !Array.isArray(restored.cards)
      ) {
        safeSessionStorage((s) => s.removeItem(storage));
        continue;
      }

      pendingOpeningStorageRef.current = storage;
      if (packId === "starter" && Number(restored.welcomeReward) > 0) {
        setHeldWelcomeCoins(Number(restored.welcomeReward));
      }
      setOpening(restored);
      startOpeningPreload(restored);
      break;
    }
  }, [init, opening, packs, page, session?.user?.id, startOpeningPreload]);

  // Detect legacy local browser save when running in D1 cloud mode on a fresh cloud profile,
  // offering a 1-click tamper-verified upload to cloud so returning players lose zero cards.
  useEffect(() => {
    if (getGameMode() !== "server") {
      setLocalSaveCandidate(null);
      setLocalSaveChecked(true);
      return;
    }
    if (init !== "ready" || !session?.user?.id) return;
    if (session.starterClaimed || ownedTypes > 0 || (session.coins || 0) > 0) {
      setLocalSaveCandidate(null);
      setLocalSaveChecked(true);
      return;
    }
    let cancelled = false;
    peekLocalProgress()
      .then((found) => {
        if (cancelled) return;
        setLocalSaveCandidate(found?.hasProgress ? found : null);
        setLocalSaveChecked(true);
      })
      .catch(() => {
        if (!cancelled) {
          setLocalSaveCandidate(null);
          setLocalSaveChecked(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [init, ownedTypes, session?.coins, session?.starterClaimed, session?.user?.id]);

  const syncLocalSaveToCloud = useCallback(async () => {
    if (!localSaveCandidate?.archive || syncingLocalSave) return;
    playClick();
    setSyncingLocalSave(true);
    setError("");
    try {
      await importCloudSave(localSaveCandidate.archive);
      setLocalSaveCandidate(null);
      if (session?.user?.id) starterTriggeredRef.current[session.user.id] = false;
      await refresh();
    } catch (e) {
      setError(e?.message || "本机存档同步至云端失败，可在游戏设置中导出记忆码手动导入。");
    } finally {
      setSyncingLocalSave(false);
    }
  }, [localSaveCandidate, refresh, session?.user?.id, syncingLocalSave]);

  // Two editions, two memory cards: offer v1 players the choice once per
  // session until they join (or dismiss with "稍后决定").
  // The checked user lives in a ref: keying the effect on legacyGate state
  // would re-run it on its own "checking" update and cancel the in-flight peek.
  const legacyGateUserRef = useRef(null);
  useEffect(() => {
    const userId = session?.user?.id;
    if (init !== "ready" || !userId || legacyGateUserRef.current === userId) return;
    legacyGateUserRef.current = userId;
    let cancelled = false;
    setLegacyGate({ status: "checking", legacy: null, userId });
    (async () => {
      const legacy = await peekLegacyV1Save().catch(() => null);
      if (!legacy) return { status: "none", legacy: null };
      const joined = getGameMode() === "local"
        ? Boolean(session?.legacyJoin)
        : Boolean((await legacyJoinStatus().catch(() => null))?.joined);
      const later = safeSessionStorage((st) => st.getItem("gi:edition-gate:later")) === "1";
      return { status: joined || legacy.claimedOnDevice || later ? "none" : "pending", legacy };
    })().then((next) => {
      if (!cancelled) setLegacyGate({ ...next, userId });
    }, () => {
      if (!cancelled) setLegacyGate({ status: "none", legacy: null, userId });
    });
    return () => {
      cancelled = true;
      // Let a later run (same user) check again instead of staying "checking".
      if (legacyGateUserRef.current === userId) legacyGateUserRef.current = null;
    };
  }, [init, session?.legacyJoin, session?.user?.id]);

  const joinSecondEdition = useCallback(async () => {
    await joinFromLegacyV1();
    await refresh();
    setLegacyGate((g) => ({ ...g, status: "joined" }));
  }, [refresh]);

  const dismissEditionGate = useCallback(() => {
    safeSessionStorage((st) => st.setItem("gi:edition-gate:later", "1"));
    setLegacyGate((g) => ({ ...g, status: "none" }));
  }, []);

  // Memory card block 0: refresh after openings (throttled, idle time, never
  // during the reveal) and when the tab is hidden. writeAutoSlot refuses to
  // replace a richer block with a regressed save.
  const autoSlotInputs = useRef({ session: null, collection: [], history: [] });
  autoSlotInputs.current = { session, collection, history };
  const autoSlotBusy = useRef(false);
  const refreshAutoSlot = useCallback(async () => {
    const inputs = autoSlotInputs.current;
    if (autoSlotBusy.current || !inputs.session?.user?.id) return;
    autoSlotBusy.current = true;
    try {
      if (!(await autoSlotDue())) return;
      const archive = await captureCurrentArchive(inputs);
      await writeAutoSlot(archive);
    } catch {
      /* best effort */
    } finally {
      autoSlotBusy.current = false;
    }
  }, []);
  useEffect(() => {
    if (init !== "ready" || opening || history.length === 0) return;
    const run = () => { void refreshAutoSlot(); };
    const handle = typeof window.requestIdleCallback === "function"
      ? window.requestIdleCallback(run, { timeout: 4000 })
      : window.setTimeout(run, 1500);
    return () => {
      if (typeof window.cancelIdleCallback === "function") window.cancelIdleCallback(handle);
      else window.clearTimeout(handle);
    };
  }, [history.length, init, opening, refreshAutoSlot]);
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") void refreshAutoSlot();
    };
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
  }, [refreshAutoSlot]);

  // Once there is progress worth keeping, ask the browser not to evict it.
  const hasProgress = history.length > 0;
  useEffect(() => {
    if (init === "ready" && hasProgress) void requestPersistentStorageOnce();
  }, [hasProgress, init]);

  // Background art download (no decoding): build-listed assets first, then
  // the cards this player owns. Paused for the whole pack opening.
  const prefetchSeeded = useRef(false);
  useEffect(() => {
    if (!import.meta.env.PROD || init !== "ready" || prefetchSeeded.current) return;
    prefetchSeeded.current = true;
    const timer = window.setTimeout(async () => {
      const listed = await loadPrefetchList(import.meta.env.BASE_URL);
      await artPrefetcher.enqueue(listed);
      const ownedArt = autoSlotInputs.current.collection.flatMap(({ card, variant }) => [
        thumbURL(card.id, variant),
        displayURL(card.id, variant),
      ]);
      await artPrefetcher.enqueue(ownedArt);
    }, 2500);
    return () => window.clearTimeout(timer);
  }, [init]);
  useEffect(() => {
    if (init !== "ready" || opening) artPrefetcher.pause();
    else artPrefetcher.resume();
  }, [init, opening]);

  // Announcements: shown once per edition after the player has started
  // (never over the first free pack, an opening or another dialog).
  const showNotices =
    init === "ready" &&
    unreadNotices.length > 0 &&
    Boolean(session?.starterClaimed) &&
    !opening &&
    !detail &&
    !modal &&
    !diceStageOpen &&
    page !== "help" &&
    page !== "recover";
  const closeNotices = useCallback(() => {
    markAnnouncementsSeen(SORTED_ANNOUNCEMENTS, ANNOUNCEMENTS_SEEN_KEY);
    setUnreadNotices([]);
  }, []);
  useEffect(() => {
    if (page === "help" && unreadNotices.length > 0) closeNotices();
  }, [closeNotices, page, unreadNotices.length]);

  const handleRecovered = useCallback(async () => {
    if (session?.user?.id) {
      starterTriggeredRef.current[session.user.id] = false;
    }
    await refresh();
  }, [refresh, session?.user?.id]);

  // Offer the starter on the shop landing screen; deep links open their requested page.
  useEffect(() => {
    if (init !== "ready" || !session?.user?.id || opening || page !== "shop") return;
    if (!localSaveChecked || localSaveCandidate) return;
    if (legacyGate.userId !== session.user.id || legacyGate.status === "checking" || legacyGate.status === "pending") return;
    if (session.starterClaimed) return;
    if (starterTriggeredRef.current[session.user.id]) return;
    starterTriggeredRef.current[session.user.id] = true;
    openStarter();
  }, [init, legacyGate.status, legacyGate.userId, localSaveCandidate, localSaveChecked, openStarter, opening, page, session?.starterClaimed, session?.user?.id]);

  // Retroactive & cumulative 10/20-pack milestone reward packs:
  // Any logged-in / active player with >= 10 paid packs (without 013) or >= 20 paid packs (with 013, without 025)
  // automatically receives a ceremonial gift pack on the shop screen, just like the starter pack!
  const nextPendingMilestone = session?.pendingMilestones?.[0] ?? null;
  useEffect(() => {
    if (init !== "ready" || !session?.user?.id || opening || page !== "shop") return;
    if (!session.starterClaimed || !nextPendingMilestone) return;
    const triggerKey = `${session.user.id}:${nextPendingMilestone}`;
    if (milestoneTriggeredRef.current[triggerKey]) return;
    milestoneTriggeredRef.current[triggerKey] = true;
    openMilestone(nextPendingMilestone);
  }, [init, nextPendingMilestone, openMilestone, opening, page, session?.starterClaimed, session?.user?.id]);

  const displayedCoins = Math.max(0, (session?.coins ?? 0) - heldWelcomeCoins);
  const livePocket = useMemo(() => getLivePocket(session, now), [session, now]);
  const liveDice = useMemo(
    () => getLiveDice(session, now, Boolean(session?.book?.hasDice)),
    [session, now],
  );
  const coinProgress = livePocket.unlocked
    ? livePocket.isFull
      ? 1
      : livePocket.intervalMs > 0
        ? Math.max(0, Math.min(1, 1 - livePocket.nextInMs / livePocket.intervalMs))
        : 0
    : 0;
  const bookPct =
    collectibleCount > 0
      ? Math.round((ownedTypes / collectibleCount) * 100)
      : 0;
  const activePreloadState = opening
    ? preloadState?.openingKey === openingKeyOf(opening) && preloadState?.frame === frame
      ? preloadState
      : {
          openingKey: openingKeyOf(opening),
          frame,
          status: "loading",
          loaded: 0,
          total: getOpeningAssetUrls(opening, { frame }).length,
          error: null,
          failedUrls: [],
        }
    : null;

  const isLocalMode = getGameMode() === "local";
  const showBackupDot = Boolean(
    backupMeta?.rarePullsSinceBackup > 0 &&
    (!backupMeta.lastBackupAt || Date.now() - Date.parse(backupMeta.lastBackupAt) > 24 * 60 * 60 * 1000),
  );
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
        <AmbientField paused={Boolean(opening || detail || modal || diceStageOpen || page === "book")} />

        <header className="topbar">
          <div className="topbar-in">
            <Wordmark />
            <nav aria-label="主导航">
              {navItems.map(([id, { title, art, icon: Icon }]) => (
                <a
                  key={id}
                  href={"#" + id}
                  aria-current={page === id ? "page" : undefined}
                  className={id === "book" ? "nav-book-call" : undefined}
                  onPointerEnter={id === "album" ? preloadBookArt : id === "book" ? preloadBookVoice : undefined}
                  onFocus={id === "album" ? preloadBookArt : id === "book" ? preloadBookVoice : undefined}
                  onPointerDown={id === "album" ? preloadBookArt : id === "book" ? preloadBookVoice : undefined}
                  onClick={() => (id === "book" ? undefined : playClick())}
                >
                  {art ? <img className="island-ui-icon" width="22" height="22" src={assetUrl("/art/icons/" + art + ".webp")} alt="" /> : <Icon size={15} />}
                  <span>{title}</span>
                  {id === "album" && collectibleCount > 0 && (
                    <em className="nav-badge">{ownedTypes}</em>
                  )}
                </a>
              ))}
            </nav>

            <div className="user-actions">
              {session && livePocket.unlocked && livePocket.charges > 0 && (
                <button
                  type="button"
                  className="hud-claim-pill"
                  disabled={claimingPocket}
                  title={`脱拉A梦腹袋已存 ${livePocket.charges}/${livePocket.maxCharges} 次，点击一键领取`}
                  onClick={async () => {
                    const res = await claimPocket();
                    if (res?.claimed) playCoinClaim();
                  }}
                >
                  <Coin size="sm" />
                  <span>
                    {claimingPocket ? "领取中" : `领 +${livePocket.claimableCoins}`}
                  </span>
                </button>
              )}

              <button
                type="button"
                className={"balance" + (livePocket.unlocked && livePocket.charges > 0 ? " has-claim" : "")}
                title={
                  session
                    ? livePocket.unlocked
                      ? livePocket.isFull
                        ? `金币余额 · 脱拉A梦腹袋已满（+${livePocket.claimableCoins} 待领取）`
                        : `金币余额 · 脱拉A梦腹袋 ${livePocket.charges}/${livePocket.maxCharges}（下次 +${livePocket.coinsPerCharge}：${formatPocketTime(livePocket.nextInMs)}）`
                      : "金币钱包 · 拆开登岛首包开启冒险"
                    : "金币收入"
                }
                onClick={() => {
                  playClick();
                  setModal({ type: "wallet" });
                }}
                disabled={!session}
              >
                <Coin size="md" />
                <strong>{session ? fmt(displayedCoins) : "—"}</strong>
                {session && livePocket.unlocked && livePocket.charges > 0 && (
                  <span className="balance-claim-dot" aria-label={`待领取 ${livePocket.claimableCoins} 金币`}>
                    +{livePocket.claimableCoins}
                  </span>
                )}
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
                title={musicMuted ? "开启玛莎多拉背景音乐" : "静音背景音乐（保留音效）"}
                aria-label={musicMuted ? "开启背景音乐" : "静音背景音乐"}
                style={{ opacity: musicMuted || muted ? 0.52 : 1 }}
                onClick={() => toggleMusicMuted()}
              >
                <Music size={15} />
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

              <a
                className="hud-icon-btn gi-help-btn"
                href="#help"
                aria-label={unreadNotices.length > 0 ? "帮助与公告（有新公告）" : "帮助与公告"}
                title={unreadNotices.length > 0 ? "帮助与公告 · 有新公告" : "帮助与公告"}
                aria-current={page === "help" ? "page" : undefined}
                onClick={() => playClick()}
              >
                <HelpSealGlyph size={18} />
                {unreadNotices.length > 0 && <span className="gi-unread-dot" aria-hidden="true" />}
              </a>

              <button className="hud-icon-btn island-settings-btn" type="button" aria-label="游戏设置与记忆卡"
                title={showBackupDot ? "游戏设置与记忆卡（近期获得珍稀卡，建议备份）" : "游戏设置与记忆卡"}
                disabled={Boolean(busy)} onClick={() => setModal({ type: "settings" })}>
                <img className="island-ui-icon" src="/art/icons/settings.webp" alt="" width="22" height="22" />
                {showBackupDot && <span className="settings-backup-dot" aria-hidden="true" />}
              </button>

              {!isLocalMode && (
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
              )}
            </div>
          </div>
        </header>

        <main>
          {page === "shop" && (
            <>
              <section className="hero shop-hero" aria-labelledby="shop-heading">
                <picture className="shop-banner-art" aria-hidden="true">
                  <source media="(max-width: 650px)" srcSet="/art/shop-v3/masadora-mobile.webp" />
                  <img src="/art/shop-v3/masadora-desktop.webp" alt="" fetchPriority="high" />
                </picture>
                <div className="shop-banner-floats" aria-hidden="true">
                  <img
                    className="shop-float shop-float-far"
                    src="/art/shop-v3/masadora-float-far.webp"
                    alt=""
                    width="480"
                    height="606"
                    loading="eager"
                    decoding="async"
                  />
                  <img
                    className="shop-float shop-float-mid"
                    src="/art/shop-v3/masadora-float-mid.webp"
                    alt=""
                    width="720"
                    height="872"
                    loading="eager"
                    decoding="async"
                  />
                  <img
                    className="shop-float shop-float-near"
                    src="/art/shop-v3/masadora-float-near.webp"
                    alt=""
                    width="1024"
                    height="984"
                    loading="eager"
                    decoding="async"
                  />
                </div>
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
                  {init === "ready" && (
                    <a className="hero-book-link" href="#album" onClick={() => playClick()}
                      onPointerEnter={preloadBookArt} onFocus={preloadBookArt} onPointerDown={preloadBookArt}>
                      <BookOpen size={15} /> 集卡册 · {ownedTypes} / {collectibleCount} <ChevronRight size={14} />
                    </a>
                  )}
                </div>
              </section>

              {init === "ready" && volatileStorage && <VolatileBanner />}

              {init === "ready" && localSaveCandidate && (
                <section className="cloud-migrate-banner" role="region" aria-label="发现本机旧存档可同步上云">
                  <div className="cmb-copy">
                    <strong>检测到本机浏览器旧存档（已收录 {localSaveCandidate.uniqueCards} 张 · 余额 {fmt(localSaveCandidate.coins)} J）</strong>
                    <span>
                      当前站点已升级为 Cloudflare D1 云端自动存档（365 天持久守护）。可一键无损同步上云，彻底告别清理缓存或卡顿丢档。
                    </span>
                  </div>
                  <div className="cmb-actions">
                    <button
                      type="button"
                      className="gold-btn"
                      disabled={syncingLocalSave}
                      onClick={syncLocalSaveToCloud}
                    >
                      {syncingLocalSave ? "正在同步上云…" : "一键同步本机存档至云端"}
                    </button>
                    <button
                      type="button"
                      className="secondary"
                      disabled={syncingLocalSave}
                      onClick={() => {
                        playClick();
                        setLocalSaveCandidate(null);
                      }}
                    >
                      从全新云端存档开始
                    </button>
                  </div>
                </section>
              )}

              {init === "ready" && (
                <PlayGuideBanner
                  session={session}
                  ownedCardIds={ownedCardIds}
                  onOpenStarter={openStarter}
                  onQuickEquipStarter={async () => {
                    if (ownedCardIds.has(STARTER_CARD_ID)) {
                      await toggleBookDeckCard(STARTER_CARD_ID, true);
                    } else if (ownedCardIds.size > 0) {
                      const firstId = Array.from(ownedCardIds)[0];
                      await toggleBookDeckCard(firstId, true);
                    }
                  }}
                  onScrollToCounter={() => {
                    document.querySelector(".inventory")?.scrollIntoView({ behavior: "smooth", block: "center" });
                  }}
                  onInspectFirstCard={() => {
                    const firstDeckId = session?.book?.deck?.[0] || STARTER_CARD_ID;
                    visitCardById(firstDeckId);
                  }}
                  onClaimGuideStep={claimGuideStep}
                />
              )}

              <section className="inventory">
                <div className="section-header">
                  <div>
                    <h2>拆包台</h2>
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
                    卡包说明
                  </button>
                </div>
                {packs.length > 0 && (
                  <PackCounter
                    packs={packs}
                    coins={displayedCoins}
                    busy={Boolean(busy) || !session}
                    pendingId={busy}
                    buy={buy}
                    preview={(pack) => setModal({ type: "pool", pack })}
                    unlockedPacks={session?.book?.unlockedPacks}
                    freePacks={session?.book?.freePacks}
                    discountRate={session?.book?.discountRate || 0}
                  />
                )}
              </section>
            </>
          )}

          {init === "loading" && page !== "album" && (
            <div role="status" className="loading">
              正在点亮玛莎多拉魔法灯火…
            </div>
          )}

          {storageBlock && init === "error" && (
            <StorageAlert
              block={storageBlock}
              onRetry={() => { playClick(); setAttempt((n) => n + 1); }}
              onOpenCard={() => { playClick(); setModal({ type: "settings" }); }}
              onStartFresh={startFreshMemoryCard}
            />
          )}

          {error && !storageBlock && (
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
            <>
              <BookDeckDock
                session={session}
                cards={cards}
                owned={owned}
                ownedCardIds={ownedCardIds}
                recentSettlement={!opening ? recentSettlement : null}
                onSettlementDone={consumeSettlement}
                onSaveDeck={saveBookDeck}
                onInspectCard={showDetail}
                highlightEmpty={Boolean(session?.starterClaimed && (session?.book?.deck?.length || 0) === 0)}
              />
              <LuckDock
                luck={session?.luck ?? 0}
                dice={liveDice}
                ownedCardIds={ownedCardIds}
                book={session?.book}
                recentFloorEvent={!opening ? recentFloorEvent : null}
                onFloorEventConsumed={consumeFloorEvent}
                onVisitCard={visitCardById}
                onOpenDice={openDiceStage}
              />
              <ToraemonPocketBar
                pocket={livePocket}
                toraemonVariant={session?.toraemonVariant || "normal"}
                claiming={claimingPocket}
                lastClaim={lastClaim}
                onClaim={claimPocket}
                onVisitCard={visitToraemon}
                onOpenStarter={openStarter}
              />
            </>
          )}

          {init === "ready" && page === "book" && session && (
            <BookStage
              session={session}
              cards={cards}
              owned={owned}
              ownedCardIds={ownedCardIds}
              coins={displayedCoins}
              inspecting={Boolean(detail)}
              onSaveDeck={saveBookDeck}
              onUpdateCardAffix={updateCardAffix}
              onInspectCard={showDetail}
              onClose={() => {
                window.location.hash = "#" + (lastNonBookPage.current || "shop");
              }}
            />
          )}

          {init !== "error" && page === "album" && (
            <section className="inner-page book-page">
              <div className="book-hero-header">
                <div>
                  <div className="eyebrow">
                    <i /> GREED ISLAND · COLLECTOR BOOK
                  </div>
                  <h1>集卡册</h1>
                </div>

                <div className="book-stats-panel">
                  <div className="bsp-item">
                    <span className="bsp-label">
                      <BookMarked size={14} /> 图鉴发掘
                    </span>
                    <strong>
                      {init === "ready" ? ownedTypes : "—"} <small>/ {init === "ready" ? collectibleCount : "—"}</small>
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
                      {init === "ready" ? ownedAltTypes : "—"} <small>/ {init === "ready" ? collectibleCount : "—"}</small>
                    </strong>
                  </div>
                </div>
              </div>

              <Catalog ready={init === "ready"} cards={cards} owned={owned} pocket={livePocket} onDetail={showDetail} />
            </section>
          )}

          {init === "ready" && page === "license" && (
          <PlayerLicense user={session.user} cards={cards} collection={collection}
            storyProgress={storyProgress} ownedCardIds={ownedCardIds} onInspect={showDetail} />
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
                      {o.pack.id === "starter" && o.welcomeReward > 0 && (
                        <p className="ledger-welcome">A-22 初遇 · 脱拉A梦赠送 {o.welcomeReward} 金币</p>
                      )}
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

          {init === "ready" && page === "recover" && (
            <RecoveryPage
              session={session}
              collection={collection}
              onRecovered={handleRecovered}
            />
          )}

          {page === "help" && (
            <HelpPage
              announcements={SORTED_ANNOUNCEMENTS}
              copyText={copyTextToClipboard}
              onOpenMemoryCard={() => setModal({ type: "settings" })}
              sounds={{ click: playClick }}
            />
          )}

          {(page === "shop" || page === "help") && (
            <nav className="gi-site-links" aria-label="帮助">
              <a href="#help" onClick={() => playClick()}>帮助、联系与公告</a>
              <a href="#recover" onClick={() => playClick()}>补偿激活码</a>
            </nav>
          )}
        </main>

        {/* Full-Screen Booster Opening Stage */}
        {opening && (
          <Opening
            key={opening.openingId}
            storyProgress={storyProgress}
            inspecting={Boolean(detail)}
            opening={opening}
            packConfig={packsById.get(opening.pack.id)}
            coins={displayedCoins}
            busy={Boolean(busy)}
            byId={byId}
            preloadState={activePreloadState}
            onRetryPreload={retryOpeningPreload}
            onWelcomeCoinsProgress={handleWelcomeCoinsProgress}
            onBuyAgain={buy}
            onInspect={showDetail}
            onClose={closeOpening}
          />
        )}

        {/* Full-Screen Dorias Risky Dice Casino Theater (unlocked only after pulling No. 025) */}
        {diceStageOpen && !opening && ownsRiskDice && (
          <RiskDiceStage
            luck={session?.luck ?? 0}
            coins={displayedCoins}
            dice={liveDice}
            ownedCardIds={ownedCardIds}
            onLuckUpdated={handleLuckUpdated}
            onClose={() => setDiceStageOpen(false)}
          />
        )}

        {/* Top-Layer Native <dialog> Modals */}
        {detail ? (
          <Dialog title="卡牌鉴赏档案" wide onClose={() => setDetail(null)}>
            <CardDetail
              key={detail.card.id + "-" + detail.variant}
              card={byId.get(detail.card.id) || detail.card}
              initialVariant={detail.variant}
              storyProgress={storyProgress}
              owned={owned}
              ownedCardIds={ownedCardIds}
              book={session?.book}
              onUpdateCardAffix={updateCardAffix}
              onToggleBookDeck={toggleBookDeckCard}
              luck={session?.luck ?? 0}
              dice={liveDice}
              onLuckUpdated={handleLuckUpdated}
              onOpenDice={ownsRiskDice ? openDiceStage : null}
              pocket={livePocket}
              claimingPocket={claimingPocket}
              onClaimPocket={claimPocket}
              onVisitSeries={() => {
                setDetail(null);
                if (opening) closeOpening();
              }}
            />
          </Dialog>
        ) : !opening && legacyGate.status === "pending" && legacyGate.legacy ? (
          <VersionGateDialog
            legacy={legacyGate.legacy}
            onJoin={joinSecondEdition}
            onLater={dismissEditionGate}
          />
        ) : !opening && session?.book?.betaMigration && !session.book.betaMigration.acknowledged ? (
          <BetaMigrationDialog
            migration={session.book.betaMigration}
            onClaim={claimBetaMigration}
            onClose={() => {}}
          />
        ) : !opening && modal?.type === "settings" ? (
          <IslandSettings
            session={session}
            collection={collection}
            history={history}
            onSaveChanged={init === "ready" ? refresh : async () => setAttempt((n) => n + 1)}
            onBackupUpdated={setBackupMeta}
            onClose={close}
          />
        ) : !opening && modal?.type === "auth" && session ? (
          <Auth user={session.user} local={getGameMode() === "local"} changed={refresh} onClose={close} />
        ) : !opening && modal?.type === "pool" ? (
          <PoolDialog
            storyProgress={storyProgress}
            pack={modal.pack}
            cards={cards}
            owned={owned}
            ownedCardIds={ownedCardIds}
            book={session?.book}
            onUpdateCardAffix={updateCardAffix}
            onToggleBookDeck={toggleBookDeckCard}
            luck={session?.luck ?? 0}
            dice={liveDice}
            onLuckUpdated={handleLuckUpdated}
            onOpenDice={ownsRiskDice ? openDiceStage : null}
            onClose={close}
          />
        ) : !opening && modal?.type === "wallet" && session ? (
          <ToraemonWalletDialog
            coins={session.coins}
            pocket={livePocket}
            toraemonVariant={session.toraemonVariant || "normal"}
            claiming={claimingPocket}
            onClaim={claimPocket}
            onVisitCard={visitToraemon}
            onOpenStarter={openStarter}
            onClose={close}
          />
        ) : !opening && modal?.type === "guide" ? (
          <Dialog title="玛莎多拉商店指南" onClose={close}>
            <div className="guide">
              <article>
                <Store />
                <div>
                  <h3>{livePocket?.unlocked ? "登岛初遇与腹袋补给" : "登岛初遇卡包"}</h3>
                  <p>
                    {livePocket?.unlocked ? (
                      <>
                        拆开免费登岛首包揭晓脱拉A梦后，它会为你撒出 <b>100 金币</b>飞入钱包。此后每过 <b>5 分钟</b>，腹袋攒下 <b>10 金币</b>，最多存 30 金币。点击领取后就能用来购买卡包，通常版与全幅异画共用同一个腹袋。
                      </>
                    ) : (
                      <>
                        新登岛的猎人可免费拆开第一包贪婪之岛卡牌，揭晓首位伙伴并领取开局金币与后续定期金币补给。
                      </>
                    )}
                  </p>
                </div>
              </article>
              <article>
                <Crown />
                <div>
                  <h3>撕开烫金卡包与等级工艺</h3>
                  <p>
                    点击或横向滑动封口即可亲手撕开卡包；未获得的卡牌与全幅异画在集卡册中均保持未知状态，按原作难度呈现五阶实时 WebGL 箔面折射工艺。
                  </p>
                </div>
              </article>
              <article>
                <BookOpen />
                <div>
                  <h3>Book! · 出战页</h3>
                  <p>
                    喊一声 <b>Book!</b> 召唤你的书。卡牌要放上<b>出战页</b>才会生效，一开始只有 <b>3 页</b>。每开一包，出战页上的卡会<b>从左到右</b>依次结算：攒<b>基数</b>、抬<b>倍率</b>，<b>基数 × 倍率</b>决定这包能回本多少金币。顺序很重要——先垫基数，再放乘倍率的卡。
                  </p>
                </div>
              </article>
              <article>
                <Sparkles />
                <div>
                  <h3>词条 · 扩页 · 负片</h3>
                  <p>
                    每张卡都有一条<b>专属词条</b>（稀有度随卡）和随机的<b>通用词条</b>（D / B / A / S / SS）。重复抽到会长出新词条或升阶。收录更多种类会解锁新页；有些卡能<b>扩出额外的页</b>，带「<b>负片</b>」的卡则<b>不占页</b>——塞进去就是白赚一张。
                  </p>
                  <p>
                    <b>共鸣</b>：出战页上的通用词条会互相呼应——两张卡都带「烫金」叠成<b>金箔叠印</b>，「镭射 + 七彩」成为<b>极光</b>。参与的词条都在 S 阶以上时升为<b>强共鸣</b>。点任意词条，可以看到它能和谁共鸣。
                  </p>
                </div>
              </article>
            </div>
          </Dialog>
        ) : showNotices ? (
          <AnnouncementDialog
            items={unreadNotices}
            Dialog={Dialog}
            onClose={closeNotices}
            onOpenHelp={() => {
              closeNotices();
              window.location.hash = "help";
            }}
          />
        ) : null}

        {updateReady && !updateDismissed && !opening && !busy && (
          <UpdateToast
            onReload={() => {
              playClick();
              window.location.reload();
            }}
            onDismiss={() => {
              playClick();
              setUpdateDismissed(true);
            }}
          />
        )}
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
