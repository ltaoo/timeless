#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  renameSync,
  rmSync,
} from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { parseArgs } from "node:util";

const { values } = parseArgs({
  options: {
    bundle: { type: "string" },
    output: { type: "string" },
    "config-dir": { type: "string" },
    name: { type: "string" },
  },
});
if (!values.bundle || !values.output || !values["config-dir"] || !values.name)
  throw Error("Expected --bundle, --output, --config-dir and --name");
if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(values.name))
  throw Error("Invalid executable name");
const bundle = resolve(values.bundle),
  output = resolve(values.output),
  config = resolve(values["config-dir"]);
const native = resolve(import.meta.dirname, "../native");
for (const path of [
  bundle,
  join(config, "app.rc"),
  join(config, "tm-config.h"),
])
  if (!existsSync(path)) throw Error(`Missing build input: ${path}`);
for (const input of [bundle, config, native])
  if (
    input === output ||
    input.startsWith(output.endsWith(sep) ? output : output + sep)
  )
    throw Error("Output must not contain build inputs");
function run(command, args, capture = false) {
  const result = spawnSync(command, args, {
    encoding: "utf8",
    stdio: capture ? ["ignore", "pipe", "inherit"] : "inherit",
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw Error(`${command} failed (${result.status})`);
  return result.stdout?.trim();
}
const sources = resolve("build/tm/windows-sources");
for (const [name, repository, revision] of [
  [
    "quickjs",
    "https://github.com/quickjs-ng/quickjs.git",
    "6a9fe9af5ca0bf7c49ae697edef44864272317d1",
  ],
  [
    "yoga",
    "https://github.com/facebook/yoga.git",
    "042f5013152eb81c1552dec945b88f7b95ca350f",
  ],
  [
    "nanosvg",
    "https://github.com/memononen/nanosvg.git",
    "239e102ec2c691f2902e20ace2ed36ee4a35cfe6",
  ],
]) {
  const source = join(sources, name);
  if (!existsSync(join(source, ".git"))) {
    mkdirSync(source, { recursive: true });
    run("git", ["init", "--quiet", source]);
    run("git", ["-C", source, "fetch", "--depth", "1", repository, revision]);
    run("git", ["-C", source, "checkout", "--quiet", "--detach", "FETCH_HEAD"]);
  }
  if (
    run("git", ["-C", source, "rev-parse", "HEAD"], true) !== revision ||
    run("git", ["-C", source, "status", "--porcelain"], true)
  )
    throw Error(`${name} must be a clean checkout at ${revision}`);
}
mkdirSync(dirname(output), { recursive: true });
const temporary = mkdtempSync(join(dirname(output), ".windows-build-"));
const stage = join(temporary, "artifact");
mkdirSync(stage);
try {
  if (process.platform === "win32") {
    const build = join(temporary, "native");
    run("cmake", [
      "-S",
      native,
      "-B",
      build,
      "-DBUILD_TESTING=OFF",
      "-DCMAKE_BUILD_TYPE=Release",
      `-DTIMELESS_CONFIG_DIR=${config}`,
      `-DTIMELESS_TEST_BUNDLE=${bundle}`,
      `-DTIMELESS_APP_BUNDLE=${bundle}`,
      ...["quickjs", "yoga", "nanosvg"].map(
        (name) =>
          `-DFETCHCONTENT_SOURCE_DIR_${name.toUpperCase()}=${join(sources, name)}`,
      ),
    ]);
    run("cmake", [
      "--build",
      build,
      "--config",
      "Release",
      "--target",
      "timeless-windows",
      "--parallel",
      "4",
    ]);
    const binaryDir = existsSync(join(build, "Release/timeless-windows.exe"))
      ? join(build, "Release")
      : build;
    copyFileSync(
      join(binaryDir, "timeless-windows.exe"),
      join(stage, "application.exe"),
    );
    for (const name of [
      "LICENSE.txt",
      "QUICKJS-LICENSE.txt",
      "YOGA-LICENSE.txt",
      "NANOSVG-LICENSE.txt",
    ])
      copyFileSync(join(binaryDir, name), join(stage, name));
  } else {
    const context = join(temporary, "context");
    mkdirSync(context);
    cpSync(native, join(context, "native"), {
      recursive: true,
      filter: (path) => !path.split(sep).includes(".build"),
    });
    cpSync(sources, join(context, "sources"), { recursive: true });
    cpSync(config, join(context, "config"), { recursive: true });
    copyFileSync(bundle, join(context, "app.js"));
    copyFileSync(resolve(native, "../../../LICENSE"), join(context, "LICENSE"));
    run("docker", [
      "build",
      "--file",
      join(native, "Dockerfile.build"),
      "--target",
      "artifact",
      "--output",
      `type=local,dest=${stage}`,
      context,
    ]);
  }
  renameSync(join(stage, "application.exe"), join(stage, `${values.name}.exe`));
  rmSync(output, { recursive: true, force: true });
  renameSync(stage, output);
  console.log(`Built ${join(output, `${values.name}.exe`)}`);
} finally {
  rmSync(temporary, { recursive: true, force: true });
}
