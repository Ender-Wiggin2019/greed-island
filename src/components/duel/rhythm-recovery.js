// A response can be lost after the action was saved. Only accept the exact
// successor of the submitted step. Never issue a second cast to find out.
export function recoverRhythmAction(action, session) {
  const battle = session.adventure?.battle;
  if (battle?.id === action.battleId) {
    const r = battle.rhythm;
    if (action.turn === battle.turn) {
      if (action.kind === "soul_escape" && r) return battle.player?.soulAttempted ? { battle } : null;
      if (action.kind === "rhythm_start" && r?.phase === "play") return { battle };
      if (action.kind === "rhythm_score" && r?.score) return { battle };
      if (
        (action.kind === "rhythm_start" && !r) ||
        (action.kind === "rhythm_score" && r?.phase === "play") ||
        (action.kind === "rhythm_use" && r?.score) ||
        (action.kind === "bow_arrow" && r)
      )
        return null;
    }
    if (
      action.kind === "rhythm_use" &&
      battle.turn === action.turn + 1 &&
      r?.phase === "play" &&
      r.history.at(-1)?.turn === action.turn
    )
      return { battle };
  }
  // Settlement clears the active battle. Show the synchronized book instead
  // of guessing which loot, defence or bonus the server awarded.
  throw Object.assign(
    new Error(battle ? "对决进度已更新。请从小岛重新进入对决。" : "这场对决已结束，卡册已同步。"),
    { code: "RHYTHM_MOVED" },
  );
}
