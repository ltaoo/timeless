#!/usr/bin/env node

import cac from "cac";
import pc from "picocolors";

import { dev } from "./commands/dev.js";
import { build } from "./commands/build.js";
import { start } from "./commands/start.js";
import { frontend } from "./commands/frontend.js";
import { version } from "./commands/version.js";
import { VERSION } from "./version.js";
import { buildMacOS, devMacOS } from "./commands/macos.js";
import { generateConfig, loadProject, type Platform } from "./project.js";
import { web } from "./commands/web.js";
import { buildWindows } from "./commands/windows.js";

const cli = cac("tm");

function withVersion<T extends (...args: any[]) => any>(fn: T): T {
  return ((...args: any[]) => {
    console.log(`${pc.cyan("@timeless/cli")} ${pc.green(`v${VERSION}`)}`);
    return fn(...args);
  }) as T;
}
function target(options: Record<string, any>) {
  const targets = ["macos", "windows", "web"].filter((name) => options[name]);
  if (targets.length > 1) throw Error("Choose one platform per command");
  return targets[0];
}

cli
  .command("dev", "Start development server with SSR and HMR")
  .option(
    "--macos",
    "Watch the native JS bundle and launch the macOS application",
  )
  .option("--web", "Start the Web application with Vite")
  .option("-p, --port <port>", "Server port", { default: 3000 })
  .option("-h, --host <host>", "Server host", { default: "localhost" })
  .action(
    withVersion((options) =>
      target(options) === "macos"
        ? devMacOS()
        : target(options) === "web"
          ? web(true, options)
          : dev(options),
    ),
  );

cli
  .command("build", "Build for production")
  .option("--macos", "Build and sign a production macOS .app")
  .option("--windows", "Build a Windows x64 application using CMake or Docker")
  .option("--web", "Build the Web application and manifest")
  .action(
    withVersion((options) =>
      target(options) === "macos"
        ? buildMacOS()
        : target(options) === "windows"
          ? buildWindows()
          : target(options) === "web"
            ? web(false)
            : build(),
    ),
  );

cli
  .command("config", "Generate platform configuration from .tm.json")
  .option("--platform <platform>", "macos, windows, web or all", {
    default: "all",
  })
  .action(
    withVersion((options) => {
      if (!["macos", "windows", "web", "all"].includes(options.platform))
        throw Error(`Unsupported platform: ${options.platform}`);
      const project = loadProject();
      for (const platform of options.platform === "all"
        ? ["macos", "windows", "web"]
        : [options.platform])
        console.log(generateConfig(project, platform as Platform));
    }),
  );

cli
  .command("start", "Start production server")
  .option("-p, --port <port>", "Server port", { default: 3000 })
  .action(withVersion(start));

cli
  .command("frontend", "Start frontend dev server with HMR")
  .option("-p, --port <port>", "Server port", { default: 3000 })
  .action(withVersion(frontend));

cli.command("version", "Show version number").action(version);

cli.help();
cli.version(VERSION);

try {
  cli.parse(process.argv, { run: false });
  await cli.runMatchedCommand();
} catch (error) {
  console.error(pc.red(error instanceof Error ? error.message : String(error)));
  process.exitCode = 1;
}

if (!process.argv.slice(2).length) cli.outputHelp();
