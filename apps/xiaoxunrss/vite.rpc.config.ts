import { resolve } from "node:path";
import { defineConfig } from "vite";
import { nativeConfig } from "./vite.macos.config";

export default defineConfig((environment) => {
  const config = nativeConfig(environment);
  const backend = process.env.TIMELESS_RPC_BACKEND ?? "go";
  const labels = { go: "Go", swift: "Swift", rust: "Rust" };
  if (!Object.hasOwn(labels, backend))
    throw Error(`Unknown RPC backend: ${backend}`);
  config.build.outDir = `dist/${backend}-rpc`;
  config.build.rollupOptions.input = resolve(__dirname, "index.macos.rpc.js");
  return {
    ...config,
    define: {
      "import.meta.env.VITE_RPC_BACKEND": JSON.stringify(
        labels[backend as keyof typeof labels],
      ),
    },
  };
});
