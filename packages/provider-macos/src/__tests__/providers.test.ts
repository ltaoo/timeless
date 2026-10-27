import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  HttpClientCore,
  SocketClientCore,
  StorageCore,
} from "@timeless/inner-kit";
import {
  create_storage_client,
  provide_http_client,
  provide_socket_client,
} from "../index";
import type { MacOSBridge, MacOSSocketEvent } from "../bridge";

let bridge: MacOSBridge;
let responses: ((response: {
  status?: number;
  body?: string;
  error?: string;
}) => void)[];
let events: (event: MacOSSocketEvent) => void;
beforeEach(() => {
  responses = [];
  const values = new Map<string, string>();
  bridge = {
    storage: vi.fn((operation, key, value) => {
      if (operation === "get") return values.get(key) ?? null;
      if (operation === "set") values.set(key, value);
      if (operation === "remove") values.delete(key);
      if (operation === "clear") values.clear();
      return null;
    }),
    http: vi.fn((_input, callback) => {
      responses.push(callback);
      return responses.length;
    }),
    cancelHttp: vi.fn(),
    openSocket: vi.fn((_input, callback) => {
      events = callback;
      return 42;
    }),
    sendSocket: vi.fn((_id, _payload, callback) => callback(null)),
    closeSocket: vi.fn(),
  };
  globalThis.__timeless_macos = bridge;
});
afterEach(() => {
  delete globalThis.__timeless_macos;
  vi.useRealTimers();
});

it("stores strings synchronously and supplies a StorageCore client", () => {
  vi.useFakeTimers();
  const client = create_storage_client();
  expect(client.getItem("missing")).toBeNull();
  client.setItem("empty", "");
  expect(create_storage_client().getItem("empty")).toBe("");
  const store = new StorageCore({
    key: "settings",
    client,
    defaultValues: { dark: false },
    values: {},
  });
  store.set("dark", true);
  vi.runAllTimers();
  expect(JSON.parse(client.getItem("settings")!)).toEqual({ dark: true });
  client.removeItem("settings");
  expect(client.getItem("settings")).toBeNull();
  client.clear();
  expect(client.getItem("empty")).toBeNull();
});

it("reports a missing native runtime explicitly", async () => {
  delete globalThis.__timeless_macos;
  expect(() => create_storage_client().getItem("x")).toThrow("native runtime");
  const client = provide_http_client(new HttpClientCore());
  await expect(
    client.fetch({ url: "https://example.com", method: "GET" }),
  ).rejects.toThrow("native runtime");
});

it("forwards HTTP verbs, JSON, numeric headers and non-2xx responses", async () => {
  const client = provide_http_client(
    new HttpClientCore({
      hostname: "https://example.com",
      headers: { Authorization: "token" },
    }),
  );
  const pending = client.patch(
    "/items",
    { title: "例子" },
    { headers: { "X-Count": 3, "content-type": "application/custom+json" } },
  );
  expect(bridge.http).toHaveBeenCalledWith(
    expect.objectContaining({
      url: "https://example.com/items",
      method: "PATCH",
      body: '{"title":"例子"}',
      headers: {
        Authorization: "token",
        "X-Count": "3",
        "content-type": "application/custom+json",
      },
    }),
    expect.any(Function),
  );
  responses[0]({ status: 422, body: '{"error":"Invalid item"}' });
  const failed = await pending;
  expect(failed.error?.message).toBe("Invalid item");
  const empty = client.fetch({ url: "https://example.com", method: "GET" });
  responses[1]({ status: 204, body: "" });
  expect(await empty).toMatchObject({ ok: true, status: 204, data: null });
});

it("cancels every request sharing an ID and cleans up completed requests", async () => {
  const client = provide_http_client(new HttpClientCore());
  const first = client.fetch({
    url: "https://example.com/a",
    method: "GET",
    id: "same",
  });
  const second = client.fetch({
    url: "https://example.com/b",
    method: "GET",
    id: "same",
  });
  const failures = [
    expect(first).rejects.toMatchObject({ name: "AbortError" }),
    expect(second).rejects.toMatchObject({ name: "AbortError" }),
  ];
  expect(client.cancel("same").error).toBeNull();
  await Promise.all(failures);
  expect(bridge.cancelHttp).toHaveBeenNthCalledWith(1, 1);
  expect(bridge.cancelHttp).toHaveBeenNthCalledWith(2, 2);
  responses[0]({ status: 200, body: "{}" });
  expect(client.cancel("same").error).not.toBeNull();
  const complete = client.fetch({
    url: "https://example.com",
    method: "GET",
    id: "done",
  });
  responses[2]({ status: 200, body: "{}" });
  await complete;
  expect(client.cancel("done").error).not.toBeNull();
});

it("applies per-request, client and provider deadlines, including zero", async () => {
  vi.useFakeTimers();
  const client = provide_http_client(new HttpClientCore({ timeout: 30 }), {
    timeout: 10,
  });
  const pending = client.fetch({
    url: "https://example.com",
    method: "GET",
    timeout: 5,
  });
  const failed = expect(pending).rejects.toMatchObject({
    name: "TimeoutError",
  });
  await vi.advanceTimersByTimeAsync(5);
  await failed;
  expect(bridge.cancelHttp).toHaveBeenCalledWith(1);
  const disabled = client.fetch({
    url: "https://example.com",
    method: "GET",
    timeout: 0,
  });
  await vi.advanceTimersByTimeAsync(100);
  expect(bridge.cancelHttp).toHaveBeenCalledTimes(1);
  responses[1]({ status: 200, body: "{}" });
  await disabled;
  const defaulted = client.fetch({ url: "https://example.com", method: "GET" });
  const defaultFailure = expect(defaulted).rejects.toMatchObject({
    name: "TimeoutError",
  });
  await vi.advanceTimersByTimeAsync(29);
  expect(bridge.cancelHttp).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(1);
  await defaultFailure;
});

it("supports external abort signals and cleans up on native failures", async () => {
  const controller = new AbortController();
  const client = provide_http_client(new HttpClientCore());
  const input = {
    url: "https://example.com",
    method: "GET" as const,
    signal: controller.signal,
  };
  const pending = client.fetch(input);
  const failed = expect(pending).rejects.toBe("stopped");
  controller.abort("stopped");
  await failed;
  await expect(client.fetch(input)).rejects.toBe("stopped");
  expect(bridge.http).toHaveBeenCalledTimes(1);
  const offline = client.fetch({
    url: "https://example.com",
    method: "GET",
    id: "offline",
  });
  responses[1]({ error: "offline" });
  await expect(offline).rejects.toThrow("offline");
  expect(client.cancel("offline").error).not.toBeNull();
  await expect(
    client.fetch({ url: "https://example.com", method: "GET", timeout: -1 }),
  ).rejects.toThrow(RangeError);
});

function socket_options() {
  const controller = new AbortController();
  return {
    controller,
    input: {
      endpoint: "/events?old=1",
      hostname: "https://example.com",
      headers: { Authorization: "token" },
      query: { q: "中 文", skip: null, yes: true },
      signal: controller.signal,
      onMessage: vi.fn(),
      onClose: vi.fn(),
      onError: vi.fn(),
    },
  };
}

it("opens sockets with headers, protocols and query, and sends JSON and binary views", async () => {
  const client = provide_socket_client(new SocketClientCore(), {
    protocols: "events.v1",
  });
  const { input, controller } = socket_options();
  const opening = client.open(input);
  expect(bridge.openSocket).toHaveBeenCalledWith(
    {
      url: "wss://example.com/events?old=1",
      headers: { Authorization: "token" },
      query: { q: "中 文", yes: "true" },
      protocols: ["events.v1"],
    },
    expect.any(Function),
  );
  events({ type: "open" });
  const result = await opening;
  expect(result.error).toBeNull();
  await result.data.send({ hello: "world" });
  expect(bridge.sendSocket).toHaveBeenLastCalledWith(
    42,
    { text: '{"hello":"world"}' },
    expect.any(Function),
  );
  await result.data.send(new Uint8Array([1, 2, 3]).subarray(1));
  expect(bridge.sendSocket).toHaveBeenLastCalledWith(
    42,
    { bytes: [2, 3] },
    expect.any(Function),
  );
  events({ type: "message", text: '{"ok":true}' });
  expect(input.onMessage).toHaveBeenLastCalledWith(
    { ok: true },
    expect.any(Object),
  );
  events({ type: "message", bytes: [0, 255] });
  expect(new Uint8Array(input.onMessage.mock.lastCall![0])).toEqual(
    new Uint8Array([0, 255]),
  );
  expect((await result.data.close(1006))?.error).not.toBeNull();
  expect(
    (await result.data.close(1000, "中".repeat(42)))?.error,
  ).not.toBeNull();
  controller.abort();
  expect(bridge.closeSocket).toHaveBeenCalledWith(42, 1000, "connect canceled");
  expect((await result.data.send("late"))?.error).not.toBeNull();
  events({ type: "close", code: 1000, clean: true });
  expect(input.onClose).toHaveBeenCalledTimes(1);
});

it("settles cancelled and failed opens and reports errors after connecting", async () => {
  const client = provide_socket_client(new SocketClientCore());
  const first = socket_options();
  const opening = client.open(first.input);
  first.controller.abort();
  expect((await opening).error).not.toBeNull();
  const second = socket_options();
  const failed = client.open(second.input);
  events({ type: "error", error: "offline" });
  events({ type: "close", code: 1006 });
  expect((await failed).error?.message).toBe("offline");
  expect(second.input.onError).not.toHaveBeenCalled();
  const third = socket_options();
  const opened = client.open(third.input);
  events({ type: "open" });
  await opened;
  events({ type: "error", error: "lost" });
  expect(third.input.onError).toHaveBeenCalledWith(
    expect.objectContaining({ message: "lost" }),
  );
  events({ type: "close", code: 1006, reason: "lost", clean: false });
  expect(third.input.onClose).toHaveBeenCalledWith(
    expect.objectContaining({ code: 1006, clean: false }),
  );
  third.controller.abort();
  expect(bridge.closeSocket).toHaveBeenCalledTimes(1);
});
