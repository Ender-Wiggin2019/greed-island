import type { StorybookConfig } from "@storybook/react-vite";

const config: StorybookConfig = {
  stories: ["../src/**/*.stories.@(ts|tsx)"],
  framework: {
    name: "@storybook/react-vite",
    options: {},
  },
  staticDirs: ["../public"],
  viteFinal: async (viteConfig) => {
    return {
      ...viteConfig,
      define: {
        ...viteConfig.define,
        "import.meta.env.VITE_GAME_MODE": JSON.stringify("local"),
      },
    };
  },
};

export default config;
