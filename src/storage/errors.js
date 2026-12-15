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
  PACK_LOCKED: "该主题卡包尚未解锁，请先通过拆包或收集达成解锁条件。",
  POCKET_LOCKED: "请先将 № 022 脱拉A梦放入 Book! 出战活页后再领取腹袋金币。",
  MILESTONE_NOT_ELIGIBLE: "暂未达到该里程碑奖励条件或已领取过。",
  DICE_LOCKED: "请先将 № 025 风险骰子放入 Book! 出战活页以开启多利亚斯赌台。",
  DICE_COOLDOWN: "风险骰子正在冷却蓄力中，请稍候再掷。",
  BOOK_OVER_CAPACITY: "Book! 页数不够了：先移出一张卡，或换上「负片」卡。",
  BOOK_INVALID_CARD: "该卡牌无法放入 Book! 出战活页（仅支持已收录的游戏卡牌，且同名限放 1 张）。",
  AFFIX_NOT_UNLOCKED: "该词条尚未在此卡牌上解锁。",
  RECOVERY_CODE_INVALID: "激活码无效，请核对管理员提供的完整激活码。",
  RECOVERY_CODE_USED: "这枚激活码已被使用，每枚激活码仅限核销一次。",
  RECOVERY_CONFIRM_REQUIRED: "请确认将金币计入当前存档后再核销。",
  LEGACY_ALREADY_JOINED: "这份存档已经领取过加入 v2 的补给。",
  LEGACY_ALREADY_CLAIMED: "这份第一版存档已经为另一份 v2 存档兑换过补给。",
  LEGACY_NOT_FOUND: "没有找到第一版的收集进度。",
  NOT_LEGACY_SAVE: "这是 Book! 版记忆卡，请直接在记忆卡中读取。",
  STORAGE_UNREADABLE: "记忆卡读取失败：浏览器存储暂时无法访问，已暂停新建存档以免覆盖旧进度。",
  SAVE_TAMPERED: "记忆卡封印受损：本机存档被改动过，已拒绝读取。",
  INVALID_SAVE: "存档数据校验未通过或格式无效，无法同步。",
  ADMIN_REQUIRED: "此看板仅对管理员账号（默认 Ender）开放。",
  LOCAL_AUTH_UNAVAILABLE: "静态版只保存本机身份；如需账号登录，请切换服务器模式。",
  OFFLINE: "暂时无法连接游戏服务器，请检查网络后重试。",
});

export function errorForResponse(data, status = 0) {
  const code = data?.error?.code ?? "UNKNOWN";
  const details = data?.error?.details;
  const message =
    code === "BOOK_OVER_CAPACITY" && details?.maxCards
      ? (data?.error?.message ?? `出战页已达 ${details.maxCards} 张上限，请先取出其他卡牌。`)
      : (ERROR_MESSAGES[code] ?? data?.error?.message ?? "无法连接商店，请重试。");
  return new GameApiError(
    message,
    { status, code, details },
  );
}
