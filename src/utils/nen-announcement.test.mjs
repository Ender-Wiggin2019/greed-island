import test from "node:test";
import assert from "node:assert/strict";
import { ANNOUNCEMENTS, ANNOUNCEMENTS_SEEN_KEY } from "../announcements.js";
import { markAnnouncementsSeen, sortAnnouncements, unreadAnnouncements } from "../../shared/ui/announcements.js";

test("Book! Nen announcement is newest, persistent, v2-only, and spoiler-safe", (t) => {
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
  assert.equal(newest.id, "2026-12-17-nen-rhythm");
  assert.equal(newest.date, "2026-12-17");
  assert.equal(ANNOUNCEMENTS_SEEN_KEY, "gi:v2:announcements:seen");
  assert.deepEqual(
    unreadAnnouncements([newest], ANNOUNCEMENTS_SEEN_KEY).map(({ id }) => id),
    [newest.id],
  );

  markAnnouncementsSeen([newest], ANNOUNCEMENTS_SEEN_KEY);
  assert.deepEqual(unreadAnnouncements([newest], ANNOUNCEMENTS_SEEN_KEY), []);

  const copy = JSON.stringify(newest);
  for (const phrase of [
    "新增对战玩法",
    "念力修行",
    "节奏迎战",
    "亮牌迎战",
    "三人连擂",
    "暗域",
    "无伤",
    "欢迎来体验",
  ])
    assert.ok(copy.includes(phrase), phrase);
  assert.doesNotMatch(copy, /磊扎|隐藏首领|最后一球/);
});
