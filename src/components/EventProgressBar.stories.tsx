import React from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import EventProgressBar from "./EventProgressBar.tsx";
import { createEmptyEventGauge } from "../domain/event-engine.ts";
import "../styles/shop.css";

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
          current: 72,
          ready: false,
          nextMainStoryId: "story_bisky_trial",
        }}
        firstSpellPackOpened
        firstSpellDuelCompleted={false}
        onTrigger={() => {}}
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
      <EventProgressBar
        gauge={{ ...createEmptyEventGauge(), current: 100, ready: true }}
        activeTrip={{ kind: "event", title: "河滩上的傲慢集卡客" }}
        onResume={() => {}}
      />
    </div>
  ),
};

/** Click to add 20: watch the balloon fly, waypoints light and the arrival flash. */
export const Interactive: Story = {
  render: function InteractiveJourney() {
    const [current, setCurrent] = React.useState(60);
    const full = current >= 100;
    return (
      <div style={{ maxWidth: 375, margin: "0 auto", display: "grid", gap: 12 }}>
        <EventProgressBar
          gauge={{ ...createEmptyEventGauge(), current: Math.min(100, current), ready: full }}
          onTrigger={() => setCurrent(0)}
        />
        <button type="button" onClick={() => setCurrent((c) => Math.min(100, c + 20))}>+20</button>
      </div>
    );
  },
};
