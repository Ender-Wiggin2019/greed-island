// Keep wall time, generated moves, equipment effects, scores and awards out
// of the request. Only send the actual buttons and their relative timings.
export function encodeRally(rally) {
  return rally.attempts.map(({ keys, reaction, follow, third }) =>
    keys.map((key, i) => [key, [reaction, follow, third][i]]),
  );
}

// Run the exact same judgement state machine on a freshly seeded rally.
// Milliseconds are rounded by the input logger, including at the two edges
// of the link window. A partial combo is a missed link, not a successful hit.
export function replayRally(rally, rows) {
  if (rally.guide || rally.phase !== "ready" || !Array.isArray(rows) || !rows.length || rows.length > 48)
    return null;
  const { beatMs } = rally;
  for (const row of rows) {
    if (!Array.isArray(row) || row.length > 3) return null;
    if (rally.phase === "echo") rally.update(rally.until);
    if (rally.phase === "ready" || rally.phase === "breath") rally.update(rally.until);
    if (rally.phase !== "cue") return null;
    for (const pair of row) {
      if (!Array.isArray(pair) || pair.length !== 2) return null;
      const [key, delay] = pair;
      const link = rally.phase === "combo" || (rally.canReinforce && key === "ren");
      if (!link && rally.phase !== "cue") return null;
      const limit = link ? rally.stage.combo : rally.stage.read;
      if (!Number.isInteger(delay) || delay < (link ? 42 : 0) || delay > limit) return null;
      const ms = Math.max(link ? 42.001 : 0, Math.min(limit - 0.001, delay));
      if (!rally.input(key, rally.begin + ms / beatMs)) return null;
    }
    if (rally.phase === "cue" || rally.phase === "combo") rally.update(rally.until);
    // Seeing a digit is the reward for 凝. The answer has no effect on play.
    if (rally.phase === "number") rally.answer(null, rally.begin);
    if (rally.phase !== "echo") return null;
  }
  if (rally.won === null || rally.attempts.length !== rows.length) return null;
  rally.update(rally.until);
  if (rally.phase !== "deal") return null;
  rally.update(rally.until);
  // A conservative bound independent of frame jitter, pauses, and the
  // optional digit interaction. Starts take two beats, each tell four.
  return Math.floor((2 + 4 * (rows.length - 1) + 1.1 + 2) * beatMs);
}
