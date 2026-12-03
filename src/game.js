export const series = {
  spell: {
    title: "咒语卡包",
    en: "SPELL SERIES",
    tag: "咒语限定",
    desc: "从追踪到守护，收集玛莎多拉的咒语。",
  },
  relic: {
    title: "指定口袋包",
    en: "RELIC SERIES",
    tag: "指定口袋",
    desc: "寻觅编号 000–099 的岛上秘宝。",
  },
  adventure: {
    title: "岛屿冒险包",
    en: "ADVENTURE SERIES",
    tag: "全岛混合",
    desc: "指定卡、咒语与自由口袋道具皆有机会出现。",
  },
};
export const typeName = {
  spell: "咒语卡",
  slot: "指定口袋卡",
  item: "自由口袋卡",
  gm: "GM 专用卡",
};
export const artURL = (id, variant) =>
  "/art/island/" +
  encodeURIComponent(id) +
  "-" +
  (variant === "alt" ? "full" : "normal") +
  ".webp";
export async function api(
  path,
  { method = "GET", body, headers = {}, signal } = {},
) {
  const options = { method, credentials: "same-origin", headers, signal };
  if (method !== "GET") {
    options.headers = { "Content-Type": "application/json", ...headers };
    options.body = JSON.stringify(body ?? {});
  }
  const res = await fetch("/api/" + path, options);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const messages = {
      SESSION_CHANGED: "当前账号已变更，请核对余额后重新购买。",
      INSUFFICIENT_COINS: "金币不足，请稍候再来。",
      INVALID_CREDENTIALS: "账号或密码不正确。",
      USERNAME_TAKEN: "这个猎人名已经有人使用。",
      AUTH_REQUIRED: "会话已结束，请刷新后重试。",
      INVALID_USERNAME:
        "猎人名须为 3–64 个字母、文字、数字、下划线、点或短横线。",
      INVALID_PASSWORD: "密码须为 8–256 个字符。",
      PACK_UNAVAILABLE: "此卡池暂时无法开包。",
    };
    const err = new Error(
      messages[data.error?.code] ||
        data.error?.message ||
        "无法连接商店，请重试。",
    );
    err.status = res.status;
    err.code = data.error?.code;
    throw err;
  }
  return data;
}
export function requestKey() {
  return typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : Array.from(crypto.getRandomValues(new Uint8Array(16)), (x) =>
        x.toString(16).padStart(2, "0"),
      ).join("");
}
