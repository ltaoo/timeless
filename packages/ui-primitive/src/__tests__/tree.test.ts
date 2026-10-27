import { describe, expect, it, vi } from "vitest";
import { TreeCore } from "@timeless/inner-vm";

import { getPlatform, ref, setPlatform } from "../core";
import { getTreeRuntime, Root, Row, Scroll } from "@/modules/tree";

function make_store() {
  return new TreeCore({
    nodes: [
      {
        key: "folder:f1",
        title: "Folder",
        children: [{ key: "feed:a", title: "Feed" }],
      },
    ],
  });
}

describe("TreePrimitive row hierarchy", () => {
  it("文件行省略空元信息，并复用同一条前后落点指示线", () => {
    const store = make_store();
    const runtime = getTreeRuntime(store);
    const row = Row({ store, runtime, row: store.rows[1], classes: { line: "line", lineBefore: "before", lineAfter: "after" } });
    const indicators = row.children.filter((child) => child.state?.attributes?.n === "tree-drop-indicator");
    expect(indicators).toHaveLength(1);
    expect(row.children.some((child) => child.state?.attributes?.n === "tree-meta")).toBe(false);
    for (const kind of ["before", "after"] as const) {
      runtime.drop_target_.as({ kind, id: "feed:a", parentKey: "folder:f1", index: 0, noop: false });
      expect(indicators[0].state.attributes["data-tree-line"]).toBe(kind);
      expect(indicators[0].state.styleSet).toContain(kind);
    }
    runtime.drop_target_.as(null);
    expect(indicators[0].state.styleSet).toEqual(["line"]);
    row.onUnmounted?.(); store.destroy();
  });

  it("行点击只选中，箭头点击只切换展开状态", () => {
    const store = make_store();
    const runtime = getTreeRuntime(store);
    const folder = Row({ store, runtime, row: store.rows[0] });
    const file = Row({ store, runtime, row: store.rows[1] });
    const caret = folder.children.find((child) => child.state?.attributes?.n === "tree-caret");
    const event = { stopPropagation: vi.fn() } as unknown as MouseEvent;
    try {
      folder.events.onClick?.(event);
      expect([...store.state.selectedKeys]).toEqual(["folder:f1"]);
      expect(store.rows).toHaveLength(2);
      caret.events.onClick?.(event);
      expect(event.stopPropagation).toHaveBeenCalledOnce();
      expect(store.rows).toHaveLength(1);
      folder.events.onClick?.(event);
      expect(store.rows).toHaveLength(1);
      caret.events.onClick?.(event);
      expect(store.rows).toHaveLength(2);
      file.events.onClick?.(event);
      expect([...store.state.selectedKeys]).toEqual(["feed:a"]);
      caret.events.onClick?.(event);
      expect([...store.state.selectedKeys]).toEqual(["feed:a"]);
    } finally {
      folder.onUnmounted?.(); file.onUnmounted?.(); store.destroy();
    }
  });

  it("文件预留箭头列，同层文件和目录对齐；隐藏折叠箭头时不留空列", () => {
    const store = make_store();
    const rows = store.state.rows;
    const views = rows.map((row) => Row({ store, runtime: getTreeRuntime(store), row }));
    try {
      const placeholder = views[1].children.find((child) => child.state?.attributes?.n === "tree-caret-placeholder");
      expect(placeholder?.state.style.visibility).toBe("hidden");
      expect(placeholder?.events.onClick).toBeUndefined();
      expect(views[1].state.style["padding-left"]).toBe("18px");
      const plain = Row({ store, runtime: getTreeRuntime(store), row: rows[1], collapsible: false });
      expect(plain.children.some((child) => child.state?.attributes?.n === "tree-caret-placeholder")).toBe(false);
      plain.onUnmounted?.();
    } finally {
      views.forEach((view) => view.onUnmounted?.());
      store.destroy();
    }
  });

  it.each([18, 24])("引导线以图标中心定位并按 %i px 缩进回退，深层不越过图标", (indent) => {
    const store = make_store();
    const runtime = getTreeRuntime(store);
    for (const depth of [1, 2, 20]) {
      const view = Row({ store, runtime, row: { ...store.state.rows[1], depth, guides: Array(depth).fill(true) }, indent, classes: { guide: "guide" } });
      const icon = view.children.find((child) => child.state?.attributes?.n === "tree-icon");
      expect(icon?.state.style).toMatchObject({ position: "relative", "align-self": "stretch" });
      const guides = icon.children.filter((child) => child.state?.attributes?.n === "tree-guide");
      expect(guides[0].state.style).toEqual({ left: "50%", "margin-left": `${-Math.min(depth * indent, 180) - 0.5}px` });
      expect(guides.every((guide) => parseFloat(guide.state.style["margin-left"]) < -0.5)).toBe(true);
      view.onUnmounted?.();
    }
    store.destroy();
  });

  it("展开、折叠时默认图标和自定义图标回调都取得当前状态", () => {
    const store = make_store();
    const render_icon = vi.fn(() => []);
    try {
      for (const [collapsed, name] of [[false, "folder-open"], [true, "folder"], [false, "folder-open"]] as const) {
        const row = store.state.rows[0];
        const view = Row({ store, runtime: getTreeRuntime(store), row });
        const icon = view.children.find((child) => child.state?.attributes?.n === "tree-icon");
        expect(icon.children[0].state.name).toBe(name);
        const custom = Row({ store, runtime: getTreeRuntime(store), row, renderIcon: render_icon });
        expect(render_icon).toHaveBeenLastCalledWith(row.node, true, collapsed);
        view.onUnmounted?.(); custom.onUnmounted?.();
        store.toggleExpand("folder:f1");
      }
    } finally {
      store.destroy();
    }
  });
});

/** 命中测试用的假 target：只有 `closest` / `getAttribute` 是渲染层会碰的。 */
function hit_target(id: string | null) {
  return {
    target: {
      closest: () =>
        id === null ? null : { getAttribute: () => id },
    },
  } as unknown as MouseEvent;
}

describe("TreePrimitive Root onRowContextMenu", () => {
  it("命中行时回调收到该节点与同一个 event 对象", () => {
    const store = make_store();
    const onRowContextMenu = vi.fn();
    const el = Root({ store, onRowContextMenu });

    const event = hit_target("folder:f1");
    el.events.onContextMenu?.(event);

    expect(onRowContextMenu).toHaveBeenCalledTimes(1);
    const [node, received] = onRowContextMenu.mock.calls[0];
    expect(node).toBe(store.getNode("folder:f1"));
    expect(received).toBe(event);
  });

  it("空白处（closest 命中不到）回调收到 null", () => {
    const store = make_store();
    const onRowContextMenu = vi.fn();
    const el = Root({ store, onRowContextMenu });

    el.events.onContextMenu?.(hit_target(null));

    expect(onRowContextMenu).toHaveBeenCalledTimes(1);
    expect(onRowContextMenu.mock.calls[0][0]).toBeNull();
  });

  it("只给原生 onContextMenu：处理器照旧被调用", () => {
    const store = make_store();
    const raw = vi.fn();
    const el = Root({ store, onContextMenu: raw });

    const event = hit_target("folder:f1");
    el.events.onContextMenu?.(event);

    expect(raw).toHaveBeenCalledTimes(1);
    expect(raw.mock.calls[0][0]).toBe(event);
  });

  it("两个都没给时不挂处理器", () => {
    const el = Root({ store: make_store() });
    expect(el.events.onContextMenu).toBeUndefined();
  });
});

describe("TreePrimitive Scroll maxHeight", () => {
  /** Scroll 只在 render 回调里碰 store / runtime，构造期只用这几个 props。 */
  function scroll_style(maxHeight?: number) {
    return Scroll({
      store: make_store(),
      runtime: {} as never,
      rows: ref([]) as never,
      ...(maxHeight === undefined ? {} : { maxHeight }),
    }).state.style;
  }

  it("默认 / 正数：写成 px 上限", () => {
    expect(scroll_style()).toEqual({ "max-height": "360px" });
    expect(scroll_style(240)).toEqual({ "max-height": "240px" });
  });

  it("0 或负数：显式 none（压住主题自带的 max-height），而不是省略", () => {
    expect(scroll_style(0)).toEqual({ "max-height": "none" });
    expect(scroll_style(-1)).toEqual({ "max-height": "none" });
  });
});

it("挂载后启用拖拽会接入指针会话，禁用时不拦截普通点击", () => {
  const platform = getPlatform();
  const listeners = new Map<string, EventListener>();
  const patch_body = vi.fn();
  setPlatform({
    ...platform,
    addEventListener(name, handler) {
      listeners.set(name, handler);
      return () => listeners.delete(name);
    },
    patchBodyStyle: patch_body,
  });
  const store = make_store();
  const root = Root({ store });
  const begin_drag = vi.spyOn(store, "beginDrag");
  const row = {
    getAttribute: () => "feed:a",
    getBoundingClientRect: () => ({ top: 0, left: 0, width: 100, height: 28 }),
  };
  const target = { closest: (selector: string) => selector === "[data-tree-row-id]" ? row : null };
  const down = { target, button: 0, clientX: 0, clientY: 0 } as unknown as PointerEvent;
  try {
    root.events.onPointerDown?.(down);
    expect(listeners.size).toBe(0);
    expect(patch_body).not.toHaveBeenCalled();
    store.draggable = true;
    root.events.onPointerDown?.(down);
    expect(listeners.has("pointermove")).toBe(true);
    listeners.get("pointermove")?.({ target, clientX: 10, clientY: 10 } as unknown as Event);
    expect(begin_drag).toHaveBeenCalledWith("feed:a");
    store.draggable = false;
    listeners.get("pointerup")?.({ type: "pointerup" } as Event);
    expect(store.state.dragging).toBe(false);
  } finally {
    root.onUnmounted?.();
    store.destroy();
    setPlatform(platform);
  }
});
