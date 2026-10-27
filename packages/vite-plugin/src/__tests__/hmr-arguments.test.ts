import { expect, it } from "vitest";
import ts from "typescript";
import { timelessHMR, timelessNativeHMR } from "../index";

it.each([timelessNativeHMR, timelessHMR])(
  "preserves valid reactive calls when adding an HMR key in %s",
  (plugin) => {
    for (const argument of [
      '"hello"',
      '"hello",\n',
      "Array.from({ length: 3 }, (_, index) => ({ id: index })),\n",
    ]) {
      const source = `import { ref, View } from "@timeless/timeless";
export function Example() {
  const state = ref(${argument});
  return View({}, [state]);
}`;
      const transformed = (plugin().transform as Function).call(
        {},
        source,
        "/src/example.js",
      );
      expect(transformed.code).toContain('"Example:state"');
      const result = ts.transpileModule(transformed.code, {
        reportDiagnostics: true,
        compilerOptions: { module: ts.ModuleKind.ESNext },
      });
      expect(result.diagnostics).toEqual([]);
    }
  },
);
