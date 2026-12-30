import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import "./i18n/init.js";
import { fixedLanguage, t as tStatic, tx as txStatic } from "./i18n/index.js";
import { useI18n } from "./i18n/react.jsx";
import { getCommunityItems } from "./i18n/community-links.js";
import { previewPack, settleTornPack } from "../shared/storage/pack-checkout.js";
import { recoverOpening } from "../shared/storage/opening-recovery.js";
import { createRoot } from "react-dom/client";
import { FULL_ART_TYPES, isRetiredPack } from "./pack-ladder.js";
import {
  BarChart3,
  Crown,
  Gift,
  Music,
  Trophy,
  UserRound,
} from "lucide-react";
import {
  RuntimeProvider,
  setActiveRuntime,
  useCapabilities,
  useEntitlementStates,
  usePlatform,
  useSaveSyncStatus,
} from "@gi/runtime-contract/react";
import { setActiveAssetResolver } from "@gi/runtime-contract/assets";
import { createWebPlatform } from "@gi/platform-web";
import PlatformPerksModal from "./components/PlatformPerksModal";
import CloudSyncConflictDialog from "./components/CloudSyncConflictDialog";
import PackCounter, { Coin } from "./components/Pack";
import CoinFxLayer, { useCoinPurse } from "./components/CoinFxLayer";
import GrowthReport, { GrowthToast } from "./components/GrowthReport";
import { diffCardGrowth, mergeGrowthEntries } from "./domain/card-growth.ts";
import { DUEL_VISIBLE_CARD_IDS } from "./adventure-actions.js";
import { tvPreviewVisualForNature } from "./domain/journey-story-events.ts";
import FlyFxLayer from "./components/FlyFxLayer.tsx";
import { CoinText } from "./components/CoinText";
import { celebrateCoins, holdCoins, releaseCoins } from "./utils/coin-fx";
import Dialog from "./components/Dialog";
import { CardAdjustmentsPage, CardAdjustmentsDialog } from "./components/CardAdjustments.jsx";
import { pendingCardAdjustmentReleases } from "./domain/card-adjustment-notices.js";
import Auth from "./components/Auth";
import Opening from "./components/Opening";
import PoolDialog from "./components/PoolDialog";
import BookStage from "./components/BookStage.tsx";
import VersionGateDialog from "./components/VersionGateDialog.tsx";
import { HelpSealGlyph, NenGlyph } from "./components/IslandGlyphs";
import HelpPage from "../shared/ui/HelpPage.jsx";
import ShopGuide from "./components/ShopGuide";
import { AccompanyGuide, AwardedCards, TravelTools } from "./components/TravelTools";
import { FieldGuide } from "./components/FieldGuide";
import { shouldBlockLeave } from "./utils/leave-guard";
import UpdateToast from "../shared/ui/UpdateToast.jsx";
import { AnnouncementDialog } from "../shared/ui/Announcements.jsx";
import { StorageAlert, VolatileBanner } from "../shared/ui/StorageNotices.jsx";
import { markAnnouncementsSeen, sortAnnouncements, unreadAnnouncements } from "../shared/ui/announcements.js";
import { assetUrl, setAssetResolver } from "../shared/pwa/assets.js";
import {
  createPrefetcher,
  isUpdateReady,
  loadPrefetchList,
  registerServiceWorker,
  requestPersistentStorageOnce,
  subscribeUpdateReady,
} from "../shared/pwa/client.js";
import { ANNOUNCEMENTS, ANNOUNCEMENTS_SEEN_KEY, announcementsForPlayer } from "./announcements";
import { copyTextToClipboard } from "./utils/share-export";
import ShopHero from "./components/ShopHero";
import EventProgressBar from "./components/EventProgressBar.tsx";
import GuideAttendant, { NextGoalStrip } from "./components/GuideAttendant";
import LiveWorkbench from "./widgets/LiveWorkbench.tsx";
import SpellDock, { SpellSheet } from "./components/SpellDock";
import BattleStage from "./components/BattleStage";
import { usesRhythmDuel } from "./domain/rhythm-battle.js";
import EventStage from "./components/EventStage";
import DesignatedTrialModal from "./components/DesignatedTrialModal";
import IslandMap from "./components/IslandMap";
import RulerSummonModal from "./components/RulerSummonModal";
import { ARENA_SITE, BISKY_STORY } from "./domain/arena-encounters.js";
import TradeShop from "./components/TradeShop";
import PackUnlockBanner from "./components/PackUnlockBanner";
import SeriesCompletionRewardStage from "./components/SeriesCompletionRewardStage";
import AdventureRewardStage from "./components/AdventureRewardStage";
import { adventureReceipt } from "./utils/adventure-rewards";
import DuelLootRevealStage from "./components/DuelLootRevealStage";
import OpeningLedger from "./components/OpeningLedger";
import RiskDiceStage, { getLiveDice } from "./components/RiskDiceStage";
import { CardDetail } from "./components/Collection";
import { preloadBookArt } from "./components/BookCover";
import { AmbientField } from "./components/AmbientField";
import { useRenderQuality } from "./utils/render-quality";
import IslandSettings from "./components/IslandSettings";
import PlayerLicense from "./components/PlayerLicense";
import { useEndingCeremony } from "./components/ending-ceremony.js";
import { matchesEndingClaim } from "./domain/endings.js";
import EndingStage from "./components/EndingStage.jsx";
import CloudGate from "./components/CloudGate";
import FirstArrival from "./components/FirstArrival";
import { SoundTitle, SoundToggle, TitleStage } from "./components/SoundControls";
import { needsArrival } from "./island-pass";
import {
  getLivePocket,
  ToraemonPocketBar,
  ToraemonWalletDialog,
} from "./components/ToraemonPocket";
import {
  TEN_DRAW_PACK,
  MILESTONE_PACKS,
  RISK_DICE_CARD_ID,
  STARTER_CARD_ID,
  eligibleCards,
  endgamePackConfigs,
} from "./game-rules";
import { buildHarvestPreview } from "./domain/harvest-preview.ts";
import { getStorageScope, subscribeConfig } from "./storage/config";
import {
  captureCurrentArchive,
  claimPlatformOffer,
  createRuntimeGameBackend,
  importCloudSave,
  joinFromLegacyV1,
  legacyJoinStatus,
  localStorageHealth,
  openPlatformVoucher,
  peekLegacyV1Save,
  peekLocalProgress,
  subscribeGameMutations,
} from "./storage/game-api";
import { startCloudUploads } from "./storage/cloud-progress.js";
import { cloudProgressFor } from "./storage/cloud-session.js";
import { growthGuideSeen, markGrowthGuideSeen } from "./storage/device-prefs.js";
import { autoSlotDue, writeAutoSlot } from "./storage/memory-slots";
import { noteRarePullForBackup, readBackupMeta } from "./storage/save-archive";
import AdminDashboard from "./components/AdminDashboard";
import RecoveryPage from "./components/RecoveryPage";
import { CardLanguageContext } from "./components/CardLanguagePicker";
import { CardFrameProvider, useCardFrame } from "./card-frame";
import { localizeCard, readCardLanguage, writeCardLanguage } from "./card-language";
import { api, displayURL, getGameMode, requestKey, series, thumbURL } from "./game";
import { initTelemetry } from "./telemetry/index.js";
import {
  getOpeningAssetKey,
  getOpeningAssetUrls,
  preloadCoreOpeningAssets,
  preloadOpeningAssets,
  releaseOpeningAssetRefs,
} from "./utils/opening-assets";
import { getStoryProgress } from "./utils/story-collections";
import { includeOpeningInCollection } from "./utils/collection";
import {
  isBookPage,
  markBookCardRead,
  updateBookDiscoveries,
} from "./utils/book-guide";
import { installGestureGuards } from "./utils/gestures";
import {
  hasSoundChoice,
  isMusicMuted,
  isSoundMuted,
  playClick,
  preloadBookVoice,
  playCoinSpend,
  setMusicScene,
  subscribeMusic,
  subscribeSound,
  bindPlatformAudio,
  toggleMusicMuted,
} from "./utils/sound";
import "./style.css";
import "./styles/island-identity.css";
import "./styles/shell.css";
import "../shared/ui/memory-card.css";
import "./styles/dialogs.css";
import "./styles/card-detail.css";
import "./styles/edition-gate.css";
import "./styles/v2-shared.css";
import "./styles/widgets.css";
import "./styles/designated-trials.css";

const basePages = {
  shop: { title: "魔法商店", art: "shop" },
  book: { title: "Book!", art: "compass" },
  history: { title: "开包手札", art: "journal" },
  license: { title: "通行证", art: "passport" },
};

const standaloneTools = !(typeof __GI_DISABLE_EXTERNAL_LINKS__ !== "undefined" && __GI_DISABLE_EXTERNAL_LINKS__);
const validPages = new Set([...Object.keys(basePages), "map", "album", "help", "card-adjustments",
  ...(standaloneTools ? ["admin", "recover"] : [])]);

const parsePage = () => {
  const hash = window.location.hash.slice(1).replace(/^\/+|\/+$/g, "");
  if (hash.startsWith("license/series/")) return "license";
  return validPages.has(hash) ? hash : "shop";
};

if (parsePage() === "album") preloadBookArt();

// Offline shell + content-addressed art cache (production builds only; disabled on Bilibili Toy).
if (!(typeof __GI_DISABLE_SW__ !== "undefined" && __GI_DISABLE_SW__)) {
  registerServiceWorker({ base: import.meta.env.BASE_URL, enabled: import.meta.env.PROD });
}
const artPrefetcher = createPrefetcher();
const SORTED_ANNOUNCEMENTS = sortAnnouncements(ANNOUNCEMENTS);
if (parsePage() === "book") preloadBookVoice();

const stamp = (n) => (typeof n === "string" ? Date.parse(n) : Number(n));
const fmt = (n) => Number(n || 0).toLocaleString("zh-CN");
// Coin burst origin: an element / rect, or the target of a click event.
const coinSource = (from) =>
  from && typeof from === "object" && "nativeEvent" in from ? from.currentTarget || from.target : from;
const asTime = (ms) =>
  [Math.floor(ms / 60000), Math.floor(ms / 1000) % 60]
    .map((v) => String(Math.max(0, v)).padStart(2, "0"))
    .join(":");

const pendingOpeningStorageKey = (scope, userId, packId) =>
  "gi:pending-opening:" + scope + ":" + userId + ":" + packId;

const openingKeyOf = getOpeningAssetKey;

function Wordmark() {
  const { t } = useI18n();
  return (
    <a
      className="wordmark"
      href="#shop"
      aria-label={t("贪婪之岛魔法商店")}
      onClick={() => playClick()}
    >
      <img className="island-wordmark" src="/art/brand/greed-island-256.webp"
        srcSet="/art/brand/greed-island-256.webp 256w, /art/brand/greed-island-512.webp 512w, /art/brand/greed-island-768.webp 768w"
        sizes="(max-width: 760px) 120px, 180px" width="180" height="45" alt="GREED ISLAND" />
    </a>
  );
}

function Game({ fromTitle, fromCloud }) {
  const { lang, t, tx } = useI18n();
  const platform = usePlatform();
  const capabilities = useCapabilities();
  const entitlementStates = useEntitlementStates();
  const saveSyncStatus = useSaveSyncStatus();
  const locale = lang === "ja" ? "ja-JP" : lang === "en" ? "en-US" : "zh-CN";
  const fmtNum = (n) => Number(n || 0).toLocaleString(locale);
  const { frame } = useCardFrame();
  const [page, setPage] = useState(parsePage);
  const pageRef = useRef(page);
  pageRef.current = page;
  const lastNonBookPage = useRef(["book", "album"].includes(parsePage()) ? "shop" : parsePage());
  const [rawCards, setCards] = useState([]);
  const [language, setCardLanguage] = useState(() => {
    try {
      const stored = localStorage.getItem("greed-island:v2:card-language");
      if (stored) return readCardLanguage();
    } catch {
      /* ignore */
    }
    return lang;
  });
  const prevAppLangRef = useRef(lang);
  useEffect(() => {
    if (prevAppLangRef.current !== lang) {
      prevAppLangRef.current = lang;
      writeCardLanguage(lang);
      setCardLanguage(lang);
    }
  }, [lang]);
  const cards = useMemo(
    () => rawCards.map((card) => localizeCard(card, language)),
    [rawCards, language],
  );
  const selectLanguage = useCallback((value) => {
    if (fixedLanguage) return;
    writeCardLanguage(value);
    setCardLanguage(value);
  }, []);

  const [basePacks, setPacks] = useState([]);
  const [session, setSession] = useState(null);
  const tradeShop = session?.bookState?.tradeShop;
  const tradeShopUnlocked = Boolean(
    session?.bookState?.islandMap?.unlocked &&
    session?.bookState?.islandMap?.unlockedSites?.includes("antokiba_trade"),
  );
  const tenDrawUnlocked = Boolean(tradeShopUnlocked && tradeShop?.stock?.S02);
  const packs = useMemo(() => {
    if (!basePacks.length) return basePacks;
    const seen = new Set(basePacks.map((p) => p.id));
    const extras = [
      ...(tenDrawUnlocked ? [TEN_DRAW_PACK] : []),
      ...endgamePackConfigs(),
    ].filter((p) => !seen.has(p.id));
    return extras.length ? [...basePacks, ...extras] : basePacks;
  }, [basePacks, tenDrawUnlocked]);
  const [counterFocus, setCounterFocus] = useState(null);
  const [collection, setCollection] = useState([]);
  const [history, setHistory] = useState([]);
  const [modal, setModal] = useState(null);
  const [detail, setDetail] = useState(null);
  const [pendingReceipt, setReceipt] = useState(null);
  const receipt = pendingReceipt?.owner && pendingReceipt.owner !== session?.user?.id ? null : pendingReceipt;
  const closeReceipt = useCallback(() => setReceipt(null), []);
  const [accompanyRosterOwner, setAccompanyRosterOwner] = useState(null);
  const [dismissedAccompanyOwner, setDismissedAccompanyOwner] = useState(null);
  const [opening, setOpening] = useState(null);
  const openingRef = useRef(null);
  openingRef.current = opening;
  const acknowledgedSeriesOpeningsRef = useRef(new Set());
  const [pendingSeriesRewards, setPendingSeriesRewards] = useState(null);
  const [pendingDuelRewards, setPendingDuelRewards] = useState(null);
  const queuedDuelRewardsRef = useRef(null);
  const queuedDuelSeriesRef = useRef(null);
  const [bookDiscoveries, setBookDiscoveries] = useState(null);
  const [bookFocusCardId, setBookFocusCardId] = useState(null);
  const [recentFloorEvent, setRecentFloorEvent] = useState(null);
  const [recentHarvest, setRecentHarvest] = useState(null);
  const [diceStageOpen, setDiceStageOpen] = useState(false);
  // Coin-fx holds (utils/coin-fx.js): the purse shows the pre-gain balance and
  // counts up per landed coin. A hold carrying `balance` / `addToBalance`
  // applies it here, in the same tick, so the purse never flashes the total.
  const applyCoinBalance = useCallback((event) => {
    setSession((s) =>
      s
        ? { ...s, coins: event.balance !== undefined ? event.balance : (Number(s.coins) || 0) + event.amount }
        : s,
    );
  }, []);
  const heldCoins = useCoinPurse(applyCoinBalance);
  const [preloadState, setPreloadState] = useState(null);
  const [busy, setBusy] = useState(null);
  const [claimingPocket, setClaimingPocket] = useState(false);
  const [lastClaim, setLastClaim] = useState(null);
  const [error, setError] = useState("");
  const [init, setInit] = useState("loading");
  const [attempt, setAttempt] = useState(0);
  const muted = useSyncExternalStore(subscribeSound, isSoundMuted);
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
  const [pendingNotices, setPendingNotices] = useState(() => unreadAnnouncements(SORTED_ANNOUNCEMENTS, ANNOUNCEMENTS_SEEN_KEY));
  const [dismissedAdjustments, setDismissedAdjustments] = useState({});
  const [updateDismissed, setUpdateDismissed] = useState(false);
  const flatRendering = useRenderQuality() === "low";
  const updateReady = useSyncExternalStore(subscribeUpdateReady, isUpdateReady);

  const offset = useRef(0);
  const buyLock = useRef(false);
  const claimLock = useRef(false);
  const instantHoldKey = useRef(null);
  const starterLock = useRef(false);
  const starterTriggeredRef = useRef({});
  const milestoneLock = useRef(false);
  const milestoneTriggeredRef = useRef({});
  const syncSeq = useRef(0);
  const lastIdentity = useRef(null);
  const openingPreloadRef = useRef({ seq: 0, key: null, controller: null });
  const pendingOpeningStorageRef = useRef(null);

  useEffect(() => installGestureGuards(), []);
  useEffect(() => subscribeMusic(setMusicMutedState), []);

  useEffect(() => {
    if (isBookPage(page)) setMusicScene("book");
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
    let s, c, h;
    if (getGameMode() === "local") {
      ({ session: s, collection: c, history: h } = await api("local/resume", { method: "POST" }));
    } else {
      const state = await api("auth/me");
      s = state.user ? state : await api("auth/guest", { method: "POST" });
      [c, h] = await Promise.all([api("collection"), api("history")]);
    }
    if (seq === syncSeq.current) {
      acceptSession(s);
      setCollection(c.cards);
      setHistory(h.openings);
      return s;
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
          setPacks(p.packs.filter(pack => !isRetiredPack(pack.id)));
          window.giEditions?.ready();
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

  // One transition per real background window, never on the 30 s balance poll.
  // Serialize quick hide/show pairs so a slow write cannot reopen a settled window.
  const visibilityQueue = useRef(Promise.resolve());
  const hasOfflineBonus = session?.book?.deck?.some(id => id === "026" || id === "047");
  const pendingOffline = Boolean(session?.book?.offlineAccrual?.offlineSince);
  useEffect(() => {
    if (init !== "ready" || !session?.user?.id || (!hasOfflineBonus && !pendingOffline)) return;
    const id = session.user.id;
    let cancelled = false;
    function reportVisibility() {
      const phase = document.hidden ? "hidden" : "visible";
      const seq = syncSeq.current;
      visibilityQueue.current = visibilityQueue.current.then(async () => {
        if (lastIdentity.current !== id) return;
        const result = await api("book/offline", { method: "POST", body: { phase } });
        if (!cancelled && phase === "visible" && result.changed && !document.hidden &&
          id === lastIdentity.current && seq === syncSeq.current && result.session?.user?.id === id) {
          ++syncSeq.current;
          acceptSession(result.session);
        }
      }).catch(() => { /* A saved window can be settled on the next resume. */ });
    }
    if (document.hidden || pendingOffline) reportVisibility();
    document.addEventListener("visibilitychange", reportVisibility);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", reportVisibility);
    };
  }, [init, session?.user?.id, hasOfflineBonus, pendingOffline, acceptSession]);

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
  const heldCardIds = useMemo(() => new Set(
    collection.filter((entry) => Number(entry.copies) > 0).map(({ card }) => String(card.id)),
  ), [collection]);

  const ownedCardIds = useMemo(() => {
    const s = new Set(collection.filter(({ card }) => card.type !== "gm").map(({ card }) => card.id));
    for (const id of session?.bookState?.catalogUnlocked || session?.book?.catalogUnlocked || []) {
      const card = byId.get(String(id));
      if (!card || card.type !== "gm") s.add(String(id));
    }
    return s;
  }, [byId, collection, session?.book?.catalogUnlocked, session?.bookState?.catalogUnlocked]);
  const stereoUnlocked = useMemo(() => {
    const ids = new Set(session?.bookState?.catalogStereoUnlocked || session?.book?.catalogStereoUnlocked || []);
    // The receipt arrives before the collection refresh. Hide a sold-out
    // "again" button and allow inspection immediately, even on slow sync.
    if (opening?.pack?.id === "stereo_art" && !opening.preview) {
      for (const draw of opening.cards || []) if (draw.stereo) ids.add(String(draw.id));
    }
    return ids;
  }, [opening, session?.book?.catalogStereoUnlocked, session?.bookState?.catalogStereoUnlocked]);
  const altCardIds = useMemo(() => {
    const s = new Set(stereoUnlocked);
    for (const entry of collection) if (entry.variant === "alt") s.add(String(entry.card.id));
    for (const id of session?.bookState?.catalogAltUnlocked || session?.book?.catalogAltUnlocked || []) s.add(String(id));
    if (opening && !opening.preview) {
      for (const draw of opening.cards || []) if (draw.variant === "alt") s.add(String(draw.id));
    }
    return s;
  }, [collection, opening, stereoUnlocked, session?.book?.catalogAltUnlocked, session?.bookState?.catalogAltUnlocked]);
  const [preferredFullArtType, setPreferredFullArtType] = useState("slot");
  const fullArtCounts = useMemo(() => {
    const pack = packsById.get("full_art");
    if (!pack || !session?.user?.id || !cards.length) return null;
    const counts = Object.fromEntries(FULL_ART_TYPES.map((type) => [type, 0]));
    for (const card of eligibleCards(cards, pack)) {
      if (!altCardIds.has(String(card.id))) counts[card.type] += 1;
    }
    return counts;
  }, [altCardIds, cards, packsById, session?.user?.id]);
  const fullArtType = fullArtCounts?.[preferredFullArtType] ? preferredFullArtType
    : FULL_ART_TYPES.find((type) => fullArtCounts?.[type]) ?? preferredFullArtType;
  const fullArtRemaining = fullArtCounts ? Object.values(fullArtCounts).reduce((sum, n) => sum + n, 0) : null;
  // Use the confirmed card on replay or reload, even if the shop has already
  // moved to the next category. "Again" must not silently buy a different type.
  const receiptFullArtType = opening?.pack?.id === "full_art"
    ? opening.cards?.[0]?.type ?? byId.get(String(opening.cards?.[0]?.id))?.type ?? opening.pack.cardType
    : null;
  const stereoEligibleIds = useMemo(() => new Set(
    eligibleCards(cards, packsById.get("stereo_art"), { recordedCardIds: ownedCardIds }).map(card => String(card.id)),
  ), [cards, ownedCardIds, packsById]);
  const stereoArtRemaining = !session?.user?.id || !cards.length ? null
    : Array.from(stereoEligibleIds).filter(id => !stereoUnlocked.has(id)).length;
  const ownedTypes = ownedCardIds.size;
  const storyProgress = useMemo(() => getStoryProgress(ownedCardIds), [ownedCardIds]);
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
    if (!opening || opening.preview) return;
    startOpeningPreload(opening);
  }, [opening, startOpeningPreload]);

  // A frame change from another tab must run the same opening through the
  // gate again; the selected frame's card-back/template assets are different.
  useEffect(() => {
    if (!opening || opening.preview) return;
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

  function buy(pack, expectedCost = pack.cost) {
    if (buyLock.current || !session?.user?.id || parsePage() !== "shop") return;
    if (pack.id === "full_art" && fullArtRemaining === 0) return;
    if (pack.id === "stereo_art" && stereoArtRemaining === 0) return;
    // "Again" finishes the previous receipt, then presents a new sealed
    // wrapper. Closing that wrapper is free and cannot replay the last pack.
    if (opening) closeOpening();
    setError("");
    setOpening(previewPack(pack, expectedCost, session.user.id, requestKey()));
  }

  async function confirmTear() {
    if (buyLock.current || !opening?.preview || parsePage() !== "shop") return;
    buyLock.current = true;
    setBusy(opening.pack.id);
    setError("");
    try {
      const result = await settleTornPack(opening, {
        api, scope: getStorageScope(), storage: safeSessionStorage, confirm: recordConfirmedOpening,
      });
      if (Number(result.pack?.cost) > 0 && !result.replayed) playCoinSpend();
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
        setOpening({ ...result, stageKey: opening.stageKey });
        startOpeningPreload(result);
      }
      if (result?.luckReset && Array.isArray(result.floorContributors) && result.floorContributors.length > 0) {
        setRecentFloorEvent({
          id: result.openingId,
          total: Number(result.floorTotal ?? result.luck ?? 0),
          contributors: result.floorContributors,
        });
      }
      // Instant pack-open coins (Book! growth strip) wait for their burst in
      // the opening stage. Same tick as the balance. A quick "再来一包"
      // supersedes the previous strip: credit it now.
      if (instantHoldKey.current) releaseCoins(instantHoldKey.current);
      instantHoldKey.current = null;
      // Relic payouts (封坛生酒券) ride the same burst as the Book! instant coins.
      const instantOnly = Math.max(0, Number(result?.instantCoins) || 0);
      const relicGain = Number.isFinite(Number(result?.coinDelta)) && !result?.replayed
        ? Math.max(0, Number(result.coinDelta) + (Number(result?.pack?.cost) || 0) - instantOnly)
        : 0;
      const instantCoins = instantOnly + relicGain;
      if (instantCoins > 0 && parsePage() === "shop") {
        instantHoldKey.current = "instant:" + result.openingId;
        holdCoins(instantCoins, { key: instantHoldKey.current });
      }
      if (result?.session) acceptSession(result.session);
      else {
        setSession((s) => ({
          ...s,
          coins: result.coins,
          luck: result.luck ?? s?.luck ?? 0,
          book: result.book ?? s?.book,
        }));
      }
      await refresh();
    } catch (e) {
      // A failed refresh after an acknowledged purchase must not discard
      // the confirmed stage. Only remove the still-unpaid wrapper.
      setOpening((current) => current === opening ? null : current);
      if (e.code === "SESSION_CHANGED" || e.code === "PACK_PRICE_CHANGED" || e.code === "TRADE_PACK_LOCKED" || e.code === "STEREO_ART_EXHAUSTED" || e.code === "FULL_ART_EXHAUSTED" || e.status === 401) {
        await refresh().catch(() => {});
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
      recordConfirmedOpening(result);
      safeSessionStorage((s) => s.removeItem(storage));
      if (parsePage() === "shop") {
        // Hold welcomeReward from displayed coins until A-22 Toraemon flips open & showers coins into the HUD!
        const reward = Number(result.welcomeReward) || 0;
        if (reward > 0) holdCoins(reward, { key: "welcome" });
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
      recordConfirmedOpening(result);
      safeSessionStorage((s) => s.removeItem(storage));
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

  // Legacy harvest route (retained for starter / wallet fallback without dead harvest hold).
  const claimHarvest = useCallback(async (from = null) => {
    if (claimLock.current || !session?.user?.id) return null;
    claimLock.current = true;
    setClaimingPocket(true);
    setError("");
    try {
      const res = await api("vaults/claim", { method: "POST" });
      const harvest = res?.harvest || null;
      const gain = Math.max(0, Number(res?.coinDelta ?? harvest?.totalCoins) || 0);
      if (res?.session) acceptSession(res.session);
      else {
        if (res?.serverTime) offset.current = stamp(res.serverTime) - Date.now();
        setNow(Date.now() + offset.current);
        setSession((s) => (s ? { ...s, coins: res?.coins ?? s.coins } : s));
      }
      if (gain > 0) {
        setLastClaim({ earnedCoins: gain, ts: Date.now() });
        celebrateCoins({ amount: gain, from: coinSource(from) });
      }
      return res;
    } catch (e) {
      setError(e.message);
      return null;
    } finally {
      claimLock.current = false;
      setClaimingPocket(false);
    }
  }, [acceptSession, session?.user?.id]);
  const claimPocket = useCallback(async (from = null) => {
    if (Number(session?.bookState?.schemaVersion) < 6) return claimHarvest(from);
    if (claimLock.current || !session?.user?.id) return null;
    claimLock.current = true;
    setClaimingPocket(true);
    setError("");
    try {
      const res = await api("widgets/interact", {
        method: "POST",
        body: { cardId: STARTER_CARD_ID, action: "primary" },
      });
      const gain = Math.max(0, Number(res?.coinDelta ?? res?.widget?.coinsDelta) || 0);
      if (res?.session) acceptSession(res.session);
      else {
        if (res?.serverTime) offset.current = stamp(res.serverTime) - Date.now();
        setNow(Date.now() + offset.current);
        setSession((s) => (s ? { ...s, coins: res?.coins ?? s.coins } : s));
      }
      if (gain > 0) {
        setLastClaim({ earnedCoins: gain, ts: Date.now() });
        celebrateCoins({ amount: gain, from: coinSource(from) });
      }
      return { ...res, claimed: gain > 0, earnedCoins: gain };
    } catch (e) {
      setError(e.message);
      return null;
    } finally {
      claimLock.current = false;
      setClaimingPocket(false);
    }
  }, [acceptSession, claimHarvest, session?.bookState?.schemaVersion, session?.user?.id]);

  const ownsRiskDice = Boolean(session?.book?.hasDice);
  const showDetail = useCallback((card, variant) => setDetail({ card, variant }), []);

  const saveBookDeck = useCallback(async (nextDeck, meta = {}) => {
    const nextSession = await api("book/deck", {
      method: "POST",
      body: {
        deck: nextDeck,
        ...(meta?.presetId ? { presetId: meta.presetId } : {}),
        ...(meta?.presetName ? { presetName: meta.presetName } : {}),
        ...(meta?.activatePreset === false ? { activatePreset: false } : {}),
        ...(meta?.enforceCooldown ? { enforceCooldown: true } : {}),
      },
    });
    ++syncSeq.current; // An older background refresh must not replace this saved edit.
    acceptSession(nextSession);
    return nextSession;
  }, [acceptSession]);

  const updateCardAffix = useCallback(async (cardId, equipped) => {
    const nextSession = await api("book/card-affix", {
      method: "POST",
      body: { cardId, equipped },
    });
    ++syncSeq.current; // An older background refresh must not replace this saved edit.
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

  const consumeHarvest = useCallback((eventId) => {
    setRecentHarvest((cur) => (cur?.id === eventId ? null : cur));
  }, []);

  const knownPrints = useRef(null);
  knownPrints.current = { normal: ownedCardIds, alt: altCardIds, stereo: stereoUnlocked };

  // v4 adventure routes (spells, duels, events, relics, sever, unlock acks).
  // Every response carries the fresh session + `coinDelta`; positive deltas
  // burst out of the element that produced them, in the same tick as the
  // balance. Battles/events/salvage can change copies: resync the collection.
  const adventureCall = useCallback(async (route, body = {}, from = null, { quiet = false, recover } = {}) => {
    setError("");
    const priorPrints = knownPrints.current;
    let res;
    try {
      res = await api(route, { method: "POST", body });
    } catch (e) {
      if (recover || e.code === "SESSION_CHANGED" || e.status === 401 || e.status === 409) {
        const fresh = await refresh().catch(() => null);
        if (recover && fresh) {
          const confirmed = recover(fresh);
          if (confirmed) return confirmed;
        }
      }
      // Callers with their own feedback (the workbench toast) skip the page banner.
      if (!quiet) setError(e.message);
      throw e;
    }
    const delta = Math.round(Number(res?.coinDelta) || 0);
    if (res?.session) {
      // A background auth/me started before issuance must not restore the blank form.
      if (route === "intro/register" || route === "book/ending" || route.startsWith("trade/") || route.startsWith("map/") || route.startsWith("arena/")) syncSeq.current++;
      acceptSession(res.session);
      if (delta > 0) celebrateCoins({ amount: delta, from: coinSource(from) });
      if (delta < 0 && route.startsWith("map/")) playCoinSpend();
    } else {
      if (delta > 0) celebrateCoins({ amount: delta, from: coinSource(from), addToBalance: true });
      void refresh().catch(() => {});
    }
    const reward = adventureReceipt(route, res, priorPrints);
    if (reward) setReceipt(reward);
    api("collection")
      .then((c) => {
        if (Array.isArray(c?.cards)) setCollection(c.cards);
      })
      .catch(() => {});
    return res;
  }, [acceptSession, refresh]);

  const [adventureStage, setAdventureStage] = useState(null);
  const [mapFocusSiteId, setMapFocusSiteId] = useState(null);
  const [mapAutoLaunchSiteId, setMapAutoLaunchSiteId] = useState(null);
  const [rulerSummonAcking, setRulerSummonAcking] = useState(false);
  const [dismissedRulerSummonUsers, setDismissedRulerSummonUsers] = useState({});
  const [duelBriefing, setDuelBriefing] = useState(null);
  const [switchingPreset, setSwitchingPreset] = useState(false);
  const [journeyNotice, setJourneyNotice] = useState(null);
  const [tvPreview, setTvPreview] = useState(null);
  const [triggeringJourney, setTriggeringJourney] = useState(false);

  // ---- 成长播报: every cardExp increase (pack duplicates, full-art pulls,
  // feeding widgets…) is diffed from the session and announced.
  // Gains that land while a full-screen stage is up (opening, dice, duel,
  // event) wait until it closes so the popup never covers a reveal.
  const tradeDialogOpen = modal?.type === "trade";
  const [growthShow, setGrowthShow] = useState(null); // { entries, mode: "modal"|"toast", guide }
  const [growthTick, setGrowthTick] = useState(0);
  const growthPrev = useRef({ uid: null, map: null });
  const growthPending = useRef({ entries: [], fromPack: false });
  const growthCtx = useRef({ opening: null, stage: null });
  growthCtx.current = { opening, stage: adventureStage };
  const growthGuideOwner = session?.user?.id || "guest";
  const rememberGrowthGuide = useCallback(() => markGrowthGuideSeen(growthGuideOwner), [growthGuideOwner]);

  const growthExp = session?.bookState?.cardExp;
  const growthUid = session?.user?.id || null;
  useEffect(() => {
    if (!growthExp || typeof growthExp !== "object") return;
    const prev = growthPrev.current;
    if (prev.uid !== growthUid || !prev.map) {
      growthPrev.current = { uid: growthUid, map: { ...growthExp } };
      growthPending.current = { entries: [], fromPack: false };
      return;
    }
    const ctx = growthCtx.current;
    const packCards = Array.isArray(ctx.opening?.cards) ? ctx.opening.cards : null;
    const sourceOf = (cid) => {
      if (packCards) {
        const mine = packCards.filter((c) => String(c?.id) === cid);
        const alts = mine.filter((c) => c?.variant === "alt").length;
        const dups = mine.length - alts;
        const parts = [];
        if (dups > 0) parts.push(t("重复卡 ×{count}", { count: dups }));
        if (alts > 0) parts.push(t("全幅异画 ×{count}", { count: alts }));
        return parts.join(" · ") || t("开包");
      }
      if (ctx.stage?.type === "battle" || ctx.stage?.battle) return t("对决");
      if (ctx.stage?.type === "event" || ctx.stage?.event) return t("旅途事件");
      return undefined;
    };
    const entries = diffCardGrowth(prev.map, growthExp, sourceOf);
    growthPrev.current = { uid: growthUid, map: { ...growthExp } };
    if (!entries.length) return;
    growthPending.current = {
      entries: mergeGrowthEntries(growthPending.current.entries, entries),
      fromPack: growthPending.current.fromPack || Boolean(packCards),
    };
    setGrowthTick((t) => t + 1);
  }, [growthExp, growthUid]);

  useEffect(() => {
    if (growthShow || receipt || detail || journeyNotice || opening || tradeDialogOpen || pendingSeriesRewards || pendingDuelRewards || diceStageOpen || adventureStage) return;
    const { entries, fromPack } = growthPending.current;
    if (!entries.length) return;
    growthPending.current = { entries: [], fromPack: false };
    const guide = !growthGuideSeen(growthGuideOwner);
    const loud = guide || fromPack || entries.some((e) => e.leveledUp);
    // A beat after the stage closes so the page settles first.
    let shown = false;
    const id = window.setTimeout(() => {
      shown = true;
      setGrowthShow({ entries, mode: loud ? "modal" : "toast", guide });
    }, loud ? 380 : 120);
    return () => {
      window.clearTimeout(id);
      if (shown) return;
      // Not shown yet (a stage reopened): put the batch back.
      growthPending.current = {
        entries: mergeGrowthEntries(entries, growthPending.current.entries),
        fromPack: fromPack || growthPending.current.fromPack,
      };
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [growthTick, growthShow, receipt, detail, journeyNotice, opening, tradeDialogOpen, pendingSeriesRewards, pendingDuelRewards, diceStageOpen, adventureStage]);
  const closeGrowth = useCallback(() => setGrowthShow(null), []);
  const sessionRef = useRef(null);
  sessionRef.current = session;
  const openAdventureStage = useCallback((adv) => {
    setDuelBriefing(null);
    if (adv?.battle) setAdventureStage({
      // An old in-progress hand cannot be converted to a fresh three-phrase duel.
      type: "battle", view: adv.battle, rhythm: usesRhythmDuel(adv.battle), key: "b" + Date.now(),
    });
    else if (adv?.designatedTrial || adv?.pendingDesignatedTrial) {
      setAdventureStage({
        type: "trial",
        view: adv.designatedTrial || adv.pendingDesignatedTrial,
        key: "t" + Date.now(),
      });
    } else if (adv?.event) setAdventureStage({ type: "event", view: adv.event, key: "e" + Date.now() });
    else setAdventureStage(null);
  }, []);
  const interactWidget = useCallback(
    (payload, from) => adventureCall("widgets/interact", payload, from, { quiet: true }),
    [adventureCall],
  );
  const triggerEasterEgg = useCallback(
    (payload, from) => adventureCall("easter-egg/trigger", payload, from, { quiet: true }),
    [adventureCall],
  );
  const renamePreset = useCallback(
    (presetId, name) => adventureCall("presets/rename", { presetId, name }),
    [adventureCall],
  );
  const bindCushion = useCallback(
    (creatureId) => adventureCall("book/bind-cushion", { targetCardId: creatureId, creatureId }),
    [adventureCall],
  );
  const triggerGmToy = useCallback(
    async (cardId, targetId = null, options = {}) => {
      const res = await adventureCall("gm/toy", {
        cardId,
        ...(targetId ? { targetId } : {}),
        ...(options?.remove ? { remove: true } : {}),
      });
      if (res?.text) {
        setJourneyNotice({
          title: "GM 暗域特权发动",
          subtitle: `№ ${cardId}`,
          narration: res.text,
          rewardText: "岛屿底层规则已按你的意志响应",
        });
      }
      return res;
    },
    [adventureCall],
  );
  const triggerJourney = useCallback(async (from, tvAction = "auto") => {
    if (triggeringJourney) return;
    setTriggeringJourney(true);
    try {
      const payload = {
        interactive: true,
        ...(tvAction && tvAction !== "auto" ? { tvAction } : {}),
      };
      const res = await adventureCall("events/trigger", payload, from);
      if (res?.journey?.kind === "tv_preview") {
        setTvPreview(res.journey);
        setJourneyNotice(null);
      } else if (res?.designatedTrial) {
        setTvPreview(null);
        setJourneyNotice(null);
        openAdventureStage({ designatedTrial: res.designatedTrial });
      } else if (res?.event) {
        setTvPreview(null);
        setJourneyNotice(null);
        openAdventureStage({ event: res.event });
      } else if (res?.journey) {
        setTvPreview(null);
        setJourneyNotice(res.journey);
      }
    } finally {
      setTriggeringJourney(false);
    }
  }, [adventureCall, openAdventureStage, triggeringJourney]);
  const castSpell = useCallback(async (payload, from) => {
    const res = await adventureCall("spells/cast", payload, from);
    const cast = res?.cast || {};
    if (cast.arena?.stageId) {
      setAdventureStage({
        type: "arena",
        stageId: cast.arena.stageId,
        entry: cast.arena.entry || "brief",
        key: "a" + Date.now(),
      });
    } else if (cast.battle?.canSwitchPreset && usesRhythmDuel(cast.battle)) {
      setDuelBriefing({ battle: cast.battle, journey: null });
    } else if (cast.battle || cast.event) {
      openAdventureStage(cast);
    }
    return res;
  }, [adventureCall, openAdventureStage]);
  const genieWish = useCallback((payload, from) => adventureCall("genie/wish", payload, from), [adventureCall]);
  const battleAction = useCallback(
    async (payload, from, options) => {
      const res = await adventureCall("battle/action", payload, from, options);
      if (res?.ended && res?.outcome) {
        const duelLoot =
          Array.isArray(res.outcome.newCards) && res.outcome.newCards.length > 0
            ? {
                id: `duel-loot-${Date.now()}`,
                npcName: res.outcome.npcName || "",
                totalStolen: Array.isArray(res.outcome.cards)
                  ? res.outcome.cards.length
                  : res.outcome.newCards.length,
                cards: res.outcome.newCards,
              }
            : null;
        const duelSeries =
          Array.isArray(res.seriesCompletionRewards) && res.seriesCompletionRewards.length > 0
            ? {
                openingId: `duel-series-${Date.now()}`,
                rewards: res.seriesCompletionRewards,
              }
            : null;
        if (adventureStage?.type === "battle") {
          if (duelLoot) queuedDuelRewardsRef.current = duelLoot;
          if (duelSeries) queuedDuelSeriesRef.current = duelSeries;
        } else if (duelLoot) {
          if (duelSeries) queuedDuelSeriesRef.current = duelSeries;
          setPendingDuelRewards(duelLoot);
        } else if (duelSeries) {
          setPendingSeriesRewards(duelSeries);
        }
      }
      return res;
    },
    [adventureCall, adventureStage?.type],
  );
  const selectDuelPreset = useCallback((presetId) => adventureCall("battle/preset", { presetId }), [adventureCall]);
  const chooseEvent = useCallback(
    (choiceId, from, targetCardId = null, extraPayload = null) =>
      adventureCall(
        "event/choose",
        {
          choiceId,
          ...(targetCardId ? { targetCardId } : {}),
          ...(extraPayload && typeof extraPayload === "object" ? extraPayload : {}),
        },
        from,
      ),
    [adventureCall],
  );
  const mapCall = useCallback(
    (route, body, from = null) => adventureCall(route, { ...body, expectedUserId: session?.user?.id }, from, { quiet: true }),
    [adventureCall, session?.user?.id],
  );
  const exploreMapSite = useCallback(async (siteId) => {
    const res = await mapCall("map/explore", { siteId });
    openAdventureStage({ event: res.event });
  }, [mapCall, openAdventureStage]);
  const openArena = useCallback((target = null) => {
    if (!sessionRef.current?.adventure?.islandMap?.sites.some((s) => s.id === ARENA_SITE && s.discovered)) return;
    setAdventureStage({ type: "arena", key: "a" + Date.now(),
      ...(["arena", "genthru", "bounty"].includes(target) ? { entry: "brief", stageId: target } : {}),
    });
  }, []);
  const showDuel = useCallback((battle) => {
    if (!battle) return;
    if (battle.canSwitchPreset && usesRhythmDuel(battle)) setDuelBriefing({ battle, journey: null });
    else openAdventureStage({ battle });
  }, [openAdventureStage]);
  const acceptArenaDuel = useCallback(async (npcId, bountyId) => {
    const res = await mapCall("arena/accept", { npcId, ...(bountyId ? { bountyId } : {}) });
    showDuel(res?.battle);
  }, [mapCall, showDuel]);
  const fightFromEncounter = useCallback(async (npcId) => {
    const res = await mapCall("arena/accept", { npcId });
    setAdventureStage(null);
    showDuel(res?.battle);
  }, [mapCall, showDuel]);
  const startRpsMatch = useCallback(
    (retry, stage = null) =>
      mapCall("map/rps-start", { ...(retry || {}), ...(stage != null ? { stage } : {}) }),
    [mapCall],
  );
  const playRpsRound = useCallback((hand, from) => mapCall("map/rps-play", { hand }, from), [mapCall]);
  const startMapMinigame = useCallback(
    (siteId, retry, stage = null) =>
      mapCall("map/minigame-start", { ...(retry || {}), siteId, ...(stage != null ? { stage } : {}) }),
    [mapCall],
  );
  const playMapMinigame = useCallback(
    (siteId, choice, from) => mapCall("map/minigame-play", { siteId, choice }, from), [mapCall],
  );
  const openMapPage = useCallback((siteId = null) => {
    setAdventureStage(null);
    if (typeof siteId === "string" && siteId) setMapFocusSiteId(siteId);
    window.location.hash = "#map";
  }, []);
  const handleRulerSummonAction = useCallback(async (enterImmediately) => {
    const userId = sessionRef.current?.user?.id;
    if (rulerSummonAcking) return;
    setRulerSummonAcking(true);
    if (userId) {
      setDismissedRulerSummonUsers((prev) => ({ ...prev, [userId]: true }));
    }
    try {
      await adventureCall("adventure/ack", { kind: "ruler-summon", ...(userId ? { expectedUserId: userId } : {}) }, null, { quiet: true });
    } catch {
      /* best effort; local dismissal prevents trapping the player */
    } finally {
      setRulerSummonAcking(false);
    }
    if (enterImmediately) {
      setAdventureStage(null);
      setMapFocusSiteId("limeiro_quiz");
      setMapAutoLaunchSiteId("limeiro_quiz");
      window.location.hash = "#map";
    }
  }, [adventureCall, rulerSummonAcking]);
  const launchDesignatedTrial = useCallback(async (trialId, stage = null, retry = null) => {
    if (!trialId) return null;
    const payload = { trialId };
    if (stage != null) payload.stage = stage;
    if (retry && typeof retry === "object") Object.assign(payload, retry);
    const res = await adventureCall("trials/start", payload);
    if (res?.designatedTrial) {
      openAdventureStage({ designatedTrial: res.designatedTrial });
    }
    return res;
  }, [adventureCall, openAdventureStage]);
  const resolveDesignatedTrial = useCallback(async (trialId, outcome, stage = null) => {
    const payload = { trialId, outcome };
    if (stage != null) payload.stage = stage;
    const res = await adventureCall("trials/resolve", payload);
    if (Array.isArray(res?.seriesCompletionRewards) && res.seriesCompletionRewards.length > 0) {
      setPendingSeriesRewards({
        openingId: `trial-${trialId}-${Date.now()}`,
        rewards: res.seriesCompletionRewards,
      });
    }
    return res;
  }, [adventureCall]);
  const dismissBattleStage = useCallback(() => {
    setAdventureStage(null);
    const duelLoot = queuedDuelRewardsRef.current;
    if (duelLoot) {
      queuedDuelRewardsRef.current = null;
      setPendingDuelRewards(duelLoot);
      return;
    }
    const duelSeries = queuedDuelSeriesRef.current;
    if (duelSeries) {
      queuedDuelSeriesRef.current = null;
      setPendingSeriesRewards(duelSeries);
    }
  }, []);
  // Closing a story always returns to the island. An accepted invitation may
  // still be waiting on the map and must not take over the journey strip.
  const closeEventStage = useCallback(() => setAdventureStage(null), []);
  const resumeJourney = useCallback(() => {
    playClick();
    const adv = sessionRef.current?.adventure;
    if (adv?.pendingDesignatedTrial) {
      openAdventureStage({ designatedTrial: adv.pendingDesignatedTrial });
      return;
    }
    if (adv?.pendingEventPreview && !adv?.event) {
      const p = adv.pendingEventPreview;
      setTvPreview({
        kind: "tv_preview",
        title: p.title,
        narration: p.hint || "如果电视为你提前截获了即将到来的岛屿频道信号。",
        nature: p.kind,
        preview: p,
      });
      return;
    }
    if (adv?.event) openAdventureStage({ event: adv.event });
  }, [openAdventureStage]);
  const severCard = useCallback((cardId, on) => adventureCall("book/sever", { cardId, on }), [adventureCall]);
  const salvageDuplicates = useCallback((payload, from) => adventureCall("relics/salvage", payload, from), [adventureCall]);
  const bookDeckIds = useMemo(
    () => (Array.isArray(session?.book?.deck) ? session.book.deck.map(String) : []),
    [session?.book?.deck],
  );

  // Older builds kept a per-tab queue that could outlive a visit through
  // the shop's album link. Retire only that queue, never the game save.
  useEffect(() => {
    const uid = session?.user?.id;
    if (uid) safeSessionStorage((s) => s.removeItem(`gi:new-book-cards:${getStorageScope()}:${uid}`));
  }, [session?.user?.id]);

  useEffect(() => {
    const userId = session?.user?.id;
    if (init !== "ready" || !userId || byId.size === 0) return;
    setBookDiscoveries((previous) => updateBookDiscoveries(previous, {
      userId, page, ownedCardIds, deckIds: bookDeckIds, byId,
    }));
  }, [ownedCardIds, bookDeckIds, byId, init, page, session?.user?.id]);

  const readNewBookCard = useCallback((cardId) => {
    setBookDiscoveries((current) => {
      if (!current?.visiting) return current;
      const ids = markBookCardRead(current.ids, cardId);
      return ids === current.ids ? current : { ...current, ids };
    });
  }, []);

  const openBookPage = useCallback((focusCardId = null) => {
    playClick();
    if (typeof focusCardId === "string" && focusCardId) {
      setBookFocusCardId(focusCardId);
    }
    window.location.hash = "#book";
  }, []);
  const ackUnlock = useCallback((packId) => adventureCall("adventure/ack", { kind: "unlock", packId }), [adventureCall]);
  const placeStarterInBook = useCallback((focusCardId = null) => {
    playClick();
    if (typeof focusCardId === "string" && focusCardId) {
      setBookFocusCardId(focusCardId);
    }
    window.location.hash = "#book";
  }, []);
  const backToShop = useCallback(() => {
    playClick();
    window.location.hash = "#shop";
    window.setTimeout(() => {
      const guided = document.querySelector('[data-workbench] [data-guide-target="true"]') || document.querySelector("[data-workbench]");
      if (guided) guided.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 120);
  }, []);
  const openDiceStage = useCallback(() => {
    if (!ownsRiskDice) return;
    setDetail(null);
    setModal(null);
    setDiceStageOpen(true);
  }, [ownsRiskDice]);
  const handleLuckUpdated = useCallback(({ luck, coins, dice, eventGauge, serverTime, coinGain = 0, from = null }) => {
    if (serverTime) offset.current = stamp(serverTime) - Date.now();
    setNow(Date.now() + offset.current);
    if (coins != null && coinGain > 0) celebrateCoins({ amount: coinGain, from });
    setSession((s) =>
      s
        ? {
            ...s,
            luck: luck ?? s.luck ?? 0,
            coins: coins ?? s.coins,
            dice: dice ?? s.dice,
            adventure: eventGauge && s.adventure ? { ...s.adventure, eventGauge } : s.adventure,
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
  const acknowledgeSeriesReward = useCallback((openingId) => {
    if (openingId) acknowledgedSeriesOpeningsRef.current.add(String(openingId));
  }, []);
  const closeOpening = useCallback(() => {
    const closing = openingRef.current;
    if (
      closing &&
      !closing.preview &&
      Array.isArray(closing.seriesCompletionRewards) &&
      closing.seriesCompletionRewards.length > 0 &&
      (!closing.openingId || !acknowledgedSeriesOpeningsRef.current.has(String(closing.openingId)))
    ) {
      if (closing.openingId) acknowledgedSeriesOpeningsRef.current.add(String(closing.openingId));
      setPendingSeriesRewards({
        openingId: closing.openingId || "series-reward",
        rewards: closing.seriesCompletionRewards,
      });
    }
    clearPendingOpening();
    cancelOpeningPreload();
    // A welcome / growth-strip burst that never started is credited now.
    releaseCoins("welcome");
    if (instantHoldKey.current) releaseCoins(instantHoldKey.current);
    instantHoldKey.current = null;
    setOpening(null);
  }, [cancelOpeningPreload, clearPendingOpening]);

  // Route changes intentionally dismiss the full-screen opening stage while
  // preserving its purchase-scoped recovery record. The recovery effect below
  // is shop-only, so navigating to the book/history page cannot immediately
  // reclaim the overlay; returning to the shop can still resume that exact,
  // idempotent opening if the refresh was interrupted.
  useEffect(() => {
    const onRouteChange = () => {
      const target = parsePage();
      const fromPage = pageRef.current;
      // Book! with unsaved changes: stay on the page and let BookStage ask
      // whether to save; it navigates to the target itself afterwards.
      if (isBookPage(fromPage) && !isBookPage(target) && shouldBlockLeave(window.location.hash || "#shop")) {
        window.history.replaceState(window.history.state, "", "#" + fromPage);
        return;
      }
      if (opening) {
        cancelOpeningPreload();
        setOpening(null);
      }
      // Leaving the page drops every burst source: credit held coins now.
      releaseCoins();
      const nextPage = target;
      if (!isBookPage(nextPage)) lastNonBookPage.current = nextPage;
      if (nextPage !== "shop") setCounterFocus(null);
      if (nextPage !== "map") setMapFocusSiteId(null);
      setPage(nextPage);
      setModal(null);
      setDetail(null);
      setDiceStageOpen(false);
      setAdventureStage(null);
      setDuelBriefing(null);
      setTvPreview(null);
      setJourneyNotice(null);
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
      const pending = safeSessionStorage((storage) => recoverOpening(storage, {
        scope, userId: session.user.id, packId, local: getGameMode() === "local", history,
        milestone: MILESTONE_PACKS.some((m) => m.id === packId),
      }));
      if (!pending) continue;
      const restored = pending.opening;
      pendingOpeningStorageRef.current = pending.key;
      if (packId === "starter" && Number(restored.welcomeReward) > 0) {
        holdCoins(Number(restored.welcomeReward), { key: "welcome" });
      }
      setOpening(restored);
      startOpeningPreload(restored);
      break;
    }
  }, [history, init, opening, packs, page, session?.user?.id, startOpeningPreload]);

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
    // Root visitors already chose their edition in V1. A second prompt
    // here would interrupt registration and repeat on every browser visit.
    if (!capabilities.allowEditionSwitch || window.giEditions) {
      setLegacyGate({ status: "none", legacy: null, userId });
      return;
    }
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
  }, [capabilities.allowEditionSwitch, init, session?.legacyJoin, session?.user?.id]);

  const joinSecondEdition = useCallback(async (from = null, payload = undefined) => {
    const res = await joinFromLegacyV1(payload ? { payload } : undefined);
    const gain = Number(res?.grantCoins) || 0;
    if (res?.session?.user?.id && res.session.user.id === lastIdentity.current) {
      acceptSession(res.session);
      if (gain > 0) celebrateCoins({ amount: gain, from: coinSource(from) });
    } else if (gain > 0) {
      celebrateCoins({ amount: gain, from: coinSource(from), addToBalance: true });
    }
    await refresh();
    setLegacyGate((g) => ({ ...g, status: "joined" }));
  }, [acceptSession, refresh]);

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
  // the cards this player owns. Foreground artwork takes priority while
  // opening packs, exploring the map or loading a match.
  // Sync platform extension state (claimed offers & remaining gift vouchers) whenever session updates
  useEffect(() => {
    if (platform?.entitlements && session?.extensions) {
      platform.entitlements.syncFromExtensions(session.extensions);
    }
  }, [platform, session?.extensions]);

  // Background audio suspension + bidirectional cloud sync lifecycle
  const progress = useMemo(() => {
    const next = capabilities.cloudSync ? cloudProgressFor(platform) : null;
    if (next) next.onRestored = refresh;
    return next;
  }, [capabilities.cloudSync, platform, refresh]);

  useEffect(() => bindPlatformAudio(platform?.lifecycle), [platform]);

  useEffect(() => {
    if (init !== "ready" || !progress) return undefined;
    return startCloudUploads(progress, platform.saveSync, {
      ...platform.lifecycle, onMutation: subscribeGameMutations,
    });
  }, [init, platform, progress]);

  const handleCompareCloudProgress = useCallback(() => progress.run("compare"), [progress]);
  const handleRecheckCloudProgress = useCallback(() => progress.run("recheck"), [progress]);
  const handleManualCloudSync = useCallback(() => progress.run("manual"), [progress]);
  const handleUseRemoteCloudSave = useCallback(() => progress.run("remote"), [progress]);
  const handleKeepLocalCloudSave = useCallback(() => progress.run("local"), [progress]);
  const handleStartFreshForNewAccount = useCallback(() => progress.run("fresh"), [progress]);

  const handleClaimPlatformOffer = useCallback(async (offer) => {
    if (!platform || !offer) return null;
    const current = platform.entitlements?.getState(offer.id);
    if (!current?.canClaim) throw new Error(t("请先刷新福利资格。"));
    const active = current.offer;
    const res = await claimPlatformOffer({
      namespace: active.namespace || platform.extensionNamespace,
      offerId: active.id,
      rewards: active.rewards,
      repeatable: active.repeatable || "once",
    });
    if (res?.session) acceptSession(res.session);
    return res;
  }, [acceptSession, platform, t]);

  const handleOpenPlatformVoucher = useCallback(async (packId) => {
    if (!platform || !session?.user?.id) return;
    if (parsePage() !== "shop") window.location.hash = "shop";
    if (opening) closeOpening();
    setBusy(packId);
    setError("");
    try {
      const result = await openPlatformVoucher({
        namespace: platform.extensionNamespace,
        packId,
        idempotencyKey: requestKey(),
      });
      const stageKey = requestKey();
      setOpening({ ...result, stageKey });
      startOpeningPreload(result);
      if (result?.session) acceptSession(result.session);
      await refresh();
    } finally {
      setBusy(null);
    }
  }, [acceptSession, closeOpening, opening, platform, refresh, session?.user?.id, startOpeningPreload]);

  // Match the album: count each known non-GM entry once, including spent cards
  // in the permanent catalog, even if an imported save also contains unknown IDs.
  const collectionMetric = useMemo(
    () => cards.filter((card) => card.type !== "gm" && ownedCardIds.has(String(card.id))).length,
    [cards, ownedCardIds],
  );
  const hunterStarMetric = useMemo(() => {
    const bs = session?.bookState;
    if (!bs || typeof bs !== "object") return 0;
    let ssAffixCount = 0;
    if (bs.v5Affixes && typeof bs.v5Affixes === "object") {
      for (const entry of Object.values(bs.v5Affixes)) {
        const list = Array.isArray(entry?.unlocked) ? entry.unlocked : [];
        for (const a of list) {
          if (a?.rank === "SS") ssAffixCount += 1;
        }
      }
    }
    let maxedCardCount = 0;
    if (bs.cardExp && typeof bs.cardExp === "object") {
      for (const exp of Object.values(bs.cardExp)) {
        if (Number(exp) >= 18) maxedCardCount += 1;
      }
    }
    const gmCount = Array.isArray(bs.gmUnlocked) ? bs.gmUnlocked.length : 0;
    return (
      collectionMetric * 10 +
      altCardIds.size * 25 +
      stereoUnlocked.size * 60 +
      ssAffixCount * 35 +
      maxedCardCount * 20 +
      gmCount * 120
    );
  }, [altCardIds.size, collectionMetric, session?.bookState, stereoUnlocked.size]);

  const bountyMetric = useMemo(() => {
    const bs = session?.bookState;
    if (!bs || typeof bs !== "object") return 0;
    const arenaProf = bs.nenArena?.profile || bs.nenArena;
    const winsCount = Array.isArray(arenaProf?.wins) ? arenaProf.wins.length : 0;
    const duelMedalsCount = Array.isArray(arenaProf?.duelMedals) ? arenaProf.duelMedals.length : 0;
    const legacyMedalsCount = Array.isArray(arenaProf?.medals) ? arenaProf.medals.length : 0;
    const medalsCount = Math.max(duelMedalsCount, legacyMedalsCount);
    const visited = Array.isArray(bs.adventure?.visited) ? bs.adventure.visited : [];
    const bountiesCleared = ["antokiba_bounty_nen", "antokiba_bounty_steal"].filter((id) => visited.includes(id)).length;
    const mapAch = Array.isArray(bs.islandMap?.achievements) ? bs.islandMap.achievements.length : 0;
    const trialsCleared = bs.designatedTrials?.records && typeof bs.designatedTrials.records === "object"
      ? Object.values(bs.designatedTrials.records).filter((r) => Number(r?.clearedStage || 0) > 0).length
      : 0;
    const battlesWon = Number(bs.stats?.battlesWon || 0);
    return (
      winsCount * 100 +
      medalsCount * 250 +
      bountiesCleared * 150 +
      mapAch * 80 +
      trialsCleared * 60 +
      battlesWon * 15
    );
  }, [session?.bookState]);

  const wealthMetric = useMemo(() => {
    const bs = session?.bookState;
    if (!bs || typeof bs !== "object") return 0;
    const widgetCoinsTotal = Math.max(0, Number(bs.stats?.widgetCoinsTotal || 0));
    const packCoinsSpent = Math.max(0, Number(bs.stats?.packCoinsSpent || 0));
    const currentCoins = Math.max(0, Number(session?.coins || 0));
    return Math.min(16_777_215, Math.floor(widgetCoinsTotal + currentCoins + packCoinsSpent * 0.2));
  }, [session?.bookState, session?.coins]);

  useEffect(() => {
    if (init !== "ready" || !capabilities.leaderboard || !platform?.leaderboard || !session) return;
    if (progress && !progress.confirmed()) return;
    if (collectionMetric > 0) void platform.leaderboard.submit("collection", collectionMetric).catch(() => {});
    if (hunterStarMetric > 0) void platform.leaderboard.submit("hunterStar", hunterStarMetric).catch(() => {});
    if (bountyMetric > 0) void platform.leaderboard.submit("bounty", bountyMetric).catch(() => {});
    if (wealthMetric > 0) void platform.leaderboard.submit("wealth", wealthMetric).catch(() => {});
  }, [
    bountyMetric,
    capabilities.leaderboard,
    collectionMetric,
    hunterStarMetric,
    init,
    platform,
    progress,
    saveSyncStatus,
    session,
    wealthMetric,
  ]);

  const prefetchSeeded = useRef(false);
  useEffect(() => {
    if (!import.meta.env.PROD || !capabilities.allowServiceWorker || init !== "ready" || prefetchSeeded.current) return;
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
  const pauseArtPrefetch = init !== "ready" || Boolean(opening) || page === "map" ||
    adventureStage?.type === "arena" || adventureStage?.type === "battle";
  useEffect(() => {
    if (pauseArtPrefetch) artPrefetcher.pause();
    else artPrefetcher.resume();
  }, [pauseArtPrefetch]);

  // Only changes published after this player joined are news to them.
  const playerId = session?.user?.id;
  const playerCreatedAt = session?.user?.createdAt;
  const visibleNotices = useMemo(() => playerId ? announcementsForPlayer(SORTED_ANNOUNCEMENTS, playerCreatedAt) : [], [
    playerId, playerCreatedAt,
  ]);
  const unreadNotices = pendingNotices.filter((item) => visibleNotices.includes(item));
  const noticeTutorialStep = session?.adventure?.tutorial?.step ?? "done";
  const adjustmentNotices = useMemo(() => pendingCardAdjustmentReleases(
    session?.bookState?.cardAdjustmentNotices ?? session?.book?.cardAdjustmentNotices,
    heldCardIds,
  ).filter(({ id }) => !dismissedAdjustments[session?.user?.id]?.includes(id)), [
    session?.bookState?.cardAdjustmentNotices,
    session?.book?.cardAdjustmentNotices,
    session?.user?.id,
    heldCardIds,
    dismissedAdjustments,
  ]);
  const showRulerSummon =
    init === "ready" &&
    Boolean(session?.starterClaimed) &&
    Boolean(session?.adventure?.rulerSummon?.pending) &&
    !dismissedRulerSummonUsers[session?.user?.id] &&
    !opening &&
    !pendingSeriesRewards &&
    !pendingDuelRewards &&
    !adventureStage &&
    !detail &&
    !receipt &&
    !modal &&
    !diceStageOpen &&
    !duelBriefing &&
    !tvPreview &&
    !journeyNotice;
  const canShowNotice =
    init === "ready" &&
    Boolean(session?.starterClaimed) &&
    noticeTutorialStep === "done" &&
    !showRulerSummon &&
    !opening &&
    !detail &&
    !receipt &&
    !modal &&
    !diceStageOpen &&
    !adventureStage &&
    !duelBriefing &&
    !tvPreview &&
    !journeyNotice;
  const showAdjustmentNotices =
    canShowNotice && page === "shop" && growthShow?.mode !== "modal" && adjustmentNotices.length > 0;
  const showNotices =
    canShowNotice && unreadNotices.length > 0 &&
    !["help", "recover", "card-adjustments"].includes(page);
  const closeAdjustmentNotices = useCallback(() => {
    const userId = session?.user?.id;
    const releaseIds = adjustmentNotices.map(({ id }) => id);
    if (!userId || releaseIds.length === 0) return;
    setDismissedAdjustments((previous) => ({
      ...previous,
      [userId]: [...new Set([...(previous[userId] || []), ...releaseIds])],
    }));
    // Only the acknowledgement changes. Do not replace wallet or collection
    // state with a session that could race another action after dismissal.
    void api("adventure/ack", {
      method: "POST", body: { kind: "card-adjustments", releaseIds, expectedUserId: userId },
    }).catch(() => {});
  }, [adjustmentNotices, session?.user?.id]);
  const closeNotices = useCallback(() => {
    markAnnouncementsSeen(visibleNotices, ANNOUNCEMENTS_SEEN_KEY);
    setPendingNotices((items) => items.filter((item) => !visibleNotices.includes(item)));
  }, [visibleNotices]);
  useEffect(() => {
    if (page === "help" && unreadNotices.length > 0) closeNotices();
  }, [closeNotices, page, unreadNotices.length]);

  // Activation code redeemed: coins burst out of the redeem button.
  const handleCodeRedeemed = useCallback((res, from) => {
    const gain = Number(res?.coins) || 0;
    if (gain <= 0) return;
    if (res?.session?.user?.id && res.session.user.id === lastIdentity.current) {
      acceptSession(res.session);
      celebrateCoins({ amount: gain, from: coinSource(from) });
    } else {
      celebrateCoins({ amount: gain, from: coinSource(from), addToBalance: true });
    }
  }, [acceptSession]);

  const handleRecovered = useCallback(async () => {
    if (session?.user?.id) {
      starterTriggeredRef.current[session.user.id] = false;
    }
    await refresh();
  }, [refresh, session?.user?.id]);

  const firstArrival = needsArrival(session);
  useEffect(() => {
    if (!arrivalGift || arrivalGift.user !== session?.user?.id || firstArrival || opening || !session?.starterClaimed) return;
    const { amount } = arrivalGift;
    arrivalGift = null;
    celebrateCoins({ amount });
  }, [firstArrival, opening, session?.starterClaimed, session?.user?.id]);
  const readyForStarter = init === "ready" && session?.user?.id && !opening &&
    localSaveChecked && !localSaveCandidate && legacyGate.userId === session.user.id &&
    legacyGate.status !== "checking" && legacyGate.status !== "pending";

  // Offer the starter on the shop landing screen; deep links open their requested page.
  useEffect(() => {
    if (!readyForStarter || page !== "shop" || firstArrival || session.starterClaimed) return;
    if (starterTriggeredRef.current[session.user.id]) return;
    starterTriggeredRef.current[session.user.id] = true;
    openStarter();
  }, [firstArrival, readyForStarter, openStarter, page, session?.starterClaimed, session?.user?.id]);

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

  const displayedCoins = Math.max(0, (session?.coins ?? 0) - heldCoins);
  const adventure = session?.adventure || null;
  const tutorialStep = adventure?.tutorial?.step ?? session?.bookState?.tutorial?.step ?? "done";
  const tutorialStage = adventure?.tutorial?.stage ?? session?.bookState?.tutorial?.stage ?? (tutorialStep === "done" ? "done" : "open_starter");
  const tutorialGuidance = adventure?.tutorial?.guidance ?? null;
  const [goalDismissed, setGoalDismissed] = useState(false);
  const scrollToShopAnchor = useCallback((selector) => {
    const el = document.querySelector(selector);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
  }, []);
  const skipOnboarding = useCallback(() => {
    void adventureCall("adventure/ack", { kind: "tutorial" }, null, { quiet: true });
  }, [adventureCall]);
  const handleAttendantAction = useCallback((guidance) => {
    if (!guidance) return;
    if (guidance.focusAnchor === "starter") {
      openStarter();
      return;
    }
    if (guidance.focusAnchor === "book_card") {
      openBookPage(guidance.targetCardId || null);
      return;
    }
    if (guidance.focusAnchor === "workbench_card") {
      const target = document.querySelector('[data-workbench] [data-guide-target="true"]') || document.querySelector("[data-workbench]");
      if (target) target.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    if (guidance.focusAnchor === "pack_counter") {
      scrollToShopAnchor("[data-counter-target]");
      return;
    }
    if (guidance.focusAnchor === "journey_bar") {
      scrollToShopAnchor("[data-event-target]");
      return;
    }
  }, [openBookPage, openStarter, scrollToShopAnchor]);
  const luckVisible = adventure?.luckVisible ?? true;
  const goldDustRelic = Boolean(adventure?.relics?.some((r) => r?.id === "gold_dust_bag"));
  // Queued pack unlocks (contract §3) are celebrated together in ONE banner
  // instead of a stack of modal ceremonies; the gift vouchers stay on the
  // counter (free-pack tiles glow) whatever the player picks.
  const pendingUnlockIds = useMemo(
    () => (adventure?.pendingUnlocks || []).map(String),
    [adventure?.pendingUnlocks],
  );
  const combinedPackLadder = useMemo(
    () => [...(adventure?.packLadder || []), ...(adventure?.endgamePacks || [])],
    [adventure?.endgamePacks, adventure?.packLadder],
  );
  const unlockEntries = useMemo(
    () =>
      pendingUnlockIds
        .map((id) => combinedPackLadder.find((entry) => String(entry?.id) === id) || null)
        .filter(Boolean),
    [combinedPackLadder, pendingUnlockIds],
  );
  const ackAllUnlocks = async () => {
    for (const id of pendingUnlockIds) await ackUnlock(id);
  };
  const dismissUnlock = ackAllUnlocks;
  // Acknowledge the unlock, then show a sealed gift. Never convert this
  // action to a paid purchase if another tab already used the voucher.
  const openUnlockedPack = async () => {
    const first = unlockEntries.find((entry) => entry.gifted !== false && !(entry.id === "full_art" && fullArtRemaining === 0));
    await ackAllUnlocks();
    if (!first) return;
    const pack = packsById.get(first.id);
    if (pack) buy(pack, 0);
  };
  // "Something to do here" signals for the tab bar / journey strip.
  // Even a pre-update duel can wait in the spell bag or on the map. The journey
  // bar always belongs to stories, first-discovery trials, and paused TV previews.
  const activeTrip = adventure?.pendingDesignatedTrial
    ? { kind: "trial", title: tx(adventure.pendingDesignatedTrial.rumorTitle || "") }
    : adventure?.event
      ? { kind: "event", title: tx(adventure.event.title || "") }
      : adventure?.pendingEventPreview
        ? { kind: "event", title: t("如果电视 · {title}", { title: adventure.pendingEventPreview.title ? tx(adventure.pendingEventPreview.title) : t("频道预告") }) }
        : null;
  // Wait for the actual grant and all higher-priority rewards. Opening the
  // list uses the regular spell picker and never casts a card by itself.
  const accompanySpell = adventure?.spells?.find((spell) => String(spell.id) === "1039" && spell.count > 0);
  const canShowAccompany = Boolean(canShowNotice && accompanySpell && !activeTrip && !adventure?.battle
    && !busy && !pendingSeriesRewards && !pendingDuelRewards && !tradeDialogOpen && !growthShow
    && (page === "shop" || page === "map" || page === "book") && (page !== "shop" || !unlockEntries.length));
  const finishAccompanyGuide = async (visit) => {
    const owner = session.user.id;
    try {
      await adventureCall("adventure/ack", { kind: "accompany-guide", expectedUserId: owner }, null, { quiet: true });
    } catch {
      // A failed acknowledgement should never lock the player in the guide.
      // Leave the saved flag pending so it can be acknowledged after reload.
      setDismissedAccompanyOwner(owner);
    }
    if (visit && sessionRef.current?.user?.id === owner) setAccompanyRosterOwner(owner);
  };
  const journeyReady = Boolean(adventure?.eventGauge?.ready || adventure?.eventGauge?.nextMainStoryId === BISKY_STORY) && !activeTrip;
  const freePackTotal = Object.entries(session?.book?.freePacks || {}).reduce(
    (sum, [id, n]) => sum + (packsById.has(id) && id !== "stereo_art" && !(id === "full_art" && fullArtRemaining === 0) ? Math.max(0, Number(n) || 0) : 0),
    0,
  );
  const shopAlert = Boolean(session?.starterClaimed) && Boolean(activeTrip || journeyReady || freePackTotal > 0);
  const activeNewBookCardIds = bookDiscoveries && bookDiscoveries.userId === session?.user?.id &&
    tutorialStep !== "open" && tutorialStep !== "place" ? bookDiscoveries.ids : [];
  const bookAlert = !isBookPage(page) && !bookDiscoveries?.visiting && activeNewBookCardIds.length
    ? t("Book! 有新卡，打开即清除提醒") : "";
  const livePocket = useMemo(
    () => getLivePocket(session, now, { ownedCardIds: heldCardIds, altCardIds, walletCoins: session?.coins ?? 0 }),
    [altCardIds, now, heldCardIds, session],
  );
  const liveDice = useMemo(
    () => getLiveDice(session, now, Boolean(session?.book?.hasDice)),
    [session, now],
  );
  // Live harvest preview (vaults fill over time): re-evaluated every 5 s.
  const harvestTick = Math.floor(now / 5000);
  const liveHarvest = useMemo(() => {
    const adv = session?.adventure;
    const bookState = session?.bookState;
    if (bookState && byId.size > 0) {
      try {
        const view = buildHarvestPreview({
          bookState,
          ownedCardIds,
          altCardIds,
          catalogById: byId,
          walletCoins: session?.coins ?? 0,
          now: harvestTick * 5000,
        });
        const p = view?.harvestPreview || {};
        return { ready: Boolean(p.ready), expected: Math.max(0, Math.round(Number(p.expectedCoins) || 0)) };
      } catch {
        /* fall back to the session snapshot */
      }
    }
    return {
      ready: Boolean(adv?.harvestReady),
      expected: Math.max(0, Math.round(Number(adv?.harvestPreview?.expectedCoins) || 0)),
    };
  }, [altCardIds, byId, harvestTick, ownedCardIds, session]);
  const coinProgress = livePocket.unlocked
    ? livePocket.isFull
      ? 1
      : livePocket.intervalMs > 0
        ? Math.max(0, Math.min(1, 1 - livePocket.nextInMs / livePocket.intervalMs))
        : 0
    : 0;
  const activePreloadState = opening && !opening.preview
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
  const arenaUnlocked = adventure?.islandMap?.sites?.some((site) => site.id === ARENA_SITE && site.discovered);
  const mapUnlocked = Boolean(adventure?.islandMap?.unlocked || session?.bookState?.islandMap?.unlocked);
  const arenaDuelCount = Array.isArray(adventure?.arenaDuels) ? adventure.arenaDuels.length : 0;
  const mapHasIntro = Array.isArray(adventure?.mapIntroductions) && adventure.mapIntroductions.length > 0;
  const mapHasBattle = Boolean(adventure?.battle);
  const mapHasUnbeaten = Boolean(
    Array.isArray(adventure?.islandMap?.sites)
      ? adventure.islandMap.sites.some((s) => s.status === "minigame" && s.discovered && !s.completed)
      : !adventure?.islandMap?.rps?.championEarned,
  );
  const mapAlert = mapUnlocked && (mapHasBattle || arenaDuelCount > 0 || mapHasIntro || mapHasUnbeaten);
  const mapAlertLabel = mapHasBattle
    ? t("战斗场有进行中的实战对决")
    : arenaDuelCount > 0
      ? t("战斗场有 {count} 封待赴约的猎人战书", { count: arenaDuelCount })
      : mapHasIntro
        ? t("地图上有新的岛屿地点等待探索")
        : t("安多奇拔猜拳大会正在举行");
  const navItems = useMemo(() => {
    const items = Object.entries(basePages);
    if (mapUnlocked) {
      items.splice(2, 0, ["map", { title: "地图", art: "map" }]);
    }
    if (standaloneTools && session?.user?.isAdmin) {
      items.push(["admin", { title: "管理看板", icon: BarChart3 }]);
    }
    return items;
  }, [mapUnlocked, session?.user?.isAdmin]);

  // A lost response may follow a successful write. Only a matching receipt
  // from this save can advance the ceremony, including on a recovery read.
  const claimEnding = async (choice) => {
    const expectedUserId = session.user.id;
    const confirmed = (s) => s?.user?.id === expectedUserId && matchesEndingClaim(s.bookState?.endings, choice);
    const result = await adventureCall("book/ending", { ...choice, expectedUserId }, null, {
      quiet: true,
      recover: fresh => confirmed(fresh) ? { session: fresh } : null,
    });
    if (!confirmed(result?.session)) throw new Error("Missing ending receipt");
  };

  const ceremony = useEndingCeremony(session, Boolean(
    readyForStarter && !firstArrival && canShowNotice && !showNotices && !showAdjustmentNotices &&
    !busy && !growthShow && !pendingSeriesRewards && !pendingDuelRewards &&
    !accompanyRosterOwner && !(page === "shop" && (unlockEntries.length || nextPendingMilestone)) &&
    ["shop", "book", "album", "history", "map", "license"].includes(page)
  ));

  // Keep the existing save chooser, v1 migration prompt and recovery pages reachable.
  const showArrival = init !== "error" && firstArrival && !modal && !opening && !localSaveCandidate &&
    !["recover", "help", "admin", "card-adjustments"].includes(page) && legacyGate.status !== "pending";
  // Keep the title in place while we determine where this memory card starts.
  if (fromTitle && (init === "loading" || (showArrival && !readyForStarter))) {
    return fromCloud ? <TitleStage><p role="status">{t("正在读取记忆卡…")}</p></TitleStage> : <SoundTitle loading />;
  }
  if (showArrival) {
    if (!readyForStarter) return <main className="loading" role="status">{t("正在读取记忆卡…")}</main>;
    return (
      <FirstArrival
        key={session.user.id}
        pass={session.bookState.islandPass}
        departureGift={session.legacyJoin?.grantCoins}
        user={session.user}
        cardCount={cards.filter((card) => card.type !== "gm").length}
        badgeCount={storyProgress.length + 6}
        onRegister={(identity) => adventureCall("intro/register", {
          ...identity, expectedUserId: session.user.id,
        }, null, { quiet: true })}
        onArrive={() => {
          if (parsePage() !== "shop") window.location.hash = "shop";
          return openStarter();
        }}
        onRestore={() => setModal({ type: "settings" })}
        onLogin={null}
        error={error}
        busy={Boolean(busy)}
        volatile={volatileStorage}
      />
    );
  }

  const stageOverlayOpen = Boolean(ceremony.active || opening || receipt || pendingSeriesRewards || pendingDuelRewards || adventureStage || diceStageOpen || modal || detail);
  const ambientPaused = Boolean(stageOverlayOpen || page === "book" || page === "album");

  return (
    <CardLanguageContext.Provider value={{ language, selectLanguage }}>
      <div className={"shell" + (stageOverlayOpen ? " is-stage-open" : "") + (opening && !detail ? " is-stage-covered" : "")}>
        {!flatRendering && <AmbientField paused={ambientPaused} />}

        <header className="topbar">
          <div className="topbar-in">
            <Wordmark />
            <nav aria-label={t("主导航")}>
              {navItems.map(([id, { title, art, icon: Icon }]) => (
                <a
                  key={id}
                  href={"#" + id}
                  aria-current={page === id || (id === "book" && page === "album") ? "page" : undefined}
                  className={id === "book" ? "nav-book-call" : undefined}
                  onPointerEnter={id === "album" ? preloadBookArt : id === "book" ? preloadBookVoice : undefined}
                  onFocus={id === "album" ? preloadBookArt : id === "book" ? preloadBookVoice : undefined}
                  onPointerDown={id === "album" ? preloadBookArt : id === "book" ? preloadBookVoice : undefined}
                  onClick={() => (id === "book" ? undefined : playClick())}
                >
                  {art ? <img className="island-ui-icon" width="22" height="22" src={assetUrl("/art/icons/" + art + ".webp")} alt="" /> : <Icon size={15} />}
                  <span>{t(title)}</span>
                  {id === "book" && bookAlert && (
                    <em className="book-entry-dot" role="img" aria-label={bookAlert} />
                  )}
                  {page !== id && ((id === "shop" && shopAlert) || (id === "map" && mapAlert)) && (
                    <em className="nav-alert" aria-label={id === "shop" ? t("有可出发的旅途或免费卡包") : mapAlertLabel} />
                  )}
                </a>
              ))}
            </nav>

            <div className="user-actions">
              <button
                type="button"
                className="balance"
                data-coin-target=""
                title={
                  session
                    ? session.starterClaimed
                      ? t("金币钱包 · 点击定位到秘宝工作台")
                      : t("金币钱包 · 拆开登岛首包开启冒险")
                    : t("金币余额")
                }
                onClick={() => {
                  playClick();
                  const wb = page === "shop" && session?.starterClaimed ? document.querySelector(".gi-workbench") : null;
                  if (wb) wb.scrollIntoView({ behavior: "smooth", block: "center" });
                  else setModal({ type: "wallet" });
                }}
                disabled={!session}
              >
                <Coin size="md" />
                <strong>{session ? fmtNum(displayedCoins) : "—"}</strong>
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
                className="hud-icon-btn hud-music-btn"
                title={musicMuted ? t("开启玛莎多拉背景音乐") : t("静音背景音乐（保留音效）")}
                aria-label={musicMuted ? t("开启背景音乐") : t("静音背景音乐")}
                style={{ opacity: musicMuted || muted ? 0.52 : 1 }}
                onClick={() => toggleMusicMuted()}
              >
                <Music size={15} />
              </button>

              <SoundToggle />

              <a
                className="hud-icon-btn gi-help-btn"
                href="#help"
                aria-label={unreadNotices.length > 0 || adjustmentNotices.length > 0 ? t("帮助与公告（有新公告）") : t("帮助与公告")}
                title={unreadNotices.length > 0 || adjustmentNotices.length > 0 ? t("帮助与公告 · 有新公告") : t("帮助与公告")}
                aria-current={page === "help" ? "page" : undefined}
                onClick={() => playClick()}
              >
                <HelpSealGlyph size={18} />
                {(unreadNotices.length > 0 || adjustmentNotices.length > 0) && <span className="gi-unread-tag" aria-hidden="true">{t("新")}</span>}
              </a>

              {(capabilities.creatorPerks || capabilities.leaderboard) && (
                <button
                  type="button"
                  className="hud-icon-btn hud-perks-btn"
                  aria-label={capabilities.creatorPerks ? t("登岛福利") : t("全服排行榜")}
                  title={capabilities.creatorPerks ? t("登岛福利 · 全服榜单") : t("全服排行榜")}
                  disabled={Boolean(busy)}
                  onClick={() => {
                    playClick();
                    setModal({ type: "perks", tab: capabilities.creatorPerks ? "perks" : "rank" });
                  }}
                >
                  {capabilities.creatorPerks ? <Gift size={16} /> : <Trophy size={16} />}
                  {entitlementStates.some(
                    (s) =>
                      s.canClaim ||
                      Object.values(s.remainingVouchers || {}).some((n) => n > 0),
                  ) && <span className="settings-backup-dot" aria-hidden="true" />}
                </button>
              )}

              <button className="hud-icon-btn island-settings-btn" type="button" aria-label={t("游戏设置与记忆卡")}
                title={showBackupDot ? t("游戏设置与记忆卡（近期获得珍稀卡，建议备份）") : t("游戏设置与记忆卡")}
                disabled={Boolean(busy)} onClick={() => setModal({ type: "settings" })}>
                <img className="island-ui-icon" src={assetUrl("/art/icons/settings.webp")} alt="" width="22" height="22" />
                {showBackupDot && <span className="settings-backup-dot" aria-hidden="true" />}
              </button>

              {!isLocalMode && session?.user?.kind === "account" && (
                <button
                  type="button"
                  className={"access" + (session?.user?.isAdmin ? " is-admin" : "")}
                  aria-label={t("账号 · {name}", { name: session.user.username })}
                  disabled={!session || Boolean(busy)}
                  onClick={() => {
                    playClick();
                    setModal({ type: "auth" });
                  }}
                >
                  {session?.user?.isAdmin ? <Crown size={15} /> : <UserRound size={15} />}
                  <span>{session.user.username}</span>
                </button>
              )}
            </div>
          </div>
        </header>

        <main>
          {page === "shop" && (
            <>
              <ShopHero
                ready={init === "ready"}
                ownedTypes={ownedTypes}
                collectibleCount={collectibleCount}
                paused={stageOverlayOpen}
                onBookClick={() => playClick()}
                onBookIntent={preloadBookArt}
              />

              {init === "ready" && volatileStorage && <VolatileBanner lang={lang} />}

              {init === "ready" && localSaveCandidate && (
                <section className="cloud-migrate-banner" role="region" aria-label={t("发现本机旧存档可同步上云")}>
                  <div className="cmb-copy">
                    <strong>
                      {t("发现这台设备上的旧存档（收录 {count} 张 ·", { count: localSaveCandidate.uniqueCards })}{" "}
                      <CoinText text={`${localSaveCandidate.coins} 金币`} />
                      {t("）")}
                    </strong>
                    <span>{t("同步到云端后，清理缓存或换设备都不会丢。")}</span>
                  </div>
                  <div className="cmb-actions">
                    <button
                      type="button"
                      className="gi-btn gi-btn--sm"
                      disabled={syncingLocalSave}
                      onClick={syncLocalSaveToCloud}
                    >
                      {syncingLocalSave ? t("正在同步…") : t("同步旧存档")}
                    </button>
                    <button
                      type="button"
                      className="gi-btn gi-btn--paper gi-btn--sm"
                      disabled={syncingLocalSave}
                      onClick={() => {
                        playClick();
                        setLocalSaveCandidate(null);
                      }}
                    >
                      {t("从新存档开始")}
                    </button>
                  </div>
                </section>
              )}

              {init === "ready" && session?.starterClaimed && (
                <section className="gi-journey-strip" aria-label={t("岛屿旅途")}>
                  <EventProgressBar
                    gauge={adventure?.eventGauge}
                    firstSpellPackOpened={Boolean(adventure?.firstSpellPackOpened)}
                    firstSpellDuelCompleted={Boolean(adventure?.firstSpellDuelCompleted)}
                    tutorialStage={tutorialStage}
                    busy={triggeringJourney || Boolean(busy)}
                    activeTrip={activeTrip}
                    onTrigger={triggerJourney}
                    onResume={resumeJourney}
                  />
                  <TravelTools adventure={adventure} byId={byId} ownedCardIds={ownedCardIds}
                    bookState={session.bookState} onInspectCard={showDetail} />
                </section>
              )}

              {init === "ready" && session?.starterClaimed && tutorialStage === "done" && !goalDismissed && (
                <NextGoalStrip
                  ownedTypes={ownedTypes}
                  paidPacksCount={Number(session?.paidPacksCount || 0)}
                  unlockedPacks={session?.book?.unlockedPacks || []}
                  onDismiss={() => setGoalDismissed(true)}
                />
              )}

              <section className="inventory" data-counter-target="" aria-label={t("卡包")}>
                {packs.length > 0 && (
                  <PackCounter
                    packs={packs}
                    cards={cards}
                    recordedCardIds={ownedCardIds}
                    severed={adventure?.sever?.active ? adventure.sever.cards : []}
                    book={session?.book}
                    now={now}
                    initialPackId={counterFocus}
                    coins={displayedCoins}
                    busy={Boolean(busy || opening) || !session}
                    pendingId={busy}
                    buy={buy}
                    preview={(pack) => setModal({ type: "pool", pack })}
                    ladder={combinedPackLadder}
                    unlockedPacks={tenDrawUnlocked ? [...(session?.book?.unlockedPacks || []), TEN_DRAW_PACK.id] : session?.book?.unlockedPacks}
                    freePacks={session?.book?.freePacks}
                    fullArtRemaining={fullArtRemaining}
                    fullArtCounts={fullArtCounts}
                    fullArtType={fullArtType}
                    onFullArtTypeChange={setPreferredFullArtType}
                    stereoArtRemaining={stereoArtRemaining}
                    stereoUnlocked={stereoUnlocked}
                    stereoEligibleIds={stereoEligibleIds}
                    discountRate={session?.book?.discountRate || 0}
                    streakDiscount={session?.book?.streakDiscount || null}
                    activeTempBuffs={session?.bookState?.activeTempBuffs || session?.book?.activeTempBuffs || null}
                    hasSkullXray={Boolean(session?.book?.hasSkullXray || (session?.book?.deck || []).includes("021"))}
                    revealReady={!opening}
                    stageOpen={stageOverlayOpen}
                    guidedBuy={["pack1_voucher", "pack2_dragon", "pack3_marimo"].includes(tutorialStage)}
                    coinHint={
                      tutorialStage === "harvest_022"
                        ? { label: t("工作台 022 脱拉A梦已就绪，去领 +16 金币"), onClick: () => scrollToShopAnchor('[data-workbench] [data-guide-target="true"], [data-workbench]') }
                        : tutorialStage === "play_bubble"
                          ? { label: t("去工作台吹 585 泡泡马气球撒金币"), onClick: () => scrollToShopAnchor('[data-workbench] [data-guide-target="true"], [data-workbench]') }
                          : tutorialStage === "combo_refresh"
                            ? { label: t("去工作台发动 051 掌上飞龙刷新并淬成红泡"), onClick: () => scrollToShopAnchor('[data-workbench] [data-guide-target="true"], [data-workbench]') }
                            : journeyReady
                              ? { label: t("顶部热气球已满，出发奇遇赚金币"), onClick: () => scrollToShopAnchor("[data-event-target]") }
                              : session?.starterClaimed && (session?.book?.deck || []).length > 0
                                ? { label: t("去下方秘宝工作台领取或互动赚金币"), onClick: () => scrollToShopAnchor("[data-workbench]") }
                                : null
                    }
                  />
                )}
              </section>
            </>
          )}

          {init === "loading" && page !== "card-adjustments" && (
            <div role="status" className="loading">
              {t("正在点亮玛莎多拉魔法灯火…")}
            </div>
          )}

          {storageBlock && init === "error" && (
            <StorageAlert
              lang={lang}
              block={storageBlock}
              onRetry={() => { playClick(); setAttempt((n) => n + 1); }}
              onOpenCard={() => { playClick(); setModal({ type: "settings" }); }}
              onStartFresh={startFreshMemoryCard}
            />
          )}

          {error && !storageBlock && (
            <div className="error-strip" role="alert">
              <span>{tx(error)}</span>
              <button
                type="button"
                onClick={() =>
                  init === "error" ? setAttempt((n) => n + 1) : setError("")
                }
              >
                {init === "error" ? t("重新连接") : t("关闭")}
              </button>
            </div>
          )}

          {init === "ready" && page === "shop" && (
            <>
              {session?.starterClaimed ? (
                <section data-workbench="" tabIndex={-1} style={{ marginBottom: 14 }} aria-label={t("BOOK 秘宝工作台")}>
                  <LiveWorkbench
                    bookState={session?.bookState || session?.book}
                    deckCapacity={session?.book?.maxCapacity || 3}
                    basePages={session?.book?.baseSlots}
                    now={now}
                    luck={session?.luck ?? 0}
                    walletCoins={displayedCoins}
                    ownedCardIds={heldCardIds}
                    altCardIds={altCardIds}
                    owned={owned}
                    cardsById={byId}
                    unlockedPacks={packs.filter((p) => (session?.book?.unlockedPacks || []).includes(p.id))}
                    spellCount={(adventure?.spells || []).reduce((sum, s) => sum + (Number(s.count) || 0), 0)}
                    dice={liveDice}
                    tutorialStep={tutorialStep}
                    tutorialStage={tutorialStage}
                    bookAlert={bookAlert}
                    onInteract={interactWidget}
                    onOpenBook={() => openBookPage(null)}
                    onOpenSpells={() => {
                      playClick();
                      const el = document.querySelector(".spell-dock");
                      if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
                    }}
                    onOpenDiceStage={ownsRiskDice ? openDiceStage : undefined}
                    onInspectCard={visitCardById}
                  />
                </section>
              ) : (
                <ToraemonPocketBar
                  pocket={livePocket}
                  toraemonVariant={session?.toraemonVariant || "normal"}
                  claiming={claimingPocket}
                  lastClaim={lastClaim}
                  onClaim={claimPocket}
                  onVisitCard={visitToraemon}
                  onOpenStarter={openStarter}
                />
              )}
              {session?.starterClaimed && (
                <SpellDock
                  adventure={adventure}
                  byId={byId}
                  ownedCardIds={ownedCardIds}
                  owned={owned}
                  book={session?.book}
                  busy={Boolean(busy) || Boolean(adventureStage)}
                  onCast={castSpell}
                  onWish={genieWish}
                  onResume={() => showDuel(adventure?.battle)}
                  onInspectCard={showDetail}
                />
              )}
            </>
          )}

          {init === "ready" && page === "map" && (
            <IslandMap
              islandMap={adventure?.islandMap}
              mapIntroductions={adventure?.mapIntroductions}
              onExplore={exploreMapSite}
              discoveredTrials={adventure?.discoveredTrials}
              nenArena={adventure?.nenArena}
              onOpenArena={openArena}
              arenaDuels={adventure?.arenaDuels}
              activeBounties={adventure?.activeBounties}
              duelGate={adventure?.event ? { allowed: false, reason: t("请先完成当前奇遇。") } : adventure?.duelGate}
              arenaBusy={Boolean(busy)}
              arenaBattle={adventure?.battle}
              onResumeDuel={() => showDuel(adventure?.battle)}
              onAcceptDuel={acceptArenaDuel}
              now={now}
              byId={byId}
              coins={displayedCoins}
              initialSiteId={mapFocusSiteId}
              autoLaunchSiteId={mapAutoLaunchSiteId}
              onAutoLaunchConsumed={() => setMapAutoLaunchSiteId(null)}
              onStartRps={startRpsMatch}
              onPlayRps={playRpsRound}
              onStartMinigame={startMapMinigame}
              onPlayMinigame={playMapMinigame}
              onLaunchTrial={launchDesignatedTrial}
              onOpenShop={backToShop}
              onOpenTradeShop={() => setModal({ type: "trade" })}
              onInspectCard={showDetail}
            />
          )}

          {init === "ready" && page === "license" && (
          <PlayerLicense
            ceremony={ceremony}
            discoveredTrials={adventure?.discoveredTrials}
            altCardIds={altCardIds}
            stereoUnlocked={stereoUnlocked}
            user={session.user}
            pass={session.bookState?.islandPass}
            cards={cards}
            collection={collection}
            storyProgress={storyProgress}
            ownedCardIds={ownedCardIds}
            seriesRewardsClaimed={session?.bookState?.seriesRewardsClaimed || session?.book?.seriesRewardsClaimed || []}
            mapAchievements={adventure?.islandMap?.achievements?.length ? adventure.islandMap.achievements : session.bookState?.islandMap?.achievements}
            onInspect={showDetail}
          />
        )}

        {init === "ready" && page === "history" && (
            <OpeningLedger stereoUnlocked={stereoUnlocked} history={history} byId={byId} onInspect={showDetail} />
          )}

          {standaloneTools && init === "ready" && page === "admin" && (
            <AdminDashboard
              session={session}
              onOpenAuth={() => setModal({ type: "auth" })}
            />
          )}

          {standaloneTools && init === "ready" && page === "recover" && (
            <RecoveryPage
              session={session}
              collection={collection}
              onRecovered={handleRecovered}
              onRedeemed={handleCodeRedeemed}
            />
          )}

          {page === "help" && (
            // v2 wrapper: the shared HelpPage stays byte-identical for v1; its
            // cards and the v2 shop guide share one grid (see v2-shared.css).
            <div className="gi-help-v2">
              <HelpPage
                lang={lang}
                contacts={capabilities.allowExternalLinks ? getCommunityItems(lang) : []}
                translateText={tx}
                announcements={visibleNotices}
                copyText={copyTextToClipboard}
                onOpenMemoryCard={() => setModal({ type: "settings" })}
                sounds={{ click: playClick }}
              />
              <section className="gi-help-card is-wide gi-help-guide" aria-labelledby="gi-help-guide">
                <h2 id="gi-help-guide">
                  <HelpSealGlyph size={18} />
                  {t("玛莎多拉商店指南")}
                </h2>
                <FieldGuide adventure={adventure} />
                <ShopGuide />
              </section>
            </div>
          )}

          {page === "card-adjustments" && (
            <CardAdjustmentsPage
              ownedCardIds={heldCardIds}
              onBack={() => {
                playClick();
                window.location.hash = "help";
              }}
            />
          )}

          {(page === "shop" || page === "help") && (
            <nav className="gi-site-links" aria-label={t("帮助")}>
              <a href="#help" onClick={() => playClick()}>{t("帮助与公告")}</a>
              <a href="#card-adjustments" onClick={() => playClick()}>{t("卡牌调整")}</a>
              {standaloneTools && <a href="#recover" onClick={() => playClick()}>{t("兑换码")}</a>}
            </nav>
          )}
        </main>

        {/* Full-screen Book! Binder Stage rendered outside <main>'s z-index: 1 trap */}
        {init === "ready" && isBookPage(page) && session && (
          <BookStage
            session={session}
            cards={cards}
            owned={owned}
            ownedCardIds={heldCardIds}
            coins={displayedCoins}
            inspecting={Boolean(detail)}
            focus={page === "album" ? "collection" : "battle"}
            onSaveDeck={saveBookDeck}
            onRenamePreset={standaloneTools && capabilities.allowFreeText ? renamePreset : undefined}
            onSetDuelPreset={selectDuelPreset}
            onBindCushion={bindCushion}
            onTriggerGmToy={triggerGmToy}
            onViewEndingCard={() => ceremony.open("card")}
            onUpdateCardAffix={updateCardAffix}
            onInspectCard={(card, variant, draft) => setDetail({ card, variant, draft })}
            adventure={adventure}
            tutorialStep={tutorialStep}
            tutorialStage={tutorialStage}
            guideNewCardIds={activeNewBookCardIds}
            focusCardId={bookFocusCardId}
            onConsumeFocusCard={() => setBookFocusCardId(null)}
            onReadNewBookCard={readNewBookCard}
            onSever={severCard}
            onTutorialBack={backToShop}
            onClose={() => {
              window.location.hash = "#" + (lastNonBookPage.current || "shop");
            }}
          />
        )}

        {/* Full-Screen Booster Opening Stage */}
        {opening && (
          <Opening
            key={opening.stageKey ?? opening.openingId}
            storyProgress={storyProgress}
            inspecting={Boolean(detail)}
            opening={opening}
            heavenEquipped={Boolean(tradeShop?.heavenEquipped)}
            packConfig={receiptFullArtType
              ? { ...packsById.get(opening.pack.id), cardType: receiptFullArtType }
              : packsById.get(opening.pack.id)}
            fullArtRemaining={fullArtCounts?.[receiptFullArtType] ?? fullArtRemaining}
            stereoArtRemaining={stereoArtRemaining}
            coins={displayedCoins}
            busy={Boolean(busy)}
            byId={byId}
            preloadState={activePreloadState}
            onRetryPreload={retryOpeningPreload}
            onTear={confirmTear}
            onBuyAgain={buy}
            onInspect={showDetail}
            onClose={closeOpening}
            tutorialStep={tutorialStep}
            tutorialStage={tutorialStage}
            onPlaceInBook={placeStarterInBook}
            bookDeck={bookDeckIds}
            goldDustRelic={goldDustRelic}
            onSalvage={salvageDuplicates}
            luckVisible={luckVisible}
            owned={owned}
            freePacks={session?.book?.freePacks}
            discountRate={session?.book?.discountRate || 0}
            streakDiscount={session?.book?.streakDiscount || null}
            activeTempBuffs={session?.bookState?.activeTempBuffs || session?.book?.activeTempBuffs || null}
            onSeriesRewardAcknowledged={acknowledgeSeriesReward}
          />
        )}

        {/* Heist Duel / Slay-the-Spire-style event */}
        {adventureStage?.type === "arena" && arenaUnlocked && !opening && (
          <React.Suspense fallback={<main className="loading" role="status">{t("正在准备念力修行…")}</main>}>
            <RhythmDuelStage
              key={adventureStage.key}
              entry={adventureStage.entry}
              stageId={adventureStage.stageId}
              profile={adventure?.nenArena}
              match={session?.bookState?.nenArena?.match}
              onArena={mapCall}
              onClose={() => setAdventureStage(null)}
              initialMuted={muted || musicMuted}
            />
          </React.Suspense>
        )}
        {adventureStage?.type === "battle" && adventureStage.rhythm && !opening && (
          <React.Suspense fallback={<main className="loading" role="status">{t("正在准备节奏对决…")}</main>}>
            <RhythmDuelStage
              key={adventureStage.key}
              battle={adventure?.battle || adventureStage.view}
              allowPractice={Boolean(arenaUnlocked)}
              profile={adventure?.nenArena}
              match={session?.bookState?.nenArena?.match}
              onArena={mapCall}
              byId={byId}
              onAction={battleAction}
              onClose={dismissBattleStage}
              initialMuted={muted || musicMuted}
            />
          </React.Suspense>
        )}
        {adventureStage?.type === "battle" && !adventureStage.rhythm && !opening && (
          <BattleStage
            key={adventureStage.key}
            battle={adventure?.battle || adventureStage.view}
            byId={byId}
            coins={displayedCoins}
            bookState={session?.bookState || session?.book || null}
            onAction={battleAction}
            onClose={dismissBattleStage}
          />
        )}
        {adventureStage?.type === "event" && !opening && (
          <EventStage
            key={adventureStage.key}
            event={adventure?.event || adventureStage.view}
            byId={byId}
            coins={displayedCoins}
            duelGate={adventure?.duelGate || null}
            hasActiveBattle={Boolean(adventure?.battle)}
            onChoose={chooseEvent}
            onInspectCard={showDetail}
            onClose={closeEventStage}
            onOpenMap={openMapPage}
            onFightNow={fightFromEncounter}
          />
        )}
        {adventureStage?.type === "trial" && !opening && (
          <DesignatedTrialModal
            key={adventureStage.key}
            trial={adventureStage.view}
            byId={byId}
            onResolve={resolveDesignatedTrial}
            onInspectCard={showDetail}
            onOpenBookCard={(cardId) => openBookPage(cardId)}
            onOpenMap={() => openMapPage()}
            onClose={() => setAdventureStage(null)}
          />
        )}

        {receipt && (
          <AdventureRewardStage
            receipt={receipt}
            byId={byId}
            inspecting={Boolean(detail)}
            onInspect={showDetail}
            onClose={closeReceipt}
          />
        )}

        {/* Post-duel pack-style reveal for newly stolen (previously unowned) cards */}
        {pendingDuelRewards && !opening && !adventureStage && (
          <DuelLootRevealStage
            key={pendingDuelRewards.id}
            cards={pendingDuelRewards.cards}
            npcName={pendingDuelRewards.npcName}
            totalStolen={pendingDuelRewards.totalStolen}
            byId={byId}
            inspecting={Boolean(detail)}
            onInspect={showDetail}
            onOpenBookCard={(cardId) => openBookPage(cardId)}
            onClose={() => {
              setPendingDuelRewards(null);
              const duelSeries = queuedDuelSeriesRef.current;
              if (duelSeries) {
                queuedDuelSeriesRef.current = null;
                setPendingSeriesRewards(duelSeries);
              }
            }}
          />
        )}

        {/* Series completion reward page (fallback when player skips Opening early) */}
        {pendingSeriesRewards && !pendingDuelRewards && !opening && !receipt && !adventureStage && (
          <SeriesCompletionRewardStage
            key={pendingSeriesRewards.openingId}
            rewards={pendingSeriesRewards.rewards}
            byId={byId}
            inspecting={Boolean(detail)}
            onInspect={showDetail}
            onClose={() => setPendingSeriesRewards(null)}
          />
        )}

        {/* 99/100 Designated Pocket Auto-Triggered Limeiro Castle Summons Ceremony */}
        {showRulerSummon && (
          <RulerSummonModal
            slotsCollected={adventure.rulerSummon.slotsCollected}
            target={adventure.rulerSummon.target}
            hasRulerInvite={Boolean(adventure.rulerSummon.hasRulerInvite)}
            ownsRulerInvite={Boolean(adventure.rulerSummon.ownsRulerInvite)}
            busy={rulerSummonAcking}
            onEnterQuiz={() => void handleRulerSummonAction(true)}
            onDefer={() => void handleRulerSummonAction(false)}
          />
        )}

        {/* Pack ladder: a lock just broke → ceremony + the gifted free pack */}
        {unlockEntries.length > 0 && !receipt && !detail && !journeyNotice && init === "ready" && page === "shop" && !showRulerSummon && !opening && !pendingSeriesRewards && !pendingDuelRewards && !adventureStage && !diceStageOpen && (
          <PackUnlockBanner entries={unlockEntries} onOpenNow={openUnlockedPack} onLater={dismissUnlock} />
        )}

        {/* Full-Screen Dorias Risky Dice Casino Theater (unlocked only after pulling No. 025) */}
        {diceStageOpen && !opening && ownsRiskDice && (
          <RiskDiceStage
            luck={session?.luck ?? 0}
            coins={displayedCoins}
            dice={liveDice}
            ownedCardIds={ownedCardIds}
            paladinActive={Boolean(session?.paladinActive || session?.book?.hasPaladin)}
            paladinInDeck={Boolean(Array.isArray(session?.book?.deck) && session.book.deck.map(String).includes("084"))}
            darkJadeActive={Boolean(session?.book?.hasDarkJade)}
            luckVisible={Boolean(luckVisible)}
            onLuckUpdated={handleLuckUpdated}
            onClose={() => setDiceStageOpen(false)}
          />
        )}

        {/* Top-Layer Native <dialog> Modals */}
        {detail ? (
          <Dialog key="inspection" title={t("卡牌鉴赏档案")} wide onClose={() => setDetail(null)}>
            <CardDetail
              key={detail.card.id + "-" + detail.variant}
              card={byId.get(detail.card.id) || detail.card}
              initialVariant={detail.variant}
              altCardIds={altCardIds}
              stereoUnlocked={stereoUnlocked}
              storyProgress={storyProgress}
              owned={owned}
              ownedCardIds={ownedCardIds}
              book={detail.draft ? { ...session?.book, deck: detail.draft.deck } : session?.book}
              editingDraft={Boolean(detail.draft)}
              onUpdateCardAffix={updateCardAffix}
              onToggleBookDeck={detail.draft ? (id, include) => {
                detail.draft.toggle(id, include);
                setDetail(null);
              } : toggleBookDeckCard}
              luck={session?.luck ?? 0}
              dice={liveDice}
              onLuckUpdated={handleLuckUpdated}
              onOpenDice={ownsRiskDice ? openDiceStage : null}
              pocket={livePocket}
              claimingPocket={claimingPocket}
              onClaimPocket={claimPocket}
              spells={adventure?.spells}
              onTriggerEasterEgg={triggerEasterEgg}
              onVisitSeries={() => {
                setDetail(null);
                if (opening) closeOpening();
                setReceipt(null);
                setJourneyNotice(null);
              }}
            />
          </Dialog>
        ) : receipt ? null : duelBriefing ? (
          (() => {
            const liveBattle = adventure?.battle || duelBriefing.battle;
            const presetsObj = session?.book?.presets || {};
            const activePid = session?.book?.activePresetId || "preset_1";
            const duelPid = liveBattle?.duelPresetId || session?.book?.duelPresetId || activePid;
            const presetList = ["preset_1", "preset_2", "preset_3"].map((pid, idx) => {
              const deckArr = Array.isArray(presetsObj[pid]?.deck) ? presetsObj[pid].deck : [];
              const armoryCount = deckArr.filter((id) => DUEL_VISIBLE_CARD_IDS.has(String(id))).length;
              return {
                id: pid,
                name: presetsObj[pid]?.name || t("配置 {n}", { n: idx + 1 }),
                deck: deckArr,
                armoryCount,
              };
            });
            const activePresetName = presetList.find((p) => p.id === activePid)?.name || t("配置 1");
            const activeArmoryCount = (liveBattle?.activeArmory || []).length;
            const hasAccompany = (liveBattle?.spells || []).some((s) => s.id === "1039" && s.count > 0);
            const hasCloak = Boolean(liveBattle?.hasCloak);
            return (
              <Dialog
                title={t("遭遇情报 · 猎人现身")}
                onClose={() => {
                  playClick();
                  setDuelBriefing(null);
                }}
              >
                <div className="gi-brief-box">
                  <div className="gi-brief-foe">
                    <span className="gi-eyebrow">{liveBattle?.title ? tx(liveBattle.title) : t("猎人交锋")}</span>
                    <h3 style={{ margin: 0, fontFamily: "var(--font-display)", fontSize: 22, color: "var(--cream)" }}>
                      {liveBattle?.name ? tx(liveBattle.name) : t("未知猎人")}
                    </h3>
                    <p className="gi-wmodal-desc" style={{ margin: 0 }}>
                      {duelBriefing.journey?.narration ? tx(duelBriefing.journey.narration) : t("对手亮出了集卡册，趁他松懈顺走稀卡！")}
                    </p>
                    <div className="gi-brief-badges">
                      <span className="gi-brief-badge">
                        {t("卡页 {count} 张", { count: (liveBattle?.pouch?.cards || []).length })}
                      </span>
                      {liveBattle?.pouch?.hasNew && (
                        <span className="gi-brief-badge is-new">{t("含未收录新卡")}</span>
                      )}
                      <span className="gi-brief-badge is-armory">
                        {t("对决武装 {count} 张", { count: activeArmoryCount })}
                      </span>
                    </div>
                  </div>

                  <div className="gi-brief-presets">
                    <div className="gi-brief-presets-head">
                      <span>{t("选择本次对决出战页")}</span>
                      <small>{t("结束后保持「{name}」", { name: tx(activePresetName) })}</small>
                    </div>
                    <div className="gi-brief-preset-row">
                      {presetList.map((pr) => {
                        const isSelected = pr.id === duelPid;
                        const isDaily = pr.id === activePid;
                        return (
                          <button
                            key={pr.id}
                            type="button"
                            className={"gi-brief-preset-btn" + (isSelected ? " is-active" : "")}
                            disabled={switchingPreset}
                            aria-pressed={isSelected}
                            onClick={async () => {
                              if (isSelected || switchingPreset) return;
                              playClick();
                              setSwitchingPreset(true);
                              try {
                                const res = await selectDuelPreset(pr.id);
                                if (res?.battle) {
                                  setDuelBriefing((cur) => (cur ? { ...cur, battle: res.battle } : cur));
                                }
                              } finally {
                                setSwitchingPreset(false);
                              }
                            }}
                          >
                            <span className="gi-brief-preset-top">
                              <b>{tx(pr.name)}</b>
                              {isDaily && <em className="gi-brief-daily-tag">{t("日常")}</em>}
                            </span>
                            <small>
                              {pr.armoryCount > 0
                                ? t("{count} 张 · 武装 {armory}", { count: pr.deck.length, armory: pr.armoryCount })
                                : t("{count} 张卡", { count: pr.deck.length })}
                            </small>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {usesRhythmDuel(liveBattle) && (
                    <button
                      type="button"
                      className="gi-brief-rhythm"
                      disabled={switchingPreset}
                      onClick={() => {
                        playClick();
                        openAdventureStage({ battle: liveBattle });
                      }}
                    >
                      <NenGlyph name="music" size={24} />
                      <span>
                        <b>{t("节奏迎战")}</b>
                        <small>{t("看清招式，跟着节拍接招。击溃对手后可用一张咒语进攻。")}</small>
                      </span>
                    </button>
                  )}
                  {(hasAccompany || hasCloak) && (
                    <div className="gi-brief-actions">
                      <button
                        type="button"
                        className="gi-btn gi-btn--night"
                        disabled={switchingPreset}
                        onClick={async () => {
                          playClick();
                          setDuelBriefing(null);
                          await battleAction(hasCloak ? { kind: "flee" } : { kind: "spell", spellId: "1039" });
                        }}
                      >
                        {hasCloak ? t("秘密斗篷隐身绕开") : t("用 1 张同行直接绕开")}
                      </button>
                    </div>
                  )}
                </div>
              </Dialog>
            );
          })()
        ) : tvPreview ? (
          (() => {
            const tvVis = tvPreviewVisualForNature(tvPreview.nature || "fortune");
            return (
              <Dialog
                title={t("024 如果电视 · 频道预告")}
                onClose={() => {
                  playClick();
                  setTvPreview(null);
                }}
              >
                <div className="gi-wmodal-body">
                  <div className="evm-tv-banner">
                    <img src={displayURL(tvVis.cardId, "normal")} alt="" draggable="false" />
                    <div className="evm-tv-banner-scrim" aria-hidden="true" />
                  </div>
                  <div className="gi-tv-screen">
                    <span
                      className={
                        "gi-tv-badge " +
                        (tvPreview.nature === "duel"
                          ? "is-duel"
                          : tvPreview.nature === "negative"
                            ? "is-negative"
                            : "is-fortune")
                      }
                    >
                      {t(tvVis.badge)}
                    </span>
                    <h3 style={{ margin: 0, fontFamily: "var(--font-display)", fontSize: 19, color: "var(--cream)" }}>
                      {tx(tvPreview.title)}
                    </h3>
                    <p className="gi-wmodal-desc" style={{ margin: 0 }}>
                      {tx(tvVis.hint)}
                    </p>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
                    <button
                      type="button"
                      className="gi-btn gi-btn--night"
                      disabled={triggeringJourney || Boolean(tvPreview.preview?.rerolled)}
                      onClick={(e) => {
                        playClick();
                        void triggerJourney(e.currentTarget, "reroll");
                      }}
                    >
                      {tvPreview.preview?.rerolled ? t("本轮已换台") : t("按遥控器换台（限 1 次）")}
                    </button>
                    <button
                      type="button"
                      className="gi-btn"
                      disabled={triggeringJourney}
                      onClick={(e) => {
                        playClick();
                        void triggerJourney(e.currentTarget, "confirm");
                      }}
                    >
                      {triggeringJourney ? t("切入信号…") : t("进入此频道")}
                    </button>
                  </div>
                </div>
              </Dialog>
            );
          })()
        ) : journeyNotice ? (
          <Dialog
            title={tx(journeyNotice.subtitle || journeyNotice.title)}
            onClose={() => {
              playClick();
              setJourneyNotice(null);
            }}
          >
            <div className="gi-wmodal-body">
              <h3 style={{ margin: 0, fontFamily: "var(--font-display)", fontSize: 20, color: "var(--sun)" }}>
                {tx(journeyNotice.title)}
              </h3>
              <p className="gi-wmodal-desc">{tx(journeyNotice.narration)}</p>
              <AwardedCards cards={journeyNotice.grantedCards} byId={byId} onInspect={showDetail} exp={growthExp} />
              <div className="gi-wmodal-stage-pad">
                <span className="gi-eyebrow">{t("奇遇收获")}</span>
                <strong style={{ color: "var(--cream)", fontSize: 15 }}><CoinText text={journeyNotice.rewardText || ""} /></strong>
              </div>
              <div style={{ display: "flex", justifyContent: "flex-end" }}>
                <button
                  type="button"
                  className="gi-btn"
                  onClick={() => {
                    playClick();
                    setJourneyNotice(null);
                  }}
                >
                  {t("收下启程")}
                </button>
              </div>
            </div>
          </Dialog>
        ) : standaloneTools && !opening && legacyGate.status === "pending" && legacyGate.legacy ? (
          <VersionGateDialog
            legacy={legacyGate.legacy}
            onJoin={joinSecondEdition}
            onLater={dismissEditionGate}
          />
        ) : !opening && saveSyncStatus.conflict ? (
          <CloudSyncConflictDialog
            conflict={saveSyncStatus.conflict}
            onCompareCloudProgress={handleRecheckCloudProgress}
            onPauseSync={progress?.pause}
            onUseRemote={handleUseRemoteCloudSave}
            onKeepLocal={handleKeepLocalCloudSave}
            onStartFreshForNewAccount={handleStartFreshForNewAccount}
          />
        ) : !opening && modal?.type === "perks" ? (
          <PlatformPerksModal
            initialTab={modal.tab || "perks"}
            myNickname={platform?.identity?.getCachedProfile?.()?.nickname || session?.bookState?.islandPass?.name || ""}
            onClaimOffer={handleClaimPlatformOffer}
            onOpenVoucher={handleOpenPlatformVoucher}
            onClose={close}
          />
        ) : !opening && modal?.type === "settings" ? (
          <IslandSettings
            session={session}
            collection={collection}
            history={history}
            lang={lang}
            contacts={capabilities.allowExternalLinks ? getCommunityItems(lang, { groupOnly: true }) : []}
            onSaveChanged={init === "ready" ? refresh : async () => setAttempt((n) => n + 1)}
            onBackupUpdated={setBackupMeta}
            onManualCloudSync={progress ? handleManualCloudSync : null}
            onCompareCloudProgress={progress ? handleCompareCloudProgress : null}
            onClose={close}
          />
        ) : standaloneTools && !opening && modal?.type === "auth" && session ? (
          <Auth user={session.user} local={getGameMode() === "local"} changed={refresh} onClose={close} />
        ) : page === "map" && mapUnlocked && tradeShopUnlocked && tradeDialogOpen ? (
          <Dialog className="trade-window" title={t("安多奇拔交换店")} wide onClose={close}>
            <TradeShop
              key={session.user.id}
              userId={session.user.id}
              book={session.bookState}
              byId={byId}
              now={now}
              coins={displayedCoins}
              onAction={adventureCall}
              onClose={close}
              onGoToPack={() => { setCounterFocus(TEN_DRAW_PACK.id); backToShop(); }}
              onGoToArena={() => { close(); openMapPage(ARENA_SITE); }}
              onSeries={(rewards) => {
                close();
                setPendingSeriesRewards({ openingId: requestKey(), rewards });
              }}
            />
          </Dialog>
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
            spells={adventure?.spells}
            onTriggerEasterEgg={triggerEasterEgg}
            severed={adventure?.sever?.active ? adventure.sever.cards : []}
            altCardIds={altCardIds}
            stereoUnlocked={stereoUnlocked}
            onClose={close}
          />
        ) : !opening && modal?.type === "wallet" && session ? (
          <ToraemonWalletDialog
            coins={displayedCoins}
            pocket={livePocket}
            toraemonVariant={session.toraemonVariant || "normal"}
            claiming={claimingPocket}
            onClaim={claimPocket}
            onVisitCard={visitToraemon}
            onOpenStarter={openStarter}
            onClose={close}
          />
        ) : accompanyRosterOwner && accompanyRosterOwner === session?.user?.id && accompanySpell && !adventureStage ? (
          <SpellSheet key="first-accompany-roster" spell={accompanySpell} travelRoster={adventure.travelRoster?.["1039"]}
            byId={byId} owned={owned} ownedCardIds={ownedCardIds} busy={Boolean(busy)}
            onCast={castSpell} onInspectCard={showDetail} onClose={() => setAccompanyRosterOwner(null)}
            onDone={() => setAccompanyRosterOwner(null)} />
        ) : canShowAccompany && adventure.accompanyGuidePending && dismissedAccompanyOwner !== session.user.id ? (
          <AccompanyGuide key={session.user.id} onFinish={finishAccompanyGuide} />
        ) : showAdjustmentNotices ? (
          <CardAdjustmentsDialog
            releases={adjustmentNotices}
            onClose={closeAdjustmentNotices}
            onOpenPage={() => {
              closeAdjustmentNotices();
              window.location.hash = "card-adjustments";
            }}
          />
        ) : showNotices ? (
          <AnnouncementDialog
            lang={lang}
            translateText={tx}
            items={unreadNotices}
            Dialog={Dialog}
            onClose={closeNotices}
            onOpenHelp={() => {
              closeNotices();
              window.location.hash = "help";
            }}
          />
        ) : null}

        {init === "ready" &&
          session?.starterClaimed &&
          tutorialGuidance &&
          page === "shop" &&
          !stageOverlayOpen &&
          !activeTrip &&
          !adventureStage && (
            <GuideAttendant
              guidance={tutorialGuidance}
              busy={Boolean(busy)}
              onAction={handleAttendantAction}
              onSkip={skipOnboarding}
            />
          )}

        {updateReady && !updateDismissed && !opening && !busy && !adventureStage && !diceStageOpen && (
          <UpdateToast
            lang={lang}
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

        {/* Every coin gain bursts & flies into the purse here (utils/coin-fx.js). */}
        {growthShow?.mode === "modal" && (
          <GrowthReport
            entries={growthShow.entries}
            byId={byId}
            guide={growthShow.guide}
            onGuideSeen={rememberGrowthGuide}
            onClose={closeGrowth}
          />
        )}
        {growthShow?.mode === "toast" && <GrowthToast entries={growthShow.entries} byId={byId} onDone={closeGrowth} />}
        {ceremony.active && (
          <EndingStage
            key={session.user.id + ":" + ceremony.active}
            kind={ceremony.active}
            progress={ceremony.progress}
            discovered={session.bookState.catalogUnlocked}
            saved={ceremony.saved}
            user={session.user}
            pass={session.bookState.islandPass}
            cards={cards}
            altCardIds={altCardIds}
            stereoUnlocked={stereoUnlocked}
            onRecord={claimEnding}
            onClose={ceremony.close}
          />
        )}
        <CoinFxLayer />
        <FlyFxLayer />
      </div>
    </CardLanguageContext.Provider>
  );
}

const RhythmDuelStage = React.lazy(() => import("./components/duel/RhythmDuelStage.jsx"));
const FrameDebug = React.lazy(() => import("./components/FrameDebug"));
const DuelDebug = React.lazy(() => import("./components/DuelDebug"));

function debugRouteKind() {
  if (!standaloneTools) return null;
  const route = (window.location.hash.slice(1) || window.location.pathname).replace(/^\/+|\/+$/g, "");
  if (route === "admin/debug" || route === "debug") return "frame";
  if (route === "admin/duel" || route === "duel-debug") return "duel";
  return null;
}

function subscribeRoute(listener) {
  window.addEventListener("hashchange", listener);
  window.addEventListener("popstate", listener);
  return () => {
    window.removeEventListener("hashchange", listener);
    window.removeEventListener("popstate", listener);
  };
}

function AppEntry({ afterGate = false }) {
  const { t } = useI18n();
  const debugKind = React.useSyncExternalStore(subscribeRoute, debugRouteKind);
  const scope = React.useSyncExternalStore(subscribeConfig, getStorageScope);
  const soundChosen = useSyncExternalStore(subscribeSound, hasSoundChoice);
  const fromSound = useRef(!soundChosen).current;
  if (!debugKind && !soundChosen) return <SoundTitle />;
  return (
    <CardFrameProvider>
      {debugKind === "frame" ? (
        <React.Suspense fallback={<main className="loading" role="status">{t("正在打开边框调试…")}</main>}>
          <FrameDebug />
        </React.Suspense>
      ) : debugKind === "duel" ? (
        <React.Suspense fallback={<main className="loading" role="status">{t("正在打开对决沙盒…")}</main>}>
          <DuelDebug />
        </React.Suspense>
      ) : (
        <Game key={scope} fromTitle={fromSound || afterGate} fromCloud={afterGate && !fromSound} />
      )}
    </CardFrameProvider>
  );
}

// Commit the new profile and its one-time grant together before even the
// sound title can be dismissed. Reloading on that screen cannot lose the gift.
let arrivalGift = null;
let mountedRoot = null;
let mountedContainer = null;

export function GreedIslandRoot({ runtime, overlay = null }) {
  return (
    <RuntimeProvider runtime={runtime}>
      <CloudGate>{(waited) => <AppEntry afterGate={waited} />}</CloudGate>
      {overlay}
    </RuntimeProvider>
  );
}

export async function mountGreedIslandApp({
  runtime = null,
  container = typeof document !== "undefined" ? document.getElementById("root") : null,
  overlay = null,
} = {}) {
  const activeRuntime = runtime ?? {
    platform: createWebPlatform({
      assetHashTable: typeof __GI_ASSET_HASHES__ === "object" ? __GI_ASSET_HASHES__ : null,
    }),
    backend: createRuntimeGameBackend(),
  };

  if (activeRuntime.platform?.assets) {
    setActiveAssetResolver(activeRuntime.platform.assets);
    if (activeRuntime.platform.assets.mode !== "passthrough") {
      setAssetResolver((p) => activeRuntime.platform.assets.resolve(p));
    }
  }
  setActiveRuntime(activeRuntime);

  const launcher = typeof window !== "undefined" ? window.giEditions : null;
  if (launcher?.pending) {
    try {
      if (getGameMode() !== "local") throw new Error(tStatic("存档位置已变更，请回到经典版重试。"));
      const res = await api("legacy/join", { method: "POST", body: { firstArrival: launcher.pending } });
      arrivalGift = { user: res.session.user.id, amount: res.grantCoins };
      launcher.ready();
    } catch (err) {
      launcher.failed(err?.message ? txStatic(err.message) : tStatic("启程礼暂时无法保存，请回到经典版重试。"));
      return;
    }
  }

  if (activeRuntime.platform.capabilities.allowCustomTelemetry) {
    initTelemetry();
  }
  if (container) {
    if (!mountedRoot || mountedContainer !== container) {
      mountedContainer = container;
      mountedRoot = createRoot(container);
    }
    mountedRoot.render(<GreedIslandRoot runtime={activeRuntime} overlay={overlay} />);
  }
}

// Auto-mount ONLY for standalone web entry.
// Channels like apps/bilibili-toy and apps/self-host compile-define `__GI_CUSTOM_MOUNT__ = true`
// so ES-module import hoisting can never double-mount `#root`.
/* global __GI_CUSTOM_MOUNT__ */
if (
  typeof __GI_CUSTOM_MOUNT__ === "undefined" &&
  typeof globalThis !== "undefined" &&
  !globalThis.__GI_CUSTOM_MOUNT__
) {
  const defaultPlatform = createWebPlatform({
    assetHashTable: typeof __GI_ASSET_HASHES__ === "object" ? __GI_ASSET_HASHES__ : null,
  });
  void defaultPlatform.init().then(() =>
    mountGreedIslandApp({
      runtime: {
        platform: defaultPlatform,
        backend: createRuntimeGameBackend(),
      },
    }),
  );
}
