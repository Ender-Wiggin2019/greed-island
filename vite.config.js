import { defineConfig } from "vite";
export default defineConfig({
  build: {
    outDir: "dist/client",
    rollupOptions: {
      output: {
        manualChunks: { "card-text": ["./data/card-locales.json", "./src/utils/story-collections.js"] },
      },
    },
  },
  server: {
    host: "127.0.0.1",
    port: 5173,
    watch: {
      ignored: [
        "**/public/art/island/**",
        "**/public/art/island-thumbs/**",
        "**/*.sqlite*",
      ],
    },
    proxy: { "/api": { target: "http://127.0.0.1:4317", changeOrigin: false } },
  },
});
