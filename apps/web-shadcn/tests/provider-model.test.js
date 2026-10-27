import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ProviderExamplesModel } from "../src/examples/simple/pages/provider-model.js";

let models;
let values;
let requests;
let socket_event;
let bridge;
beforeEach(() => {
  values = new Map();
  requests = [];
  bridge = {
    storage(operation, key, value) {
      if (operation === "get") return values.get(key) ?? null;
      if (operation === "set") values.set(key, value);
      if (operation === "remove") values.delete(key);
      return null;
    },
    http: vi.fn((input, callback) => {
      requests.push({ input, callback });
      return requests.length;
    }),
    cancelHttp: vi.fn(),
    openSocket: vi.fn((_input, callback) => {
      socket_event = callback;
      return 1;
    }),
    sendSocket: vi.fn((_id, _message, callback) => callback(null)),
    closeSocket: vi.fn((_id, code, reason) =>
      socket_event({ type: "close", code, reason, clean: true }),
    ),
  };
  globalThis.__timeless_macos = bridge;
  models = ProviderExamplesModel();
});
afterEach(() => {
  models.destroy();
  delete globalThis.__timeless_macos;
  vi.useRealTimers();
});

it("saves, reloads and removes only its own example record, including empty text", () => {
  values.set("other-setting", "keep");
  models.storage.value.setValue("中文笔记");
  models.storage.save.click();
  models.storage.value.setValue("unsaved");
  models.storage.read.click();
  expect(models.storage.value.value).toBe("中文笔记");
  models.storage.value.setValue("");
  models.storage.save.click();
  const reopened = ProviderExamplesModel();
  expect(reopened.storage.value.value).toBe("");
  reopened.destroy();
  models.storage.remove.click();
  expect(values.has(models.storage.key)).toBe(false);
  expect(values.get("other-setting")).toBe("keep");
});

it("shows HTTP responses and rejects invalid JSON before transport", async () => {
  models.http.method.setValue("POST");
  models.http.body.setValue("{");
  models.http.send.click();
  expect(models.http.status.value).toContain("有效的 JSON");
  expect(bridge.http).not.toHaveBeenCalled();
  models.http.body.setValue('{"message":"中文"}');
  models.http.send.click();
  expect(models.http.send.state.loading).toBe(true);
  expect(requests[0].input).toMatchObject({
    method: "POST",
    body: '{"message":"中文"}',
  });
  requests[0].callback({ status: 422, body: '{"error":"invalid"}' });
  await vi.waitFor(() => expect(models.http.status.value).toMatch(/^HTTP 422/));
  expect(JSON.parse(models.http.response.value)).toEqual({ error: "invalid" });
  expect(models.http.cancel.state.disabled).toBe(true);
});

it("cancels requests on navigation and ignores late responses after destruction", async () => {
  models.http.send.click();
  models.dismiss();
  await vi.waitFor(() => expect(models.http.send.state.loading).toBe(false));
  expect(models.http.status.value).toBe("请求已取消。");
  expect(bridge.cancelHttp).toHaveBeenCalledWith(1);
  models.http.send.click();
  models.destroy();
  const status = models.http.status.value;
  requests[1].callback({ status: 200, body: "{}" });
  await Promise.resolve();
  expect(models.http.status.value).toBe(status);
});

it("shows request timeout and restores the controls", async () => {
  vi.useFakeTimers();
  models.http.send.click();
  await vi.advanceTimersByTimeAsync(10000);
  expect(models.http.status.value).toContain("timed out");
  expect(models.http.send.state.loading).toBe(false);
  expect(models.http.cancel.state.disabled).toBe(true);
});

it("connects, sends, receives and disconnects when leaving the socket page", async () => {
  models.socket.connect.click();
  expect(models.socket.status.value).toBe("连接中…");
  socket_event({ type: "open" });
  await vi.waitFor(() => expect(models.socket.status.value).toBe("已连接"));
  expect(models.socket.send.state.disabled).toBe(false);
  models.socket.message.setValue('{"value":"中文"}');
  models.socket.send.click();
  await vi.waitFor(() => expect(models.socket.log.value).toContain("发送："));
  expect(bridge.sendSocket).toHaveBeenCalledWith(
    1,
    { text: '{"value":"中文"}' },
    expect.any(Function),
  );
  socket_event({ type: "message", text: '{"value":"中文"}' });
  expect(models.socket.log.value).toContain('收到：{"value":"中文"}');
  models.dismiss();
  expect(models.socket.status.value).toBe("已断开");
  expect(models.socket.send.state.disabled).toBe(true);
  expect(bridge.closeSocket).toHaveBeenCalledTimes(1);
});

it("reports failed handshakes and allows another connection attempt", async () => {
  models.socket.connect.click();
  socket_event({ type: "error", error: "offline" });
  socket_event({ type: "close", code: 1006 });
  await vi.waitFor(() =>
    expect(models.socket.status.value).toContain("offline"),
  );
  expect(models.socket.connect.state.loading).toBe(false);
  expect(models.socket.connect.state.disabled).toBe(false);
  models.socket.connect.click();
  expect(bridge.openSocket).toHaveBeenCalledTimes(2);
});
