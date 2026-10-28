import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

if (process.platform !== "darwin")
  throw Error("The native RPC examples require macOS");
const backend = process.argv[2] ?? "go";
const labels = { go: "Go", swift: "Swift", rust: "Rust" };
if (!Object.hasOwn(labels, backend))
  throw Error(`Unknown RPC backend: ${backend}`);
const label = labels[backend];
const root = fileURLToPath(new URL("..", import.meta.url));
const config = JSON.parse(readFileSync(resolve(root, ".tm.json"), "utf8"));
const output = resolve(root, `build/${backend}-rpc`);
mkdirSync(output, { recursive: true });
function run(command, args, cwd = root) {
  const result = spawnSync(command, args, {
    cwd,
    stdio: "inherit",
    env: { ...process.env, TIMELESS_RPC_BACKEND: backend },
  });
  if (result.error) throw result.error;
  if (result.status !== 0)
    throw Error(`${command} failed (${result.status ?? result.signal})`);
}
const library = resolve(output, "libtimeless_rpc.dylib");
if (backend === "go") {
  run(
    "go",
    ["build", "-buildmode=c-shared", "-o", library, "."],
    resolve(root, "backend"),
  );
} else if (backend === "swift") {
  run("swift", [
    "build",
    "--package-path",
    "backend-swift",
    "--scratch-path",
    output,
    "-c",
    "release",
  ]);
  copyFileSync(resolve(output, "release/libtimeless_rpc.dylib"), library);
} else {
  run("cargo", [
    "build",
    "--locked",
    "--release",
    "--manifest-path",
    "backend-rust/Cargo.toml",
    "--target-dir",
    output,
  ]);
  copyFileSync(resolve(output, "release/libtimeless_rpc.dylib"), library);
}
run("pnpm", ["exec", "tm", "config", "--platform", "macos"]);
run("pnpm", ["exec", "vite", "build", "--config", "vite.rpc.config.ts"]);
const require = createRequire(resolve(root, "package.json"));
const packager = resolve(
  dirname(require.resolve("@timeless/timeless-macos")),
  "../scripts/build-app.mjs",
);
const generated = resolve(root, "build/tm/macos");
const identifier = `${config.app.identifier}.${backend}-rpc`;
const plist = resolve(output, "Info.plist");
copyFileSync(resolve(generated, "Info.plist"), plist);
run("/usr/bin/plutil", [
  "-replace",
  "CFBundleIdentifier",
  "-string",
  identifier,
  plist,
]);
const runtime = JSON.parse(readFileSync(resolve(generated, "tm.json"), "utf8"));
runtime.app.identifier = identifier;
writeFileSync(resolve(output, "tm.json"), JSON.stringify(runtime, null, 2));
run(process.execPath, [
  packager,
  "--bundle",
  resolve(root, `dist/${backend}-rpc/app.js`),
  "--output",
  resolve(root, `build/${config.app.title}-${label}RPC.app`),
  "--name",
  config.app.title,
  "--identifier",
  identifier,
  "--plist",
  plist,
  "--runtime-config",
  resolve(output, "tm.json"),
  "--entitlements",
  resolve(generated, "Entitlements.plist"),
  "--icon",
  resolve(generated, "AppIcon.icns"),
  "--rpc-library",
  library,
]);
