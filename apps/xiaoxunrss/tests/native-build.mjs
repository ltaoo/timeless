import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

for (const platform of ["macos", "windows"]) {
  let root;
  const timers = [];
  const context = {
    console: {
      log() {},
      warn() {},
      error(...args) {
        throw Error(args.join(" "));
      },
    },
    setTimeout(callback) {
      timers.push(callback);
      return timers.length;
    },
    clearTimeout() {},
    setInterval() {
      return 0;
    },
    clearInterval() {},
    __nativeBridge_render(node) {
      root = node;
    },
    __nativeBridge_relayout() {},
  };
  const source = readFileSync(
    new URL(`../dist/${platform}/app.js`, import.meta.url),
    "utf8",
  );
  runInNewContext(source, context);
  for (let i = 0; timers.length; i++) {
    assert.ok(i < 100);
    timers.shift()();
  }
  const all = (node) => [node, ...(node.children ?? []).flatMap(all)];
  const nodes = all(root);
  assert.equal(root.attrs.n, "xiaoxunrss-app");
  assert.ok(
    nodes.some((node) => node.type === "text" && node.value === "小讯"),
  );
  assert.ok(
    nodes.some((node) => node.type === "text" && node.value === "XiaoxunRSS"),
  );
  const icon = nodes.find((node) => node.type === "icon");
  assert.equal(icon.size, 36);
  assert.match(icon.svg, /viewBox="0 0 1254 1254"/);
  assert.match(icon.svg, /#2563EB/);
  for (const name of [
    "subscriptions-column",
    "articles-column",
    "reader-column",
    "subscription-tree",
  ])
    assert.ok(
      nodes.some((node) => node.attrs?.n === name),
      `Missing ${name}`,
    );
  const article = nodes.find(
    (node) => node.attrs?.n === "reader-article-content",
  );
  assert.match(article.richText.text, /把选择权交还给自己/);
  assert.ok(
    article.richText.spans.some((span) => span.style["font-weight"] === "700"),
  );
  const list = nodes.find((node) => node.attrs?.n === "article-list-scroll");
  assert.equal(list.type, "list-view-v2");
  assert.equal(list.rowCount, 20);
  assert.equal(list.scrollRequest.top, 10 * 196);
  assert.ok(
    nodes.some((node) => node.type === "text" && node.value === "虚拟文章 500"),
  );
  const tree = nodes.find((node) => node.attrs?.n === "tree-scroll");
  assert.equal(tree.rowCount, 2002);
  assert.ok(
    nodes.some(
      (node) =>
        node.type === "text" && node.value === "本地示例 · 2000 个订阅源",
    ),
  );
  assert.equal(list._rowHeight(0), 196);
  list._renderRow(0);
  list._releaseRow(0);
  list._renderRow(19);
  assert.ok(all(root).some((node) => node.attrs?.n === "article-fixture-508"));
  assert.ok(!all(root).some((node) => node.attrs?.n === "article-fixture-489"));
  list.listeners.scroll({
    scrollTop: 1960,
    clientHeight: 600,
    scrollHeight: 3920,
  });
  list.listeners.scroll({
    scrollTop: 0,
    clientHeight: 600,
    scrollHeight: 3920,
  });
  assert.equal(list.rowCount, 40);
  assert.equal(list.scrollRequest.top, 3920);
  list.listeners.scroll({
    scrollTop: 3920,
    clientHeight: 600,
    scrollHeight: 7840,
  });
  list.listeners.scroll({
    scrollTop: 7240,
    clientHeight: 600,
    scrollHeight: 7840,
  });
  assert.equal(list.rowCount, 60);
  let detail;
  runInNewContext(source, {
    ...context,
    __timelessWindow: {
      id: "article-fixture-500",
      template: "article",
      params: { article_id: "fixture-500" },
    },
    __nativeBridge_window() {
      return '{"value":null}';
    },
    __nativeBridge_render(node) {
      detail = node;
    },
  });
  assert.equal(detail.attrs.n, "article-window");
  assert.ok(
    all(detail).some(
      (node) => node.type === "text" && node.value === "虚拟文章 501",
    ),
  );
  assert.ok(
    !all(detail).some((node) => node.attrs?.n === "subscriptions-column"),
  );
  console.log(
    `${platform}: article 500, 20-row batches, bidirectional loading and virtual rows passed.`,
  );
}
