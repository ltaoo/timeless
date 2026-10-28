#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  renameSync,
  rmSync,
  statSync,
} from "node:fs";
import { basename, dirname, resolve } from "node:path";
import { parseArgs } from "node:util";

const { values } = parseArgs({
  options: {
    bundle: { type: "string" },
    output: { type: "string" },
    name: { type: "string", default: "Timeless" },
    identifier: { type: "string", default: "com.timeless.application" },
    configuration: { type: "string", default: "release" },
    plist: { type: "string" },
    "runtime-config": { type: "string" },
    icon: { type: "string" },
    entitlements: { type: "string" },
    "rpc-library": { type: "string" },
  },
});
if (process.platform !== "darwin")
  throw Error("AppKit applications must be compiled on macOS");
if (!values.bundle || !values.output)
  throw Error(
    "Usage: timeless-macos --bundle app.js --output Application.app [--name Name] [--identifier com.example.app]",
  );
const bundle = resolve(values.bundle),
  output = resolve(values.output);
if (!output.endsWith(".app") || basename(output) === ".app")
  throw Error("Output must name an .app bundle");
if (!existsSync(bundle)) throw Error(`JS bundle does not exist: ${bundle}`);
if (!/^[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+$/.test(values.identifier))
  throw Error("Invalid bundle identifier");
if (!["debug", "release"].includes(values.configuration))
  throw Error("configuration must be debug or release");
for (const key of [
  "plist",
  "runtime-config",
  "icon",
  "entitlements",
  "rpc-library",
]) {
  if (
    values[key] &&
    (!existsSync(values[key]) || !statSync(values[key]).isFile())
  )
    throw Error(`${key} file does not exist: ${values[key]}`);
}
const source = resolve(bundle);
if (source === output || source.startsWith(output + "/"))
  throw Error("The input JS bundle must not be inside the output application");

const native = resolve(import.meta.dirname, "../native");
function run(command, args, options = {}) {
  const result = spawnSync(command, args, { stdio: "inherit", ...options });
  if (result.error) throw result.error;
  if (result.status !== 0) throw Error(`${command} failed (${result.status})`);
  return result.stdout;
}
run("swift", ["build", "--package-path", native, "-c", values.configuration]);
const binaryDir = run(
  "swift",
  [
    "build",
    "--package-path",
    native,
    "-c",
    values.configuration,
    "--show-bin-path",
  ],
  { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] },
).trim();
mkdirSync(dirname(output), { recursive: true });
const temporary = mkdtempSync(resolve(dirname(output), ".timeless-macos-"));
const staged = resolve(temporary, basename(output));
try {
  const contents = resolve(staged, "Contents"),
    resources = resolve(contents, "Resources");
  mkdirSync(resolve(contents, "MacOS"), { recursive: true });
  mkdirSync(resources);
  copyFileSync(
    resolve(binaryDir, "TimelessMacOS"),
    resolve(contents, "MacOS/TimelessMacOS"),
  );
  copyFileSync(bundle, resolve(resources, "app.js"));
  if (values["rpc-library"]) {
    const frameworks = resolve(contents, "Frameworks");
    mkdirSync(frameworks);
    const library = resolve(frameworks, "libtimeless_rpc.dylib");
    copyFileSync(values["rpc-library"], library);
    run("/usr/bin/codesign", [
      "--force",
      "--sign",
      "-",
      "--timestamp=none",
      library,
    ]);
  }
  if (values["runtime-config"])
    copyFileSync(values["runtime-config"], resolve(resources, "tm.json"));
  if (values.icon)
    copyFileSync(values.icon, resolve(resources, "AppIcon.icns"));
  const yogaLicense = resolve(native, ".build/checkouts/yoga/LICENSE");
  if (existsSync(yogaLicense))
    copyFileSync(yogaLicense, resolve(resources, "YOGA-LICENSE.txt"));
  const repositoryLicense = resolve(import.meta.dirname, "../../../LICENSE");
  if (existsSync(repositoryLicense))
    copyFileSync(repositoryLicense, resolve(resources, "LICENSE.txt"));
  const metadata = {
    CFBundleExecutable: "TimelessMacOS",
    CFBundleIdentifier: values.identifier,
    CFBundleName: values.name,
    CFBundleDisplayName: values.name,
    CFBundleVersion: "1",
    CFBundleShortVersionString: "1.0.0",
    CFBundlePackageType: "APPL",
    LSMinimumSystemVersion: "13.0",
    NSHighResolutionCapable: true,
    NSPrincipalClass: "NSApplication",
  };
  if (values.plist) {
    run("/usr/bin/plutil", ["-lint", values.plist]);
    copyFileSync(values.plist, resolve(contents, "Info.plist"));
  } else
    run(
      "/usr/bin/plutil",
      ["-convert", "xml1", "-o", resolve(contents, "Info.plist"), "-"],
      {
        input: JSON.stringify(metadata),
        stdio: ["pipe", "inherit", "inherit"],
      },
    );
  run("/usr/bin/codesign", [
    "--force",
    "--sign",
    "-",
    "--timestamp=none",
    ...(values.entitlements
      ? ["--entitlements", resolve(values.entitlements)]
      : []),
    staged,
  ]);
  run("/usr/bin/codesign", ["--verify", "--deep", "--strict", staged]);
  // Replace only after compilation and signing succeed.
  rmSync(output, { recursive: true, force: true });
  renameSync(staged, output);
  console.log(`Built ${output}`);
} finally {
  rmSync(temporary, { recursive: true, force: true });
}
