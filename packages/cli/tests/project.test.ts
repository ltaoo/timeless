import { afterEach, expect, it } from "vitest";
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { generateConfig, loadProject } from "../src/project";

const roots: string[] = [];
function fixture(config: object = {}) {
  const root = mkdtempSync(join(tmpdir(), "tm-project-"));
  roots.push(root);
  writeFileSync(
    join(root, ".tm.json"),
    JSON.stringify({
      app: {
        name: "demo",
        title: 'Demo & "Tools"',
        version: "2.3.4",
        identifier: "com.example.demo",
      },
      ...config,
    }),
  );
  return root;
}
afterEach(() => {
  for (const root of roots.splice(0))
    rmSync(root, { recursive: true, force: true });
});

it("generates escaped macOS, Windows and Web metadata from one project configuration", () => {
  const project = loadProject(
    fixture({
      window: { width: 1200, height: 800, minWidth: 600, minHeight: 400 },
      platforms: {
        macos: { entitlements: { "com.apple.security.network.client": true } },
        windows: { companyName: 'A "Company"' },
        web: { startUrl: "/index.simple.html" },
      },
    }),
  );
  const macos = generateConfig(project, "macos"),
    windows = generateConfig(project, "windows"),
    web = generateConfig(project, "web");
  const plist = readFileSync(join(macos, "Info.plist"), "utf8");
  expect(plist).toContain("Demo &amp; &quot;Tools&quot;");
  expect(plist).toContain(
    "<key>CFBundleShortVersionString</key><string>2.3.4</string>",
  );
  expect(readFileSync(join(macos, "Entitlements.plist"), "utf8")).toContain(
    "<true/>",
  );
  expect(
    JSON.parse(readFileSync(join(macos, "tm.json"), "utf8")),
  ).toMatchObject({ window: { width: 1200, minWidth: 600 } });
  const rc = readFileSync(join(windows, "app.rc"), "utf8");
  expect(rc).toContain("FILEVERSION 2,3,4,0");
  expect(rc).toContain('A \\"Company\\"');
  expect(rc).toContain('\\0"');
  expect(rc).not.toContain("\\u0000");
  expect(readFileSync(join(windows, "app.manifest"), "utf8")).toContain(
    'level="asInvoker"',
  );
  expect(
    JSON.parse(readFileSync(join(web, "manifest.webmanifest"), "utf8")),
  ).toMatchObject({
    name: project.app.title,
    version: "2.3.4",
    start_url: "/index.simple.html",
  });
});

it.each([
  { app: { name: "demo", verison: "2.0.0" } },
  { app: { name: "../app" } },
  { app: { name: "demo", title: "../Application" } },
  { app: { name: "demo", version: "1.0.0-beta" } },
  { app: { name: "demo", identifier: "invalid" } },
  { app: { name: "demo", logo: "missing.png" } },
  { window: { width: 300, minWidth: 400 } },
  { window: { width: "800" } },
  { window: { resizable: "true" } },
  { platforms: { macos: { minimumSystemVersion: "12.0" } } },
  { platforms: { macos: { entitlements: { invalid: [] } } } },
  { platforms: { unknown: {} } },
])("rejects invalid project configuration before building: %j", (config) => {
  expect(() => loadProject(fixture(config))).toThrow();
});

it("resolves logos from the project root and emits a PNG-backed ICO without exposing source paths at runtime", () => {
  const root = fixture({ app: { name: "demo", logo: "assets/logo.png" } });
  mkdirSync(join(root, "assets"));
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jWMUAAAAASUVORK5CYII=",
    "base64",
  );
  writeFileSync(join(root, "assets/logo.png"), png);
  const project = loadProject(root);
  expect(project.app.logo).toBe(join(root, "assets/logo.png"));
  const windows = generateConfig(project, "windows");
  const ico = readFileSync(join(windows, "app.ico"));
  expect(ico.readUInt16LE(2)).toBe(1);
  expect(ico.readUInt32LE(18)).toBe(22);
  expect(ico.subarray(22)).toEqual(png);
  expect(readFileSync(join(windows, "tm.json"), "utf8")).not.toContain(root);
  const web = generateConfig(project, "web");
  expect(readFileSync(join(web, "logo.png"))).toEqual(png);
});

it("reports missing and malformed .tm.json files", () => {
  const root = fixture();
  rmSync(join(root, ".tm.json"));
  expect(() => loadProject(root)).toThrow("Missing");
  writeFileSync(join(root, ".tm.json"), "{");
  expect(() => loadProject(root)).toThrow();
});

it("preserves window templates and selects the configured startup window", () => {
  const project = loadProject(
    fixture({
      app: {
        name: "demo",
        windows: [
          { label: "article", create: false, width: 760, height: 900 },
          {
            label: "reader",
            create: true,
            title: "Reader",
            width: 1200,
            height: 800,
          },
        ],
      },
    }),
  );
  expect(project.window.width).toBe(1200);
  expect(project.app.windows).toHaveLength(2);
  const macos = generateConfig(project, "macos");
  expect(
    JSON.parse(readFileSync(join(macos, "tm.json"), "utf8")).app.windows,
  ).toEqual(project.app.windows);
  const windows = generateConfig(project, "windows");
  const header = readFileSync(join(windows, "tm-config.h"), "utf8");
  expect(header).toContain("TIMELESS_APP_CONFIG_JSON");
  expect(header).toContain('\\"label\\":\\"article\\"');
  expect(loadProject(fixture()).app.windows[0]).toMatchObject({
    label: "main",
    create: true,
    width: 800,
  });
});

it.each(
  [
    [],
    [{ label: "main" }, { label: "main" }],
    [{ label: "a", create: false }],
    [{ label: "../bad" }],
    [{ label: "a", create: "true" }],
    [{ label: "a", width: 0 }],
    [{ label: "a", height: 100, minHeight: 200 }],
    [{ label: "a", unknown: true }],
  ].map((windows) => [windows]),
)("rejects invalid window templates: %j", (windows) => {
  expect(() =>
    loadProject(fixture({ app: { name: "demo", windows } })),
  ).toThrow();
});

it.skipIf(process.platform !== "darwin")(
  "converts a shared PNG logo to an ICNS resource",
  () => {
    const root = fixture({ app: { name: "demo", logo: "logo.png" } });
    writeFileSync(
      join(root, "logo.png"),
      Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jWMUAAAAASUVORK5CYII=",
        "base64",
      ),
    );
    const dir = generateConfig(loadProject(root), "macos");
    const icon = readFileSync(join(dir, "AppIcon.icns"));
    expect(icon.subarray(0, 4).toString()).toBe("icns");
    expect(readFileSync(join(dir, "Info.plist"), "utf8")).toContain(
      "AppIcon.icns",
    );
  },
);
