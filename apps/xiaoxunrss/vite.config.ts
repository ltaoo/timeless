import { resolve } from "node:path";
import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  publicDir: false,
  css: { postcss: { plugins: [] } },
  build: {
    outDir: "dist/web",
    rollupOptions: { input: resolve(__dirname, "index.html") },
  },
});
