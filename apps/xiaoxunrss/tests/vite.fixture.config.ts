import { resolve } from "node:path";
import { defineConfig } from "vite";
import { nativeConfig } from "../vite.macos.config";

const config = nativeConfig({ mode: "production" });
export default defineConfig({
  ...config,
  build: {
    ...config.build,
    outDir: "build/tm/virtual-reader",
    sourcemap: false,
    rollupOptions: {
      ...config.build.rollupOptions,
      input: resolve(__dirname, "virtual-reader.native.js"),
    },
  },
});
