import { afterEach, expect, it, vi } from "vitest";
import {
  createWindowApplication,
  type WindowHost,
  type WindowContext,
} from "../window-application";
import { getPlatform, setPlatform } from "../platform";

const original = getPlatform();
afterEach(() => setPlatform(original));

function fixture() {
  const live = new Map<string, WindowContext>();
  const closed = new Set<(id: string) => void>();
  const host: WindowHost = {
    currentWindow: { id: "main", template: "main", params: {} },
    get: (id) => live.get(id) ?? null,
    show: vi.fn((options) => {
      live.set(options.id, options);
    }),
    focus: vi.fn(),
    close: vi.fn((id) => {
      live.delete(id);
      for (const handler of closed) handler(id);
    }),
    onClosed(handler) {
      closed.add(handler);
      return () => {
        closed.delete(handler);
      };
    },
  };
  setPlatform({ ...original, windows: host });
  const app = createWindowApplication({
    windows: [{ label: "article", width: 760, height: 900, create: false }],
  });
  return { app, host, live };
}

it("creates lazily, calls the host synchronously, reuses the controller and releases closed IDs", async () => {
  const { app, host, live } = fixture();
  const params = { article_id: "123" };
  const window = app.createWindow({
    template: "article",
    id: "article-123",
    params,
  });
  params.article_id = "changed";
  expect(host.show).not.toHaveBeenCalled();
  expect(app.getWindow(window.id)).toBe(window);
  expect(() =>
    app.createWindow({ template: "article", id: window.id }),
  ).toThrow("already exists");
  const ready = window.show();
  expect(host.show).toHaveBeenCalledWith(
    expect.objectContaining({
      width: 760,
      height: 900,
      params: { article_id: "123" },
    }),
  );
  await ready;
  await window.show();
  expect(host.show).toHaveBeenCalledTimes(1);
  expect(host.focus).toHaveBeenCalledWith(window.id);
  const on_closed = vi.fn();
  window.onClosed(on_closed);
  await window.close();
  await window.close();
  expect(on_closed).toHaveBeenCalledTimes(1);
  expect(live.size).toBe(0);
  expect(app.getWindow(window.id)).toBeNull();
  await expect(window.show()).rejects.toThrow("closed");
  expect(app.createWindow({ template: "article", id: window.id })).not.toBe(
    window,
  );
  app.destroy();
});

it("retries failed creation and coalesces concurrent shows", async () => {
  const { app, host } = fixture();
  const window = app.createWindow({ template: "article", id: "a" });
  vi.mocked(host.show).mockImplementationOnce(() => {
    throw Error("blocked");
  });
  await expect(window.show()).rejects.toThrow("blocked");
  let finish!: () => void;
  vi.mocked(host.show).mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );
  const first = window.show();
  const second = window.show();
  expect(host.show).toHaveBeenCalledTimes(2);
  finish();
  await Promise.all([first, second]);
  app.destroy();
});

it("tracks system closure and retrieves windows opened by another context", async () => {
  const { app, host, live } = fixture();
  live.set("other", { id: "other", template: "article", params: {} });
  const window = app.getWindow("other")!;
  await window.show();
  expect(host.focus).toHaveBeenCalledWith("other");
  const on_closed = vi.fn();
  window.onClosed(on_closed);
  await host.close("other");
  expect(on_closed).toHaveBeenCalledOnce();
  expect(app.getWindow("other")).toBeNull();
  app.destroy();
});

it("allows reopening immediately when closure notification has not arrived yet", async () => {
  const { app, live } = fixture();
  const window = app.createWindow({ template: "article", id: "article-123" });
  await window.show();
  live.delete(window.id);
  expect(app.getWindow(window.id)).toBeNull();
  expect(app.createWindow({ template: "article", id: window.id })).not.toBe(
    window,
  );
  app.destroy();
});

it("validates template, dimensions, IDs and JSON payloads before calling the host", () => {
  const { app, host } = fixture();
  const cyclic: any = {};
  cyclic.self = cyclic;
  for (const options of [
    { template: "missing", id: "a" },
    { template: "article", id: "bad/id" },
    { template: "article", id: "a", width: 0 },
    { template: "article", id: "a", params: { callback() {} } },
    { template: "article", id: "a", params: { bad: Infinity } },
    { template: "article", id: "a", params: cyclic },
  ])
    expect(() => app.createWindow(options as any)).toThrow();
  expect(host.show).not.toHaveBeenCalled();
  app.destroy();
});
