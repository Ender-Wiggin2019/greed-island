import { getCardTagDescriptors, PAUSE_PRESERVE_CARD_IDS } from "./card-tags.ts";
import { getWidgetManifest } from "./widgets-engine.ts";

/** UI descriptors only. Never infer rules from flavor text or change deck tags. */
export function cardAttributes(cardId: string) {
  const tags: { id: string; label: string }[] = getCardTagDescriptors(cardId);
  const widget = getWidgetManifest(cardId);
  if (widget) {
    // 004 has a meter and 059 accrues study time instead of a countdown.
    const short = !PAUSE_PRESERVE_CARD_IDS.has(cardId)
      && (widget.cooldownMs > 0 || cardId === "004" || cardId === "059");
    const label = short ? "短周期秘宝" : widget.isTimedOutput ? "计时秘宝" : "主动秘宝";
    tags.push({ id: "relic", label });
  }
  return tags;
}
