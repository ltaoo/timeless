import { expect, it } from "vitest";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadProject } from "../src/project";
import { webMetadata } from "../src/commands/web";

it("injects escaped Web identity and emits the generated manifest and runtime metadata", () => {
  const root = mkdtempSync(join(tmpdir(), "tm-web-"));
  try {
    writeFileSync(
      join(root, ".tm.json"),
      JSON.stringify({
        app: {
          name: "XiaoxunRSS",
          title: "小讯 & RSS",
          identifier: "com.funzm.xiaoxunrss",
        },
      }),
    );
    const plugin = webMetadata(loadProject(root));
    const html = (plugin.transformIndexHtml as Function)(
      "<html><head><title>Old</title></head></html>",
    );
    expect(html.html).toContain("小讯 &amp; RSS · XiaoxunRSS");
    expect(html.tags[0].attrs.href).toBe("./manifest.webmanifest");
    const emitted: any[] = [];
    (plugin.generateBundle as Function).call({
      emitFile: (file: any) => emitted.push(file),
    });
    const manifest = emitted.find(
      (file) => file.fileName === "manifest.webmanifest",
    );
    expect(JSON.parse(manifest.source.toString()).id).toBe(
      "com.funzm.xiaoxunrss",
    );
    expect(emitted).toHaveLength(2);
    expect(
      readFileSync(join(root, "build/tm/web/tm.json"), "utf8"),
    ).not.toContain(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
