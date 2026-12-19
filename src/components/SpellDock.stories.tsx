import React, { useEffect, useRef, useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import SpellDock from "./SpellDock";
import RhythmDuelStage from "./duel/RhythmDuelStage.jsx";
import { CARD_CATALOG_BY_ID } from "../domain/cards-catalog.ts";
import { arenaAction, arenaProfile, normalizeArenaState } from "../domain/nen-session.js";
import { SPELLS, buildTravelRoster, castSpell, spellInventory } from "../spell-engine.js";
import "../styles/tokens.css";
import "../styles/shell.css";
import "../styles/dialogs.css";
import "../styles/adventure.css";

interface TravelDemoProps {
  known: string[];
  metNpcs: string[];
  visited?: string[];
  clue?: string | null;
  arenaUnlocked?: boolean;
  autoOpenSpellId?: "1039" | "1005" | null;
}

function makeBookState({
  known,
  metNpcs,
  visited = [],
  clue = null,
  arenaUnlocked = true,
}: Omit<TravelDemoProps, "autoOpenSpellId">) {
  return {
    bookVersion: 2,
    rulesVersion: 4,
    deck: ["022", "046"],
    cardAffixes: {},
    spellsUsed: {},
    wishesUsed: 0,
    effects: {
      signpost: null,
      nextPack: { extraCards: 0, unownedBoost: false },
      clue,
    },
    islandMap: {
      unlocked: arenaUnlocked,
      gateVersion: 2,
      unlockedSites: arenaUnlocked ? ["nen_arena"] : [],
    },
    nenArena: {
      profile: {
        journey: true,
        done: ["basics", "sight", "range"],
        known: [...known],
        wins: [],
        seen: 0,
      },
      match: null,
      duels: [],
    },
    knownOpponents: [...metNpcs],
    adventure: {
      battle: null,
      event: null,
      relics: [],
      visited: [...visited],
      met: [...metNpcs],
      lastNpc: null,
      goldDust: 0,
    },
    stats: { harvests: 0, battlesWon: 0, eventsDone: 0, spellsCast: 0, newCards: 0 },
  };
}

function TravelRosterPlayground(props: TravelDemoProps) {
  const { known, metNpcs, visited = [], clue = null, arenaUnlocked = true, autoOpenSpellId = "1039" } = props;
  const hostRef = useRef<HTMLDivElement | null>(null);
  const bookRef = useRef<any>(null);
  const collectionRef = useRef<Record<string, number>>({
    "1039|normal": 5,
    "1005|normal": 4,
    "1008|normal": 2,
    "1006|normal": 2,
    "1014|normal": 2,
    "022|normal": 2,
    "046|normal": 1,
  });

  if (!bookRef.current) {
    bookRef.current = makeBookState({ known, metNpcs, visited, clue, arenaUnlocked });
  }

  const [rev, setRev] = useState(0);
  const [lastOutcome, setLastOutcome] = useState<string>("");
  const [arenaLaunch, setArenaLaunch] = useState<{ stageId: string; entry: string; key: number } | null>(null);

  const book = bookRef.current;
  const collection = collectionRef.current;
  const owned = new Set(Object.keys(collection).filter((k) => collection[k] > 0).map((k) => k.split("|")[0]));

  const spells = spellInventory(collection, book, CARD_CATALOG_BY_ID);
  const adventure = {
    spells,
    relics: [],
    genie: { wishes: 0 },
    battle: null,
    event: null,
    travelRoster: {
      1039: buildTravelRoster(book, "1039"),
      1005: buildTravelRoster(book, "1005"),
    },
  };

  useEffect(() => {
    if (!autoOpenSpellId || !hostRef.current) return;
    const def = SPELLS[autoOpenSpellId];
    const btn = hostRef.current.querySelector<HTMLButtonElement>(`button.sd-spell[aria-label^="${def?.name || ""}"]`);
    if (btn) btn.click();
  }, [autoOpenSpellId]);

  const handleCast = async (payload: { spellId: string; cardId?: string; travelTarget?: string }) => {
    const ctx = {
      random: () => 0.25,
      now: Date.now(),
      wallet: 500,
      collection,
      owned,
      catalogById: CARD_CATALOG_BY_ID,
      regularCards: [...CARD_CATALOG_BY_ID.values()].filter((c: any) => c.type === "slot" || c.type === "item"),
    };
    const res: any = castSpell(book, payload as any, ctx);
    for (const delta of res.collection || []) {
      const key = `${delta.cardId}|${delta.variant}`;
      collection[key] = Math.max(0, (collection[key] || 0) + delta.delta);
    }
    // Clear active trip right away in this preview so you can keep clicking destinations freely.
    const startedBattle = res.battle;
    const startedEvent = res.event;
    book.adventure.battle = null;
    book.adventure.event = null;
    setRev((n) => n + 1);

    if (res.arena?.stageId) {
      setLastOutcome(`已触发念力对决：${res.arena.stageId}（${res.text}）`);
      setArenaLaunch({ stageId: res.arena.stageId, entry: res.arena.entry || "brief", key: Date.now() });
    } else if (startedBattle) {
      setLastOutcome(`已飞往猎人开战：${startedBattle.name || startedBattle.npcId}（${res.text}）`);
    } else if (startedEvent) {
      setLastOutcome(`已触发岛上奇遇：${startedEvent.title}（${res.text}）`);
    } else {
      setLastOutcome(res.text || "咒语施放完成");
    }

    return {
      cast: {
        spellId: payload.spellId,
        text: res.text,
        battle: startedBattle || null,
        event: startedEvent || null,
        arena: res.arena || null,
      },
    };
  };

  const resetDemo = () => {
    bookRef.current = makeBookState({ known, metNpcs, visited, clue, arenaUnlocked });
    collectionRef.current = {
      "1039|normal": 5,
      "1005|normal": 4,
      "1008|normal": 2,
      "1006|normal": 2,
      "1014|normal": 2,
      "022|normal": 2,
      "046|normal": 1,
    };
    setArenaLaunch(null);
    setLastOutcome("");
    setRev((n) => n + 1);
  };

  const profile = arenaProfile(book, owned);

  return (
    <div ref={hostRef} data-rev={rev} style={{ padding: 20, maxWidth: 880, margin: "0 auto", display: "grid", gap: 14 }}>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
        <div style={{ fontSize: 13, color: "var(--on-night-2)" }}>
          已结识对手：{book.nenArena.profile.known.length ? book.nenArena.profile.known.join(" / ") : "无（尚未识破假名）"}
        </div>
        <button type="button" className="gi-btn gi-btn--sm gi-btn--ghost" onClick={resetDemo}>
          重置演示状态
        </button>
      </div>
      {lastOutcome && (
        <div className="gi-paper" style={{ padding: "10px 14px", borderRadius: 12, fontSize: 13, fontWeight: 600 }}>
          {lastOutcome}
        </div>
      )}
      <SpellDock
        adventure={adventure}
        byId={CARD_CATALOG_BY_ID}
        ownedCardIds={owned}
        owned={collection}
        book={book}
        onCast={handleCast}
        onWish={async () => ({})}
        onResume={() => {}}
        onInspectCard={() => {}}
      />
      {arenaLaunch && (
        <RhythmDuelStage
          key={arenaLaunch.key}
          entry={arenaLaunch.entry}
          stageId={arenaLaunch.stageId}
          profile={profile}
          match={normalizeArenaState(book.nenArena).match}
          onArena={async (route: string, input: object) =>
            arenaAction(book, route, input, { now: Date.now(), random: () => 0.25, owned })
          }
          onClose={() => setArenaLaunch(null)}
        />
      )}
    </div>
  );
}

const meta: Meta<typeof TravelRosterPlayground> = {
  title: "Adventure/SpellDock · 同行与磁力名单",
  component: TravelRosterPlayground,
  parameters: {
    layout: "fullscreen",
  },
};

export default meta;
type Story = StoryObj<typeof TravelRosterPlayground>;

export const BeforeHisoka: Story = {
  name: "1. 未遇西索（同行名单仅1个库洛洛）",
  args: {
    known: ["rookie", "pickpocket"],
    metNpcs: ["rookie", "pickpocket", "arrogant_riverbank_collector"],
    visited: ["spell_market"],
    clue: "spirited_cave",
    arenaUnlocked: true,
    autoOpenSpellId: "1039",
  },
};

export const AfterHisokaBeforeGenthru: Story = {
  name: "2. 已遇西索 · 炸弹魔之前（改名为库洛洛（西索））",
  args: {
    known: ["rookie", "pickpocket", "tsezguerra", "hisoka"],
    metNpcs: ["tsezguerra", "gang_boss", "bounty_hunter", "pickpocket"],
    visited: ["spell_market", "dorias_dice"],
    clue: null,
    arenaUnlocked: true,
    autoOpenSpellId: "1039",
  },
};

export const AfterHisokaAndGenthru: Story = {
  name: "3. 已遇西索 + 炸弹魔（出现两个库洛洛 · 解锁团长）",
  args: {
    known: ["rookie", "pickpocket", "tsezguerra", "hisoka", "bara", "sub", "genthru"],
    metNpcs: ["genthru", "tsezguerra", "sub", "bara", "gang_boss"],
    visited: ["razor_dodgeball", "wonder_pond", "spell_market"],
    clue: "spirited_cave",
    arenaUnlocked: true,
    autoOpenSpellId: "1039",
  },
};

export const MagneticForceTwoChrollos: Story = {
  name: "4. 1005 磁力名单（两个库洛洛 + 曾遇猎人）",
  args: {
    known: ["rookie", "hisoka", "genthru"],
    metNpcs: ["genthru", "tsezguerra", "sub", "bara", "bounty_hunter"],
    visited: [],
    clue: null,
    arenaUnlocked: true,
    autoOpenSpellId: "1005",
  },
};
