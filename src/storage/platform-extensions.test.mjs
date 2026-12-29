import test from "node:test";
import assert from "node:assert/strict";
import { createLocalGameApi } from "./local-game-api.js";
import { createMemorySnapshotStore } from "./index.js";
import { decodeMemoryCode, encodeFullMemoryCode } from "./memory-code.js";
import { createEmptyBookState } from "../book-engine.js";

test("GI2 memory code carries zero overhead without extensions and round-trips multi-backend extensions losslessly", () => {
  let diagNoExt = null;
  const plainCode = encodeFullMemoryCode(
    {
      coins: 120,
      luck: 15,
      starterClaimed: true,
      collection: { "022|normal": 1 },
      bookState: createEmptyBookState(),
    },
    { onDiagnostics: (d) => { diagNoExt = d; } },
  );
  assert.equal(diagNoExt.hasOverflow, false);
  const plainDecoded = decodeMemoryCode(plainCode);
  assert.equal(plainDecoded.progress.extensions, undefined);

  const extensions = {
    bilibili: {
      v: 1,
      claimedOffers: {
        bili_triple_like_pack: { claimedAt: 1_766_000_000_000 },
        bili_charge_stereo_pack: { claimedAt: 1_766_000_050_000 },
      },
      vouchers: { pure_slot: 3, stereo_art: 1 },
      cosmetics: ["bili_supporter_frame"],
    },
    custom_partner: {
      v: 1,
      badge: "founders-2026",
    },
  };

  let diagWithExt = null;
  const extCode = encodeFullMemoryCode(
    {
      coins: 120,
      luck: 15,
      starterClaimed: true,
      collection: { "022|normal": 1 },
      bookState: createEmptyBookState(),
      extensions,
    },
    { onDiagnostics: (d) => { diagWithExt = d; } },
  );
  assert.equal(diagWithExt.hasOverflow, true);
  assert.deepEqual(diagWithExt.extensionNamespaces, ["bilibili", "custom_partner"]);

  const decoded = decodeMemoryCode(extCode);
  assert.deepEqual(decoded.progress.extensions, extensions);

  // Tampering a single character inside the extended code MUST be rejected by HMAC
  const chars = extCode.split("");
  const idx = chars.length - 4;
  chars[idx] = chars[idx] === "A" ? "B" : "A";
  assert.throws(() => decodeMemoryCode(chars.join("")), /封缄校验未通过/);
});

test("cross-backend round-trip: Bilibili extensions survive importing to Web, playing, and returning to Bilibili", async () => {
  const now = 1_766_000_000_000;
  const biliApi = createLocalGameApi({
    store: createMemorySnapshotStore(null),
    now: () => now,
    random: () => 0.1,
  });

  // 1. Fresh player on Bilibili claims starter, earns initial coins via 022, then claims Triple-Like + Charge
  await biliApi("auth/guest", { method: "POST" });
  await biliApi("packs/starter/open", { method: "POST" });
  await biliApi("book/deck", { method: "POST", body: { deck: ["022"] } });
  await biliApi("widgets/interact", { method: "POST", body: { cardId: "022", action: "primary" } });

  const tripleClaim = await biliApi("platform/offers/claim", {
    method: "POST",
    body: {
      namespace: "bilibili",
      offerId: "bili_triple_like_pack",
      repeatable: "once",
      rewards: [{ type: "platform_voucher", packId: "pure_slot", count: 3 }],
    },
  });
  assert.equal(tripleClaim.claimed, true);
  assert.equal(tripleClaim.alreadyClaimed, false);
  assert.equal(tripleClaim.vouchers.pure_slot, 3);

  // Idempotent: second claim MUST NOT double-grant!
  const dupClaim = await biliApi("platform/offers/claim", {
    method: "POST",
    body: {
      namespace: "bilibili",
      offerId: "bili_triple_like_pack",
      repeatable: "once",
      rewards: [{ type: "platform_voucher", packId: "pure_slot", count: 3 }],
    },
  });
  assert.equal(dupClaim.claimed, false);
  assert.equal(dupClaim.alreadyClaimed, true);
  assert.equal(dupClaim.vouchers.pure_slot, 3);

  const chargeClaim = await biliApi("platform/offers/claim", {
    method: "POST",
    body: {
      namespace: "bilibili",
      offerId: "bili_charge_stereo_pack",
      repeatable: "once",
      rewards: [{ type: "platform_voucher", packId: "stereo_art", count: 1 }],
    },
  });
  assert.equal(chargeClaim.claimed, true);
  assert.equal(chargeClaim.vouchers.stereo_art, 1);

  // Export memory code from Bilibili
  const fromBili = await biliApi.exportMemoryCard();

  // 2. Import into a standalone Web backend, open a regular relic pack, and re-export
  const webApi = createLocalGameApi({
    store: createMemorySnapshotStore(null),
    now: () => now + 60_000,
    random: () => 0.2,
  });
  await webApi.importMemoryCard(fromBili.memoryCode);
  const webPack = await webApi("packs/relic/open", { method: "POST", body: {} });
  assert.equal(webPack.cards.length, 1);
  const fromWeb = await webApi.exportMemoryCard();

  // 3. Return to Bilibili: universal progress (relic draw) AND Bilibili extensions (claims & vouchers) are intact!
  const biliReturnApi = createLocalGameApi({
    store: createMemorySnapshotStore(null),
    now: () => now + 120_000,
    random: () => 0.05,
  });
  await biliReturnApi.importMemoryCard(fromWeb.memoryCode);
  const me = await biliReturnApi("auth/me");
  assert.equal(me.extensions.bilibili.vouchers.pure_slot, 3);
  assert.equal(me.extensions.bilibili.vouchers.stereo_art, 1);
  assert.ok(me.extensions.bilibili.claimedOffers.bili_triple_like_pack);
  assert.ok(me.extensions.bilibili.claimedOffers.bili_charge_stereo_pack);

  // 4. Open all 3 pure_slot vouchers without needing ladder unlock, then 4th fails
  for (let i = 0; i < 3; i += 1) {
    const opened = await biliReturnApi("platform/vouchers/pure_slot/open", {
      method: "POST",
      headers: { "Idempotency-Key": `triple-open-${i}` },
      body: { namespace: "bilibili" },
    });
    assert.equal(opened.platformVoucherUsed, true);
    assert.equal(opened.pack.cost, 0);
    assert.equal(opened.cards.length >= 1, true);
  }
  await assert.rejects(
    () =>
      biliReturnApi("platform/vouchers/pure_slot/open", {
        method: "POST",
        body: { namespace: "bilibili" },
      }),
    (err) => err?.code === "NO_PLATFORM_VOUCHER",
  );

  // 5. Open the 1 stereo_art (全幅动画包) voucher even with only a handful of cards!
  const stereoOpened = await biliReturnApi("platform/vouchers/stereo_art/open", {
    method: "POST",
    headers: { "Idempotency-Key": "charge-stereo-1" },
    body: { namespace: "bilibili" },
  });
  assert.equal(stereoOpened.platformVoucherUsed, true);
  assert.equal(stereoOpened.pack.id, "stereo_art");
  assert.equal(stereoOpened.pack.cost, 0);
  assert.equal(stereoOpened.cards[0].variant, "alt");
  assert.equal(stereoOpened.cards[0].stereo, true);
  assert.equal(stereoOpened.session.bookState.catalogStereoUnlocked.length >= 1, true);

  // Idempotent replay returns exact same stereo pull without consuming again
  const stereoReplay = await biliReturnApi("platform/vouchers/stereo_art/open", {
    method: "POST",
    headers: { "Idempotency-Key": "charge-stereo-1" },
    body: { namespace: "bilibili" },
  });
  assert.equal(stereoReplay.replayed, true);
  assert.deepEqual(stereoReplay.cards, stereoOpened.cards);

  // Second distinct open rejects with NO_PLATFORM_VOUCHER
  await assert.rejects(
    () =>
      biliReturnApi("platform/vouchers/stereo_art/open", {
        method: "POST",
        body: { namespace: "bilibili" },
      }),
    (err) => err?.code === "NO_PLATFORM_VOUCHER",
  );
});
