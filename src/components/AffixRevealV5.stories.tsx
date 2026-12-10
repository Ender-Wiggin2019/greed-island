import React from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { describeSubAffix } from "../domain/sub-affixes.ts";
import { buildPrimaryAffixSummary, computeCardLevelFromExp, getCatalogCard } from "../domain/cards-catalog.ts";

const meta: Meta = {
  title: "V5 Affixes/AffixRevealV5",
  parameters: {
    viewport: {
      defaultViewport: "mobile375",
    },
  },
};

export default meta;
type Story = StoryObj;

function AffixRevealShowcase() {
  const mermaid = getCatalogCard("049");
  const dragon = getCatalogCard("051");
  const basic = getCatalogCard("022");
  if (!mermaid || !dragon || !basic) return null;

  const primaryMermaid = buildPrimaryAffixSummary(mermaid, {
    level: 3,
    maxLevel: 5,
    hasAltArt: true,
    effectLine: "三色水域切换，提供深海异画 ×1.5 Buff",
  });
  const growthMermaid = computeCardLevelFromExp(24, 5);
  const subExpand = describeSubAffix({ id: "expand", rank: "SS" });
  const subFortune = describeSubAffix({ id: "fortune", rank: "S" });
  const subHaste = describeSubAffix({ id: "haste", rank: "A" });

  return (
    <div style={{ maxWidth: 375, margin: "0 auto", display: "grid", gap: 12 }}>
      <article className="gi-panel" style={{ padding: 12, display: "grid", gap: 8 }}>
        <span className="gi-eyebrow">72% 普通清爽落定</span>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <strong style={{ fontFamily: "var(--font-display)", fontSize: 18 }}>№ 022 {basic.name}</strong>
          <span className="gi-buff-chip is-leaf">重复卡经验 +3</span>
        </div>
        <small style={{ color: "var(--on-night-2)" }}>无副词条即刻清爽落定，重复卡直接化作本卡成长经验。</small>
      </article>

      <article className="gi-panel" style={{ padding: 12, display: "grid", gap: 8, borderColor: "var(--rar-a)" }}>
        <span className="gi-eyebrow">28% 稀缺 A+ 副词条觉醒</span>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <strong style={{ fontFamily: "var(--font-display)", fontSize: 18 }}>№ 051 {dragon.name}</strong>
          <span className="gi-buff-chip is-sun">Lv.2 升级!</span>
        </div>
        {subHaste && (
          <div className="gi-buff-chip is-sky" style={{ justifySelf: "start" }}>
            <b>{subHaste.short}</b>
            <span>{subHaste.text}</span>
          </div>
        )}
      </article>

      <article className="gi-panel" style={{ padding: 12, display: "grid", gap: 8, borderColor: "var(--sun)" }}>
        <span className="gi-eyebrow">全幅异画 · 主效果 +20% · 双副词条槽</span>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <strong style={{ fontFamily: "var(--font-display)", fontSize: 18 }}>
            № 049 {primaryMermaid.name} · Lv.{growthMermaid.level}
          </strong>
          <span className="gi-buff-chip is-coral">异画经验 +8</span>
        </div>
        <div className="gi-wtile-track">
          <div className="gi-wtile-fill" style={{ width: `${Math.round(growthMermaid.progress * 100)}%` }} />
        </div>
        <small style={{ color: "var(--sun-hi)" }}>{primaryMermaid.altBoostLabel}</small>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
          {[subExpand, subFortune].map(
            (sub) =>
              sub && (
                <span key={sub.id} className="gi-buff-chip is-sun">
                  <b>{sub.short}</b>
                  <span>{sub.text}</span>
                </span>
              ),
          )}
        </div>
      </article>
    </div>
  );
}

export const ScarceSubAffixAndGrowthStates: Story = {
  render: () => <AffixRevealShowcase />,
};
