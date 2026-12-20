/* ============================================================================
 * BILIBILI TOY IDENTITY, INPUT SAFETY, NAVIGATION & LLM ADAPTERS
 * ============================================================================ */

import type {
  AiChatAdapter,
  IdentityAdapter,
  InputSafetyResult,
  PlatformNavTarget,
  UserProfileInfo,
} from "@gi/runtime-contract";
import { isToyRateLimitError, type ToyError, type ToySdk } from "./sdk-types.ts";

const MAX_SAFETY_UTF8_BYTES = 16_384;
const PROFILE_TIMEOUT_MS = 15_000;
const SCENE_RE = /^[A-Za-z0-9_.:-]{1,64}$/;

function utf8ByteLength(text: string): number {
  if (typeof TextEncoder !== "undefined") {
    return new TextEncoder().encode(text).length;
  }
  return unescape(encodeURIComponent(text)).length;
}

export function createBilibiliIdentityAdapter(options: {
  sdk: ToySdk | null;
  isSupported: (ability: string) => boolean;
  now?: () => number;
  profileTimeoutMs?: number;
}): IdentityAdapter {
  const { sdk, isSupported, profileTimeoutMs = PROFILE_TIMEOUT_MS } = options;
  const now = options.now ?? (() => Date.now());
  let cachedProfile: UserProfileInfo | null = null;
  let profileRequestId = 0;
  let cachedToken: { token: string; expiresAt: number } | null = null;

  return {
    async requestProfile() {
      // A player can switch Bilibili accounts while the WebView is hidden.
      cachedProfile = null;
      const requestId = ++profileRequestId;
      if (!sdk || !isSupported("getUserProfile")) return null;
      // Call the SDK from the click so the host can open its authorization prompt.
      const pending = sdk.getUserProfile();
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const deadline = new Promise<never>((_, reject) => {
          timer = setTimeout(() => {
            reject(Object.assign(new Error("Bilibili profile request timed out"), { type: "timeout" }));
          }, profileTimeoutMs);
        });
        const res = await Promise.race([pending, deadline]);
        if (requestId !== profileRequestId || typeof res?.nickname !== "string" || !res.nickname.trim()) return null;
        cachedProfile = {
          nickname: res.nickname.trim(),
          avatar: typeof res.avatar === "string" ? res.avatar : "",
          ...(typeof res.level === "number" ? { level: res.level } : {}),
          ...(typeof res.toyOpenId === "string" && res.toyOpenId ? { openId: res.toyOpenId } : {}),
        };
        return cachedProfile;
      } finally {
        clearTimeout(timer);
      }
    },
    getCachedProfile() {
      return cachedProfile;
    },
    async getIdentityToken() {
      if (!sdk || !isSupported("getIdentityToken")) return null;
      const t = now();
      // Reuse valid token within expiry minus 30s safety margin (per rate-limit best practice)
      if (cachedToken && cachedToken.expiresAt - 30_000 > t) {
        return cachedToken;
      }
      const res = await sdk.getIdentityToken();
      cachedToken = { token: res.token, expiresAt: res.expiresAt };
      return cachedToken;
    },
    async checkInputSafety(text, scene): Promise<InputSafetyResult> {
      const trimmed = String(text ?? "").trim();
      if (!trimmed) {
        return { passed: false, status: "rejected", message: "输入内容不能为空" };
      }
      if (utf8ByteLength(trimmed) > MAX_SAFETY_UTF8_BYTES) {
        return { passed: false, status: "rejected", message: "输入内容过长" };
      }
      if (!sdk || !isSupported("checkInputSafety")) {
        return { passed: false, status: "unsupported", message: "当前环境不支持云端内容检测" };
      }
      const safeScene = SCENE_RE.test(scene) ? scene : "input";
      try {
        const res = await sdk.checkInputSafety({ text: trimmed, scene: safeScene });
        if (res.passed && res.status === "ok") {
          return { passed: true, status: "ok" };
        }
        if (res.status === "rejected") {
          return { passed: false, status: "rejected", message: "内容包含不可用词汇，请换一个试试" };
        }
        // Per SDK spec: `unavailable` MUST NOT be treated as passed
        return { passed: false, status: "unavailable", message: "暂时无法完成内容检测，请稍后再试" };
      } catch (err) {
        if (isToyRateLimitError(err)) {
          return { passed: false, status: "unavailable", rateLimited: true, message: "检测请求过于频繁，请稍后再试" };
        }
        const te = err as ToyError | undefined;
        const msg = typeof te?.message === "string" ? te.message : "";
        if (te?.type === "not_logged_in") {
          return { passed: false, status: "not_logged_in", message: "未登录 B 站账号，无法执行云端内容检测" };
        }
        if (te?.type === "unsupported" || /handshake with parent timed out/i.test(msg)) {
          return { passed: false, status: "unsupported", message: "当前预览环境不支持云端内容检测" };
        }
        return { passed: false, status: "unavailable", message: "暂时无法完成内容检测，请稍后再试" };
      }
    },
  };
}

export function createBilibiliNavigationAdapter(options: {
  sdk: ToySdk | null;
  isSupported: (ability: string) => boolean;
}) {
  const { sdk, isSupported } = options;
  return {
    async openTarget(target: PlatformNavTarget): Promise<void> {
      if (!sdk || !isSupported("navigate")) {
        throw new Error("当前环境不支持站内跳转");
      }
      if (target.type === "url") {
        throw new Error("Bilibili Toy 渠道禁止直接跳转站外 URL");
      }
      // Commercial types (`shop` / `creative` / `item`) forbid non-empty `extra`
      const isCommercial = target.type === "shop" || target.type === "creative" || target.type === "item";
      try {
        if (isCommercial) {
          await sdk.navigate({ type: target.type, id: target.id });
        } else {
          const extra = "extra" in target ? target.extra : undefined;
          await sdk.navigate({ type: target.type, id: target.id, ...(extra ? { extra } : {}) });
        }
      } catch (err) {
        const te = err as ToyError;
        if (target.type === "item" && (te?.type === "unsupported" || te?.type === "jsb_error")) {
          throw new Error("请检查当前哔哩哔哩APP是否已更新至9.22.0及以上版本，请更新后重试");
        }
        throw err;
      }
    },
  };
}

export function createBilibiliAiAdapter(options: {
  sdk: ToySdk | null;
  isSupported: (ability: string) => boolean;
}): AiChatAdapter {
  const { sdk, isSupported } = options;
  return {
    async chat(req) {
      if (!sdk || !isSupported("llmChat") || typeof sdk.llmChat !== "function") {
        throw new Error("当前环境暂不支持 AI 对话");
      }
      const res = await sdk.llmChat({
        messages: req.messages.map((m) => ({ role: m.role, content: m.content })),
        ...(req.maxTokens !== undefined ? { maxTokens: Math.max(1, Math.min(2048, Math.floor(req.maxTokens))) } : {}),
        ...(req.temperature !== undefined ? { temperature: Math.max(0, Math.min(2, req.temperature)) } : {}),
      });
      return {
        content: res.content,
        finishReason: res.finishReason,
        usage: res.usage,
      };
    },
  };
}
