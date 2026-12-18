/* ============================================================================
 * HIGH-FIDELITY IN-MEMORY BILIBILI TOY SDK MOCK (@gi/platform-mock)
 *
 * Used for:
 *   1. Deterministic unit & contract tests (rate limits, 1024B/128-key validation,
 *      charge checkout callbacks, triple-like detection, leaderboard fallback)
 *   2. Local Chrome dev simulator (`npm run dev:toy`) without needing Bilibili App
 * ============================================================================ */

import type {
  ToyChargeUnlockResp,
  ToyContainerState,
  ToyError,
  ToyRankItem,
  ToySdk,
} from "@gi/platform-bilibili/sdk-types";

export interface MockToyState {
  env: "app" | "web";
  loggedIn: boolean;
  nickname: string;
  level: number;
  toyOpenId: string;
  safeArea: { top: number; right: number; bottom: number; left: number };
  orientation: "portrait" | "landscape";
  immersive: boolean;
  isFollowing: boolean;
  hasFanMedal: boolean;
  fanMedalLevel: number;
  chargeLevelFen: number; // Current monthly charge tier in fen (0, 600, 1200, 1800...)
  tribeeMemberIds: Set<number>;
  videoActions: Map<string, { liked: boolean; coinCount: number; favorited: boolean }>;
  cloudStorage: Record<string, string>;
  sharedStorage: Record<string, Record<string, string>>;
  aiEnabled: boolean;
  boards: Map<number, ToyRankItem[]>;
  injectRateLimit: boolean;
  rejectSafetyWords: string[];
  lastNavigated: { type: string; id: string; extra?: Record<string, string> } | null;
  lastSavedImageLength: number | null;
  lastSharedPictureLength: number | null;
  lastChargePanelPrice: number | null;
}

function makeToyError(type: string, message: string, code?: number): ToyError {
  const err = new Error(`[ToySDK] ${message}`) as ToyError;
  err.type = type;
  if (code !== undefined) err.code = code;
  return err;
}

const APP_ONLY_ABILITIES = new Set([
  "saveImageToAlbum",
  "saveMediaToAlbum",
  "share",
  "sharePicture",
  "closeBrowser",
  "onContainerChange",
  "getContainerState",
  "setContainerMode",
  "onPlayerChange",
  "getPlayerState",
  "setPlayerState",
  "onPageClose",
]);

export function createMockToySdk(initial: Partial<MockToyState> = {}) {
  const state: MockToyState = {
    env: initial.env ?? "app",
    loggedIn: initial.loggedIn ?? true,
    nickname: initial.nickname ?? "奇犽·模拟猎人",
    level: initial.level ?? 5,
    toyOpenId: initial.toyOpenId ?? "mock_open_id_001",
    safeArea: initial.safeArea ?? { top: 48, right: 0, bottom: 24, left: 0 },
    orientation: initial.orientation ?? "portrait",
    immersive: initial.immersive ?? true,
    isFollowing: initial.isFollowing ?? false,
    hasFanMedal: initial.hasFanMedal ?? false,
    fanMedalLevel: initial.fanMedalLevel ?? 0,
    chargeLevelFen: initial.chargeLevelFen ?? 0,
    tribeeMemberIds: new Set(initial.tribeeMemberIds ?? []),
    videoActions: new Map(initial.videoActions ?? []),
    cloudStorage: { ...(initial.cloudStorage ?? {}) },
    sharedStorage: { ...(initial.sharedStorage ?? {}) },
    aiEnabled: initial.aiEnabled ?? true,
    boards: new Map(initial.boards ?? []),
    injectRateLimit: initial.injectRateLimit ?? false,
    rejectSafetyWords: initial.rejectSafetyWords ?? ["违禁词", "badword"],
    lastNavigated: null,
    lastSavedImageLength: null,
    lastSharedPictureLength: null,
    lastChargePanelPrice: null,
  };

  const containerListeners = new Set<(s: ToyContainerState) => void>();
  const chargeListeners = new Set<(r: ToyChargeUnlockResp) => void>();
  const closeListeners = new Set<() => void>();
  const stateListeners = new Set<() => void>();
  let lastChargeCheckedMinPrice = 600;
  let lastChargeCheckedUnlocked = false;

  function notifyState(): void {
    for (const fn of stateListeners) {
      try {
        fn();
      } catch {
        /* ignore */
      }
    }
  }

  function currentContainer(changedFields: string[] = []): ToyContainerState {
    const w = typeof window !== "undefined" ? window.innerWidth : 390;
    const h = typeof window !== "undefined" ? window.innerHeight : 844;
    return {
      deviceType: state.env === "app" ? "phone" : "desktop",
      viewport: { width: w, height: h },
      safeArea: { ...state.safeArea },
      orientation: state.orientation,
      immersive: state.immersive,
      changedFields,
    };
  }

  function checkRateLimit(): void {
    if (state.injectRateLimit) {
      throw makeToyError("http_error", "请求过于频繁，请稍后再试", 307044);
    }
  }

  function checkLogin(): void {
    if (!state.loggedIn) {
      throw makeToyError("not_logged_in", "请先登录 B站账号");
    }
  }

  const sdk: ToySdk = {
    async isSupport(ability: string) {
      if (state.env === "web" && APP_ONLY_ABILITIES.has(ability)) return false;
      if (ability === "getIdentityToken") return false;
      return true;
    },

    async navigate(req) {
      if (!req.type || !req.id) throw makeToyError("invalid_param", "Invalid navigate params");
      state.lastNavigated = { ...req };
      notifyState();
    },

    async saveImageToAlbum(req) {
      if (state.env !== "app") throw makeToyError("unsupported", "App only");
      const len = req.base64Data?.length ?? 0;
      if (len > 5_242_880) throw makeToyError("invalid_param", "base64Data exceeds 5MB");
      state.lastSavedImageLength = len;
      notifyState();
      return { localPath: "/mock/album/greed-island.png" };
    },

    async share(req) {
      if (state.env !== "app") throw makeToyError("unsupported", "App only");
      if (/^https?:\/\//i.test(req.path) || req.path.includes("..")) {
        throw makeToyError("invalid_param", "Invalid share path");
      }
    },

    async getQrCode(req) {
      const size = req?.size ?? 320;
      if (!Number.isInteger(size) || size < 80 || size > 1024) {
        throw makeToyError("invalid_param", "Invalid QR size");
      }
      const path = req?.path ?? "";
      // Tiny valid 1x1 PNG placeholder
      const png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
      return {
        base64: png,
        url: `https://www.bilibili.com/toy/greed-island/${path}`,
      };
    },

    async sharePicture(req) {
      if (state.env !== "app") throw makeToyError("unsupported", "App only");
      if (!req.url && !req.base64Data) throw makeToyError("invalid_param", "url or base64Data required");
      const len = req.base64Data?.length ?? 0;
      if (len > 2_097_152) throw makeToyError("invalid_param", "base64Data exceeds 2MB");
      state.lastSharedPictureLength = len;
      notifyState();
    },

    async closeBrowser() {
      if (state.env !== "app") throw makeToyError("unsupported", "App only");
      for (const fn of closeListeners) fn();
    },

    async getUserProfile() {
      checkLogin();
      return {
        avatar: "",
        nickname: state.nickname,
        level: state.level,
        toyOpenId: state.toyOpenId,
      };
    },

    async getIdentityToken() {
      throw makeToyError("unsupported", "External service not enabled");
    },

    async checkInputSafety(req) {
      checkLogin();
      checkRateLimit();
      const text = String(req.text ?? "");
      if (!text) throw makeToyError("invalid_param", "Empty text");
      const hit = state.rejectSafetyWords.some((w) => text.includes(w));
      return hit ? { passed: false, status: "rejected" } : { passed: true, status: "ok" };
    },

    async getTribeeMembership(req) {
      checkRateLimit();
      if (!Number.isInteger(req.tribeeId) || req.tribeeId <= 0) {
        throw makeToyError("invalid_param", "tribeeId must be positive integer");
      }
      if (!state.loggedIn) return { status: "anonymous" };
      return { status: state.tribeeMemberIds.has(req.tribeeId) ? "member" : "not_member" };
    },

    async getAuthorProfile() {
      return { status: "ok", data: { nickname: "玛莎多拉UP主", follower: 10000 } };
    },

    async getAuthorVideos() {
      return { status: "ok", items: [] };
    },

    async getAuthorRelation() {
      if (!state.loggedIn) return { status: "unauthorized" };
      return {
        status: "ok",
        data: {
          isFollowing: state.isFollowing,
          hasFanMedal: state.hasFanMedal,
          fanMedalLevel: state.fanMedalLevel,
          isCharging: state.chargeLevelFen > 0,
        },
      };
    },

    async getVideoUserActions(req) {
      checkLogin();
      const videos = req.videos ?? [];
      return {
        items: videos.map((v) => {
          const bvid = "bvid" in v ? v.bvid : "";
          const act = state.videoActions.get(bvid) ?? { liked: false, coinCount: 0, favorited: false };
          return {
            status: "ok",
            bvid,
            ref: v,
            liked: act.liked,
            coinCount: act.coinCount,
            favorited: act.favorited,
          };
        }),
      };
    },

    async getChargeUnlock(req) {
      checkRateLimit();
      if (!Number.isInteger(req.minPrice) || req.minPrice <= 0 || req.minPrice > 1_000_000) {
        throw makeToyError("invalid_argument", "minPrice must be positive integer in fen");
      }
      if (!state.loggedIn) return { status: "unauthorized" };
      const unlocked = state.chargeLevelFen >= req.minPrice;
      lastChargeCheckedMinPrice = req.minPrice;
      lastChargeCheckedUnlocked = unlocked;
      return { status: "ok", data: { unlocked } };
    },

    async openChargePanel(req) {
      if (!Number.isInteger(req.minPrice) || req.minPrice <= 0) {
        throw makeToyError("invalid_argument", "minPrice must be positive integer in fen");
      }
      state.lastChargePanelPrice = req.minPrice;
      notifyState();
    },

    onChargeUnlockChange(listener) {
      chargeListeners.add(listener);
      return () => chargeListeners.delete(listener);
    },

    async setCloudStorage(items) {
      checkLogin();
      checkRateLimit();
      const next = { ...state.cloudStorage };
      for (const [k, v] of Object.entries(items)) {
        if (!/^[A-Za-z0-9_-]{1,128}$/.test(k) || k.startsWith("__")) {
          throw makeToyError("invalid_param", `Invalid cloud storage key: ${k}`);
        }
        if (typeof v !== "string" || v.length > 1024) {
          throw makeToyError("invalid_param", `Cloud storage value exceeds 1024 bytes for key ${k}`);
        }
        next[k] = v;
      }
      if (Object.keys(next).length > 128) {
        throw makeToyError("invalid_param", "Cloud storage exceeds 128 keys limit");
      }
      state.cloudStorage = next;
      notifyState();
    },

    async getCloudStorage(keys) {
      checkLogin();
      checkRateLimit();
      if (!keys || keys.length === 0) return { ...state.cloudStorage };
      const out: Record<string, string> = {};
      for (const k of keys) {
        if (k.startsWith("__")) throw makeToyError("invalid_param", "Reserved key");
        if (Object.prototype.hasOwnProperty.call(state.cloudStorage, k)) {
          out[k] = state.cloudStorage[k];
        }
      }
      return out;
    },

    async removeCloudStorage(keys) {
      checkLogin();
      checkRateLimit();
      for (const k of keys) {
        if (k.startsWith("__")) throw makeToyError("invalid_param", "Reserved key");
        delete state.cloudStorage[k];
      }
      notifyState();
    },

    async setSharedStorage(storageId, items) {
      checkLogin();
      checkRateLimit();
      if (!/^st_[a-z0-9]{16}$/.test(storageId)) {
        throw makeToyError("invalid_param", "Invalid shared storageId");
      }
      const bucket = { ...(state.sharedStorage[storageId] ?? {}) };
      for (const [k, v] of Object.entries(items)) {
        if (!/^[A-Za-z0-9_-]{1,128}$/.test(k) || k.startsWith("__")) {
          throw makeToyError("invalid_param", `Invalid shared storage key: ${k}`);
        }
        if (typeof v !== "string" || v.length > 1024) {
          throw makeToyError("invalid_param", `Shared storage value exceeds 1024 bytes: ${k}`);
        }
        bucket[k] = v;
      }
      state.sharedStorage[storageId] = bucket;
      notifyState();
    },

    async getSharedStorage(storageId, keys) {
      checkLogin();
      checkRateLimit();
      const bucket = state.sharedStorage[storageId] ?? {};
      if (!keys || keys.length === 0) return { ...bucket };
      const out: Record<string, string> = {};
      for (const k of keys) {
        if (Object.prototype.hasOwnProperty.call(bucket, k)) out[k] = bucket[k];
      }
      return out;
    },

    async removeSharedStorage(storageId, keys) {
      checkLogin();
      checkRateLimit();
      const bucket = { ...(state.sharedStorage[storageId] ?? {}) };
      for (const k of keys) delete bucket[k];
      state.sharedStorage[storageId] = bucket;
      notifyState();
    },

    async llmChat(req) {
      if (!state.loggedIn) {
        const err = makeToyError("llm_error", "登录后才能和玛莎多拉店长对话");
        err.llmCode = "not_login";
        throw err;
      }
      if (!state.aiEnabled) {
        const err = makeToyError("llm_error", "作者暂未开启 AI 顾问功能");
        err.llmCode = "no_credential";
        throw err;
      }
      if (state.injectRateLimit) {
        const err = makeToyError("llm_error", "提问太快啦，请稍后再试");
        err.llmCode = "rate_limited";
        throw err;
      }
      const lastUser = [...(req.messages ?? [])].reverse().find((m) => m.role === "user")?.content ?? "";
      if (state.rejectSafetyWords.some((w) => lastUser.includes(w))) {
        const err = makeToyError("llm_error", "输入内容未通过安全审核，请换个说法");
        err.llmCode = "content_rejected";
        throw err;
      }
      return {
        content: `【玛莎多拉店长建议】收到你的提问「${lastUser.slice(0, 28)}」：建议优先将 022 脱拉A梦与高倍率产出秘宝放进 Book! 前排页，配合 013 幸运存折攒满奇运后再开稀有/全幅包；如果已领三连指定包与充电全幅动画包，记得立即在福利面板拆封！`,
        finishReason: "stop",
        usage: { inputTokens: Math.max(16, lastUser.length), outputTokens: 78 },
      };
    },

    async submitScore(req) {
      checkLogin();
      checkRateLimit();
      const board = req.board ?? 1;
      if (!Number.isInteger(board) || board < 1 || board > 5) {
        throw makeToyError("invalid_param", "board must be 1..5");
      }
      if (!Number.isInteger(req.score) || req.score < -16_777_216 || req.score > 16_777_215) {
        throw makeToyError("invalid_param", "score out of bounds");
      }
      const list = [...(state.boards.get(board) ?? [])];
      const existing = list.find((x) => x.nickname === state.nickname);
      let best = req.score;
      if (existing) {
        best = Math.max(existing.score, req.score);
        existing.score = best;
      } else {
        list.push({ rank: 0, score: req.score, nickname: state.nickname, avatar: "" });
      }
      list.sort((a, b) => b.score - a.score);
      list.forEach((item, idx) => {
        item.rank = idx + 1;
      });
      state.boards.set(board, list);
      notifyState();
      return { score: best };
    },

    async getRankList(req) {
      const board = req?.board ?? 1;
      const limit = Math.min(100, req?.limit ?? 50);
      return (state.boards.get(board) ?? []).slice(0, limit);
    },

    async getRankInfo(req) {
      const board = req?.board ?? 1;
      const all = state.boards.get(board) ?? [];
      const limit = Math.min(100, req?.limit ?? 50);
      return { total: all.length, list: all.slice(0, limit) };
    },

    async getMyRank(req) {
      checkLogin();
      const board = req?.board ?? 1;
      const all = state.boards.get(board) ?? [];
      const found = all.find((x) => x.nickname === state.nickname);
      return found ? { ranked: true, rank: found.rank, score: found.score } : { ranked: false, rank: 0, score: 0 };
    },

    async clearScore(req) {
      checkLogin();
      const boards = req?.boards?.length ? req.boards : [1];
      for (const b of boards) {
        const list = (state.boards.get(b) ?? []).filter((x) => x.nickname !== state.nickname);
        list.forEach((item, idx) => {
          item.rank = idx + 1;
        });
        state.boards.set(b, list);
      }
      notifyState();
    },

    onContainerChange(listener) {
      if (state.env !== "app") throw makeToyError("unsupported", "App only");
      containerListeners.add(listener);
      listener(currentContainer(["deviceType", "viewport", "safeArea", "orientation", "immersive"]));
      return () => containerListeners.delete(listener);
    },

    async getContainerState() {
      if (state.env !== "app") throw makeToyError("unsupported", "App only");
      return currentContainer([]);
    },

    async setContainerMode(req) {
      if (state.env !== "app") throw makeToyError("unsupported", "App only");
      const changed: string[] = [];
      if (req.orientation && req.orientation !== "auto" && req.orientation !== state.orientation) {
        state.orientation = req.orientation;
        changed.push("orientation");
      }
      if (req.immersive !== undefined && req.immersive !== state.immersive) {
        state.immersive = req.immersive;
        changed.push("immersive");
      }
      if (changed.length > 0) {
        const next = currentContainer(changed);
        for (const fn of containerListeners) fn(next);
      }
      notifyState();
    },

    onPageClose(listener) {
      closeListeners.add(listener);
      return () => closeListeners.delete(listener);
    },
  };

  // Dev control surface for tests & simulator panel
  const controller = {
    state,
    subscribe(fn: () => void) {
      stateListeners.add(fn);
      return () => stateListeners.delete(fn);
    },
    setSafeArea(safeArea: MockToyState["safeArea"]) {
      state.safeArea = { ...safeArea };
      const next = currentContainer(["safeArea"]);
      for (const fn of containerListeners) fn(next);
      notifyState();
    },
    setTripleLike(bvid: string, enabled: boolean) {
      state.videoActions.set(bvid, { liked: enabled, coinCount: enabled ? 2 : 0, favorited: enabled });
      notifyState();
    },
    /** Simulates returning from Bilibili charge checkout with a new tier */
    simulateChargeCheckout(newTierFen: number) {
      state.chargeLevelFen = newTierFen;
      const unlocked = state.chargeLevelFen >= lastChargeCheckedMinPrice;
      if (unlocked !== lastChargeCheckedUnlocked) {
        lastChargeCheckedUnlocked = unlocked;
        for (const fn of chargeListeners) {
          fn({ status: "ok", data: { unlocked } });
        }
      }
      notifyState();
    },
    setRateLimit(enabled: boolean) {
      state.injectRateLimit = enabled;
      notifyState();
    },
    setLoggedIn(loggedIn: boolean) {
      state.loggedIn = loggedIn;
      notifyState();
    },
    setAiEnabled(enabled: boolean) {
      state.aiEnabled = enabled;
      notifyState();
    },
    /** Simulates switching to a different Bilibili account on the same phone */
    switchAccount(nickname: string, openId: string, cloudSnapshot: Record<string, string> = {}) {
      state.nickname = nickname;
      state.toyOpenId = openId;
      state.cloudStorage = { ...cloudSnapshot };
      notifyState();
    },
  };

  return { sdk, controller };
}

export type MockToyController = ReturnType<typeof createMockToySdk>["controller"];
