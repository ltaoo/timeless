import type {
  CreateWindowOptions,
  HostWindowOptions,
  WindowContext,
  WindowTemplate,
} from "@timeless/inner-base";
import { getPlatform } from "./platform";

export type {
  CreateWindowOptions,
  HostWindowOptions,
  WindowContext,
  WindowTemplate,
  WindowHost,
  WindowJSON,
} from "@timeless/inner-base";

export interface AppWindow {
  readonly id: string;
  show(): Promise<void>;
  focus(): Promise<void>;
  close(): Promise<void>;
  onClosed(handler: () => void): () => void;
}

function json_params(value: unknown): Record<string, any> {
  const seen = new Set<unknown>();
  function check(item: any): void {
    if (item === null || typeof item === "string" || typeof item === "boolean")
      return;
    if (typeof item === "number" && Number.isFinite(item)) return;
    if (
      typeof item !== "object" ||
      seen.has(item) ||
      (!Array.isArray(item) && Object.getPrototypeOf(item) !== Object.prototype)
    )
      throw Error("Window params must contain only JSON data");
    seen.add(item);
    for (const entry of Object.values(item)) check(entry);
    seen.delete(item);
  }
  if (!value || Array.isArray(value) || typeof value !== "object")
    throw Error("Window params must be an object");
  check(value);
  return JSON.parse(JSON.stringify(value));
}

export function createWindowApplication(
  config: { windows?: WindowTemplate[] } = {},
) {
  const host = getPlatform().windows;
  const templates = config.windows ?? [{ label: "main", create: true }];
  const windows = new Map<string, AppWindow>();
  const opened = new Set<string>();
  const closed_handlers = new Map<string, () => void>();
  let disposed = false;

  function require_host() {
    if (disposed) throw Error("Window application has been destroyed");
    if (!host) throw Error("Host does not implement application windows");
    return host;
  }
  const unsubscribe = host?.onClosed((id) => closed_handlers.get(id)?.());

  function create_window(
    input: CreateWindowOptions,
    existing = false,
  ): AppWindow {
    require_host();
    if (
      typeof input.id !== "string" ||
      !/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(input.id)
    )
      throw Error("Invalid window id");
    if (windows.has(input.id) || (!existing && host!.get(input.id)))
      throw Error(`Window already exists: ${input.id}`);
    const template = templates.find((item) => item.label === input.template);
    if (!template) throw Error(`Unknown window template: ${input.template}`);
    const options: HostWindowOptions = {
      width: 800,
      height: 560,
      resizable: true,
      ...template,
      ...input,
      params: json_params(input.params ?? {}),
      minWidth:
        template.minWidth ??
        Math.min(input.width ?? template.width ?? 800, 400),
      minHeight:
        template.minHeight ??
        Math.min(input.height ?? template.height ?? 560, 300),
    };
    for (const key of ["width", "height", "minWidth", "minHeight"] as const)
      if (
        !Number.isInteger(options[key]) ||
        options[key] <= 0 ||
        options[key] > 16384
      )
        throw Error(`Invalid window ${key}`);
    if (options.minWidth > options.width || options.minHeight > options.height)
      throw Error("Window minimum size exceeds initial size");
    if (typeof options.resizable !== "boolean")
      throw Error("Invalid window resizable");
    if (
      options.title !== undefined &&
      (typeof options.title !== "string" ||
        !options.title.trim() ||
        /[\x00-\x1f]/.test(options.title))
    )
      throw Error("Invalid window title");
    let closed = false;
    let shown = existing;
    let showing: Promise<void> | undefined;
    const listeners = new Set<() => void>();
    function finish() {
      if (closed) return;
      closed = true;
      windows.delete(input.id);
      opened.delete(input.id);
      closed_handlers.delete(input.id);
      for (const handler of [...listeners]) handler();
      listeners.clear();
    }
    function active_host() {
      if (closed) throw Error(`Window has been closed: ${input.id}`);
      return require_host();
    }
    const controller: AppWindow = {
      id: input.id,
      async show() {
        const platform = active_host();
        if (showing) return showing;
        if (shown) return platform.focus(input.id);
        // Invoke the host before the first await to preserve browser user activation.
        showing = Promise.resolve(platform.show(options));
        try {
          await showing;
          shown = true;
          opened.add(input.id);
        } finally {
          showing = undefined;
        }
      },
      async focus() {
        await active_host().focus(input.id);
      },
      async close() {
        if (closed) return;
        const platform = active_host();
        if (showing) await showing;
        if (!shown) {
          finish();
          return;
        }
        await new Promise<void>((resolve, reject) => {
          const done = () => {
            listeners.delete(done);
            resolve();
          };
          listeners.add(done);
          try {
            Promise.resolve(platform.close(input.id)).catch((error) => {
              listeners.delete(done);
              reject(error);
            });
          } catch (error) {
            listeners.delete(done);
            reject(error);
          }
        });
      },
      onClosed(handler) {
        listeners.add(handler);
        return () => {
          listeners.delete(handler);
        };
      },
    };
    windows.set(input.id, controller);
    if (existing) opened.add(input.id);
    closed_handlers.set(input.id, finish);
    return controller;
  }

  return {
    currentWindow:
      host?.currentWindow ??
      ({ id: "main", template: "main", params: {} } as WindowContext),
    createWindow: (options: CreateWindowOptions) => create_window(options),
    getWindow(id: string): AppWindow | null {
      require_host();
      const local = windows.get(id);
      if (local) {
        if (!opened.has(id) || host!.get(id)) return local;
        closed_handlers.get(id)?.();
        return null;
      }
      const context = host!.get(id);
      return context ? create_window(context, true) : null;
    },
    destroy() {
      disposed = true;
      unsubscribe?.();
      windows.clear();
      opened.clear();
      closed_handlers.clear();
    },
  };
}
