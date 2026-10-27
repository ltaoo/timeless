import { resolve } from "node:path";
import { defineConfig } from "vite";
import {
  timelessNativeHMR,
  timelessWebStyles,
} from "@timeless/inner-vite-plugin";

export function nativeConfig({ mode }: { mode: string }, platform = "macos") {
  return {
    base: "./",
    publicDir: false,
    plugins: [
      timelessWebStyles({ html: resolve(__dirname, "index.html") }),
      ...(mode === "development" ? [timelessNativeHMR()] : []),
    ],
    build: {
      outDir: `dist/${platform}`,
      modulePreload: false,
      minify: mode !== "development",
      sourcemap: true,
      rollupOptions: {
        input: resolve(__dirname, `index.${platform}.html`),
        output: {
          format: "iife" as const,
          entryFileNames: "app.js",
          inlineDynamicImports: true,
        },
      },
    },
  };
}
export default defineConfig((environment) => nativeConfig(environment));
