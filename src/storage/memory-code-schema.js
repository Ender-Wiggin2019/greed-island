/* Version-frozen dictionary registries for GI2 subVersion = 2 Memory Codes.
 *
 * CRITICAL PROTOCOL RULE (Append-Only Immutability):
 *   NEVER reorder, rename, or remove any entry inside `CODEC_SCHEMA_V2`!
 *   Existing players hold memory codes whose bit indices point into these
 *   exact tables.
 *
 * How to evolve safely when adding future game features:
 *   1. Runtime safety: Any new `bookState` key, nested property, or enum ID
 *      not listed here is AUTOMATICALLY captured losslessly by the unified
 *      codec's residual patch (`overflowTail`) — players never lose data.
 *   2. CI gate (`src/storage/memory-code-gate.test.mjs`): Detects any new
 *      live domain ID or `bookState` key not covered natively here, so you
 *      know immediately when to add a new codec subVersion (`subVersion = 3`)
 *      with appended tables for maximum compactness while preserving v2 decode.
 */

import { sha256Hex } from "./crypto-seal.js";

function indexMap(list) {
  return new Map(list.map((id, i) => [id, i]));
}

const COLLECTIBLE_IDS = Object.freeze([
  "000", "001", "002", "003", "004", "005", "006", "007", "008", "009",
  "010", "011", "012", "013", "014", "015", "016", "017", "018", "019",
  "020", "021", "022", "023", "024", "025", "026", "027", "028", "029",
  "030", "031", "032", "033", "034", "035", "036", "037", "038", "039",
  "040", "041", "042", "043", "044", "045", "046", "047", "048", "049",
  "050", "051", "052", "053", "054", "055", "056", "057", "058", "059",
  "060", "061", "062", "063", "064", "065", "066", "067", "068", "069",
  "070", "071", "072", "073", "074", "075", "076", "077", "078", "079",
  "080", "081", "082", "083", "084", "085", "086", "087", "088", "089",
  "090", "091", "092", "093", "094", "095", "096", "097", "098", "099",
  "1001", "1002", "1003", "1004", "1005", "1006", "1007", "1008", "1009", "1010",
  "1011", "1012", "1013", "1014", "1015", "1016", "1017", "1018", "1019", "1020",
  "1021", "1022", "1023", "1024", "1025", "1026", "1027", "1028", "1029", "1030",
  "1031", "1032", "1033", "1034", "1035", "1036", "1037", "1038", "1039", "1040",
  "100", "101", "102", "110", "163", "263", "266", "572", "585", "598",
  "607", "673", "697", "711", "1217", "7018", "14170", "21449", "25008",
  "unnumbered-antique-clock",
  "unnumbered-cursed-statue-of-lady-luck",
  "unnumbered-gold-dust-girl-guard",
  "unnumbered-holy-golden-flag",
  "unnumbered-non-beckoning-cat",
  "unnumbered-someones-colored-paper",
  "unnumbered-white-spear-of-glory",
]);

const GROWABLE_SPECS = Object.freeze([
  ["000", 18], ["001", 18], ["002", 18], ["003", 18], ["004", 18],
  ["005", 4],  ["006", 18], ["008", 18], ["009", 18], ["010", 18],
  ["011", 18], ["012", 4],  ["013", 18], ["014", 18], ["016", 18],
  ["018", 18], ["019", 18], ["020", 18], ["021", 18], ["022", 18],
  ["023", 18], ["024", 18], ["025", 18], ["026", 18], ["027", 18],
  ["028", 18], ["029", 18], ["030", 18], ["031", 18], ["032", 4],
  ["033", 4],  ["034", 18], ["035", 4],  ["036", 18], ["037", 12],
  ["038", 12], ["039", 12], ["040", 12], ["041", 12], ["042", 12],
  ["043", 12], ["044", 12], ["045", 12], ["046", 18], ["047", 18],
  ["048", 18], ["049", 18], ["050", 18], ["051", 18], ["052", 18],
  ["053", 18], ["054", 18], ["055", 4],  ["056", 18], ["057", 18],
  ["058", 18], ["059", 18], ["060", 4],  ["061", 4],  ["062", 18],
  ["063", 4],  ["064", 4],  ["065", 4],  ["066", 4],  ["067", 4],
  ["068", 4],  ["069", 18], ["070", 4],  ["071", 4],  ["072", 4],
  ["073", 18], ["074", 18], ["075", 18], ["076", 18], ["077", 18],
  ["078", 18], ["079", 18], ["080", 18], ["081", 18], ["082", 18],
  ["083", 18], ["084", 18], ["085", 18], ["086", 4],  ["087", 18],
  ["088", 18], ["089", 18], ["090", 18], ["091", 4],  ["092", 4],
  ["093", 18], ["094", 18], ["095", 18], ["096", 18], ["097", 18],
  ["098", 18], ["099", 4],  ["101", 18], ["110", 18], ["263", 18],
  ["266", 18], ["585", 4],  ["598", 18], ["673", 18], ["7018", 18],
  ["unnumbered-antique-clock", 18],
  ["unnumbered-cursed-statue-of-lady-luck", 18],
  ["unnumbered-holy-golden-flag", 18],
  ["unnumbered-non-beckoning-cat", 18],
  ["unnumbered-white-spear-of-glory", 18],
].map(([id, maxExp]) => Object.freeze({ id, maxExp })));

const STEREO_IDS = Object.freeze([
  "017", "081", "051", "080", "012", "000", "001", "002", "005", "007",
  "008", "009", "015", "016", "031", "033", "035", "036", "065", "077",
  "085", "087", "092", "094", "098", "099", "1007", "1010", "1011", "1014",
  "1018", "1021", "1035", "1036", "102", "110", "083", "003", "004", "006",
  "010", "011", "013", "014", "018", "019", "020", "021", "022", "023",
  "024", "025", "026", "027", "028", "029", "030", "032", "034", "037",
  "038", "039", "040", "041", "042", "043", "044", "045", "046", "047",
  "048", "049", "050", "052", "053", "054", "055", "056", "057", "058",
  "059", "060", "061", "062", "063", "064", "066", "067", "068", "069",
  "070", "071", "072", "073", "074", "075", "076", "078", "079", "082",
  "084", "086", "088", "089", "090", "091", "093", "095", "096", "097",
]);

const SPELL_IDS = Object.freeze([
  "1001", "1002", "1003", "1004", "1005", "1006", "1007", "1008", "1009", "1010",
  "1011", "1012", "1013", "1014", "1015", "1016", "1017", "1018", "1019", "1020",
  "1021", "1022", "1023", "1024", "1025", "1026", "1027", "1028", "1029", "1030",
  "1031", "1032", "1033", "1034", "1035", "1036", "1037", "1038", "1039", "1040",
]);

const WIDGET_IDS = Object.freeze([
  "102", "585", "037", "038", "039", "040", "041", "042", "043", "044",
  "045", "007", "005", "012", "017", "029", "031", "036", "051", "035",
  "054", "096", "098", "099", "003", "004", "013", "014", "015", "020",
  "023", "025", "027", "055", "059", "060", "061", "063", "072", "091",
  "097", "022", "046", "006", "008", "009", "056", "069", "076", "078",
  "089", "093", "032", "033", "064", "065", "066", "067", "068", "070",
  "071", "086", "092",
]);

const CONSUMABLE_SPECS = Object.freeze([
  ["032", 5],  ["033", 10], ["064", 5], ["065", 3], ["066", 1],
  ["067", 5],  ["068", 5],  ["070", 5], ["071", 1], ["086", 10],
  ["092", 10],
].map(([id, baseMax]) => Object.freeze({ id, baseMax })));

const TRIAL_IDS = Object.freeze([
  "trial_046_gold_dust",
  "trial_053_white_beetle",
  "trial_054_phoenix_moth",
  "trial_079_rainbow_diamond",
  "trial_008_wondrous_pond",
  "trial_035_chameleon_cat",
  "trial_099_maid_panda",
  "trial_031_postcard_dead",
  "trial_005_spirit_cave",
  "trial_077_beauty_emerald",
  "trial_092_shadow_ticket",
  "trial_015_fickle_genie",
]);

const STORY_IDS = Object.freeze([
  "story_02_wilds_forest",
  "story_03_spell_shop",
  "story_04_dorias_dice",
  "story_05_binder_page_4",
  "story_antokiba_rps",
  "story_06_specified_vault",
  "story_07_rare_auction",
  "story_09_specified_trio",
  "story_10_full_art_sanctuary",
  "story_soufrabi_dodgeball",
  "story_limeiro_quiz",
]);

const SITE_IDS = Object.freeze([
  "antokiba_rps",
  "soufrabi_dodgeball",
  "dorias_casino",
  "limeiro_quiz",
  "masadora_shop",
  "antokiba_trade",
]);

const GENERIC_MINIGAME_SITE_IDS = Object.freeze([
  "soufrabi_dodgeball",
  "dorias_casino",
  "limeiro_quiz",
]);

const ACHIEVEMENT_IDS = Object.freeze([
  "antokiba_rps_champion",
  "soufrabi_dodgeball_king",
  "dorias_lucky_roller",
  "limeiro_quiz_scholar",
]);

const PACK_IDS = Object.freeze([
  "relic",
  "spell",
  "dorias",
  "pure_slot",
  "rare",
  "slot_trio",
  "full_art",
  "stereo_art",
]);

const SUB_AFFIX_IDS = Object.freeze([
  "expand",
  "amplify",
  "haste",
  "capacity",
  "insight",
  "wander",
  "fortune",
]);

const SUB_AFFIX_RANKS = Object.freeze(["A", "S", "SS"]);

const GM_IDS = Object.freeze(["-003", "-002", "-001", "-000"]);

const SERIES_IDS = Object.freeze([
  "protagonist-mainline",
  "finale-cards",
  "biscuit-wish",
  "killua-final-plan",
  "killua-casino",
  "anime-named-moments",
  "dream-eggs",
  "palm-companions",
  "fateful-jewels",
  "island-services",
  "medicine-families",
  "adventurer-offense",
  "adventurer-protection",
  "fantastical-pantry",
  "pocket-traveler",
  "tomorrows-kit",
  "heart-collector",
  "curious-housemates",
  "forest-field-notes",
  "keep-this-moment",
  "pocket-odd-stones",
  "healing-corner",
]);

const MILESTONE_IDS = Object.freeze([
  "milestone-passbook",
  "milestone-dice",
]);

const NPC_IDS = Object.freeze([
  "pickpocket",
  "rookie",
  "forger",
  "bounty_hunter",
  "bara",
  "sub",
  "gang_boss",
  "tsezguerra",
  "genthru",
  "arrogant_riverbank_collector",
  "wandering_hunter",
]);

const EGG_IDS = Object.freeze([
  "037", "038", "039", "040", "041", "042", "043", "044", "045", "007",
]);

const PORTRAIT_IDS = Object.freeze([
  "gon", "killua", "bisky", "kurapika", "leorio", "chrollo", "hisoka",
]);

const GUIDE_STEP_IDS = Object.freeze(["starter", "equip", "open", "affix"]);

const TUTORIAL_STEPS = Object.freeze(["open", "place", "harvest", "done"]);

const TRADE_ITEM_IDS = Object.freeze(["S01", "S02"]);

const PRESET_IDS = Object.freeze(["preset_1", "preset_2", "preset_3"]);

const DEFAULT_PRESET_NAMES = Object.freeze({
  preset_1: "配置 1",
  preset_2: "配置 2",
  preset_3: "配置 3",
});

const OWNER_RELEASES = Object.freeze([
  ["2026-12-14-card-263", ["263"]],
  ["2026-12-14-card-076", ["076"]],
  ["2026-12-14-card-066", ["066"]],
  ["2026-12-14-card-074", ["074"]],
  ["2026-12-14-card-077", ["077"]],
  ["2026-12-14-card-056", ["056"]],
  ["2026-12-14-card-081", ["081"]],
  ["2026-12-14-card-008", ["008"]],
  ["2026-12-14-card-052", ["052"]],
  ["2026-12-14-card-053", ["053"]],
  ["2026-12-14-card-078", ["078"]],
  ["2026-12-14-card-089", ["089"]],
  ["2026-12-14-card-093", ["093"]],
].map(([id, cardIds]) => Object.freeze({ id, cardIds: Object.freeze(cardIds) })));

const STAT_KEYS = Object.freeze([
  "harvests",
  "harvestCoinsTotal",
  "bestHarvest",
  "lastHarvest",
  "widgetActions",
  "widgetCoinsTotal",
  "packCoinsSpent",
  "packSpend",
  "battlesWon",
  "eventsDone",
  "spellsCast",
  "newCards",
  "lastBigCoinGain",
  "opponentsBanished",
  "cardReforges",
]);

const OVERLAY_KINDS = Object.freeze([
  "spring_alt_burst",
  "cookie_max_affix",
  "slim_zero_page",
  "tall_plus_level",
  "vigor_double_trigger",
  "muscle_duel_boost",
  "pheromone_extra_draw",
  "love_potion_wishlist",
  "gasoline_speed",
  "language_school_timer",
  "slimming",
]);

const OVERLAY_ACCENTS = Object.freeze([
  "sun", "sea", "leaf", "coral", "violet", "sky", "pink",
]);

const WIDGET_CUSTOM_KEYS = Object.freeze([
  "pausedElapsedMs",
  "isPaused",
  "grudge",
  "arriveAt",
  "repairUntil",
  "repairTargetId",
  "reservedCardId",
  "pendingReturn",
  "roamCoins",
  "hairStacks",
  "broken",
  "lastEventSlotIdx",
]);

const VAULT_IDS = Object.freeze(["022", "046", "008", "006", "009", "098", "089"]);

/**
 * Exhaustive list of `bookState` keys natively understood by subVersion = 2.
 * Used by the CI gate to catch newly added `bookState` properties!
 */
const BOOK_STATE_NATIVE_KEYS = Object.freeze([
  "bookVersion",
  "rulesVersion",
  "schemaVersion",
  "growthVersion",
  "rev",
  "economy",
  "islandPass",
  "activePresetId",
  "duelPresetId",
  "presets",
  "deck",
  "deckSwitchCooldownUntil",
  "cardExp",
  "v5Affixes",
  "widgets",
  "consumables",
  "activeOverlays",
  "activeTempBuffs",
  "eventGauge",
  "firstSpellPackOpened",
  "firstSpellDuelCompleted",
  "unlockedPacks",
  "freePacks",
  "pendingUnlocks",
  "severed",
  "spellsUsed",
  "wishesUsed",
  "catalogUnlocked",
  "catalogAltUnlocked",
  "catalogStereoUnlocked",
  "seriesRewardsClaimed",
  "cushionTargetId",
  "altMeter",
  "sleepClock",
  "pendingEventPreview",
  "storyPackCounter",
  "blankMapProgress",
  "blankMapCompleted",
  "villagerHealed",
  "discoveredEggs",
  "knownOpponents",
  "gmUnlocked",
  "gmExcludedIds",
  "tradeShop",
  "islandMap",
  "designatedTrials",
  "stats",
  "tutorial",
  "guideClaimedSteps",
  "cardAdjustmentNotices",
  // Legacy v4 compatibility fields (encoded only when non-default -> 0 bytes in v6!)
  "growth",
  "affixStacks",
  "vaults",
  "diceStreak",
  "settledPacks",
  "lastPack",
  "effects",
  "adventure",
  "shatteredLog",
  "counters",
  "roam",
]);

/** Keys intentionally NOT persisted in memory codes (matching v1 contract). */
const BOOK_STATE_IGNORED_KEYS = Object.freeze([
  "cardAffixes",
  "betaMigration",
]);

export const CODEC_SCHEMA_V2 = Object.freeze({
  subVersion: 2,
  COLLECTIBLE_IDS,
  COLLECTIBLE_INDEX: indexMap(COLLECTIBLE_IDS),
  GROWABLE_SPECS,
  GROWABLE_BY_ID: new Map(GROWABLE_SPECS.map((g, i) => [g.id, Object.freeze({ ...g, index: i })])),
  STEREO_IDS,
  STEREO_INDEX: indexMap(STEREO_IDS),
  SPELL_IDS,
  SPELL_INDEX: indexMap(SPELL_IDS),
  WIDGET_IDS,
  WIDGET_INDEX: indexMap(WIDGET_IDS),
  CONSUMABLE_SPECS,
  CONSUMABLE_IDS: Object.freeze(CONSUMABLE_SPECS.map((c) => c.id)),
  CONSUMABLE_INDEX: indexMap(CONSUMABLE_SPECS.map((c) => c.id)),
  TRIAL_IDS,
  TRIAL_INDEX: indexMap(TRIAL_IDS),
  STORY_IDS,
  STORY_INDEX: indexMap(STORY_IDS),
  SITE_IDS,
  SITE_INDEX: indexMap(SITE_IDS),
  GENERIC_MINIGAME_SITE_IDS,
  ACHIEVEMENT_IDS,
  ACHIEVEMENT_INDEX: indexMap(ACHIEVEMENT_IDS),
  PACK_IDS,
  PACK_INDEX: indexMap(PACK_IDS),
  SUB_AFFIX_IDS,
  SUB_AFFIX_INDEX: indexMap(SUB_AFFIX_IDS),
  SUB_AFFIX_RANKS,
  SUB_AFFIX_RANK_INDEX: indexMap(SUB_AFFIX_RANKS),
  GM_IDS,
  GM_INDEX: indexMap(GM_IDS),
  SERIES_IDS,
  SERIES_INDEX: indexMap(SERIES_IDS),
  MILESTONE_IDS,
  MILESTONE_INDEX: indexMap(MILESTONE_IDS),
  NPC_IDS,
  NPC_INDEX: indexMap(NPC_IDS),
  EGG_IDS,
  EGG_INDEX: indexMap(EGG_IDS),
  PORTRAIT_IDS,
  PORTRAIT_INDEX: indexMap(PORTRAIT_IDS),
  GUIDE_STEP_IDS,
  GUIDE_STEP_INDEX: indexMap(GUIDE_STEP_IDS),
  TUTORIAL_STEPS,
  TUTORIAL_STEP_INDEX: indexMap(TUTORIAL_STEPS),
  TRADE_ITEM_IDS,
  TRADE_ITEM_INDEX: indexMap(TRADE_ITEM_IDS),
  PRESET_IDS,
  PRESET_INDEX: indexMap(PRESET_IDS),
  DEFAULT_PRESET_NAMES,
  OWNER_RELEASES,
  OWNER_RELEASE_INDEX: indexMap(OWNER_RELEASES.map((r) => r.id)),
  STAT_KEYS,
  STAT_INDEX: indexMap(STAT_KEYS),
  OVERLAY_KINDS,
  OVERLAY_KIND_INDEX: indexMap(OVERLAY_KINDS),
  OVERLAY_ACCENTS,
  OVERLAY_ACCENT_INDEX: indexMap(OVERLAY_ACCENTS),
  WIDGET_CUSTOM_KEYS,
  WIDGET_CUSTOM_INDEX: indexMap(WIDGET_CUSTOM_KEYS),
  VAULT_IDS,
  VAULT_INDEX: indexMap(VAULT_IDS),
  BOOK_STATE_NATIVE_KEYS,
  BOOK_STATE_IGNORED_KEYS,
});

/**
 * Computes a deterministic SHA-256 fingerprint of every frozen dictionary table
 * in a codec schema. Any accidental reordering, deletion, or edit changes this hash.
 */
export function computeSchemaFingerprint(schema = CODEC_SCHEMA_V2) {
  const canonical = {
    subVersion: schema.subVersion,
    COLLECTIBLE_IDS: schema.COLLECTIBLE_IDS,
    GROWABLE_SPECS: schema.GROWABLE_SPECS,
    STEREO_IDS: schema.STEREO_IDS,
    SPELL_IDS: schema.SPELL_IDS,
    WIDGET_IDS: schema.WIDGET_IDS,
    CONSUMABLE_SPECS: schema.CONSUMABLE_SPECS,
    TRIAL_IDS: schema.TRIAL_IDS,
    STORY_IDS: schema.STORY_IDS,
    SITE_IDS: schema.SITE_IDS,
    GENERIC_MINIGAME_SITE_IDS: schema.GENERIC_MINIGAME_SITE_IDS,
    ACHIEVEMENT_IDS: schema.ACHIEVEMENT_IDS,
    PACK_IDS: schema.PACK_IDS,
    SUB_AFFIX_IDS: schema.SUB_AFFIX_IDS,
    SUB_AFFIX_RANKS: schema.SUB_AFFIX_RANKS,
    GM_IDS: schema.GM_IDS,
    SERIES_IDS: schema.SERIES_IDS,
    MILESTONE_IDS: schema.MILESTONE_IDS,
    NPC_IDS: schema.NPC_IDS,
    EGG_IDS: schema.EGG_IDS,
    PORTRAIT_IDS: schema.PORTRAIT_IDS,
    GUIDE_STEP_IDS: schema.GUIDE_STEP_IDS,
    TUTORIAL_STEPS: schema.TUTORIAL_STEPS,
    TRADE_ITEM_IDS: schema.TRADE_ITEM_IDS,
    PRESET_IDS: schema.PRESET_IDS,
    OWNER_RELEASES: schema.OWNER_RELEASES,
    STAT_KEYS: schema.STAT_KEYS,
    OVERLAY_KINDS: schema.OVERLAY_KINDS,
    OVERLAY_ACCENTS: schema.OVERLAY_ACCENTS,
    WIDGET_CUSTOM_KEYS: schema.WIDGET_CUSTOM_KEYS,
    VAULT_IDS: schema.VAULT_IDS,
    ...(schema.subVersion >= 3
      ? {
          NEN_GUIDE_IDS: schema.NEN_GUIDE_IDS,
          NEN_DONE_IDS: schema.NEN_DONE_IDS,
          NEN_RIVAL_IDS: schema.NEN_RIVAL_IDS,
          NEN_GEAR_IDS: schema.NEN_GEAR_IDS,
          NEN_RECORD_IDS: schema.NEN_RECORD_IDS,
          NEN_MEDAL_IDS: schema.NEN_MEDAL_IDS,
        }
      : {}),
  };
  return sha256Hex(JSON.stringify(canonical));
}

// Literal frozen immutability seal for CODEC_SCHEMA_V2.
// NEVER change this hash to silence a test failure — existing players hold
// subVersion=2 memory codes indexed by these exact tables! To add native
// binary support for new IDs/fields, introduce CODEC_SCHEMA_V3 (subVersion=3)
// appending new entries while keeping CODEC_SCHEMA_V2 untouched.
export const FROZEN_SCHEMA_V2_SHA256 =
  "8a256f82ea5fc4a618ea8e10b8195749645987860eccd5e7576a261e0bf19f8d";
export const CODEC_SCHEMA_V2_FINGERPRINT = computeSchemaFingerprint(CODEC_SCHEMA_V2);

/* ---------- CODEC_SCHEMA_V3 (subVersion = 3: appends Nen Arena / Rhythm Duel) ---------- */

const STORY_IDS_V3 = Object.freeze([...STORY_IDS, "story_bisky_trial"]);
const SITE_IDS_V3 = Object.freeze([...SITE_IDS, "nen_arena"]);
const NPC_IDS_V3 = Object.freeze([...NPC_IDS, "bisky", "hisoka"]);
const BOOK_STATE_NATIVE_KEYS_V3 = Object.freeze([...BOOK_STATE_NATIVE_KEYS, "nenArena"]);

const NEN_GUIDE_IDS = Object.freeze(["basics", "sight", "range", "arena"]);
const NEN_DONE_IDS = Object.freeze(["basics", "sight", "range", "arena", "razor"]);
const NEN_RIVAL_IDS = Object.freeze([
  "rookie",
  "pickpocket",
  "collector",
  "forger",
  "wanderer",
  "bounty",
  "bara",
  "sub",
  "boss",
  "tsezguerra",
  "hisoka",
  "genthru",
  "chrollo",
]);
const NEN_GEAR_IDS = Object.freeze(["084", "095", "085", "090", "086", "094", "087", "083", "088", "082"]);
const NEN_RECORD_IDS = Object.freeze([...NEN_GUIDE_IDS, ...NEN_RIVAL_IDS, "razor"]);
const NEN_MEDAL_IDS = Object.freeze(["hisoka", "chrollo", "genthru"]);

export const CODEC_SCHEMA_V3 = Object.freeze({
  ...CODEC_SCHEMA_V2,
  subVersion: 3,
  STORY_IDS: STORY_IDS_V3,
  STORY_INDEX: indexMap(STORY_IDS_V3),
  SITE_IDS: SITE_IDS_V3,
  SITE_INDEX: indexMap(SITE_IDS_V3),
  NPC_IDS: NPC_IDS_V3,
  NPC_INDEX: indexMap(NPC_IDS_V3),
  BOOK_STATE_NATIVE_KEYS: BOOK_STATE_NATIVE_KEYS_V3,
  NEN_GUIDE_IDS,
  NEN_GUIDE_INDEX: indexMap(NEN_GUIDE_IDS),
  NEN_DONE_IDS,
  NEN_DONE_INDEX: indexMap(NEN_DONE_IDS),
  NEN_RIVAL_IDS,
  NEN_RIVAL_INDEX: indexMap(NEN_RIVAL_IDS),
  NEN_GEAR_IDS,
  NEN_GEAR_INDEX: indexMap(NEN_GEAR_IDS),
  NEN_RECORD_IDS,
  NEN_RECORD_INDEX: indexMap(NEN_RECORD_IDS),
  NEN_MEDAL_IDS,
  NEN_MEDAL_INDEX: indexMap(NEN_MEDAL_IDS),
});

export const FROZEN_SCHEMA_V3_SHA256 =
  "a91be72527e2b86082a8768b7a141fcdd88243bb3ce3559a98ff624d8e366304";
export const CODEC_SCHEMA_V3_FINGERPRINT = computeSchemaFingerprint(CODEC_SCHEMA_V3);

/* ---------- CODEC_SCHEMA_V4 (subVersion = 4: appends S03 Dream Sparring Mirror) ---------- */

const TRADE_ITEM_IDS_V4 = Object.freeze([...TRADE_ITEM_IDS, "S03"]);

export const CODEC_SCHEMA_V4 = Object.freeze({
  ...CODEC_SCHEMA_V3,
  subVersion: 4,
  TRADE_ITEM_IDS: TRADE_ITEM_IDS_V4,
  TRADE_ITEM_INDEX: indexMap(TRADE_ITEM_IDS_V4),
});

export const FROZEN_SCHEMA_V4_SHA256 =
  "a5c4f570e939b198ff0de96a89d10d0dc9d0fce4ac4aad0d92f17734eff3860f";
export const CODEC_SCHEMA_V4_FINGERPRINT = computeSchemaFingerprint(CODEC_SCHEMA_V4);

/* ---------- CODEC_SCHEMA_V5 (subVersion = 5: appends 673 Hyper Puffball timed widget) ---------- */

const WIDGET_IDS_V5 = Object.freeze([...WIDGET_IDS, "673"]);

export const CODEC_SCHEMA_V5 = Object.freeze({
  ...CODEC_SCHEMA_V4,
  subVersion: 5,
  WIDGET_IDS: WIDGET_IDS_V5,
  WIDGET_INDEX: indexMap(WIDGET_IDS_V5),
});

export const FROZEN_SCHEMA_V5_SHA256 =
  "0c201955567dfb30913fe8979df682b31581e7729d9a50b30d39b9444a64afe9";
export const CODEC_SCHEMA_V5_FINGERPRINT = computeSchemaFingerprint(CODEC_SCHEMA_V5);

/* ---------- CODEC_SCHEMA_V6 (subVersion = 6: Phase B unified Lv.7/SS Lv.3 growth, 066 native expand, endgame 10-pulls) ---------- */

const PACK_IDS_V6 = Object.freeze([
  ...PACK_IDS,
  "rare_ten",
  "full_art_ten",
  "stereo_ten",
]);

const STAT_KEYS_V6 = Object.freeze([
  ...STAT_KEYS,
  "maxSingleHarvestCoins",
  "maxCardMultX100",
]);

const BOOK_STATE_NATIVE_KEYS_V6 = Object.freeze([
  ...BOOK_STATE_NATIVE_KEYS_V3,
  "slimmingAppliedIds",
]);

const V6_MAX_EXP_BY_ID = Object.freeze({
  // SS (7): Lv.1..Lv.3 -> 12
  "000": 12, "001": 12, "002": 12, "017": 12, "081": 12, "102": 12, "110": 12,
  // S regular (18): Lv.1..Lv.7 -> 32
  "005": 32, "007": 32, "008": 32, "009": 32, "012": 32, "015": 32,
  "016": 32, "031": 32, "035": 32, "036": 32, "051": 32, "077": 32,
  "080": 32, "085": 32, "087": 32, "094": 32, "098": 32, "099": 32,
  // S consumables (3): Lv.1..Lv.7 -> 31
  "033": 31, "065": 31, "092": 31,
  // A regular (36): Lv.1..Lv.7 -> 27
  "003": 27, "004": 27, "006": 27, "010": 27, "013": 27, "018": 27,
  "019": 27, "022": 27, "024": 27, "026": 27, "029": 27, "046": 27,
  "047": 27, "048": 27, "049": 27, "050": 27, "053": 27, "054": 27,
  "055": 27, "057": 27, "058": 27, "059": 27, "061": 27, "072": 27,
  "073": 27, "074": 27, "075": 27, "079": 27, "082": 27, "088": 27,
  "089": 27, "090": 27, "091": 27, "095": 27, "096": 27, "097": 27,
  // Master eggs (9): hatch 12 + awake Lv.1..Lv.7 (27) -> 39
  "037": 39, "038": 39, "039": 39, "040": 39, "041": 39,
  "042": 39, "043": 39, "044": 39, "045": 39,
  // B/C/D regular (33) & B/A consumables (8): Lv.1..Lv.7 -> 24
  "011": 24, "014": 24, "020": 24, "021": 24, "023": 24, "025": 24,
  "027": 24, "028": 24, "030": 24, "032": 24, "034": 24, "052": 24,
  "056": 24, "060": 24, "062": 24, "063": 24, "064": 24, "066": 24,
  "067": 24, "068": 24, "069": 24, "070": 24, "071": 24, "076": 24,
  "078": 24, "083": 24, "084": 24, "086": 24, "093": 24, "101": 24,
  "263": 24, "266": 24, "585": 24, "598": 24, "673": 24, "7018": 24,
  "unnumbered-antique-clock": 24,
  "unnumbered-cursed-statue-of-lady-luck": 24,
  "unnumbered-holy-golden-flag": 24,
  "unnumbered-non-beckoning-cat": 24,
  "unnumbered-white-spear-of-glory": 24,
});

const GROWABLE_SPECS_V6 = Object.freeze([
  ...GROWABLE_SPECS.map((g) => Object.freeze({ id: g.id, maxExp: V6_MAX_EXP_BY_ID[g.id] ?? g.maxExp })),
  Object.freeze({ id: "007", maxExp: 32 }),
  Object.freeze({ id: "015", maxExp: 32 }),
  Object.freeze({ id: "017", maxExp: 12 }),
  Object.freeze({ id: "102", maxExp: 12 }),
]);

export const CODEC_SCHEMA_V6 = Object.freeze({
  ...CODEC_SCHEMA_V5,
  subVersion: 6,
  maxCoins: 1_000_000_000,
  PACK_IDS: PACK_IDS_V6,
  PACK_INDEX: indexMap(PACK_IDS_V6),
  STAT_KEYS: STAT_KEYS_V6,
  STAT_INDEX: indexMap(STAT_KEYS_V6),
  BOOK_STATE_NATIVE_KEYS: BOOK_STATE_NATIVE_KEYS_V6,
  GROWABLE_SPECS: GROWABLE_SPECS_V6,
  GROWABLE_BY_ID: new Map(GROWABLE_SPECS_V6.map((g, i) => [g.id, Object.freeze({ ...g, index: i })])),
});

/* ---------- CODEC_SCHEMA_V7 (subVersion = 7: v4 experience units + 017 ladder) ---------- */

// Keep V6 byte-compatible for old GI2 archives. V7 appends a new schema
// version and changes only the persisted experience ceilings: every v3 meter
// doubles, while 017 expands from its preserved old Lv.3 point (24) to 88.
const V7_MAX_EXP_BY_ID = Object.freeze(Object.fromEntries(
  Object.entries(V6_MAX_EXP_BY_ID).map(([id, maxExp]) => [id, id === "017" ? 88 : maxExp * 2]),
));
const GROWABLE_SPECS_V7 = Object.freeze(
  GROWABLE_SPECS_V6.map((g) => Object.freeze({ id: g.id, maxExp: V7_MAX_EXP_BY_ID[g.id] ?? g.maxExp * 2 })),
);

export const CODEC_SCHEMA_V7 = Object.freeze({
  ...CODEC_SCHEMA_V6,
  subVersion: 7,
  GROWABLE_SPECS: GROWABLE_SPECS_V7,
  GROWABLE_BY_ID: new Map(GROWABLE_SPECS_V7.map((g, i) => [g.id, Object.freeze({ ...g, index: i })])),
});

export const LATEST_CODEC_SCHEMA = CODEC_SCHEMA_V7;
export const CODEC_SCHEMA_V6_FINGERPRINT = computeSchemaFingerprint(CODEC_SCHEMA_V6);
export const CODEC_SCHEMA_V7_FINGERPRINT = computeSchemaFingerprint(CODEC_SCHEMA_V7);

/**
 * Audits live game domain registries and runtime `bookState` keys against the
 * frozen codec schema. Returns `{ ok, missing, extra }` for CI gating.
 */
export function auditDomainSchemaCoverage(live, schema = LATEST_CODEC_SCHEMA) {
  const issues = [];
  const checkSet = (label, liveIds, schemaIds) => {
    const schemaSet = new Set(schemaIds);
    const missing = [...new Set(liveIds.map(String))].filter((id) => !schemaSet.has(id));
    if (missing.length > 0) {
      issues.push({ registry: label, missing });
    }
  };

  if (live.collectibleIds) checkSet("COLLECTIBLE_IDS", live.collectibleIds, schema.COLLECTIBLE_IDS);
  if (live.growableIds) checkSet("GROWABLE_SPECS", live.growableIds, schema.GROWABLE_SPECS.map((g) => g.id));
  if (live.stereoIds) checkSet("STEREO_IDS", live.stereoIds, schema.STEREO_IDS);
  if (live.spellIds) checkSet("SPELL_IDS", live.spellIds, schema.SPELL_IDS);
  if (live.widgetIds) checkSet("WIDGET_IDS", live.widgetIds, schema.WIDGET_IDS);
  if (live.consumableIds) checkSet("CONSUMABLE_IDS", live.consumableIds, schema.CONSUMABLE_IDS);
  if (live.trialIds) checkSet("TRIAL_IDS", live.trialIds, schema.TRIAL_IDS);
  if (live.storyIds) checkSet("STORY_IDS", live.storyIds, schema.STORY_IDS);
  if (live.siteIds) checkSet("SITE_IDS", live.siteIds, schema.SITE_IDS);
  if (live.achievementIds) checkSet("ACHIEVEMENT_IDS", live.achievementIds, schema.ACHIEVEMENT_IDS);
  if (live.packIds) checkSet("PACK_IDS", live.packIds, schema.PACK_IDS);
  if (live.subAffixIds) checkSet("SUB_AFFIX_IDS", live.subAffixIds, schema.SUB_AFFIX_IDS);
  if (live.subAffixRanks) checkSet("SUB_AFFIX_RANKS", live.subAffixRanks, schema.SUB_AFFIX_RANKS);
  if (live.gmIds) checkSet("GM_IDS", live.gmIds, schema.GM_IDS);
  if (live.seriesIds) checkSet("SERIES_IDS", live.seriesIds, schema.SERIES_IDS);
  if (live.milestoneIds) checkSet("MILESTONE_IDS", live.milestoneIds, schema.MILESTONE_IDS);
  if (live.npcIds) checkSet("NPC_IDS", live.npcIds, schema.NPC_IDS);
  if (live.eggIds) checkSet("EGG_IDS", live.eggIds, schema.EGG_IDS);
  if (live.portraitIds) checkSet("PORTRAIT_IDS", live.portraitIds, schema.PORTRAIT_IDS);
  if (live.guideStepIds) checkSet("GUIDE_STEP_IDS", live.guideStepIds, schema.GUIDE_STEP_IDS);
  if (live.tradeItemIds) checkSet("TRADE_ITEM_IDS", live.tradeItemIds, schema.TRADE_ITEM_IDS);
  if (live.ownerReleaseIds) checkSet("OWNER_RELEASES", live.ownerReleaseIds, schema.OWNER_RELEASES.map((r) => r.id));
  if (live.bookStateKeys) {
    checkSet("BOOK_STATE_KEYS", live.bookStateKeys, [
      ...schema.BOOK_STATE_NATIVE_KEYS,
      ...schema.BOOK_STATE_IGNORED_KEYS,
    ]);
  }
  if (live.growableMaxExp) {
    const diffs = [];
    for (const [id, liveMax] of Object.entries(live.growableMaxExp)) {
      const spec = schema.GROWABLE_BY_ID.get(id);
      if (spec && spec.maxExp !== liveMax) {
        diffs.push(`${id}: schema=${spec.maxExp} live=${liveMax}`);
      }
    }
    if (diffs.length > 0) issues.push({ registry: "GROWABLE_MAX_EXP", missing: diffs });
  }
  return { ok: issues.length === 0, issues };
}
