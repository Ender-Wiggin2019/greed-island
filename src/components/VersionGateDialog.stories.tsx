import React from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import VersionGateDialog from "./VersionGateDialog.tsx";
import { evaluateLegacyCollectionValue } from "../domain/legacy-valuation.ts";
import { celebrateCoins } from "../utils/coin-fx.js";
import "../styles/dialogs.css";
import "../styles/edition-gate.css";

const meta: Meta<typeof VersionGateDialog> = {
  title: "V5 Onboarding/VersionGateDialog",
  component: VersionGateDialog,
  parameters: {
    viewport: {
      defaultViewport: "mobile393",
    },
  },
};

export default meta;
type Story = StoryObj<typeof VersionGateDialog>;

const veteranCollection: Record<string, number> = {
  "000|alt": 2,
  "001|alt": 1,
  "002|normal": 1,
  "013|normal": 3,
  "022|normal": 5,
  "025|alt": 1,
  "046|alt": 1,
  "049|normal": 2,
  "051|normal": 2,
  "163|normal": 4,
};

const veteranReport = evaluateLegacyCollectionValue({
  collection: veteranCollection,
  coins: 360,
});

export const VeteranTieredValuation: Story = {
  render: () => (
    <VersionGateDialog
      legacy={{
        uniqueCards: veteranReport.uniqueCards,
        altCards: veteranReport.altCards,
        totalCopies: veteranReport.totalCopies,
        collectibleTotal: 166,
        coins: 360,
        grant: veteranReport,
      }}
      onJoin={async (el) => {
        await celebrateCoins({ amount: veteranReport.total, from: el });
      }}
      onLater={() => {}}
    />
  ),
};

const starterReport = evaluateLegacyCollectionValue({
  collection: { "607|normal": 1 },
  coins: 10,
});

export const MinimalFloorGuarantee: Story = {
  render: () => (
    <VersionGateDialog
      legacy={{
        uniqueCards: starterReport.uniqueCards,
        altCards: starterReport.altCards,
        totalCopies: starterReport.totalCopies,
        collectibleTotal: 166,
        coins: 10,
        grant: starterReport,
      }}
      onJoin={async (el) => {
        await celebrateCoins({ amount: starterReport.total, from: el });
      }}
      onLater={() => {}}
    />
  ),
};
