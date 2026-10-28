import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { basename, extname, join, resolve } from "node:path";
import { spawnSync } from "node:child_process";

export type Platform = "macos" | "windows" | "web";
export interface WindowConfiguration {
  label: string;
  create: boolean;
  title?: string;
  width: number;
  height: number;
  minWidth: number;
  minHeight: number;
  resizable: boolean;
}
export interface Project {
  root: string;
  app: {
    name: string;
    title: string;
    version: string;
    identifier: string;
    buildNumber: string;
    description: string;
    author: string;
    logo?: string;
    windows: WindowConfiguration[];
  };
  window: {
    width: number;
    height: number;
    minWidth: number;
    minHeight: number;
    resizable: boolean;
  };
  platforms: {
    macos: {
      viteConfig: string;
      bundle: string;
      minimumSystemVersion: string;
      category: string;
      icon?: string;
      entitlements: Record<string, boolean | string>;
    };
    windows: {
      viteConfig: string;
      bundle: string;
      companyName: string;
      executionLevel: "asInvoker" | "highestAvailable" | "requireAdministrator";
      icon?: string;
    };
    web: {
      viteConfig: string;
      startUrl: string;
      display: "standalone" | "browser" | "fullscreen" | "minimal-ui";
      themeColor: string;
      backgroundColor: string;
    };
  };
}

function object(value: unknown, name: string): Record<string, any> {
  if (value === null || typeof value !== "object" || Array.isArray(value))
    throw Error(`${name} must be an object`);
  return value;
}
function fields(
  value: Record<string, unknown>,
  name: string,
  allowed: string[],
) {
  for (const key of Object.keys(value))
    if (!allowed.includes(key)) throw Error(`Unknown ${name} field: ${key}`);
}
function text(value: unknown, fallback: string, name: string): string {
  if (value === undefined) return fallback;
  if (typeof value !== "string" || !value.trim() || /[\x00-\x1f]/.test(value))
    throw Error(
      `${name} must be a non-empty string without control characters`,
    );
  return value;
}
function number(value: unknown, fallback: number, name: string): number {
  if (value === undefined) return fallback;
  if (!Number.isInteger(value) || Number(value) <= 0 || Number(value) > 16384)
    throw Error(`${name} must be an integer between 1 and 16384`);
  return Number(value);
}
function asset(
  root: string,
  value: unknown,
  name: string,
  extensions: string[],
): string | undefined {
  if (value === undefined) return;
  const path = resolve(root, text(value, "", name));
  if (!existsSync(path) || !statSync(path).isFile())
    throw Error(`${name} file does not exist: ${path}`);
  if (!extensions.includes(extname(path).toLowerCase()))
    throw Error(`${name} must use ${extensions.join(" or ")}`);
  return path;
}

export function loadProject(root = process.cwd()): Project {
  root = resolve(root);
  const path = join(root, ".tm.json");
  if (!existsSync(path))
    throw Error(`Missing ${path}. See @timeless/cli/README.md for an example.`);
  const raw = object(JSON.parse(readFileSync(path, "utf8")), ".tm.json");
  const app = object(raw.app ?? {}, "app");
  const window = object(raw.window ?? {}, "window");
  const platforms = object(raw.platforms ?? {}, "platforms");
  for (const key of Object.keys(raw))
    if (!["$schema", "app", "window", "platforms"].includes(key))
      throw Error(`Unknown .tm.json field: ${key}`);
  for (const key of Object.keys(platforms))
    if (!["macos", "windows", "web"].includes(key))
      throw Error(`Unsupported platform: ${key}`);
  const macos = object(platforms.macos ?? {}, "platforms.macos");
  const windows = object(platforms.windows ?? {}, "platforms.windows");
  const web = object(platforms.web ?? {}, "platforms.web");
  fields(app, "app", [
    "name",
    "title",
    "version",
    "identifier",
    "buildNumber",
    "description",
    "author",
    "logo",
    "windows",
  ]);
  fields(window, "window", [
    "width",
    "height",
    "minWidth",
    "minHeight",
    "resizable",
  ]);
  fields(macos, "platforms.macos", [
    "viteConfig",
    "bundle",
    "minimumSystemVersion",
    "category",
    "icon",
    "entitlements",
  ]);
  fields(windows, "platforms.windows", [
    "viteConfig",
    "bundle",
    "companyName",
    "executionLevel",
    "icon",
  ]);
  fields(web, "platforms.web", [
    "viteConfig",
    "startUrl",
    "display",
    "themeColor",
    "backgroundColor",
  ]);
  const name = text(app.name, basename(root), "app.name");
  if (
    !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(name) ||
    name === "." ||
    name === ".."
  )
    throw Error(
      "app.name must be a safe filename using letters, numbers, dots, underscores or hyphens",
    );
  const title = text(app.title, name, "app.title");
  if (/[\\/:]/.test(title) || title === "." || title === "..")
    throw Error("app.title must not contain path separators or colons");
  const version = text(app.version, "1.0.0", "app.version");
  if (
    !/^\d+\.\d+\.\d+$/.test(version) ||
    version.split(".").some((part) => Number(part) > 65535)
  )
    throw Error(
      "app.version must be a numeric major.minor.patch version with each part <= 65535",
    );
  const identifier = text(
    app.identifier,
    `com.timeless.${name.replace(/[^A-Za-z0-9-]/g, "-")}`,
    "app.identifier",
  );
  if (!/^[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/.test(identifier))
    throw Error("app.identifier must be a reverse-DNS identifier");
  const buildNumber = text(app.buildNumber, "1", "app.buildNumber");
  if (!/^[1-9]\d*$/.test(buildNumber))
    throw Error("app.buildNumber must be a positive integer string");
  if (raw.window !== undefined && app.windows !== undefined)
    throw Error("Use either window or app.windows, not both");
  if (
    app.windows !== undefined &&
    (!Array.isArray(app.windows) || !app.windows.length)
  )
    throw Error("app.windows must be a non-empty array");
  const configured_windows: WindowConfiguration[] = (
    app.windows ?? [{ ...window, label: "main" }]
  ).map((value: unknown, index: number) => {
    const field = `app.windows[${index}]`;
    const item = object(value, field);
    fields(item, field, [
      "label",
      "create",
      "title",
      "width",
      "height",
      "minWidth",
      "minHeight",
      "resizable",
    ]);
    const label = text(item.label, "main", `${field}.label`);
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(label))
      throw Error(`Invalid ${field}.label`);
    const width = number(item.width, 800, `${field}.width`);
    const height = number(item.height, 560, `${field}.height`);
    const minWidth = number(
      item.minWidth,
      Math.min(width, 400),
      `${field}.minWidth`,
    );
    const minHeight = number(
      item.minHeight,
      Math.min(height, 300),
      `${field}.minHeight`,
    );
    if (minWidth > width || minHeight > height)
      throw Error(`${field} minimum size must not exceed its initial size`);
    for (const key of ["create", "resizable"])
      if (item[key] !== undefined && typeof item[key] !== "boolean")
        throw Error(`${field}.${key} must be boolean`);
    return {
      label,
      create: item.create ?? true,
      ...(item.title === undefined
        ? {}
        : { title: text(item.title, title, `${field}.title`) }),
      width,
      height,
      minWidth,
      minHeight,
      resizable: item.resizable ?? true,
    };
  });
  if (
    new Set(configured_windows.map((item) => item.label)).size !==
    configured_windows.length
  )
    throw Error("app.windows labels must be unique");
  if (!configured_windows.some((item) => item.create))
    throw Error("At least one window must have create: true");
  const initial_window = configured_windows.find((item) => item.create)!;
  const minimumSystemVersion = text(
    macos.minimumSystemVersion,
    "13.0",
    "platforms.macos.minimumSystemVersion",
  );
  if (
    !/^\d+\.\d+(?:\.\d+)?$/.test(minimumSystemVersion) ||
    Number(minimumSystemVersion.split(".")[0]) < 13
  )
    throw Error("macOS minimumSystemVersion must be 13.0 or newer");
  const entitlements = object(
    macos.entitlements ?? {},
    "platforms.macos.entitlements",
  );
  for (const [key, value] of Object.entries(entitlements))
    if (!key || !["boolean", "string"].includes(typeof value))
      throw Error("Entitlements must contain boolean or string values");
  const executionLevel = text(
    windows.executionLevel,
    "asInvoker",
    "platforms.windows.executionLevel",
  );
  if (
    !["asInvoker", "highestAvailable", "requireAdministrator"].includes(
      executionLevel,
    )
  )
    throw Error("Invalid Windows executionLevel");
  const display = text(web.display, "standalone", "platforms.web.display");
  if (!["standalone", "browser", "fullscreen", "minimal-ui"].includes(display))
    throw Error("Invalid Web display mode");
  return {
    root,
    app: {
      name,
      title,
      windows: configured_windows,
      version,
      identifier,
      buildNumber,
      description: text(app.description, "", "app.description"),
      author: text(app.author, "", "app.author"),
      logo: asset(root, app.logo, "app.logo", [".png"]),
    },
    window: {
      width: initial_window.width,
      height: initial_window.height,
      minWidth: initial_window.minWidth,
      minHeight: initial_window.minHeight,
      resizable: initial_window.resizable,
    },
    platforms: {
      macos: {
        viteConfig: text(
          macos.viteConfig,
          "vite.macos.config.ts",
          "platforms.macos.viteConfig",
        ),
        bundle: text(
          macos.bundle,
          "dist/macos/app.js",
          "platforms.macos.bundle",
        ),
        minimumSystemVersion,
        category: text(
          macos.category,
          "public.app-category.utilities",
          "platforms.macos.category",
        ),
        icon: asset(root, macos.icon, "platforms.macos.icon", [".icns"]),
        entitlements,
      },
      windows: {
        viteConfig: text(
          windows.viteConfig,
          "vite.windows.config.ts",
          "platforms.windows.viteConfig",
        ),
        bundle: text(
          windows.bundle,
          "dist/windows/app.js",
          "platforms.windows.bundle",
        ),
        companyName: text(
          windows.companyName,
          app.author ?? "",
          "platforms.windows.companyName",
        ),
        executionLevel:
          executionLevel as Project["platforms"]["windows"]["executionLevel"],
        icon: asset(root, windows.icon, "platforms.windows.icon", [".ico"]),
      },
      web: {
        viteConfig: text(
          web.viteConfig,
          "vite.config.ts",
          "platforms.web.viteConfig",
        ),
        startUrl: text(web.startUrl, "/", "platforms.web.startUrl"),
        display: display as Project["platforms"]["web"]["display"],
        themeColor: text(web.themeColor, "#ffffff", "platforms.web.themeColor"),
        backgroundColor: text(
          web.backgroundColor,
          "#ffffff",
          "platforms.web.backgroundColor",
        ),
      },
    },
  };
}

export const xml = (value: string) =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
function plist(values: Record<string, string | boolean>): string {
  return `<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0"><dict>\n${Object.entries(
    values,
  )
    .map(
      ([key, value]) =>
        `<key>${xml(key)}</key>${typeof value === "boolean" ? `<${value}/>` : `<string>${xml(value)}</string>`}`,
    )
    .join("\n")}\n</dict></plist>\n`;
}
function run(command: string, args: string[]) {
  const result = spawnSync(command, args, { encoding: "utf8" });
  if (result.error) throw result.error;
  if (result.status !== 0) throw Error(`${command} failed: ${result.stderr}`);
}
function pngSize(path: string): number {
  const bytes = readFileSync(path);
  if (
    bytes.length < 24 ||
    !bytes
      .subarray(0, 8)
      .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ||
    bytes.readUInt32BE(16) !== bytes.readUInt32BE(20) ||
    !bytes.readUInt32BE(16)
  )
    throw Error("app.logo must be a square PNG");
  return bytes.readUInt32BE(16);
}
function macIcon(project: Project, dir: string): boolean {
  const source = project.platforms.macos.icon ?? project.app.logo;
  if (!source) return false;
  if (extname(source).toLowerCase() === ".icns")
    copyFileSync(source, join(dir, "AppIcon.icns"));
  else {
    if (process.platform !== "darwin")
      throw Error(
        "PNG to ICNS conversion requires macOS; use platforms.macos.icon with an .icns file instead",
      );
    pngSize(source);
    const iconset = join(dir, "AppIcon.iconset");
    mkdirSync(iconset, { recursive: true });
    for (const size of [16, 32, 128, 256, 512])
      for (const scale of [1, 2]) {
        run("/usr/bin/sips", [
          "-z",
          String(size * scale),
          String(size * scale),
          source,
          "--out",
          join(iconset, `icon_${size}x${size}${scale === 2 ? "@2x" : ""}.png`),
        ]);
      }
    run("/usr/bin/iconutil", [
      "-c",
      "icns",
      iconset,
      "-o",
      join(dir, "AppIcon.icns"),
    ]);
  }
  return true;
}
function windowsIcon(project: Project, dir: string): boolean {
  if (project.platforms.windows.icon) {
    copyFileSync(project.platforms.windows.icon, join(dir, "app.ico"));
    return true;
  }
  if (!project.app.logo) return false;
  let source = project.app.logo;
  let size = pngSize(source);
  if (size > 256) {
    if (process.platform !== "darwin")
      throw Error(
        "A PNG larger than 256px requires macOS resizing or a platforms.windows.icon .ico override",
      );
    const resized = join(dir, "logo-256.png");
    run("/usr/bin/sips", ["-z", "256", "256", source, "--out", resized]);
    source = resized;
    size = 256;
  }
  const png = readFileSync(source),
    header = Buffer.alloc(22);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(1, 4);
  header[6] = size % 256;
  header[7] = size % 256;
  header.writeUInt16LE(1, 10);
  header.writeUInt16LE(32, 12);
  header.writeUInt32LE(png.length, 14);
  header.writeUInt32LE(22, 18);
  writeFileSync(join(dir, "app.ico"), Buffer.concat([header, png]));
  return true;
}

export function generateConfig(project: Project, platform: Platform): string {
  const dir = join(project.root, "build/tm", platform);
  mkdirSync(dir, { recursive: true });
  const { logo: _logo, ...metadata } = project.app;
  writeFileSync(
    join(dir, "tm.json"),
    JSON.stringify({ app: metadata, window: project.window }, null, 2) + "\n",
  );
  const app = project.app;
  if (platform === "macos") {
    const icon = macIcon(project, dir);
    writeFileSync(
      join(dir, "Info.plist"),
      plist({
        CFBundleExecutable: "TimelessMacOS",
        CFBundleIdentifier: app.identifier,
        CFBundleName: app.name,
        CFBundleDisplayName: app.title,
        CFBundleVersion: app.buildNumber,
        CFBundleShortVersionString: app.version,
        CFBundlePackageType: "APPL",
        LSMinimumSystemVersion: project.platforms.macos.minimumSystemVersion,
        LSApplicationCategoryType: project.platforms.macos.category,
        NSHighResolutionCapable: true,
        NSPrincipalClass: "NSApplication",
        ...(app.author ? { NSHumanReadableCopyright: app.author } : {}),
        ...(icon ? { CFBundleIconFile: "AppIcon.icns" } : {}),
      }),
    );
    writeFileSync(
      join(dir, "Entitlements.plist"),
      plist(project.platforms.macos.entitlements),
    );
  } else if (platform === "web") {
    const icons = [];
    if (app.logo) {
      const size = pngSize(app.logo);
      copyFileSync(app.logo, join(dir, "logo.png"));
      icons.push({
        src: "./logo.png",
        sizes: `${size}x${size}`,
        type: "image/png",
      });
    }
    writeFileSync(
      join(dir, "manifest.webmanifest"),
      JSON.stringify(
        {
          id: app.identifier,
          name: app.title,
          short_name: app.name,
          description: app.description,
          version: app.version,
          start_url: project.platforms.web.startUrl,
          display: project.platforms.web.display,
          theme_color: project.platforms.web.themeColor,
          background_color: project.platforms.web.backgroundColor,
          icons,
        },
        null,
        2,
      ) + "\n",
    );
  } else {
    const icon = windowsIcon(project, dir);
    writeFileSync(
      join(dir, "tm-config.h"),
      `#pragma once\n#define TIMELESS_WINDOW_CONFIGURED 1\n#define TIMELESS_APP_CONFIG_JSON ${JSON.stringify(JSON.stringify({ app: metadata, window: project.window }))}\n#define TIMELESS_APP_TITLE L${JSON.stringify(app.title)}\n#define TIMELESS_APP_IDENTIFIER L${JSON.stringify(app.identifier)}\n#define TIMELESS_WINDOW_WIDTH ${project.window.width}\n#define TIMELESS_WINDOW_HEIGHT ${project.window.height}\n#define TIMELESS_WINDOW_MIN_WIDTH ${project.window.minWidth}\n#define TIMELESS_WINDOW_MIN_HEIGHT ${project.window.minHeight}\n#define TIMELESS_WINDOW_RESIZABLE ${project.window.resizable ? 1 : 0}\n`,
    );
    writeFileSync(
      join(dir, "app.manifest"),
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<assembly xmlns="urn:schemas-microsoft-com:asm.v1" manifestVersion="1.0"><assemblyIdentity version="${app.version}.0" processorArchitecture="*" name="${xml(app.identifier)}" type="win32"/><description>${xml(app.description || app.title)}</description><trustInfo xmlns="urn:schemas-microsoft-com:asm.v3"><security><requestedPrivileges><requestedExecutionLevel level="${project.platforms.windows.executionLevel}" uiAccess="false"/></requestedPrivileges></security></trustInfo><application xmlns="urn:schemas-microsoft-com:asm.v3"><windowsSettings><dpiAwareness xmlns="http://schemas.microsoft.com/SMI/2016/WindowsSettings">PerMonitorV2</dpiAwareness><longPathAware xmlns="http://schemas.microsoft.com/SMI/2016/WindowsSettings">true</longPathAware></windowsSettings></application></assembly>\n`,
    );
    const strings = {
      CompanyName: project.platforms.windows.companyName,
      ProductName: app.title,
      FileDescription: app.description || app.title,
      FileVersion: app.version,
      ProductVersion: app.version,
      InternalName: app.name,
      OriginalFilename: `${app.name}.exe`,
    };
    const rcString = (value: string) =>
      `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}\\0"`;
    writeFileSync(
      join(dir, "app.rc"),
      `#pragma code_page(65001)\n#include <windows.h>\n1 RT_MANIFEST "app.manifest"\n${icon ? '1 ICON "app.ico"\n' : ""}1 VERSIONINFO\nFILEVERSION ${app.version.replaceAll(".", ",")},0\nPRODUCTVERSION ${app.version.replaceAll(".", ",")},0\nBEGIN\n BLOCK "StringFileInfo"\n BEGIN\n  BLOCK "040904B0"\n  BEGIN\n${Object.entries(
        strings,
      )
        .map(([key, value]) => `   VALUE "${key}", ${rcString(value)}`)
        .join(
          "\n",
        )}\n  END\n END\n BLOCK "VarFileInfo"\n BEGIN\n  VALUE "Translation", 0x409, 1200\n END\nEND\n`,
    );
  }
  return dir;
}
