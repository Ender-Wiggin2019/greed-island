import { GUIDES, RIVALS } from "./roster.js";
import { reconcileIslandMapGate } from "../../src/domain/island-map.ts";
import catalog from "../../data/cards.json" with { type: "json" };

// A read-only adapter for the island's MainStoryFacts and BookState. The host
// passes a snapshot. This preview never opens the account store or spends an event.
const asList = (x) => (Array.isArray(x) ? x : x instanceof Set ? [...x] : []);
const collectible = new Set(catalog.filter((c) => c.type === "slot" || c.type === "item").map((c) => c.id));
const regularCards = new Set(catalog.filter((c) => c.type !== "gm").map((c) => c.id));
export const REGULAR_TOTAL = regularCards.size;
function bestCollectionCount(bookState, facts) {
  // A player who has already traded a card away can still be recognised by
  // the island's permanent catalogue. Never count spells, GM cards or finishes twice.
  const ids = new Set(
    [...asList(bookState?.catalogUnlocked), ...asList(facts?.ownedCardIds)].filter((id) => collectible.has(id)),
  );
  return Math.max(ids.size, Number.isFinite(facts?.uniqueOwned) ? facts.uniqueOwned : 0);
}
function regularCollectionCount(bookState, facts) {
  const ids = new Set(
    [...asList(bookState?.catalogUnlocked), ...asList(facts?.ownedCardIds)].filter((id) => regularCards.has(id)),
  );
  return Math.max(ids.size, Number.isFinite(facts?.regularCollected) ? facts.regularCollected : 0);
}
const mapIds = GUIDES.map((s) => s.id);
export const opponentAlias = {
  arrogant_riverbank_collector: "collector",
  wandering_hunter: "wanderer",
  bounty_hunter: "bounty",
  gang_boss: "boss",
};
const later = [
  "story_06_specified_vault",
  "story_07_rare_auction",
  "story_09_specified_trio",
  "story_10_full_art_sanctuary",
  "story_soufrabi_dodgeball",
  "story_limeiro_quiz",
];
export function invitations(raw, done) {
  const { bookState = {}, facts = {} } = raw.islandProgress || {};
  const stories = asList(bookState?.eventGauge?.completedMainStoryIds);
  // Older saves once had every map site enabled by default. Use the same
  // evidence check as the island before trusting a raw map's unlock flags.
  const map = bookState?.islandMap
    ? reconcileIslandMapGate(bookState.islandMap, { completedMainStoryIds: stories })
    : null;
  const sites = map ? map.unlockedSites : asList(facts?.unlockedMapSiteIds);
  const known = [...asList(raw.known), ...asList(bookState?.knownOpponents).map((id) => opponentAlias[id] || id)];
  const familiar = RIVALS.map((s) => s.id).filter((id) => known.includes(id));
  const count = bestCollectionCount(bookState, facts);
  const veteran =
    stories.some((id) => later.includes(id)) ||
    stories.includes("story_antokiba_rps") ||
    sites.some((id) => ["antokiba_rps", "soufrabi_dodgeball", "limeiro_quiz"].includes(id)) ||
    map?.rps.matchesPlayed > 0 ||
    map?.rps.championships > 0 ||
    !!map?.rps.activeMatch ||
    map?.achievements.some((id) =>
      ["antokiba_rps_champion", "soufrabi_dodgeball_king", "limeiro_quiz_scholar"].includes(id),
    ) ||
    ["soufrabi_dodgeball", "limeiro_quiz"].some((id) => {
      const r = map?.minigames[id];
      return r?.plays > 0 || r?.wins > 0 || !!r?.activeMatch;
    });
  const reached =
    veteran || count >= 24
      ? 4
      : count >= 22 || stories.includes("story_05_binder_page_4")
        ? 3
        : count >= 10 || stories.includes("story_03_spell_shop") || stories.includes("story_04_dorias_dice")
          ? 2
          : count >= 7 || stories.includes("story_02_wilds_forest")
            ? 1
            : 0;
  // A completed later lesson also proves the invitation to the earlier one
  // was missed, even in a v1 standalone save with no host snapshot at all.
  const through = Math.max(reached, ...done.map((id) => mapIds.indexOf(id)));
  const invites = mapIds.filter((id, i) => !done.includes(id) && (i < through || asList(raw.invites).includes(id)));
  const read = invites.filter((id) => asList(raw.read).includes(id));
  const allRegular = regularCollectionCount(bookState, facts) >= REGULAR_TOTAL || raw.allRegular === true;
  return {
    ...(familiar.length ? { known: familiar } : {}),
    ...(invites.length ? { invites } : {}),
    ...(read.length ? { read } : {}),
    ...(allRegular ? { allRegular: true } : {}),
  };
}
export function mergedInvites(a, b) {
  const union = (key) => [...new Set([...asList(a[key]), ...asList(b[key])])];
  return {
    known: union("known"),
    invites: union("invites"),
    read: union("read"),
    ...(a.allRegular || b.allRegular ? { allRegular: true } : {}),
  };
}
export const unseen = (p) => (p.invites || []).filter((id) => !p.read?.includes(id));
