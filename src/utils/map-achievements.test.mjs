import assert from "node:assert/strict";
import test from "node:test";
import { normalizeIslandMapAchievementIds } from "./map-achievements.js";

test("normalizes raw island-map achievement IDs", () => {
  assert.deepEqual(
    normalizeIslandMapAchievementIds(["antokiba_rps_champion", "dorias_lucky_roller", "antokiba_rps_champion"]),
    new Set(["antokiba_rps_champion", "dorias_lucky_roller"]),
  );
});

test("normalizes computed island-map view records using their earned flag", () => {
  assert.deepEqual(
    normalizeIslandMapAchievementIds([
      { id: "antokiba_rps_champion", earned: true },
      { id: "soufrabi_dodgeball_king", earned: false },
      { id: "dorias_lucky_roller", earned: true },
    ]),
    new Set(["antokiba_rps_champion", "dorias_lucky_roller"]),
  );
});

test("ignores malformed records while accepting legacy object IDs", () => {
  assert.deepEqual(
    normalizeIslandMapAchievementIds([
      null,
      { achievementId: "limeiro_quiz_scholar" },
      { id: "ignored", earned: 1 },
      { id: "also-ignored", earned: false },
      { label: "missing id", earned: true },
    ]),
    new Set(["limeiro_quiz_scholar"]),
  );
});
