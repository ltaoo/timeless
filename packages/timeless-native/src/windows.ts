import type { WindowHost, WindowContext } from "@timeless/timeless";

export function nativeWindowHost(): WindowHost | undefined {
  const bridge = (globalThis as any).__nativeBridge_window;
  if (typeof bridge !== "function") return;
  const listeners = new Set<(id: string) => void>();
  (globalThis as any).__timelessWindowClosed = (id: string) => {
    for (const listener of [...listeners]) listener(id);
  };
  function request(action: string, value: unknown) {
    const result = JSON.parse(bridge(action, JSON.stringify(value)));
    if (result.error) throw Error(result.error);
    return result.value;
  }
  return {
    currentWindow: (globalThis as any).__timelessWindow as WindowContext,
    get: (id) => request("get", { id }),
    show: (options) => {
      request("show", options);
    },
    focus: (id) => {
      request("focus", { id });
    },
    close: (id) => {
      request("close", { id });
    },
    onClosed(handler) {
      listeners.add(handler);
      return () => {
        listeners.delete(handler);
      };
    },
  };
}
