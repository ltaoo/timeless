import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { generateConfig, loadProject } from "../project.js";
import { projectVite } from "./macos.js";

export async function buildWindows() {
  const project = loadProject();
  const require = createRequire(join(project.root, "package.json"));
  const script = resolve(
    dirname(require.resolve("@timeless/timeless-windows")),
    "../scripts/build-app.mjs",
  );
  const configFile = resolve(
    project.root,
    project.platforms.windows.viteConfig,
  );
  if (!existsSync(configFile))
    throw Error(`Vite configuration does not exist: ${configFile}`);
  const generated = generateConfig(project, "windows");
  const vite = await projectVite(project.root);
  await vite.build({
    root: project.root,
    configFile,
    mode: "production",
    build: { watch: null },
  });
  const bundle = resolve(project.root, project.platforms.windows.bundle);
  if (!existsSync(bundle)) throw Error(`Missing Windows bundle: ${bundle}`);
  await new Promise<void>((done, fail) => {
    const child = spawn(
      process.execPath,
      [
        script,
        "--bundle",
        bundle,
        "--output",
        join(project.root, "build/windows-x64"),
        "--config-dir",
        generated,
        "--name",
        project.app.name,
      ],
      { cwd: project.root, stdio: "inherit" },
    );
    child.once("error", fail);
    child.once("close", (code, signal) =>
      code === 0
        ? done()
        : fail(Error(`Windows build failed (${signal ?? code})`)),
    );
  });
}
