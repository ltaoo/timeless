import { afterEach, expect, it, vi } from "vitest";
import { browserWindowHost } from "../windows";
import { runInNewContext } from "node:vm";

class TestWindow extends EventTarget {
  location = { href: "https://reader.test/", origin: "https://reader.test" };
  document = { title: "Reader" };
  closed = false;
  opener = null;
  focus = vi.fn();
  close = vi.fn(() => {
    this.closed = true;
  });
  open = vi.fn();
}
function fixture() {
  vi.useFakeTimers();
  const main = new TestWindow();
  const popup = new TestWindow();
  const data = new Map<string, string>();
  const storage = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
    removeItem: (key: string) => {
      data.delete(key);
    },
  };
  vi.stubGlobal("window", main);
  vi.stubGlobal("document", main.document);
  vi.stubGlobal("sessionStorage", storage);
  main.open.mockReturnValue(popup);
  return { main, popup, data };
}
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
const options = {
  id: "article-123",
  template: "article",
  title: "Article",
  params: { article_id: "123" },
  width: 760,
  height: 900,
  minWidth: 480,
  minHeight: 360,
  resizable: true,
};

it("opens synchronously, waits for load, reuses windows and observes system closure", async () => {
  const { main, popup, data } = fixture();
  const host = browserWindowHost();
  const closed = vi.fn();
  const unsubscribe = host.onClosed(closed);
  main.open.mockImplementation(() => {
    expect(JSON.parse(data.get("timeless.window:article-123")!)).toEqual(
      options,
    );
    return popup;
  });
  const ready = host.show(options);
  expect(main.open).toHaveBeenCalledWith(
    "https://reader.test/?__tm_window=article-123",
    "article-123",
    "popup,width=760,height=900",
  );
  expect(data.size).toBe(0);
  popup.dispatchEvent(new Event("load"));
  await ready;
  expect(popup.document.title).toBe("Article");
  await host.show(options);
  expect(main.open).toHaveBeenCalledOnce();
  expect(host.get(options.id)?.params).toEqual({ article_id: "123" });
  (main as any).__timelessWindows.entries.get(options.id).context.params =
    runInNewContext('({article_id: "123"})');
  expect(Object.getPrototypeOf(host.get(options.id)!.params)).toBe(
    Object.prototype,
  );
  popup.closed = true;
  vi.advanceTimersByTime(250);
  expect(closed).toHaveBeenCalledExactlyOnceWith(options.id);
  expect(host.get(options.id)).toBeNull();
  unsubscribe();
  expect(vi.getTimerCount()).toBe(0);
});

it("reports blocked popups without retaining the handoff payload", () => {
  const { main, data } = fixture();
  const host = browserWindowHost();
  main.open.mockReturnValue(null);
  expect(() => host.show(options)).toThrow("blocked");
  expect(data.size).toBe(0);
  expect(host.get(options.id)).toBeNull();
});

it("restores article context and title after a reload", () => {
  const { main, data } = fixture();
  main.location.href += "?__tm_window=article-123";
  data.set("timeless.window:article-123", JSON.stringify(options));
  const host = browserWindowHost();
  expect(host.currentWindow).toEqual({
    id: options.id,
    template: "article",
    params: options.params,
  });
  expect(main.document.title).toBe("Article");
});
