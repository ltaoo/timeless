import { expect, it, vi } from "vitest";
import { ApplicationModel, ArticleWindowModel } from "../src/model.js";
import { ApplicationView } from "../src/view.js";
import { readFileSync } from "node:fs";
import logo from "../assets/logo.json";
import config from "../.tm.json";
import { articles, subscriptions } from "../src/sample-data.js";
import * as large_data from "../src/data.js";

it("opens the right-clicked article without changing selection, and reuses its window", async () => {
  const show = vi.fn().mockResolvedValue(undefined);
  const windows = new Map();
  const app = {
    getWindow: (id) => windows.get(id),
    createWindow: vi.fn((options) => {
      const window = { show };
      windows.set(options.id, window);
      return window;
    }),
  };
  const model = ApplicationModel({ articles, subscriptions, app });
  const selected = model.state.value.article;
  model.open_article_menu("walk-without-phone", {
    clientX: 0,
    clientY: 0,
    preventDefault() {},
    stopPropagation() {},
  });
  expect(model.article_menu.state.items[3].label).toBe("在新窗口打开");
  expect(model.state.value.read).not.toContain("walk-without-phone");
  expect(await model.open_article_window("walk-without-phone")).toBe(true);
  expect(app.createWindow).toHaveBeenCalledWith(
    expect.objectContaining({
      template: "article",
      id: "article-walk-without-phone",
      params: { article_id: "walk-without-phone" },
    }),
  );
  expect(model.state.value.article).toBe(selected);
  expect(model.state.value.read).toContain("walk-without-phone");
  await model.open_article_window("walk-without-phone");
  expect(app.createWindow).toHaveBeenCalledOnce();
  expect(show).toHaveBeenCalledTimes(2);
  model.destroy();
});

it("shows creation failures and leaves failed articles unread", async () => {
  const model = ApplicationModel({
    articles,
    subscriptions,
    app: {
      getWindow: () => null,
      createWindow() {
        return { show: () => Promise.reject(Error("blocked")) };
      },
    },
  });
  const view = ApplicationView(model);
  expect(await model.open_article_window("walk-without-phone")).toBe(false);
  expect(model.state.value.read).not.toContain("walk-without-phone");
  expect(model.window_error.value).toContain("blocked");
  const all = (node) => [
    node,
    ...(node.children ?? []).flatMap((child) => (child ? all(child) : [])),
  ];
  expect(
    all(view).find((node) => node.state?.attributes?.n === "window-open-error")
      ?.state.attributes.role,
  ).toBe("alert");
  expect(
    ArticleWindowModel({ article_id: "walk-without-phone", articles })
      .article_title,
  ).toBe(articles.find((item) => item.id === "walk-without-phone").title);
  expect(() => ArticleWindowModel({ article_id: "missing", articles })).toThrow(
    "文章不存在",
  );
  model.destroy();
  view.destroy();
});

it("shares the requested application identity and logo across the three entries", () => {
  const model = ApplicationModel({ articles, subscriptions });
  expect(model).toMatchObject({ title: "小讯", name: "XiaoxunRSS" });
  expect(config.app.identifier).toBe("com.funzm.xiaoxunrss");
  expect(logo.attrs.viewBox).toBe("0 0 1254 1254");
  expect(logo.children.some((node) => node.attrs.fill === "#2563EB")).toBe(
    true,
  );
  const png = readFileSync(new URL("../assets/logo.png", import.meta.url));
  expect(png.readUInt32BE(16)).toBe(1024);
  expect(png.readUInt32BE(20)).toBe(1024);
  model.destroy();
});

it("context actions use the clicked source or article without marking it read on right click", () => {
  const model = ApplicationModel({ articles, subscriptions });
  const event = {
    clientX: 80,
    clientY: 120,
    preventDefault: vi.fn(),
    stopPropagation: vi.fn(),
  };
  const original = model.state.value.article;
  expect(model.open_source_menu("engineering", event)).toBe(true);
  expect(model.source_menu.menu.state.open).toBe(true);
  expect(model.state.value.source).toBe("all");
  model.source_menu.state.items[1].click();
  expect(model.state.value.read).toEqual(
    expect.arrayContaining(["small-software", "native-boundaries"]),
  );
  expect(model.source_menu.menu.state.open).toBe(false);
  model.open_source_menu("engineering", event);
  model.source_menu.state.items[2].click();
  expect(model.state.value.read).not.toContain("small-software");
  model.open_article_menu("walk-without-phone", event);
  expect(model.state.value.article).toBe(original);
  expect(model.state.value.read).not.toContain("walk-without-phone");
  model.article_menu.state.items[1].click();
  expect(model.state.value.read).toContain("walk-without-phone");
  model.open_article_menu("walk-without-phone", event);
  model.article_menu.state.items[2].click();
  expect(model.state.value.read).not.toContain("walk-without-phone");
  model.open_article_menu("walk-without-phone", event);
  model.article_menu.state.items[0].click();
  expect(model.state.value.article).toBe("walk-without-phone");
  expect(model.state.value.read).toContain("walk-without-phone");
  model.open_source_menu("reading", event);
  expect(model.source_menu.state.items[1].state.disabled).toBe(true);
  model.source_menu.state.items[0].click();
  expect(model.state.value.source).toBe("reading");
  expect(model.empty.value).toBe(true);
  expect(model.open_article_menu("walk-without-phone", event)).toBe(false);
  expect(model.open_source_menu("missing", event)).toBe(false);
  expect(model.source_menu.menu.state.open).toBe(false);
  expect(event.preventDefault).toHaveBeenCalled();
  model.destroy();
});

it("filters sources and folders, opens articles and tracks session read state", () => {
  const model = ApplicationModel({ articles, subscriptions });
  expect(model.article_rows.value).toHaveLength(6);
  expect(model.content.value).toContain("<blockquote");
  expect(model.content.value).toContain("<ul");
  model.tree.select("engineering");
  expect(model.source_title.value).toBe("开发周刊");
  expect(model.article_rows.value.map((article) => article.id)).toEqual([
    "small-software",
    "native-boundaries",
  ]);
  expect(model.article_title.value).toBe("小软件的快乐：先把一件事做好");
  expect(model.select_article("native-boundaries")).toBe(true);
  expect(model.article_rows.value[1]).toMatchObject({
    selected: true,
    unread: "",
  });
  expect(model.content.value).toContain("Model → View → Primitive → Host");
  model.select_source("create");
  expect(model.article_rows.value).toHaveLength(5);
  expect(model.state.value.article).toBe("native-boundaries");
  model.tree.collapse("create");
  expect(model.state.value.article).toBe("native-boundaries");
  expect(model.select_article("walk-without-phone")).toBe(false);
  expect(model.select_source("unknown")).toBe(false);
  model.select_source("reading");
  expect(model.empty.value).toBe(true);
  expect(model.state.value.article).toBeNull();
  expect(model.content.value).not.toContain("Model → View");
  expect(model.article_title.value).toBe("这里还没有文章");
  model.select_source("all");
  expect(model.article_rows.value).toHaveLength(6);
  expect(
    model.article_rows.value.filter((article) => article.selected),
  ).toHaveLength(1);
  model.destroy();
});

it("starts the main application with 2000 subscriptions and 10000 articles", () => {
  const model = ApplicationModel(large_data);
  expect(model.subscription_summary).toBe("本地示例 · 2000 个订阅源");
  expect(model.tree.state.value.total_rows).toBe(2002);
  expect(model.article_rows.value).toHaveLength(20);
  expect(model.article_title.value).toBe("虚拟文章 500");
  expect(model.state.value).toMatchObject({
    start: 489,
    end: 509,
    article: "fixture-499",
  });
  expect(model.source_title.value).toBe("加载更多");
  model.select_article("fixture-9999");
  expect(model.article_title.value).toBe("虚拟文章 10000");
  model.select_source("feed-1999");
  expect(model.article_rows.value).toHaveLength(5);
  expect(model.state.value.article).toBe("fixture-9999");
  model.destroy();
});

it("loads twenty rows in either direction and preserves the visible anchor when prepending", () => {
  const model = ApplicationModel(large_data);
  const setScrollTop = vi.fn();
  const unbind = model.bind_article_list({ setScrollTop });
  expect(setScrollTop).toHaveBeenLastCalledWith(10 * 196);
  model.on_article_scroll({
    scrollTop: 10 * 196,
    clientHeight: 600,
    scrollHeight: 20 * 196,
  });
  model.tree.store.clickNode("large-folder");
  model.on_article_scroll({
    scrollTop: 0,
    clientHeight: 600,
    scrollHeight: 20 * 196,
  });
  expect(model.state.value).toMatchObject({
    start: 469,
    end: 509,
    article: "fixture-499",
  });
  expect(model.article_rows.value).toHaveLength(40);
  expect(setScrollTop).toHaveBeenLastCalledWith(20 * 196);
  expect(model.article_rows.value[20].id).toBe("fixture-489");
  model.on_article_scroll({
    scrollTop: 20 * 196,
    clientHeight: 600,
    scrollHeight: 40 * 196,
  });
  const bottom = 40 * 196 - 600;
  model.on_article_scroll({
    scrollTop: bottom,
    clientHeight: 600,
    scrollHeight: 40 * 196,
  });
  expect(model.state.value).toMatchObject({ start: 469, end: 529 });
  expect(model.article_rows.value).toHaveLength(60);
  expect(setScrollTop).toHaveBeenCalledTimes(3);
  model.on_article_scroll({
    scrollTop: bottom,
    clientHeight: 600,
    scrollHeight: 60 * 196,
  });
  expect(model.article_rows.value).toHaveLength(60);
  while (model.load_more("before")) {}
  expect(model.state.value.start).toBe(0);
  const ids = model.article_rows.value.map((article) => article.id);
  expect(new Set(ids).size).toBe(ids.length);
  expect(model.load_more("before")).toBe(false);
  model.select_article("fixture-9999");
  expect(model.state.value.end).toBe(10000);
  expect(model.load_more("after")).toBe(false);
  model.select_source("feed-1999");
  expect(model.article_rows.value).toHaveLength(5);
  expect(model.list_count.value).toBe("已加载 5 / 5 篇");
  unbind();
  model.destroy();
  expect(model.load_more("after")).toBe(false);
});
