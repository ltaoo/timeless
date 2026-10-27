import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { build } from "vite";

const root = fileURLToPath(new URL("../", import.meta.url));
const core = "@timeless/timeless";
const vm_bridge = "\0tree-vm";
const sources = [
  "packages/timeless/src/tree.ts",
  "packages/ui-vm/src/tree/model.ts",
  "packages/ui-vm/src/tree/structure.ts",
  "packages/ui-vm/src/tree/pages.ts",
  "packages/ui-primitive/src/modules/tree.ts",
].map((name) => resolve(root, name));

await build({
  configFile: false,
  root,
  build: {
    outDir: resolve(root, "dist/tree"),
    emptyOutDir: false,
    lib: {
      entry: sources[0],
      name: "Timeless.TreeComponent",
      formats: ["umd"],
      fileName: () => "timeless.tree.umd.min.js",
    },
    minify: "terser",
    rollupOptions: {
      external: [core],
      output: { globals: { [core]: "Timeless" } },
    },
  },
  plugins: [{
    name: "tree-shared-core",
    enforce: "pre",
    resolveId(source, importer) {
      if (source === "@timeless/inner-reactive" ||
          (source === "../core" && importer === sources[4])) {
        return { id: core, external: true };
      }
      if (source === "@timeless/inner-vm" ||
          (source === "./index" && importer === sources[1])) return vm_bridge;
    },
    load(id) {
      if (id === vm_bridge) return `import { vm } from "${core}";
export const { TreeCore, isDirectory, nodeLabel } = vm;`;
    },
    generateBundle(_options, bundle) {
      for (const chunk of Object.values(bundle)) {
        if (chunk.type !== "chunk") continue;
        // A standalone Tree must reuse the application's core and platform singletons.
        for (const id of Object.keys(chunk.modules)) {
          if (id !== vm_bridge && !id.startsWith("\0rolldown/") && !sources.includes(id)) {
            this.error(`Tree embedded an unexpected dependency: ${id}`);
          }
        }
        if (chunk.imports.length !== 1 || chunk.imports[0] !== core) {
          this.error("Tree must have exactly one external import: @timeless/timeless");
        }
      }
    },
  }],
});
