import React, { useMemo, useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import {
  BookDraftConfirmBar,
  BookLeaveInterceptModal,
  BookPresetBar,
  BookUnclaimedConfirmModal,
} from "./BookDraftControls.tsx";
import {
  createDefaultPresets,
  diffDeckResetImpact,
} from "../domain/book-presets.ts";
import type { BookPresetId } from "../domain/types.ts";
import "../styles/dialogs.css";

const meta: Meta = {
  title: "V5 Book!/BookPresetsConfirm",
  parameters: {
    viewport: {
      defaultViewport: "mobile375",
    },
  },
};

export default meta;
type Story = StoryObj;

const CATALOG = {
  "022": { name: "脱拉A梦" },
  "049": { name: "掌上人鱼" },
  "051": { name: "掌上飞龙" },
  "009": { name: "丰收之树" },
  "037": { name: "大师之蛋·运动员" },
};

function BookPresetsInteractiveStory() {
  const [presets, setPresets] = useState(() => {
    const base = createDefaultPresets(["022", "049"]);
    base.preset_2.deck = ["022", "037"];
    base.preset_3.deck = ["051", "009"];
    return base;
  });
  const [activePresetId, setActivePresetId] = useState<BookPresetId>("preset_1");
  const [draftPresetId, setDraftPresetId] = useState<BookPresetId>("preset_1");
  const [draftDeck, setDraftDeck] = useState<string[]>(["022", "049"]);
  const [cdMs, setCdMs] = useState(0);
  const [showUnclaimed, setShowUnclaimed] = useState(false);
  const [showLeave, setShowLeave] = useState(false);

  const committedDeck = presets[activePresetId].deck;
  const diff = useMemo(
    () =>
      diffDeckResetImpact(committedDeck, draftDeck, {
        catalogById: CATALOG,
        widgets: {
          "049": { cardId: "049", charges: 1 },
        },
        vaults: {
          "022": { stored: 20 },
        },
      }),
    [committedDeck, draftDeck],
  );
  const isDirty = diff.changed || draftPresetId !== activePresetId;

  function applySave() {
    setPresets((prev) => ({
      ...prev,
      [draftPresetId]: { ...prev[draftPresetId], deck: [...draftDeck] },
    }));
    setActivePresetId(draftPresetId);
    setCdMs(180_000);
    setShowUnclaimed(false);
    setShowLeave(false);
  }

  return (
    <div style={{ maxWidth: 375, margin: "0 auto", display: "grid", gap: 12 }}>
      <BookPresetBar
        presets={presets}
        activePresetId={activePresetId}
        draftPresetId={draftPresetId}
        cooldownRemainingMs={cdMs}
        onSelectPreset={(id) => {
          setDraftPresetId(id);
          setDraftDeck([...presets[id].deck]);
        }}
      />

      <div className="gi-panel" style={{ padding: 12, display: "grid", gap: 8 }}>
        <strong style={{ fontFamily: "var(--font-display)", fontSize: 16 }}>
          当前草稿（{presets[draftPresetId].name}）：
        </strong>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
          {Object.entries(CATALOG).map(([id, card]) => {
            const on = draftDeck.includes(id);
            return (
              <button
                key={id}
                type="button"
                className={"gi-chip" + (on ? " is-on" : "")}
                onClick={() =>
                  setDraftDeck((cur) => (on ? cur.filter((x) => x !== id) : [...cur, id]))
                }
              >
                {id} {card.name}
              </button>
            );
          })}
        </div>
        <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
          <button type="button" className="gi-btn gi-btn--ghost gi-btn--sm" onClick={() => setShowLeave(true)}>
            模拟未保存离开
          </button>
          <button type="button" className="gi-btn gi-btn--ghost gi-btn--sm" onClick={() => setCdMs(0)}>
            清空换组 CD
          </button>
        </div>
      </div>

      <BookDraftConfirmBar
        isDirty={isDirty}
        diff={diff}
        cooldownRemainingMs={cdMs}
        saving={false}
        onConfirm={() => {
          if (diff.hasUnclaimedLoss) setShowUnclaimed(true);
          else applySave();
        }}
        onDiscard={() => {
          setDraftPresetId(activePresetId);
          setDraftDeck([...committedDeck]);
        }}
      />

      <BookUnclaimedConfirmModal
        open={showUnclaimed}
        diff={diff}
        saving={false}
        onConfirm={applySave}
        onCancel={() => setShowUnclaimed(false)}
      />

      <BookLeaveInterceptModal
        open={showLeave}
        diff={diff}
        saving={false}
        cooldownRemainingMs={cdMs}
        onConfirmAndLeave={applySave}
        onDiscardAndLeave={() => {
          setDraftPresetId(activePresetId);
          setDraftDeck([...committedDeck]);
          setShowLeave(false);
        }}
        onKeepEditing={() => setShowLeave(false)}
      />
    </div>
  );
}

export const InteractiveDraftConfirmation: Story = {
  render: () => <BookPresetsInteractiveStory />,
};
