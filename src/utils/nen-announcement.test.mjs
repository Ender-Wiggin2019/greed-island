import test from "node:test";
import assert from "node:assert/strict";
import { ANNOUNCEMENTS, ANNOUNCEMENTS_SEEN_KEY, announcementsForPlayer } from "../announcements.js";
import { markAnnouncementsSeen, sortAnnouncements, unreadAnnouncements } from "../../shared/ui/announcements.js";

test("Book! players only see announcements published after their profile was created", () => {
  const notices = [
    { id: "next-day", date: "2026-12-20" },
    { id: "same-day", date: "2026-12-19" },
    { id: "old", date: "2026-12-18" },
  ];
  const joinedAt = Date.parse("2026-12-19T00:10:00+08:00");
  assert.deepEqual(announcementsForPlayer(notices, joinedAt), [notices[0]]);
  assert.deepEqual(announcementsForPlayer(notices, "2026-12-20T00:00:00+08:00"), []);
  assert.deepEqual(announcementsForPlayer(notices, Date.parse("2026-12-17T00:00:00+08:00")), notices);
  assert.deepEqual(announcementsForPlayer(notices, null), notices);
});

test("Book! keeps older notices and seen receipts without advertising the travel changes", (t) => {
  const previousWindow = globalThis.window;
  const values = new Map();
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      localStorage: {
        getItem: (key) => values.get(key) ?? null,
        setItem: (key, value) => values.set(key, String(value)),
      },
    },
  });
  t.after(() => {
    if (previousWindow === undefined) delete globalThis.window;
    else Object.defineProperty(globalThis, "window", { configurable: true, value: previousWindow });
  });

  const newest = sortAnnouncements(ANNOUNCEMENTS)[0];
  assert.ok(!ANNOUNCEMENTS.some((item) => item.id === "2026-12-25-travel-book"));
  assert.deepEqual(announcementsForPlayer(ANNOUNCEMENTS.filter((item) => item.date <= "2026-12-25"), "2026-12-24T12:00:00+08:00"), []);
  assert.doesNotMatch(JSON.stringify(ANNOUNCEMENTS), /除念师线索|第五章后可拜访交换店/);
  assert.doesNotMatch(JSON.stringify(ANNOUNCEMENTS), /五人念影|五人特训|亮牌迎战|旅途条下可以直接发动同行/);
  assert.equal(ANNOUNCEMENTS_SEEN_KEY, "gi:v2:announcements:seen");
  assert.deepEqual(
    unreadAnnouncements([newest], ANNOUNCEMENTS_SEEN_KEY).map(({ id }) => id),
    [newest.id],
  );

  markAnnouncementsSeen([newest], ANNOUNCEMENTS_SEEN_KEY);
  assert.deepEqual(unreadAnnouncements([newest], ANNOUNCEMENTS_SEEN_KEY), []);

  const latest = JSON.stringify(ANNOUNCEMENTS.find((entry) => entry.id === "2026-12-18-arena-encounters"));
  for (const phrase of ["有空再对战", "比斯吉的试炼", "岩石荒地战斗场", "失败没有惩罚", "首胜有奖励", "∞", "不扣库存", "练习道具用后归还", "战书", "专属印记", "1 攻", "2 攻", "回气"])
    assert.ok(latest.includes(phrase), phrase);
  assert.doesNotMatch(latest, /磊扎|隐藏首领|最后一球/);
  const copy = JSON.stringify(ANNOUNCEMENTS.find((entry) => entry.id === "2026-12-17-nen-rhythm"));
  for (const phrase of [
    "新增对战玩法",
    "念力修行",
    "节奏迎战",
    "跟着节拍接招",
    "三人连擂",
    "暗域",
    "无伤",
    "欢迎来体验",
  ])
    assert.ok(copy.includes(phrase), phrase);
  assert.doesNotMatch(copy, /磊扎|隐藏首领|最后一球|从商店或地图/);
});
