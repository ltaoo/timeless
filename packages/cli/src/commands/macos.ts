import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { generateConfig, loadProject, type Project } from "../project.js";

export async function projectVite(root: string) {
  const require = createRequire(join(root, "package.json"));
  const path = require.resolve("vite/package.json");
  const pkg = JSON.parse(readFileSync(path, "utf8"));
  const entry =
    typeof pkg.exports?.["."] === "string"
      ? pkg.exports["."]
      : (pkg.exports?.["."]?.import ?? pkg.main);
  return import(pathToFileURL(resolve(dirname(path), entry)).href);
}
function packager(root: string): string {
  const require = createRequire(join(root, "package.json"));
  try {
    return resolve(
      dirname(require.resolve("@timeless/timeless-macos")),
      "../scripts/build-app.mjs",
    );
  } catch {
    throw Error(
      "Install @timeless/timeless-macos in the application before using --macos",
    );
  }
}
function terminate(child: ChildProcess) {
  if (!child.pid || child.exitCode !== null || child.signalCode !== null)
    return;
  try {
    process.kill(-child.pid, "SIGTERM");
  } catch (error: any) {
    if (error.code !== "ESRCH") throw error;
  }
}
function run(
  command: string,
  args: string[],
  root: string,
  children?: Set<ChildProcess>,
): Promise<void> {
  return new Promise((done, fail) => {
    const child = spawn(command, args, {
      cwd: root,
      stdio: "inherit",
      detached: Boolean(children),
    });
    children?.add(child);
    child.once("error", (error) => {
      children?.delete(child);
      fail(error);
    });
    child.once("close", (code, signal) => {
      children?.delete(child);
      if (code === 0) done();
      else fail(Error(`${command} exited with ${signal ?? code}`));
    });
  });
}

export interface BuildWatcher {
  on(
    name: "event",
    listener: (event: {
      code: string;
      error?: Error;
    }) => void,
  ): void;
  close(): Promise<void>;
}
export function waitForBuild(
  watcher: BuildWatcher,
  signal: AbortSignal,
): Promise<void> {
  return new Promise((done, fail) => {
    let ready = false;
    const aborted = () => fail(Error("Development stopped"));
    signal.addEventListener("abort", aborted, { once: true });
    if (signal.aborted) aborted();
    watcher.on("event", (event) => {
      if (event.code === "ERROR") {
        if (!ready) {
          signal.removeEventListener("abort", aborted);
          fail(event.error ?? Error("Vite build failed"));
        } else console.error(event.error);
      }
      if (event.code === "END" && !ready) {
        ready = true;
        signal.removeEventListener("abort", aborted);
        done();
      }
    });
  });
}
function inputs(project: Project) {
  if (process.platform !== "darwin")
    throw Error("--macos requires macOS with Xcode / Swift installed");
  const config = resolve(project.root, project.platforms.macos.viteConfig);
  if (!existsSync(config))
    throw Error(`Vite configuration does not exist: ${config}`);
  return {
    config,
    bundle: resolve(project.root, project.platforms.macos.bundle),
    script: packager(project.root),
  };
}
function packageArgs(
  project: Project,
  generated: string,
  bundle: string,
  output: string,
  development: boolean,
) {
  return [
    "--bundle",
    bundle,
    "--output",
    output,
    "--name",
    project.app.title,
    "--identifier",
    project.app.identifier,
    "--configuration",
    development ? "debug" : "release",
    "--plist",
    join(generated, "Info.plist"),
    "--runtime-config",
    join(generated, "tm.json"),
    "--entitlements",
    join(generated, "Entitlements.plist"),
    ...(project.app.logo || project.platforms.macos.icon
      ? ["--icon", join(generated, "AppIcon.icns")]
      : []),
  ];
}
export async function buildMacOS() {
  const project = loadProject();
  const { config, bundle, script } = inputs(project);
  const generated = generateConfig(project, "macos");
  const vite = await projectVite(project.root);
  await vite.build({
    root: project.root,
    configFile: config,
    mode: "production",
    build: { watch: null },
  });
  if (!existsSync(bundle))
    throw Error(`Vite did not produce the configured bundle: ${bundle}`);
  const output = join(project.root, "build", `${project.app.title}.app`);
  await run(
    process.execPath,
    [script, ...packageArgs(project, generated, bundle, output, false)],
    project.root,
  );
  console.log(`Production application: ${output}`);
}
export async function devMacOS() {
  const project = loadProject();
  const { config, bundle, script } = inputs(project);
  const generated = generateConfig(project, "macos");
  const vite = await projectVite(project.root);
  const children = new Set<ChildProcess>();
  const controller = new AbortController();
  let watcher: BuildWatcher | undefined;
  const stop = () => {
    controller.abort();
    for (const child of children) terminate(child);
  };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
  try {
    watcher = await vite.build({
      root: project.root,
      configFile: config,
      mode: "development",
      build: { watch: {} },
    });
    await waitForBuild(watcher!, controller.signal);
    if (!existsSync(bundle))
      throw Error(`Vite did not produce the configured bundle: ${bundle}`);
    const output = join(
      project.root,
      "build/tm/dev",
      `${project.app.title}.app`,
    );
    await run(
      process.execPath,
      [script, ...packageArgs(project, generated, bundle, output, true)],
      project.root,
      children,
    );
    if (controller.signal.aborted) return;
    console.log(
      `Native development ready. Watching ${bundle}; Ctrl+C stops the application and watcher.`,
    );
    await run(
      join(output, "Contents/MacOS/TimelessMacOS"),
      ["--dev", bundle],
      project.root,
      children,
    );
  } catch (error) {
    if (!controller.signal.aborted) throw error;
  } finally {
    stop();
    await watcher?.close();
    process.removeListener("SIGINT", stop);
    process.removeListener("SIGTERM", stop);
  }
}
