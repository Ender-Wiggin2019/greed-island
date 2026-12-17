import React from "react";
import type { Preview } from "@storybook/react-vite";
import CoinFxLayer from "../src/components/CoinFxLayer.jsx";
import FlyFxLayer from "../src/components/FlyFxLayer.tsx";
import { StorybookDevContext } from "../src/storybook/dev-context.tsx";
import "../src/styles/tokens.css";
import "../src/styles/coin-fx.css";
import "../src/styles/widgets.css";

const VIEWPORTS = {
  mobile375: {
    name: "iPhone SE / 375px",
    styles: { width: "375px", height: "812px" },
  },
  mobile393: {
    name: "iPhone 15 / 393px",
    styles: { width: "393px", height: "852px" },
  },
  tablet768: {
    name: "Tablet / 768px",
    styles: { width: "768px", height: "1024px" },
  },
  desktop1280: {
    name: "Desktop / 1280px",
    styles: { width: "1280px", height: "900px" },
  },
};

const preview: Preview = {
  initialGlobals: {
    timeAdvanceMinutes: "0",
    widgetForceState: "auto",
  },
  globalTypes: {
    timeAdvanceMinutes: {
      name: "时间快进",
      description: "Dev 时间快进偏移（分钟）",
      toolbar: {
        icon: "time",
        items: [
          { value: "0", title: "实时 +0m" },
          { value: "5", title: "快进 +5m" },
          { value: "15", title: "快进 +15m" },
          { value: "60", title: "快进 +60m" },
        ],
        dynamicTitle: true,
      },
    },
    widgetForceState: {
      name: "组件状态注入",
      description: "强制预览所有工作台组件状态",
      toolbar: {
        icon: "lightning",
        items: [
          { value: "auto", title: "自然态" },
          { value: "running", title: "计时态" },
          { value: "ready", title: "全就绪" },
          { value: "cooldown", title: "冷却态" },
          { value: "maxed", title: "满级觉醒" },
        ],
        dynamicTitle: true,
      },
    },
  },
  parameters: {
    layout: "fullscreen",
    viewport: {
      options: VIEWPORTS,
    },
    backgrounds: {
      disable: true,
    },
  },
  decorators: [
    (Story, context) => {
      // A standalone game supplies its own full-screen controls, clock and effects.
      if (context.parameters.standaloneGame) return <Story />;
      const timeAdvanceMinutes = Number(context.globals.timeAdvanceMinutes) || 0;
      const widgetForceState = (context.globals.widgetForceState || "auto") as
        | "auto"
        | "running"
        | "ready"
        | "cooldown"
        | "maxed";
      return (
        <StorybookDevContext.Provider value={{ timeAdvanceMinutes, widgetForceState }}>
          <div
            style={{
              minHeight: "100vh",
              background: "radial-gradient(circle at 50% 0%, var(--night-600), var(--night-900) 70%)",
              color: "var(--on-night)",
              fontFamily: "var(--font-body)",
              padding: "12px",
              boxSizing: "border-box",
            }}
          >
            <div
              data-coin-target=""
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: "8px",
                marginBottom: "10px",
                padding: "6px 10px",
                borderRadius: "var(--r-pill)",
                background: "var(--panel)",
                border: "var(--line-thin) solid var(--on-night-line-2)",
                fontSize: "12px",
              }}
            >
              <span>Dev 调试栏</span>
              <span style={{ fontFamily: "var(--font-num)", color: "var(--sun)" }}>
                +{timeAdvanceMinutes}m · {widgetForceState}
              </span>
            </div>
            <Story />
            <CoinFxLayer />
            <FlyFxLayer />
          </div>
        </StorybookDevContext.Provider>
      );
    },
  ],
};

export default preview;
