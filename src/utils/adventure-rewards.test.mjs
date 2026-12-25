import test from "node:test";
import assert from "node:assert/strict";
import { adventureReceipt } from "./adventure-rewards.js";

test("event receipts use the confirmed list once, not highlights, costs, or preview cards", () => {
  const cards = [{ id: "022" }, { id: "022" }, { id: "022", variant: "alt" }];
  const outcome = { delta: { cards }, highlights: [{ cardId: "101" }] };
  const res = adventureReceipt("event/choose", { cards, outcome });
  assert.deepEqual(res.cards.map(c => [c.id, c.isNew]), [["022", true], ["022", false], ["022", true]]);
  assert.equal(adventureReceipt("event/choose", { cards: [], outcome }), null);
  assert.equal(adventureReceipt("event/choose", { outcome: { highlights: outcome.highlights } }), null);
  assert.equal(adventureReceipt("events/trigger", { journey: { grantedCards: cards } }).cards.length, 3);
  assert.equal(adventureReceipt("event/choose", { outcome }).cards.length, 3);
});

test("map victories distinguish normal, full-art and stereo prizes and never replay on resume", () => {
  const known = { normal: new Set(["083"]), alt: new Set(["083"]) };
  const cards = [{ id: "083", variant: "normal" }, { id: "083", variant: "alt" }, { id: "083", variant: "alt", stereo: true }];
  const match = { status: "champion", rewardClaimed: { stereoCardId: "083" } };
  const receipt = adventureReceipt("map/rps-play", { cards, match, wonTournament: true }, known);
  assert.deepEqual(receipt.cards.map(c => c.isNew), [false, false, true]);
  assert.equal(receipt.cards[2].stereo, true);
  assert.ok(receipt.waitForClash);
  assert.equal(adventureReceipt("map/rps-start", { match }), null);
  assert.equal(adventureReceipt("map/minigame-play", { ended: true, won: false, cards }), null);
  assert.equal(adventureReceipt("map/minigame-play", { won: true, cards: [], coinDelta: 25 }).cards.length, 0);
});

test("trial replays can celebrate without inventing a card", () => {
  const win = { outcome: "win", trialId: "trial", stage: 2, coinDelta: 25 };
  assert.equal(adventureReceipt("trials/resolve", { ...win, outcome: "postpone" }), null);
  assert.equal(adventureReceipt("trials/resolve", { ...win, outcome: "fail" }), null);
  assert.deepEqual(adventureReceipt("trials/resolve", win).cards, []);
  assert.equal(adventureReceipt("trials/resolve", { ...win, cards: [{ id: "046", variant: "alt" }] }).stage, 2);
});

test("gifts preserve text, and eggs and duels keep their own presentation", () => {
  const cards = [{ id: "060" }];
  const receipt = adventureReceipt("genie/wish", { cards, text: "收下", session: { user: { id: "p1" } } });
  assert.equal(receipt.owner, "p1");
  assert.equal(receipt.text, "收下");
  assert.equal(adventureReceipt("widgets/interact", { cards, widget: { meta: { unifiedHatchAnimation: true } } }), null);
  assert.equal(adventureReceipt("battle/action", { cards }), null);
  assert.equal(adventureReceipt("spells/cast", { cards, cast: { battle: {} } }), null);
});
