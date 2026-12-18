/* ============================================================================
 * BILIBILI TOY JS SDK — COMPLETE TYPE DEFINITIONS (2026-12-18 Spec)
 * ============================================================================ */

export interface ToyError extends Error {
  type?: string;
  code?: number;
  saveReason?: string;
  llmCode?: string;
}

export interface ToySafeArea {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface ToyContainerState {
  deviceType: "phone" | "tablet" | "desktop" | "unknown";
  viewport: { width: number; height: number };
  safeArea: ToySafeArea;
  orientation: "portrait" | "landscape";
  immersive: boolean;
  changedFields: string[];
}

export interface ToyChargeUnlockResp {
  status: "ok" | "unavailable" | "unauthorized" | "denied" | string;
  data?: { unlocked: boolean };
}

export interface ToyAuthorRelationResp {
  status: "ok" | string;
  data?: {
    isFollowing?: boolean;
    hasFanMedal?: boolean;
    fanMedalLevel?: number;
    isOldFan?: boolean;
    isCharging?: boolean;
  };
}

export interface ToyVideoUserActionsItem {
  status: "ok" | string;
  aid?: number;
  bvid?: string;
  liked?: boolean;
  coinCount?: number;
  favorited?: boolean;
  ref?: { aid?: number; bvid?: string };
}

export interface ToyVideoUserActionsResp {
  items: ToyVideoUserActionsItem[];
}

export interface ToyTribeeMembershipResp {
  status: "member" | "not_member" | "anonymous" | "station_unavailable";
}

export interface ToyUserProfileResp {
  avatar: string;
  nickname: string;
  level?: number;
  toyOpenId?: string;
}

export interface ToyRankItem {
  rank: number;
  score: number;
  nickname: string;
  avatar: string;
}

export interface ToyCheckInputSafetyResp {
  passed: boolean;
  status: "ok" | "rejected" | "unavailable";
}

export interface ToyLlmMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface ToyLlmChatResp {
  content: string;
  finishReason: string;
  usage: { inputTokens: number; outputTokens: number };
}

export interface ToySdk {
  isSupport(ability: string): Promise<boolean>;

  // Navigation
  navigate(req: { type: string; id: string; extra?: Record<string, string> }): Promise<void>;

  // Media & Sharing
  saveImageToAlbum(req: { url?: string; base64Data?: string; hintMsg?: string }): Promise<{ localPath: string }>;
  saveMediaToAlbum?(req: {
    type: "image" | "video";
    url?: string;
    base64Data?: string;
    blob?: Blob;
    mimeType?: string;
    fileName?: string;
    hintMsg?: string;
    metadata?: { width?: number; height?: number; durationMs?: number };
  }): Promise<{ localPath: string }>;
  share(req: { path: string }): Promise<void>;
  getQrCode(req?: { path?: string; size?: number }): Promise<{ base64: string; url: string }>;
  sharePicture(req: { url?: string; base64Data?: string }): Promise<void>;
  closeBrowser(): Promise<void>;

  // Identity & Safety
  getUserProfile(): Promise<ToyUserProfileResp>;
  getIdentityToken(): Promise<{ token: string; expiresAt: number }>;
  checkInputSafety(req: { text: string; scene?: string }): Promise<ToyCheckInputSafetyResp>;

  // Author, Video & Tribee
  getTribeeMembership(req: { tribeeId: number }): Promise<ToyTribeeMembershipResp>;
  getAuthorProfile(): Promise<{ status: string; data?: Record<string, unknown> }>;
  getAuthorVideos(req: { videos: Array<{ aid: number } | { bvid: string }> }): Promise<unknown>;
  getAuthorVideoRange?(req?: { start?: number; end?: number }): Promise<{ items: unknown[]; hasMore: boolean }>;
  getAuthorRelation(): Promise<ToyAuthorRelationResp>;
  getVideoUserActions(req: { aids?: number[]; videos?: Array<{ aid: number } | { bvid: string }> }): Promise<ToyVideoUserActionsResp>;

  // Monetization / Charge
  getChargeUnlock(req: { minPrice: number }): Promise<ToyChargeUnlockResp>;
  openChargePanel(req: { minPrice: number }): Promise<void>;
  onChargeUnlockChange(listener: (result: ToyChargeUnlockResp) => void): () => void;

  // Cloud & Shared Storage
  setCloudStorage(items: Record<string, string>): Promise<void>;
  getCloudStorage(keys?: string[]): Promise<Record<string, string>>;
  removeCloudStorage(keys: string[]): Promise<void>;
  setSharedStorage?(storageId: string, items: Record<string, string>): Promise<void>;
  getSharedStorage?(storageId: string, keys?: string[]): Promise<Record<string, string>>;
  removeSharedStorage?(storageId: string, keys: string[]): Promise<void>;

  // Leaderboard
  submitScore(req: { board?: number; score: number }): Promise<{ score: number }>;
  getRankList(req?: { board?: number; period?: "all" | "month" | "week" | "day"; limit?: number }): Promise<ToyRankItem[]>;
  getRankInfo(req?: { board?: number; period?: "all" | "month" | "week" | "day"; limit?: number }): Promise<{ total: number; list: ToyRankItem[] }>;
  getMyRank(req?: { board?: number; period?: "all" | "month" | "week" | "day" }): Promise<{ ranked: boolean; rank: number; score: number }>;
  clearScore(req?: { boards?: number[] }): Promise<void>;

  // Container & Lifecycle
  onContainerChange(listener: (state: ToyContainerState) => void): () => void;
  getContainerState(): Promise<ToyContainerState>;
  setContainerMode(req: { orientation?: "portrait" | "landscape" | "auto"; immersive?: boolean }): Promise<void>;
  onPageClose(listener: () => void): () => void;

  // AI
  llmChat?(req: { messages: ToyLlmMessage[]; maxTokens?: number; temperature?: number }): Promise<ToyLlmChatResp>;
}

export function isToyRateLimitError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const e = error as ToyError;
  return (e.type === "http_error" && Number(e.code) === 307044) || Number(e.code) === 307044;
}

export function isToyUnauthenticatedError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const e = error as ToyError;
  return e.type === "not_logged_in" || e.llmCode === "not_login";
}

export function getGlobalToySdk(): ToySdk | null {
  if (typeof globalThis === "undefined") return null;
  const w = globalThis as unknown as { toy?: ToySdk };
  return w.toy && typeof w.toy.isSupport === "function" ? w.toy : null;
}
