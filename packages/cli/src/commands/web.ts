import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { Plugin } from "vite";
import { generateConfig, loadProject, xml, type Project } from "../project.js";
import { projectVite } from "./macos.js";

export function webMetadata(project: Project): Plugin {
  const dir = generateConfig(project, "web");
  const files = [
    "manifest.webmanifest",
    "tm.json",
    ...(project.app.logo ? ["logo.png"] : []),
  ];
  return {
    name: "tm-web-metadata",
    transformIndexHtml(html) {
      return {
        html: html.replace(
          /(<title[^>]*>)[\s\S]*?(<\/title>)/i,
          (_, open, close) =>
            `${open}${xml(project.app.title)} · ${xml(project.app.name)}${close}`,
        ),
        tags: [
          {
            tag: "link",
            attrs: {
              rel: "manifest",
              href: "./manifest.webmanifest",
              "data-n": "application-manifest",
            },
            injectTo: "head",
          },
          ...(project.app.logo
            ? [
                {
                  tag: "link",
                  attrs: {
                    rel: "icon",
                    href: "./logo.png",
                    type: "image/png",
                    "data-n": "application-favicon",
                  },
                  injectTo: "head" as const,
                },
              ]
            : []),
        ],
      };
    },
    generateBundle() {
      for (const name of files)
        this.emitFile({
          type: "asset",
          fileName: name,
          source: readFileSync(join(dir, name)),
        });
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const name = (req.url ?? "").split("?")[0].replace(/^\//, "");
        if (!files.includes(name)) return next();
        res.setHeader(
          "Content-Type",
          name.endsWith(".png")
            ? "image/png"
            : "application/json; charset=utf-8",
        );
        res.end(readFileSync(join(dir, name)));
      });
    },
  };
}
export async function web(
  development: boolean,
  options: { port?: number; host?: string } = {},
) {
  const project = loadProject();
  const configFile = resolve(project.root, project.platforms.web.viteConfig);
  if (!existsSync(configFile))
    throw Error(`Vite configuration does not exist: ${configFile}`);
  const vite = await projectVite(project.root);
  const config = {
    root: project.root,
    configFile,
    plugins: [webMetadata(project)],
  };
  if (!development) {
    await vite.build(config);
    return;
  }
  const server = await vite.createServer({
    ...config,
    server: { port: options.port, host: options.host },
  });
  const stop = async () => {
    await server.close();
    process.removeListener("SIGINT", stop);
    process.removeListener("SIGTERM", stop);
  };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
  try {
    await server.listen();
    server.printUrls();
  } catch (error) {
    await stop();
    throw error;
  }
}
