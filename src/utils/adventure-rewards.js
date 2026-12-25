// Only a completed action can start a ceremony. A saved champion screen, a
// cost, or an effect that references a card isn't evidence of a new grant.
export function adventureReceipt(route, result, known = {}) {
  if (!result || result.widget?.meta?.unifiedHatchAnimation || result.cast?.battle || result.cast?.event) return null;

  let kind;
  switch (route) {
    case "map/rps-play":
    case "map/minigame-play":
      if (!(result.wonTournament || result.won)) return null;
      kind = "map";
      break;
    case "trials/resolve":
      if (result.outcome !== "win") return null;
      kind = "trial";
      break;
    case "event/choose":
    case "events/trigger":
      kind = "event";
      break;
    case "consumables/use":
    case "widgets/interact":
    case "genie/wish":
    case "spells/cast":
    case "easter-egg/trigger":
      kind = "gift";
      break;
    default:
      return null;
  }

  // The same cards can also be nested in the outcome. Never concatenate
  // the two views of a grant, or infer prizes from the site configuration.
  const grants = result.cards ?? result.outcome?.delta?.cards ?? result.journey?.grantedCards;
  const cards = [];
  const seen = new Set();
  for (const entry of Array.isArray(grants) ? grants : []) {
    if (!entry?.id) continue;
    const id = String(entry.id);
    const stereo = entry.stereo === true || entry.variant === "stereo";
    const variant = stereo || entry.variant === "alt" ? "alt" : "normal";
    const print = stereo ? "stereo" : variant;
    const key = id + ":" + print;
    const isNew = !seen.has(key) && !known[print]?.has(id) &&
      entry.isNew !== false && !entry.duplicate && !entry.isDuplicate;
    cards.push({ ...entry, id, variant, stereo, isNew });
    seen.add(key);
  }
  const victory = kind === "map" || kind === "trial";
  if (!cards.length && !victory) return null;
  return {
    kind, cards, victory,
    owner: result.session?.user?.id,
    siteId: result.siteId,
    trialId: result.trialId,
    stage: result.stage ?? result.match?.stage ?? result.reward?.stage,
    coins: Math.max(0, Number(result.coinDelta) || 0),
    text: kind === "gift" ? result.widget?.statusText || result.text : null,
    waitForClash: route === "map/rps-play",
  };
}

// The last pair of hands stays visible until the RPS modal finishes its clash.
export const RPS_CHAMPION_HOLD_MS = 760;
