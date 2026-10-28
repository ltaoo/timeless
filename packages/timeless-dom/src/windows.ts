import type {
  WindowHost,
  WindowContext,
  HostWindowOptions,
} from "@timeless/timeless";

type Entry = { window: Window; context: WindowContext };
type Registry = {
  entries: Map<string, Entry>;
  listeners: Set<(id: string) => void>;
};
type WindowOwner = Window & { __timelessWindows?: Registry };

export function browserWindowHost(): WindowHost {
  const id = new URL(window.location.href).searchParams.get("__tm_window");
  const saved = id ? sessionStorage.getItem(`timeless.window:${id}`) : null;
  const context: WindowContext & { title?: string } = saved
    ? JSON.parse(saved)
    : { id: "main", template: "main", params: {} };
  if (context.title) document.title = context.title;
  let owner: WindowOwner = window;
  try {
    if (
      window.opener &&
      window.opener.location.origin === window.location.origin &&
      window.opener.__timelessWindows
    )
      owner = window.opener;
  } catch {
    /* An external opener cannot own application windows. */
  }
  const registry = (owner.__timelessWindows ??= {
    entries: new Map(),
    listeners: new Set(),
  });
  registry.entries.set(context.id, { window, context });
  let timer: ReturnType<typeof setInterval> | undefined;
  function finish(closed_id: string) {
    if (!registry.entries.delete(closed_id)) return;
    for (const listener of [...registry.listeners]) listener(closed_id);
  }
  function watch() {
    if (timer || !registry.listeners.size) return;
    timer = setInterval(() => {
      for (const [key, entry] of registry.entries)
        if (entry.window.closed) finish(key);
    }, 250);
  }
  window.addEventListener("pagehide", () => {
    if (timer) clearInterval(timer);
    // A reload replaces this entry; only actual closure removes the window.
  });
  return {
    currentWindow: {
      id: context.id,
      template: context.template,
      params: context.params,
    },
    get(key) {
      const entry = registry.entries.get(key);
      if (entry?.window.closed) {
        finish(key);
        return null;
      }
      // Return local JSON objects even when the registry belongs to another window.
      return entry ? JSON.parse(JSON.stringify(entry.context)) : null;
    },
    show(options: HostWindowOptions) {
      const existing = registry.entries.get(options.id);
      if (existing && !existing.window.closed) {
        existing.window.focus();
        return;
      }
      const url = new URL(window.location.href);
      url.searchParams.set("__tm_window", options.id);
      const key = `timeless.window:${options.id}`;
      sessionStorage.setItem(key, JSON.stringify(options));
      let popup: Window | null;
      try {
        popup = window.open(
          url.href,
          options.id,
          `popup,width=${options.width},height=${options.height}`,
        );
      } finally {
        sessionStorage.removeItem(key);
      }
      if (!popup) throw Error("Browser blocked the new window");
      registry.entries.set(options.id, { window: popup, context: options });
      watch();
      return new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(() => {
          cleanup();
          popup.close();
          finish(options.id);
          reject(Error("Window did not finish loading"));
        }, 15000);
        const closed = (closed_id: string) => {
          if (closed_id === options.id) {
            cleanup();
            reject(Error("Window closed before loading"));
          }
        };
        const loaded = () => {
          cleanup();
          if (options.title) popup.document.title = options.title;
          popup.focus();
          resolve();
        };
        function cleanup() {
          clearTimeout(timeout);
          popup!.removeEventListener("load", loaded);
          registry.listeners.delete(closed);
        }
        registry.listeners.add(closed);
        popup.addEventListener("load", loaded, { once: true });
      });
    },
    focus(key) {
      const entry = registry.entries.get(key);
      if (!entry || entry.window.closed)
        throw Error(`Window is not open: ${key}`);
      entry.window.focus();
    },
    close(key) {
      const entry = registry.entries.get(key);
      if (!entry) {
        finish(key);
        return;
      }
      entry.window.close();
      if (entry.window.closed) finish(key);
    },
    onClosed(handler) {
      registry.listeners.add(handler);
      watch();
      return () => {
        registry.listeners.delete(handler);
        if (!registry.listeners.size && timer) {
          clearInterval(timer);
          timer = undefined;
        }
      };
    },
  };
}
