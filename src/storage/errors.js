export class GameApiError extends Error {
  constructor(message, { status = 0, code = "UNKNOWN", details = undefined, offline = false, cause = undefined } = {}) {
    super(message, cause === undefined ? undefined : { cause });
    this.name = "GameApiError";
    this.status = status;
    this.code = code;
    this.details = details;
    this.offline = offline;
  }
}

export const ERROR_MESSAGES = Object.freeze({
  SESSION_CHANGED: "当前账号已变更，请核对余额后重新购买。",
  INSUFFICIENT_COINS: "金币不足，请稍候再来。",
  INVALID_CREDENTIALS: "账号或密码不正确。",
  USERNAME_TAKEN: "这个猎人名已经有人使用。",
  AUTH_REQUIRED: "会话已结束，请刷新后重试。",
  INVALID_USERNAME: "猎人名须为 3–64 个字母、文字、数字、下划线、点或短横线。",
  INVALID_PASSWORD: "密码须为 8–256 个字符。",
  PACK_UNAVAILABLE: "此卡池暂时无法开包。",
  POCKET_LOCKED: "请先拆开登岛首包后再领取腹袋金币。",
  DICE_COOLDOWN: "风险骰子正在冷却蓄力中，请稍候再掷。",
  ADMIN_REQUIRED: "此看板仅对管理员账号（默认 Ender）开放。",
  LOCAL_AUTH_UNAVAILABLE: "静态版只保存本机身份；如需账号登录，请切换服务器模式。",
  OFFLINE: "暂时无法连接游戏服务器，请检查网络后重试。",
});

export function errorForResponse(data, status = 0) {
  const code = data?.error?.code ?? "UNKNOWN";
  return new GameApiError(
    ERROR_MESSAGES[code] ?? data?.error?.message ?? "无法连接商店，请重试。",
    { status, code, details: data?.error?.details },
  );
}
