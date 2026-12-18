/* ============================================================================
 * GREED ISLAND v2 — First Spell Pack Scripted Loop & Two-Tier 0-Spell Hard Gate
 * (Master Construction Plan §五.3)
 *
 * Guarantees:
 *  1. First Spell Pack (`!firstSpellPackOpened`):
 *       Always draws 1015 念视 + 1021 强夺 + 1003 防壁.
 *       Receiving it immediately fills EventProgressBar to 100% with spotlight.
 *  2. First Tutorial Duel (《河滩上的傲慢集卡客》):
 *       Opponent deterministically holds 1 unowned A-rank creature partner card,
 *       so 念视 -> 强夺 steals a brand-new A-rank partner straight into Book!.
 *  3. Two-Tier 0-Spell Hard Gate:
 *       Tier 1: Before firstSpellPackOpened, random encounter pool 100% blocks duels.
 *       Tier 2: When battleSpellCount === 0, pure battle ambushes convert into
 *               a spell-supply fortune encounter, and composite event duel buttons
 *               disable with "手头无可用对决咒语" while keeping safe branches open.
 * ============================================================================ */

import { DEFAULT_BATTLE_MODS, SPELLS, isBattleSpellDef } from "../spell-engine.js";
import { getCatalogCard } from "./cards-catalog.ts";
import { rollSubAffixV5 } from "./sub-affixes.ts";

export const FIRST_SPELL_PACK_COMBO: readonly string[] = Object.freeze([
  "1015", // 念视 (A) — see all pouch cards & enemy intent (click to zoom!)
  "1021", // 强夺 (S) — pierce wall & steal rarest card
  "1039", // 同行 (A) — guaranteed escape keeping all loot + advance journey!
]);

/** Candidate A-rank creature partner cards placed in the tutorial opponent's pouch */
export const TUTORIAL_DUEL_PARTNER_POOL: readonly string[] = Object.freeze([
  "049", // 掌上人鱼 (A)
  "050", // 掌上恐龙 (A)
  "051", // 掌上飞龙 (A)
  "096", // 千里眼之蛇 (A)
  "098", // 银犬 (A)
  "046", // 金粉少女 (A)
]);

const BATTLE_SPELL_IDS: ReadonlySet<string> = new Set(
  Object.values(SPELLS)
    .filter((s) => isBattleSpellDef(s))
    .map((s) => String(s.id)),
);

export const NO_BATTLE_SPELLS_REASON = "手头无可用对决咒语";

/** Counts remaining castable battle-phase spells from collection minus spellsUsed. */
export function countBattleSpells(
  collection: Record<string, number> | null | undefined,
  spellsUsed: Record<string, number> | null | undefined,
): number {
  if (!collection || typeof collection !== "object") return 0;
  const used = spellsUsed && typeof spellsUsed === "object" ? spellsUsed : {};
  let total = 0;
  for (const id of BATTLE_SPELL_IDS) {
    const copies =
      Math.max(0, Math.floor(Number(collection[`${id}|normal`]) || 0)) +
      Math.max(0, Math.floor(Number(collection[`${id}|alt`]) || 0));
    const spent = Math.max(0, Math.floor(Number(used[id]) || 0));
    total += Math.max(0, copies - spent);
  }
  return total;
}

export interface DuelGateCheck {
  allowed: boolean;
  tierBlocked: 0 | 1 | 2;
  battleSpellCount: number;
  reason: string | null;
}

/** Evaluates the two-tier 0-spell hard gate before allowing any duel entry. */
export function evaluateDuelGate(opts: {
  firstSpellPackOpened?: boolean;
  collection?: Record<string, number> | null;
  spellsUsed?: Record<string, number> | null;
}): DuelGateCheck {
  const battleSpellCount = countBattleSpells(opts.collection, opts.spellsUsed);
  if (!opts.firstSpellPackOpened) {
    return {
      allowed: false,
      tierBlocked: 1,
      battleSpellCount,
      reason: "尚未开启首个咒语包",
    };
  }
  if (battleSpellCount <= 0) {
    return {
      allowed: false,
      tierBlocked: 2,
      battleSpellCount: 0,
      reason: NO_BATTLE_SPELLS_REASON,
    };
  }
  return {
    allowed: true,
    tierBlocked: 0,
    battleSpellCount,
    reason: null,
  };
}

/** Deterministic scripted draw for the player's very first Spell Pack opening. */
export function buildFirstSpellPackDraws(): Array<{ id: string; variant: "normal" }> {
  return FIRST_SPELL_PACK_COMBO.map((id) => ({ id, variant: "normal" }));
}

/** Picks the first unowned A-rank creature partner card for 《河滩上的傲慢集卡客》. */
export function pickTutorialDuelPrizeCard(ownedCardIds?: Set<string> | string[]): string {
  const owned = ownedCardIds instanceof Set ? ownedCardIds : new Set(ownedCardIds || []);
  for (const cid of TUTORIAL_DUEL_PARTNER_POOL) {
    if (!owned.has(cid)) return cid;
  }
  return TUTORIAL_DUEL_PARTNER_POOL[0];
}

/**
 * Builds the exact battle state object compatible with `spell-engine.js` & `<BattleStage />`
 * for the scripted first tutorial duel 《河滩上的傲慢集卡客》.
 */
export function createFirstSpellTutorialDuel(opts: {
  ownedCardIds?: Set<string> | string[];
  now?: number;
  random?: () => number;
}) {
  const now = Number.isFinite(Number(opts.now)) ? Number(opts.now) : Date.now();
  const random = typeof opts.random === "function" ? opts.random : Math.random;
  const prizeId = pickTutorialDuelPrizeCard(opts.ownedCardIds);
  const prizeCard = getCatalogCard(prizeId);
  const filler1 = getCatalogCard("163");
  const filler2 = getCatalogCard("263");
  const prizeAffix = rollSubAffixV5({ variant: "normal", guaranteed: true, random });
  const filler2Affix = rollSubAffixV5({ variant: "normal", guaranteed: true, random });

  return {
    id: `tutorial-duel-${now}`,
    tutorial: true,
    npcId: "arrogant_riverbank_collector",
    npcName: "河滩上的傲慢集卡客",
    npcTitle: "带着稀有奇兽卡炫耀的同行",
    mode: "clash",
    tier: 1,
    turn: 1,
    maxTurns: 5,
    startedAt: now,
    npc: {
      alert: 0,
      maxAlert: 3,
      pinned: 0,
      stunned: 0,
      wall: 0,
      charged: false,
      aimed: false,
    },
    pouch: {
      coins: 35,
      coinsRevealed: false,
      cards: [
        {
          id: prizeId,
          variant: "normal",
          rank: prizeCard?.gameRank || "A",
          type: prizeCard?.type || "slot",
          revealed: false,
          ...(prizeAffix ? { rolledAffixes: [prizeAffix] } : {}),
        },
        {
          id: "163",
          variant: "normal",
          rank: filler1?.gameRank || "F",
          type: filler1?.type || "item",
          revealed: false,
        },
        {
          id: "263",
          variant: "normal",
          rank: filler2?.gameRank || "C",
          type: filler2?.type || "item",
          revealed: false,
          ...(filler2Affix ? { rolledAffixes: [filler2Affix] } : {}),
        },
      ],
    },
    loot: { coins: 0, cards: [] as Array<{ id: string; variant: string; rank: string; type: string }> },
    player: {
      shields: 0,
      wall: 0,
      reflect: 0,
      holyWater: 0,
      veil: 0,
      fortress: false,
    },
    flags: {
      seeIntent: false,
      lockBest: false,
      probe: false,
      freeRolled: false,
      robImmuneUsed: false,
      revengeUsed: false,
      fleeFails: 0,
      castsThisTurn: 0,
      trackedIntentTurn: 0,
      stealthNextSteal: false,
      fakeArmorTriggered: false,
      fakeDecoyUsed: false,
      stoneDecoyUsed: false,
      muscleExtraStealUsed: false,
      firstStrikeSilentUsed: false,
    },
    walletLost: 0,
    tally: { steals: 0, blocks: 0, deflects: 0, robbed: 0 },
    mods: { ...DEFAULT_BATTLE_MODS },
    intent: { kind: "steal", charged: false },
    log: [
      {
        who: "npc",
        text: "河滩上的傲慢集卡客晃了晃卡册：「刚入手的 A 级奇兽伙伴，你连念视都没有吧？」",
      },
      {
        who: "sys",
        text: "提示：先打「念视」看穿并点开放大对手卡页，再用「强夺」偷走未收录奇兽，最后用「同行」带走战利品安全脱身！",
      },
    ],
  };
}

export interface EventChoiceView {
  id: string;
  label: string;
  sub?: string;
  disabled?: boolean;
  disabledReason?: string | null;
  startsBattle?: boolean;
  [key: string]: unknown;
}

/**
 * Sanitizes any event node's choices under the two-tier 0-spell hard gate:
 * - Disables any battle-initiating choice with "手头无可用对决咒语" when gate blocks duels.
 * - Guarantees at least 1 spell-free safe branch remains enabled!
 */
export function sanitizeEventChoicesForSpells<T extends EventChoiceView>(
  choices: T[],
  gate: DuelGateCheck,
): Array<T & EventChoiceView> {
  if (gate.allowed) return choices;
  const mapped = choices.map((ch) => {
    const isDuelChoice =
      Boolean(ch.startsBattle) ||
      /迎战|对决|亮牌|交锋|开战/.test(`${ch.label || ""} ${ch.sub || ""}`);
    if (!isDuelChoice) return ch;
    const reason = gate.reason || NO_BATTLE_SPELLS_REASON;
    return {
      ...ch,
      enabled: false,
      reason,
      disabled: true,
      disabledReason: reason,
    };
  });
  const hasEnabled = mapped.some((c) => !c.disabled && c.enabled !== false);
  if (!hasEnabled && mapped.length > 0) {
    mapped.push({
      id: "safe_bypass",
      label: "稳妥绕行",
      sub: "免咒语安全分支 · 稳妥撤离并略有所得",
      enabled: true,
      reason: null,
      disabled: false,
      disabledReason: null,
    } as unknown as T);
  }
  return mapped;
}
