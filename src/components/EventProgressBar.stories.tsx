import React from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import EventProgressBar from "./EventProgressBar.tsx";
import { createEmptyEventGauge } from "../domain/event-engine.ts";

const meta: Meta<typeof EventProgressBar> = {
  title: "V5 Journey/EventProgressBar",
  component: EventProgressBar,
  parameters: {
    viewport: {
      defaultViewport: "mobile375",
    },
  },
};

export default meta;
type Story = StoryObj<typeof EventProgressBar>;

export const AllGaugeStates: Story = {
  render: () => (
    <div style={{ maxWidth: 375, margin: "0 auto", display: "grid", gap: 12 }}>
      <EventProgressBar
        gauge={{ ...createEmptyEventGauge(), current: 44 }}
      />
      <EventProgressBar
        gauge={{
          ...createEmptyEventGauge(),
          current: 100,
          overflowStored: 1,
          ready: true,
          nextMainStoryId: "story_02_wilds_forest",
        }}
        onTrigger={() => {}}
      />
      <EventProgressBar
        gauge={{
          ...createEmptyEventGauge(),
          current: 100,
          ready: true,
          spotlightActive: true,
        }}
        firstSpellPackOpened
        firstSpellDuelCompleted={false}
        onTrigger={() => {}}
      />
      <EventProgressBar
        gauge={{
          ...createEmptyEventGauge(),
          current: 68,
          lockedNextType: "fortune",
        }}
      />
    </div>
  ),
};
