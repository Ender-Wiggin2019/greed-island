/* First-edition announcements (newest first). Read state is kept per edition
 * under ANNOUNCEMENTS_SEEN_KEY. */
export const ANNOUNCEMENTS_SEEN_KEY = "gi:v1:announcements:seen";

export const ANNOUNCEMENTS = [
  {
    id: "2026-12-08-memory-card",
    date: "2026-12-08",
    title: "版本更新：记忆卡升级与主屏幕支持",
    tag: "A 测",
    lead: "感谢各位猎人登岛！这次更新专注于让你的收藏更安全、打开更快。",
    points: [
      {
        title: "支持保存到主屏幕",
        text: "可以把贪婪之岛添加到手机主屏幕，像应用一样全屏打开。卡图会缓存在本机，再次进入更快，网络不稳时也能继续浏览。",
      },
      {
        title: "更好的存档体验",
        text: "记忆卡新增区块：区块 0 在拆包后自动存档，区块 1–3 可手动存档、读档；写出的记忆卡文件经过加密封印。浏览器读取存档失败时会先暂停，不再用空白存档覆盖旧进度，还可以扫描本机残留的存档碎片找回进度。",
      },
      {
        title: "建议每日存档一次",
        text: "在「游戏设置 · 记忆卡」写出记忆卡文件并妥善保存，避免意外的数据丢失。",
      },
      {
        title: "存档丢失的补偿",
        text: "此前不幸丢失进度的猎人，可以在「帮助」页联系店主领取补偿激活码，金币会直接计入当前存档。",
      },
    ],
    closing: "目前属于 A 测，预计这一周会有一次大更新，丰富游戏玩法，敬请期待。",
  },
];
