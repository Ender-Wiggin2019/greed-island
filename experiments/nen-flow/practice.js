import { startBattle, battleView, battleAction } from "../../src/spell-engine.js";
import { trialLoot, trialStock } from "./art.js";

// Each visit is a new isolated book. Practice never touches a player save,
// the network, or the live inventory. Both clients use the same actions.
export function createPractice(stage, byId) {
  const cards = [...trialLoot, ...Object.keys(trialStock)].map((id) => byId.get(id));
  const catalogById = new Map(cards.map((card) => [card.id, card]));
  const bookState = {};
  const ctx = {
    bookState,
    catalogById,
    collection: Object.fromEntries(Object.entries(trialStock).map(([id, n]) => [id + "|normal", n])),
    battleMods: stage.id === "rookie" ? { shields: 1 } : {},
    now: performance.now(),
  };
  const state = startBattle(bookState, { npcId: stage.id }, ctx);
  const start = stage.index;
  state.pouch.cards = [0, 1, 2].map((i) => {
    const { id, type, rank } = catalogById.get(trialLoot[start + i]);
    return { id, type, rank, variant: "normal", revealed: true };
  });
  state.pouch.coinsRevealed = true;
  return {
    view: battleView(state, ctx),
    act(action) {
      return battleAction(bookState, action, { ...ctx, now: performance.now() });
    },
  };
}
