/* ============================================================================
 * GREED ISLAND · RUNTIME CONTRACT (@gi/runtime-contract)
 *
 * Orthogonal two-axis architecture:
 *   Axis A: GameBackend + SaveSyncDriver   (rules execution & persistence/sync)
 *   Axis B: PlatformHost                   (host container, media, identity,
 *                                           entitlements/billing, leaderboard, AI)
 *
 * Shared React UI (`src/`) depends ONLY on this contract and never imports a
 * platform SDK or hardcodes platform branches.
 * ============================================================================ */

import type { AssetResolver } from "./assets.ts";
import type {
  MemoryExtensionInterpreter,
  MemoryExtensionsMap,
} from "./extensions.ts";

export * from "./assets.ts";
export * from "./extensions.ts";

/* ---------- Capabilities (probed once during platform.init(), synchronous read) ---------- */

export type RuntimeEnvironment =
  | "bilibili-app"
  | "bilibili-web"
  | "standalone-web"
  | "pwa"
  | "mini-program"
  | "mock";

export interface CapabilitiesSnapshot {
  /** The host has not answered yet: later snapshots may still gain abilities. */
  readonly pending?: boolean;
  readonly runtimeEnv: RuntimeEnvironment;
  readonly isAppContainer: boolean;

  // Container & hardware
  readonly containerSafeArea: boolean;
  readonly containerModeControl: boolean;
  readonly camera: boolean;
  readonly microphone: boolean;

  // Media & sharing
  readonly saveImageToAlbum: boolean;
  readonly saveVideoToAlbum: boolean;
  readonly shareImage: boolean;
  readonly shareLink: boolean;
  readonly qrCode: boolean;

  // Social, storage & monetization
  readonly cloudSync: boolean;
  readonly sharedCloudSync: boolean;
  readonly userProfile: boolean;
  readonly userLevel: boolean;
  readonly inputSafety: boolean;
  readonly leaderboard: boolean;
  readonly billing: boolean;
  readonly creatorPerks: boolean;
  readonly aiChat: boolean;
  readonly inAppNavigate: boolean;

  // Channel policy flags (control visibility of external / legacy UI)
  readonly allowFreeText: boolean;
  readonly allowExternalLinks: boolean;
  readonly allowServerModeSwitch: boolean;
  readonly allowEditionSwitch: boolean;
  readonly allowServiceWorker: boolean;
  readonly allowCustomTelemetry: boolean;
  readonly allowLocalePathRewrite: boolean;
}

/* ---------- Viewport & Safe Area ---------- */

export interface SafeAreaInsets {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
}

export interface ViewportState {
  readonly deviceType: "phone" | "tablet" | "desktop" | "unknown";
  readonly width: number;
  readonly height: number;
  readonly orientation: "portrait" | "landscape";
  readonly immersive: boolean;
  readonly safeArea: SafeAreaInsets;
}

/* ---------- Save Snapshot & Cross-Device Cloud Sync ---------- */

export interface SaveSummarySnapshot {
  readonly passName: string | null;
  readonly passPortrait?: string | null;
  readonly revision: number;
  readonly coins: number;
  readonly luck: number;
  readonly uniqueCards: number;
  readonly altCards: number;
  readonly stereoCards: number;
  readonly totalCopies: number;
  readonly paidPacksCount: number;
  readonly totalOpenings: number;
  readonly unlockedPacksCount?: number;
  readonly mapClearedCount?: number;
  readonly trialsClearedCount?: number;
}

export interface SaveSnapshotEnvelope {
  readonly profileId: string;
  readonly revision: number;
  readonly updatedAt: number;
  /** Full digests of at most four prior confirmed primary saves. */
  readonly cloudParents?: readonly string[];
  readonly format: "gi2";
  readonly memoryCode: string;
  readonly sha256: string;
  readonly deviceId?: string;
  /** Who owns the card. Only our own cloud record carries it, never a pasted code. */
  readonly identity?: { readonly profileId: string; readonly createdAt: number };
  readonly summary: SaveSummarySnapshot;
  readonly extensions?: MemoryExtensionsMap | null;
}

export type SyncStateKind =
  | "disabled"
  | "idle"
  | "pulling"
  | "pushing"
  | "synced"
  | "conflict"
  | "rate_limited"
  | "unauthenticated"
  | "error";

export interface SyncConflictInfo {
  readonly local: SaveSnapshotEnvelope;
  readonly remote: SaveSnapshotEnvelope | null;
  readonly reason?: "diverged" | "account_switched";
  readonly detectedAt: number;
}

export interface SyncStatus {
  readonly state: SyncStateKind;
  readonly lastSyncedAt: number | null;
  readonly lastSyncedRevision: number;
  readonly retryAfterMs: number | null;
  readonly message: string | null;
  readonly conflict: SyncConflictInfo | null;
}

export type SyncPushReason = "milestone" | "periodic" | "manual" | "background";

export interface SaveSyncPullResult {
  readonly status: "ok" | "empty" | "unauthenticated" | "rate_limited" | "corrupt" | "error";
  readonly envelope?: SaveSnapshotEnvelope;
  readonly ownerTag?: string | null;
  readonly accountSwitched?: boolean;
  /** The primary remote record matches this device's last successful write. */
  readonly lastWrittenHere?: boolean;
  readonly retryAfterMs?: number;
  readonly error?: string;
}

export interface SharedStorageAdapter {
  readonly storageId: string;
  readAll(): Promise<Record<string, string>>;
  write(items: Record<string, string>): Promise<void>;
  remove(keys: string[]): Promise<void>;
}

export interface SaveSyncPushResult {
  readonly status: "ok" | "skipped" | "unauthenticated" | "rate_limited" | "error";
  readonly retryAfterMs?: number;
  readonly error?: string;
}

export interface CloudSlotSummary {
  readonly slot: 1 | 2 | 3;
  readonly updatedAt: number;
  readonly revision: number;
  readonly summary: Pick<SaveSummarySnapshot, "uniqueCards" | "altCards" | "stereoCards" | "coins" | "totalOpenings">;
}

export interface SaveSyncDriver {
  readonly kind: "bilibili-cloud" | "bilibili-shared" | "d1-cold-backup" | "none";
  readonly mode: "bidirectional" | "push-only";
  pull(): Promise<SaveSyncPullResult>;
  push(envelope: SaveSnapshotEnvelope, reason: SyncPushReason): Promise<SaveSyncPushResult>;
  /** Skip reading and encoding an entire local save while auto-sync is throttled. */
  canAutoPush?(reason: Exclude<SyncPushReason, "manual">): boolean;
  /** Milliseconds until the throttle lets an automatic push through (0 = now). */
  autoPushDelay?(reason: Exclude<SyncPushReason, "manual">): number;
  /** Device settings kept beside the save, for hosts that wipe browser storage. */
  readPreferences?(): Promise<string | null>;
  /** Resolves true only once the host confirmed the write. */
  writePreferences?(value: string): Promise<boolean>;
  markCompared?(localRevision: number): void;
  listCloudSlots?(): Promise<CloudSlotSummary[]>;
  pushCloudSlot?(slot: 1 | 2 | 3, envelope: SaveSnapshotEnvelope): Promise<SaveSyncPushResult>;
  pullCloudSlot?(slot: 1 | 2 | 3): Promise<SaveSyncPullResult>;
  getStatus(): SyncStatus;
  subscribeStatus(listener: (status: SyncStatus) => void): () => void;
  /** Marks current cloud owner tag as accepted on this device after conflict/switch resolution */
  acknowledgeCloudOwner?(ownerTag?: string | null): void;
  setConflict?(conflict: SyncConflictInfo | null): void;
}

/* ---------- Game Backend (Axis A) ---------- */

export interface GameBackendCallOptions {
  method?: string;
  body?: unknown;
  headers?: Record<string, string>;
  signal?: AbortSignal;
}

export interface GameBackend {
  readonly kind: "local" | "server";
  readonly scope: string;
  call<T = unknown>(route: string, options?: GameBackendCallOptions): Promise<T>;
  exportMemoryCard(): Promise<{
    memoryCode: string;
    archive: unknown;
    summary: unknown;
    hasRollback?: boolean;
  }>;
  importMemoryCard(rawPayload: string): Promise<{
    kind: string;
    summary: unknown;
    canUndo?: boolean;
    session?: unknown;
  }>;
  undoLastImport(): Promise<unknown>;
  captureSnapshot(): Promise<SaveSnapshotEnvelope | null>;
  claimOffer(req: ClaimOfferRequest): Promise<ClaimOfferResult>;
  openPlatformVoucher(req: OpenPlatformVoucherRequest): Promise<unknown>;
}

/* ---------- Unified Configurable Offers & Entitlements (Monetization / Perks) ---------- */

export type OfferRewardSpec =
  | {
      readonly type: "platform_voucher";
      readonly packId: string;
      readonly count: number;
      readonly label?: string;
    }
  | {
      readonly type: "free_packs";
      readonly packId: string;
      readonly count: number;
      readonly unlockPack?: boolean;
      readonly label?: string;
    }
  | {
      readonly type: "coins";
      readonly amount: number;
      readonly label?: string;
    }
  | {
      readonly type: "cosmetic";
      readonly cosmeticId: string;
      readonly label?: string;
    };

export type OfferUnlockCondition =
  | { readonly kind: "pending"; readonly detail: string }
  | { readonly kind: "free" }
  | { readonly kind: "bili_follow" }
  | { readonly kind: "bili_fan_medal"; readonly minLevel?: number }
  | {
      readonly kind: "bili_video_action";
      readonly bvid: string;
      /** Default: ["liked", "coined", "favorited"] (一键三连) */
      readonly require?: ReadonlyArray<"liked" | "coined" | "favorited">;
    }
  | { readonly kind: "bili_tribee_member"; readonly tribeeId: number }
  | {
      readonly kind: "bili_charge";
      /** 充电门槛，单位：分（6 元 = 600，18 元 = 1800），绝不能按元传 */
      readonly minPriceFen: number;
    }
  | { readonly kind: "bili_user_level"; readonly minLevel: number }
  | { readonly kind: "any"; readonly conditions: readonly OfferUnlockCondition[] }
  | { readonly kind: "all"; readonly conditions: readonly OfferUnlockCondition[] };

export type OfferCtaAction =
  | { readonly type: "none" }
  | { readonly type: "bili_charge_panel"; readonly minPriceFen: number; readonly authorMid?: string }
  | { readonly type: "navigate"; readonly target: PlatformNavTarget }
  | { readonly type: "refresh" };

export interface OfferDefinition {
  readonly id: string;
  readonly namespace: string;
  readonly title: string;
  readonly subtitle: string;
  readonly badge?: string;
  readonly bannerArt?: string;
  readonly category: "interaction" | "charge" | "membership" | "event";
  readonly condition: OfferUnlockCondition;
  readonly rewards: readonly OfferRewardSpec[];
  readonly repeatable?: "once" | "monthly" | "unlimited";
  readonly ctaLabel: string;
  readonly claimLabel?: string;
  readonly ctaAction: OfferCtaAction;
  readonly enabled?: boolean;
}

export type EntitlementStatus =
  | "idle"
  | "checking"
  | "locked"
  | "eligible"      // 条件已满足，可领取（或持续型权益已生效）
  | "claimed"       // 一次性礼包已领取入包
  | "unauthenticated"
  | "unavailable";

export interface OfferLiveState {
  readonly offer: OfferDefinition;
  readonly status: EntitlementStatus;
  readonly detail?: string;
  readonly claimedAt?: number | null;
  readonly canTriggerCta: boolean;
  readonly canClaim: boolean;
  /** 若奖励包含未拆完的赠礼券，展示剩余可立即拆包张数 */
  readonly remainingVouchers?: Record<string, number>;
}

export interface ClaimOfferRequest {
  readonly namespace: string;
  readonly offerId: string;
  readonly rewards: readonly OfferRewardSpec[];
  readonly repeatable?: "once" | "monthly" | "unlimited";
  readonly periodKey?: string;
}

export interface ClaimOfferResult {
  readonly claimed: boolean;
  readonly alreadyClaimed: boolean;
  readonly offerId: string;
  readonly namespace: string;
  readonly granted: readonly OfferRewardSpec[];
  readonly vouchers: Record<string, number>;
  readonly session: unknown;
}

export interface OpenPlatformVoucherRequest {
  readonly namespace: string;
  readonly packId: string;
  readonly idempotencyKey?: string;
}

export interface EntitlementService {
  readonly offers: readonly OfferDefinition[];
  /** 启动或打开面板时合并去重查询全部启用项（绝不轮询） */
  prefetch(offerIds?: readonly string[]): Promise<void>;
  /** 根据最新存档的 extensions 刷新本地已领取与剩余券视图 */
  syncFromExtensions(extensions: MemoryExtensionsMap | null | undefined): void;
  getAllStates(): readonly OfferLiveState[];
  getState(offerId: string): OfferLiveState | null;
  isUnlocked(offerId: string): boolean;
  /** 必须由用户点击事件同步触发（例如拉起充电收银台或跳转视频） */
  triggerAction(offerId: string): Promise<{ launched: boolean; error?: string }>;
  /** 手动重新检测（防抖防 307044） */
  refresh(offerId?: string): Promise<void>;
  subscribe(listener: () => void): () => void;
}

/* ---------- Navigation, Leaderboard, Identity, Media, AI ---------- */

export type PlatformNavTarget =
  | { readonly type: "video"; readonly id: string; readonly extra?: Record<string, string> }
  | { readonly type: "space"; readonly id: string; readonly extra?: Record<string, string> }
  | { readonly type: "tribee"; readonly id: string; readonly extra?: Record<string, string> }
  | { readonly type: "live"; readonly id: string; readonly extra?: Record<string, string> }
  | { readonly type: "toy"; readonly id: string; readonly extra?: Record<string, string> }
  | { readonly type: "shop"; readonly id: string }
  | { readonly type: "creative"; readonly id: string }
  | { readonly type: "item"; readonly id: string }
  | { readonly type: "collection"; readonly id: string; readonly extra?: Record<string, string> }
  | { readonly type: "suit"; readonly id: string; readonly extra?: Record<string, string> }
  | { readonly type: "url"; readonly url: string };

/** Number of distinct non-GM cards eligible for the collection leaderboard. */
export const REGULAR_COLLECTION_TOTAL = 166;

export type LeaderboardMetricKey =
  | "collection"
  | "hunterStar"
  | "bounty"
  | "wealth";

export type LeaderboardPeriod = "all" | "month" | "week" | "day";

export interface LeaderboardEntry {
  readonly rank: number;
  readonly score: number;
  readonly nickname: string;
  readonly avatar: string;
}

export interface LeaderboardBoardResult {
  /** Host record count, including prior versions. */
  readonly total: number | null;
  /** Comparable records only. Null when the host prefix cannot establish it. */
  readonly rankedTotal: number | null;
  readonly list: readonly LeaderboardEntry[];
  /** Historical scores shown separately and excluded from comparisons. */
  readonly history?: readonly LeaderboardEntry[];
}

export interface MyLeaderboardRank {
  readonly ranked: boolean;
  /** An incompatible legacy score, displayed without a current unit or rank. */
  readonly historicalScore?: number;
  /** Zero when the score is known but the exact place is outside the available page. */
  readonly rank: number;
  readonly score: number;
}

export interface LeaderboardAdapter {
  submit(metric: LeaderboardMetricKey, score: number): Promise<{ score: number } | null>;
  getBoard(metric: LeaderboardMetricKey, period?: LeaderboardPeriod, limit?: number): Promise<LeaderboardBoardResult>;
  getMine(metric: LeaderboardMetricKey, period?: LeaderboardPeriod): Promise<MyLeaderboardRank | null>;
  clearMine?(metrics: readonly LeaderboardMetricKey[]): Promise<void>;
}

export interface UserProfileInfo {
  readonly nickname: string;
  readonly avatar: string;
  readonly level?: number;
  readonly openId?: string;
}

export interface InputSafetyResult {
  readonly passed: boolean;
  readonly status: "ok" | "rejected" | "unavailable" | "not_logged_in" | "unsupported";
  readonly rateLimited?: boolean;
  readonly message?: string;
}

export interface IdentityAdapter {
  /** 用户手势触发获取平台资料 */
  requestProfile(): Promise<UserProfileInfo | null>;
  getCachedProfile(): UserProfileInfo | null;
  getIdentityToken?(): Promise<{ token: string; expiresAt: number } | null>;
  checkInputSafety?(text: string, scene: string): Promise<InputSafetyResult>;
}

export interface MediaShareAdapter {
  saveImage(req: {
    blob?: Blob;
    dataUrl: string;
    fileName: string;
    hintMsg?: string;
  }): Promise<{ method: "album" | "download"; localPath?: string }>;
  shareImage?(req: {
    blob?: Blob;
    dataUrl: string;
    fileName?: string;
    title?: string;
    text?: string;
  }): Promise<void>;
  shareLink?(req: { path?: string; title?: string; text?: string }): Promise<void>;
  getQrCode?(req?: { path?: string; size?: number }): Promise<{ dataUrl: string; url: string }>;
  copyText(text: string): Promise<boolean>;
  copyImage?(blob: Blob): Promise<boolean>;
}

export interface AiChatAdapter {
  chat(req: {
    messages: ReadonlyArray<{ role: "system" | "user" | "assistant"; content: string }>;
    maxTokens?: number;
    temperature?: number;
  }): Promise<{ content: string; finishReason: string; usage?: { inputTokens: number; outputTokens: number } }>;
}

export interface TelemetrySink {
  track(type: string, action: string, data?: Record<string, unknown>): void;
  setBusy(busy: boolean): void;
}

/* ---------- Platform Host (Axis B) ---------- */

export interface PlatformHost {
  readonly id: string;
  readonly extensionNamespace: string;
  readonly capabilities: CapabilitiesSnapshot;
  /** Fires when a slow host answers after startup and `capabilities` changed. */
  subscribeCapabilities?(listener: () => void): () => void;
  readonly assets: AssetResolver;
  readonly extensionInterpreter?: MemoryExtensionInterpreter<unknown>;

  init(): Promise<void>;
  dispose(): void;

  viewport: {
    getState(): ViewportState;
    subscribe(listener: (state: ViewportState) => void): () => void;
    setMode?(mode: { orientation?: "portrait" | "landscape" | "auto"; immersive?: boolean }): Promise<void>;
  };

  lifecycle: {
    onHide(listener: () => void): () => void;
    onShow(listener: () => void): () => void;
    onClose?(listener: () => void): () => void;
    closeApp?(): Promise<void>;
  };

  media: MediaShareAdapter;
  entitlements: EntitlementService;
  telemetry: TelemetrySink;

  saveSync?: SaveSyncDriver;
  sharedStorage?: SharedStorageAdapter;
  identity?: IdentityAdapter;
  leaderboard?: LeaderboardAdapter;
  navigation?: {
    openTarget(target: PlatformNavTarget): Promise<void>;
  };
  ai?: AiChatAdapter;
}

/* ---------- Combined Runtime Bundle ---------- */

export interface RuntimeBundle {
  readonly platform: PlatformHost;
  readonly backend?: GameBackend;
}
