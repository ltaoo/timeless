import assert from "node:assert/strict";
import { test } from "vitest";
import { ref } from "@timeless/inner-reactive";
import {
  TreeModel,
  TreeStructureModel,
  TreePagesModel,
  mergeTreePage,
} from "../tree";

const keys = (rows) => Array.from(rows, (row) => row.key);
const folders = [
  {
    key: "a",
    title: "Alpha",
    container: true,
    children: [
      {
        key: "b",
        title: "Beta",
        container: true,
        children: [
          { key: "one", title: "One", kind: "article" },
          { key: "two", title: "Two", kind: "article" },
        ],
      },
    ],
  },
  { key: "z", title: "Zulu", container: true, children: [] },
];

test("结构模型修复缺失父节点和环，重复 key 不重复展示，输入不被修改", () => {
  const input = [
    { key: "a", parent_key: "b", container: true },
    { key: "b", parent_key: "a", container: true },
    { key: "orphan", parent_key: "missing" },
    { key: "self", parent_key: "self", container: true },
    { key: "a" },
  ];
  const before = JSON.stringify(input),
    tree = TreeStructureModel.from_rows(input);
  assert.equal(tree.ordered.length, 4);
  assert.equal(new Set(keys(tree.visible_rows())).size, 4);
  assert.equal(tree.get_path("orphan").length, 1);
  assert.equal(tree.get_path("self").length, 1);
  assert.equal(JSON.stringify(input), before);
  const cyclic = { key: "cycle", container: true, children: [] };
  cyclic.children.push(cyclic);
  assert.equal(TreeStructureModel([cyclic]).ordered.length, 1);
});

test("三种筛选策略分别保留祖先、保留子树和平铺命中项，同级排序不打散层级", () => {
  const tree = TreeStructureModel(folders);
  assert.deepEqual(keys(tree.project({ query: "one" }).ordered), [
    "a",
    "b",
    "one",
  ]);
  assert.deepEqual(keys(tree.project({ query: "alpha" }).ordered), ["a"]);
  assert.deepEqual(
    keys(tree.project({ query: "alpha", mode: "include_descendants" }).ordered),
    ["a", "b", "one", "two"],
  );
  const flat = tree.project({ query: "one", mode: "flat" });
  assert.deepEqual(keys(flat.nodes), ["one"]);
  assert.equal(flat.nodes[0].container, false);
  assert.equal(flat.nodes[0].parent_key, null);
  const sorted = tree.project({
    compare: (a, b) => b.title.localeCompare(a.title),
  });
  assert.deepEqual(keys(sorted.nodes), ["z", "a"]);
  assert.deepEqual(keys(sorted.get_children("b")), ["two", "one"]);
  assert.deepEqual(keys(tree.get_children("b")), ["one", "two"]);
});

test("分页窗口补齐祖先，空容器与未加载容器保持区别，计数和实体身份不被重算", () => {
  const tree = TreeStructureModel([
    { ...folders[0], count: 1200 },
    { key: "pin", entity_key: "one", title: "One" },
    { key: "unloaded", container: true, children_state: "unloaded" },
  ]);
  const projected = tree.project({ keys: new Set(["two"]) });
  assert.deepEqual(keys(projected.ordered), ["a", "b", "two"]);
  assert.equal(projected.nodes[0].count, 1200);
  assert.equal(tree.get_node("pin").entity_key, "one");
  assert.equal(tree.get_node("unloaded").children_state, "unloaded");
  assert.deepEqual(tree.get_node("unloaded").children, []);
});

test("深层坏数据的路径、遍历和过滤不依赖递归调用栈", () => {
  const tree = TreeStructureModel.from_rows(
    Array.from({ length: 5000 }, (_, i) => ({
      key: String(i),
      title: String(i),
      parent_key: i ? String(i - 1) : null,
      container: true,
    })),
  );
  assert.equal(tree.get_path("4999").length, 5000);
  assert.equal(tree.get_descendants("0").length, 4999);
  assert.equal(tree.project({ query: "4999" }).visible_rows().length, 5000);
});

test("本地树先展开再分页，祖先上下文不占行数，搜索/筛选/排序重置分页", async () => {
  const tree = TreeModel({
    nodes: folders,
    default_expanded: "all",
    page_size: 2,
    draggable: true,
  });
  assert.deepEqual(keys(tree.rows.value), ["a", "b"]);
  assert.equal(tree.state.value.pages, 3);
  tree.load_next();
  assert.deepEqual(keys(tree.rows.value), ["one", "two"]);
  assert.deepEqual(keys(tree.get_path("two")), ["a", "b", "two"]);
  assert.deepEqual(keys(tree.nodes.value), ["a"]);
  assert.equal(tree.store.draggable, false);
  tree.search("one");
  assert.equal(tree.state.value.page, 1);
  tree.load_next();
  assert.deepEqual(keys(tree.rows.value), ["one"]);
  tree.search("");
  tree.set_sort("name_desc");
  assert.equal(tree.state.value.page, 1);
  assert.equal(tree.rows.value[0].key, "z");
  tree.set_sort(null);
  tree.set_filter((node) => node.key === "two");
  assert.equal(tree.state.value.total_rows, 3);
  tree.set_filter(null);
  assert.equal(await tree.reveal("two"), true);
  assert.equal(tree.state.value.page, 2);
  tree.collapse("a");
  assert.deepEqual(keys(tree.rows.value), ["a", "z"]);
  assert.equal(tree.state.value.pages, 1);
  tree.destroy();
});

test("搜索自动展开只作用于搜索期间，清空后恢复折叠，父节点可独立选择", () => {
  const events = [],
    tree = TreeModel({
      nodes: folders,
      on_expansion_change: (...args) => events.push(args),
    });
  assert.deepEqual(keys(tree.rows.value), ["a", "z"]);
  tree.search("one");
  assert.deepEqual(keys(tree.rows.value), ["a", "b", "one"]);
  tree.collapse("a");
  assert.deepEqual(keys(tree.rows.value), ["a"]);
  tree.search("");
  assert.deepEqual(keys(tree.rows.value), ["a", "z"]);
  assert.deepEqual(events, []);
  tree.expand("a");
  assert.equal(tree.select("a"), true);
  assert.equal(tree.selected.value, "a");
  assert.equal(tree.state.value.selected, "a");
  assert.deepEqual(events, [["a", true]]);
  tree.destroy();
});

test("受控展开状态回填不触发保存，新增目录沿用策略，销毁后释放输入订阅", () => {
  const input = ref(folders),
    collapsed = ref({ a: true }),
    calls = [];
  const baseline = input._deps.length;
  const tree = TreeModel({
    nodes: input,
    collapsed,
    on_expansion_change(key, open) {
      calls.push([key, open]);
      collapsed.set({ ...collapsed.value, [key]: !open });
    },
  });
  assert.deepEqual(keys(tree.rows.value), ["a", "z"]);
  collapsed.set({ b: true });
  assert.deepEqual(keys(tree.rows.value), ["a", "b", "z"]);
  assert.deepEqual(calls, []);
  tree.store.expand("b");
  assert.deepEqual(calls, [["b", true]]);
  assert.deepEqual(keys(tree.rows.value), ["a", "b", "one", "two", "z"]);
  input.set([
    ...folders,
    { key: "new", container: true, children: [{ key: "child" }] },
  ]);
  assert(tree.store.rows.some((row) => row.node.key === "child"));
  tree.collapse_all();
  assert.equal(tree.rows.value.length, 3);
  tree.expand_all();
  assert.equal(tree.rows.value.length, 7);
  tree.destroy();
  tree.destroy();
  assert.equal(input._deps.length, baseline);
  assert.equal(collapsed._deps.length, 0);
});

test("选中项在数据迟到后展开祖先，外部清除不回调业务，禁止选择节点不改变选择", () => {
  const input = ref([]),
    selected = ref("one"),
    calls = [];
  const tree = TreeModel({
    nodes: input,
    selected,
    on_select: (key) => calls.push(key),
  });
  input.set(folders);
  assert.deepEqual(keys(tree.rows.value), ["a", "b", "one", "two", "z"]);
  assert(tree.store.state.selectedKeys.has("one"));
  selected.set(null);
  assert.equal(tree.store.state.selectedKeys.size, 0);
  input.set([
    { key: "locked", selectable: false },
    { key: "disabled", disabled: true },
  ]);
  tree.store.select("locked");
  assert.equal(tree.selected.value, null);
  assert.equal(tree.store.state.selectedKeys.size, 0);
  assert.equal(tree.select("disabled"), false);
  assert.deepEqual(calls, []);
  tree.destroy();
});

test("远程分页保持服务端结果和顺序，向前/向后加载分别保留另一端游标", async () => {
  const requests = [];
  const tree = TreeModel({
    source: {
      async load(options) {
        requests.push(options);
        const key = options.reset
          ? "middle"
          : options.before
            ? "first"
            : "last";
        return {
          nodes: [
            { key: "folder", title: "Folder", container: true, count: 1000 },
            { key, parent_key: "folder", title: "服务器匹配结果" },
          ],
          row_keys: [key],
          total_rows: 1000,
          has_more: key !== "last",
          next_cursor: key,
          has_previous: key !== "first",
          previous_cursor: key,
        };
      },
    },
    default_expanded: "all",
  });
  await tree.search("URL中的关键词");
  assert.deepEqual(keys(tree.rows.value), ["middle"]);
  assert.deepEqual(
    Array.from(tree.store.rows, (row) => row.node.key),
    ["folder", "middle"],
  );
  assert.equal(tree.state.value.total_rows, 1000);
  await tree.load_previous();
  assert.equal(requests.at(-1).page.previous_cursor, "middle");
  await tree.load_next();
  assert.equal(requests.at(-1).page.next_cursor, "middle");
  assert.deepEqual(keys(tree.get_children("folder")), [
    "first",
    "middle",
    "last",
  ]);
  assert.equal(tree.set_sort("name"), false);
  assert.equal(tree.set_filter({ tag: "x" }), false);
  assert.equal(requests.length, 3);
  tree.destroy();
});

test("远程搜索丢弃旧响应，失败可重试，销毁后响应不更新状态", async () => {
  const requests = [];
  const tree = TreeModel({
    source: {
      load(options) {
        return new Promise((resolve, reject) =>
          requests.push({ options, resolve, reject }),
        );
      },
    },
  });
  const old = tree.search("old");
  await Promise.resolve();
  const newer = tree.search("new");
  await Promise.resolve();
  const payload = (key) => ({
    nodes: [{ key, title: key }],
    row_keys: [key],
    total_rows: 1,
  });
  requests[1].resolve(payload("new"));
  await newer;
  requests[0].resolve(payload("old"));
  await old;
  assert.deepEqual(keys(tree.rows.value), ["new"]);
  const failure = tree.refresh();
  await Promise.resolve();
  requests[2].reject(new Error("offline"));
  await failure;
  assert.equal(tree.state.value.error, "offline");
  const retry = tree.retry();
  await Promise.resolve();
  requests[3].resolve(payload("retry"));
  await retry;
  assert.equal(tree.state.value.error, "");
  const late = tree.refresh();
  await Promise.resolve();
  tree.destroy();
  requests[4].resolve(payload("late"));
  await late;
  assert.deepEqual(keys(tree.rows.value), ["retry"]);
});

test("分页合并去重并保留另一端游标，并发加载只发一次请求", async () => {
  const previous = {
    rows: ["b", "c"],
    next_cursor: "c",
    has_more: true,
    previous_cursor: "b",
    has_previous: true,
  };
  const merged = mergeTreePage(
    previous,
    { rows: ["a", "b"], previous_cursor: "a", has_previous: false },
    { reset: false, before: true },
  );
  assert.deepEqual(merged.rows, ["a", "b", "c"]);
  assert.equal(merged.next_cursor, "c");
  let page = previous,
    resolve,
    count = 0;
  const pager = TreePagesModel({
    get_page: () => page,
    set_page: (next) => {
      page = next;
    },
    request: () => {
      count++;
      return new Promise((done) => {
        resolve = done;
      });
    },
    apply: (result) => {
      page = mergeTreePage(page, result, { reset: false });
    },
  });
  const load = pager.load_next();
  void pager.load_next();
  await Promise.resolve();
  assert.equal(count, 1);
  resolve({ rows: ["c", "d"], has_more: false });
  await load;
  assert.deepEqual(page.rows, ["b", "c", "d"]);
  pager.destroy();
});

test("数据源支持的筛选和排序发往服务端，定位未加载节点携带锚点，展开刷新完整查询", async () => {
  const calls = [];
  const tree = TreeModel({
    page_size: 25,
    source: {
      capabilities: { filter: true, sort: true },
      async load(options) {
        calls.push(options);
        return {
          nodes: [
            { key: "f", container: true, children_state: "partial" },
            { key: options.anchor || "one", parent_key: "f" },
          ],
          row_keys: ["f", options.anchor || "one"],
          meta: { count: 100 },
        };
      },
    },
  });
  await tree.refresh();
  await tree.set_sort("name_desc");
  await tree.set_filter({ tag: "tech" });
  assert.equal(calls.at(-1).sort, "name_desc");
  assert.deepEqual(calls.at(-1).filter, { tag: "tech" });
  assert.equal(calls.at(-1).limit, 25);
  assert.equal(tree.state.value.meta.count, 100);
  assert.equal(await tree.reveal("target"), true);
  assert.equal(calls.at(-1).anchor, "target");
  await tree.collapse("f");
  assert.deepEqual(Array.from(calls.at(-1).collapsed), ["f"]);
  await tree.expand("f");
  assert.deepEqual(Array.from(calls.at(-1).collapsed), []);
  assert.equal(tree.get_node("f").children_state, "partial");
  tree.destroy();
});

test("移动失败恢复输入快照，搜索期间禁用拖拽，销毁后移动响应不重新构造树", async () => {
  let reject;
  const tree = TreeModel({
    nodes: folders,
    draggable: true,
    default_expanded: "all",
    on_move: () =>
      new Promise((_resolve, fail) => {
        reject = fail;
      }),
  });
  const move = tree.store.props.onMove({}, {});
  tree.store.setNodes([{ key: "optimistic" }]);
  reject(new Error("failed"));
  await move;
  assert.equal(tree.store.getNode("optimistic"), null);
  assert(tree.store.getNode("a"));
  assert.equal(tree.state.value.error, "failed");
  tree.search("one");
  assert.equal(tree.store.draggable, false);
  tree.search("");
  assert.equal(tree.store.draggable, true);
  const late = tree.store.props.onMove({}, {});
  tree.destroy();
  reject(new Error("late"));
  await late;
});
