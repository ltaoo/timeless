import { afterEach, expect, it, vi } from "vitest";
import { createRpcClient } from "../src/rpc.js";
import { RpcApplicationModel } from "../src/rpc-model.js";

afterEach(() => vi.useRealTimers());

it("encodes RPC requests, supports concurrent replies and rejects errors", async () => {
  const calls = [];
  const rpc = createRpcClient((input, reply) =>
    calls.push({ input: JSON.parse(input), reply }),
  );
  const first = rpc.call("reader.snapshot");
  const second = rpc.call("articles.get", { article_id: "go-article-0" });
  expect(calls.map((call) => call.input)).toEqual([
    { method: "reader.snapshot", params: {} },
    { method: "articles.get", params: { article_id: "go-article-0" } },
  ]);
  calls[1].reply('{"result":{"id":"go-article-0"}}', null);
  calls[0].reply('{"result":{"articles":[]}}', null);
  expect(await second).toEqual({ id: "go-article-0" });
  expect(await first).toEqual({ articles: [] });
  for (const [output, error, expected] of [
    ['{"error":"unknown method"}', null, "unknown method"],
    [null, "cannot load library", "cannot load library"],
    ["{", null, /JSON/],
    ["null", null, "Invalid RPC response"],
    ["{}", null, "no result"],
  ]) {
    const pending = rpc.call("invalid");
    const assertion = expect(pending).rejects.toThrow(expected);
    calls.at(-1).reply(output, error);
    await assertion;
  }
  rpc.destroy();
  await expect(rpc.call("closed")).rejects.toThrow("closed");
  await expect(createRpcClient(null).call("missing")).rejects.toThrow("macOS");
});

it("times out, rejects pending calls on disposal and ignores late replies", async () => {
  vi.useFakeTimers();
  let reply;
  const rpc = createRpcClient((_, callback) => {
    reply = callback;
  });
  const timed_out = expect(rpc.call("slow")).rejects.toThrow("timed out");
  vi.advanceTimersByTime(10000);
  await timed_out;
  reply('{"result":1}', null);
  const disposed = expect(rpc.call("slow")).rejects.toThrow("closed");
  rpc.destroy();
  await disposed;
  reply('{"result":2}', null);
  expect(vi.getTimerCount()).toBe(0);
});

function app(template = "main") {
  return {
    currentWindow: { template, params: { article_id: "go-article-0" } },
    destroy: vi.fn(),
  };
}

it.each(["Go", "Swift", "Rust"])(
  "loads a %s snapshot and identifies the backend",
  async (backend) => {
    const call = vi.fn().mockResolvedValue({
      subscriptions: [
        { key: "all", title: "加载更多" },
        { key: "feed", title: "RSS" },
      ],
      articles: [
        { id: "article-0", source: "feed", title: `${backend} article` },
      ],
    });
    const model = RpcApplicationModel({
      backend,
      app: app(),
      rpc: { call, destroy() {} },
    });
    expect(model.message.value).toContain(backend);
    await model.load();
    expect(call).toHaveBeenCalledWith("reader.snapshot");
    expect(model.ready.value).toBe(true);
    expect(model.reader.subscription_summary).toBe(
      `${backend} RPC 示例 · 1 个订阅源`,
    );
    model.destroy();
  },
);

it("loads the requested article through RPC for a separate window", async () => {
  const call = vi.fn().mockResolvedValue({
    id: "go-article-0",
    title: "Go article",
    content: "Go content",
  });
  const rpc = { call, destroy: vi.fn() };
  const windows = app("article");
  const model = RpcApplicationModel({ app: windows, rpc });
  expect(model.ready.value).toBe(false);
  await model.load();
  expect(call).toHaveBeenCalledWith("articles.get", {
    article_id: "go-article-0",
  });
  expect(model.ready.value).toBe(true);
  expect(model.reader.article_title).toBe("Go article");
  model.destroy();
  model.destroy();
  expect(rpc.destroy).toHaveBeenCalledOnce();
  expect(windows.destroy).toHaveBeenCalledOnce();
});

it("reports loading errors and ignores results after closing the window", async () => {
  const model = RpcApplicationModel({
    app: app(),
    rpc: { call: () => Promise.reject(Error("Go unavailable")), destroy() {} },
  });
  await model.load();
  expect(model.failed.value).toBe(true);
  expect(model.message.value).toContain("Go unavailable");
  model.destroy();
  let resolve;
  const closed = RpcApplicationModel({
    app: app(),
    rpc: {
      call: () =>
        new Promise((done) => {
          resolve = done;
        }),
      destroy() {},
    },
  });
  const pending = closed.load();
  closed.destroy();
  resolve({ articles: [], subscriptions: [] });
  await pending;
  expect(closed.reader).toBeNull();
});
