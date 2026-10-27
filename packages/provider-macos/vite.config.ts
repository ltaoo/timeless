import { resolve } from "node:path";
import { createLibConfig } from "../../vite.config.base";

export default createLibConfig({
  entry: resolve(__dirname, "src/index.ts"),
  name: "timeless.provider-macos",
  globalName: "Timeless.ProviderMacOS",
  external: ["@timeless/timeless", "@timeless/inner-kit"],
  globals: {
    "@timeless/timeless": "Timeless",
    "@timeless/inner-kit": "Timeless.kit",
  },
  formats: ["es", "cjs", "umd"],
  fileName: (format) =>
    format === "cjs"
      ? "index.cjs"
      : `timeless.provider-macos.${format === "es" ? "esm.js" : "umd.min.js"}`,
});
