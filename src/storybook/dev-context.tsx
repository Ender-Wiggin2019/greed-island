import React, { createContext, useContext } from "react";

export interface StorybookDevState {
  timeAdvanceMinutes: number;
  widgetForceState: "auto" | "running" | "ready" | "cooldown" | "maxed";
}

export const StorybookDevContext = createContext<StorybookDevState>({
  timeAdvanceMinutes: 0,
  widgetForceState: "auto",
});

export function useStorybookDev(): StorybookDevState {
  return useContext(StorybookDevContext);
}
