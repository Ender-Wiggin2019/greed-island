import { createSnapshotStore } from "../storage/engine.js";
import {
  describeLegacyProfile, LEGACY_V1_SCOPE, V2_LOCAL_SCOPE, activeLegacyProfile, isUnstartedBookGuest, summarizeCollectionRecord,
} from "../../src/storage/legacy-bridge.js";

// Never ask either game for auth/guest to discover its edition. That would
// create a save, and could also migrate an old snapshot before the user chose.
export function readCards() {
  const stores = [
    createSnapshotStore(LEGACY_V1_SCOPE, { readOnly: true }),
    createSnapshotStore(V2_LOCAL_SCOPE, { readOnly: true, sealed: true }),
  ];
  return async () => {
    const [classic, book] = await Promise.all(stores.map(async (store) => {
      const state = await store.get();
      return { state, status: store.lastReadStatus() };
    }));
    return inspectCards(classic, book);
  };
}

function describe({ state, status }) {
  if (!state) {
    const empty = status.idb === "ok" && status.mirror === "empty" && !status.tampered.length;
    return { kind: empty ? "empty" : "unreadable" };
  }
  const profile = state.version === 2 ? state.profiles?.[state.activeProfileId] : state.profile;
  if (!profile?.id && !(state.version === 2 && state.activeProfileId === null && state.profiles)) {
    return { kind: "unreadable" };
  }
  const collection = state.version === 2 ? profile?.collection : state.collection ?? profile?.collection;
  const { uniqueCards, totalCopies } = summarizeCollectionRecord(collection);
  return {
    kind: "saved", id: profile?.id, uniqueCards, totalCopies,
    name: profile?.bookState?.islandPass?.name || profile?.username,
    coins: Number((state.version !== 2 ? state.coins : null) ?? profile?.coins) || 0,
    updatedAt: profile?.updatedAt,
  };
}

export function inspectCards(classic, book) {
  const v1 = describe(classic);
  const v2 = describe(book);
  // A pre-split Book! beta snapshot at "local" is exclusively for the
  // existing adoption path in the Book! client. Never run V1 against it.
  const oldBook = Object.values(classic.state?.profiles ?? {}).some((p) => p?.bookState?.bookVersion != null);
  if (oldBook) {
    return { v1: { kind: "reserved" }, v2: v2.kind === "empty" ? v1 : v2, legacy: null };
  }
  const legacy = describeLegacyProfile(activeLegacyProfile(classic.state));
  const profile = book.state?.profiles?.[book.state?.activeProfileId];
  const join = profile?.legacyJoin;
  if (isUnstartedBookGuest(profile) && Object.keys(book.state.profiles).length === 1) v2.unstarted = true;
  if (join) v2.joinedFrom = join.fingerprint;
  const claimed = join || book.state?.legacyClaims?.[legacy?.fingerprint];
  return { v1, v2, legacy: claimed ? null : legacy };
}

// The old global "invited" bit was set on mount, even on a background
// render interrupted by a reload. Only a player decision counts now.
export function invitationKey(userId) {
  return `gi:edition:v2-dismissed:${userId}`;
}

export function canInvite(cards, current, switching) {
  return current === "v1" && !switching && !cards.v1.server && !cards.v2.server &&
    cards.v1.kind === "saved" && (cards.v2.kind === "empty" || cards.v2.unstarted === true);
}

export function chooseEdition(cards, { selected, preview = false, switchTo, savedId } = {}) {
  const { v1, v2 } = cards;
  const available = (id) => cards[id]?.kind === "saved" || cards[id]?.server;
  if (switchTo === "v1" || switchTo === "v2") {
    if (savedId && cards[switchTo].id !== savedId) return null;
    return available(switchTo) || cards[switchTo].kind === "empty" ? switchTo : null;
  }
  if (preview && available("v2")) return "v2";
  if (selected === "v1" || selected === "v2") return available(selected) ? selected : null;
  // Old root visitors never opted into the preview. Its mere existence
  // (including a blank profile created by visiting /v2/) isn't consent.
  if (available("v1")) return "v1";
  if (v1.kind === "unreadable") return null;
  if (available("v2")) return "v2";
  return v1.kind === "empty" && v2.kind === "empty" ? "v2" : null;
}
