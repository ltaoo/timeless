export type SocketPayload = { text: string } | { bytes: number[] };
export type MacOSSocketEvent = {
  type: "open" | "message" | "error" | "close";
  text?: string;
  bytes?: number[];
  error?: string;
  code?: number;
  reason?: string;
  clean?: boolean;
};
export type MacOSBridge = {
  storage(
    operation: "get" | "set" | "remove" | "clear",
    key: string,
    value: string,
  ): string | null;
  http(
    options: {
      url: string;
      method: string;
      headers: Record<string, string>;
      body?: string;
      cache?: RequestCache;
    },
    callback: (response: {
      status?: number;
      body?: string;
      error?: string;
    }) => void,
  ): number;
  cancelHttp(id: number): void;
  openSocket(
    options: {
      url: string;
      headers: Record<string, string>;
      query: Record<string, string>;
      protocols: string[];
    },
    callback: (event: MacOSSocketEvent) => void,
  ): number;
  sendSocket(
    id: number,
    payload: SocketPayload,
    callback: (error: string | null) => void,
  ): void;
  closeSocket(id: number, code: number, reason: string): void;
};
declare global {
  var __timeless_macos: MacOSBridge | undefined;
}
export function native_bridge(): MacOSBridge {
  if (!globalThis.__timeless_macos)
    throw new Error(
      "provider-macos requires the timeless-macos native runtime",
    );
  return globalThis.__timeless_macos;
}
export function native_headers(headers: Record<string, string | number> = {}) {
  return Object.fromEntries(
    Object.entries(headers).map(([key, value]) => [key, String(value)]),
  );
}
