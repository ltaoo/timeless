import { expect, it, vi } from "vitest";
import { TreePageModel } from "../../../../apps/web-shadcn/src/examples/simple/pages/tree-model.js";
import { TreePageView } from "../../../../apps/web-shadcn/src/examples/simple/pages/tree-view.js";
import { buildAndRender } from "../renderer";

function all(node: any): any[] { return [node, ...(node.children ?? []).flatMap(all)]; }

it("reuses a file row without stale labels, selection, checkbox state or click targets", () => {
  vi.useFakeTimers();
  const model = TreePageModel();
  const view = TreePageView(model);
  const { dom } = buildAndRender(view);
  const list = all(dom).find((node) => node.attrs?.n === "tree-scroll");
  try {
    model.tree.store.check("button");
    model.tree.store.select("button");
    const first = list._renderRow(2);
    expect(list._releaseRow(2)).toBe(true);
    const next = list._renderRow(3);
    expect(next).toBe(first);
    const row = all(next).find((node) => node.attrs?.["data-tree-row-id"]);
    expect(row.attrs["data-tree-row-id"]).toBe("input");
    expect(row.attrs.title).toBe("Input.ts");
    const checkbox = all(row).find((node) => node.attrs?.role === "checkbox");
    expect(checkbox.attrs["data-tree-check-id"]).toBe("input");
    expect(checkbox.attrs["aria-checked"]).toBe("false");
    row._dispatchNativeEvent("click");
    expect(model.tree.selected.value).toBe("input");
    checkbox._dispatchNativeEvent("click");
    expect(model.tree.store.state.checkedKeys.has("input")).toBe(true);
    expect(model.tree.store.state.checkedKeys.has("button")).toBe(true);
  } finally {
    view.onUnmounted(); model.destroy(); vi.runOnlyPendingTimers(); vi.useRealTimers();
  }
});

it("renders every tree depth as a sibling ListViewV2 row with padding, and requests only visible rows", () => {
  vi.useFakeTimers();
  const model = TreePageModel();
  const view = TreePageView(model);
  const { dom } = buildAndRender(view);
  const find_list = () => all(dom).find((node) => node.attrs?.n === "tree-scroll");
  try {
    const list = find_list();
    expect(list.type).toBe("list-view-v2");
    const rows = [0, 1, 2].map((index) => list._renderRow(index));
    expect(list.children).toEqual(rows);
    rows.forEach((wrapper, depth) => {
      expect(wrapper.parentNode).toBe(list);
      const tree_rows = all(wrapper).filter((node) => node.attrs?.["data-tree-row-id"]);
      expect(tree_rows).toHaveLength(1);
      expect(tree_rows[0].style["padding-left"]).toBe(`${depth * 18}px`);
    });
    all(dom).find((node) => node.attrs?.n === "tree-large")._dispatchNativeEvent("click");
    vi.runOnlyPendingTimers();
    const large = find_list();
    expect(large.rowCount).toBe(10100);
    expect(large.children.length).toBeLessThan(40);
    const last = large._renderRow(10099);
    expect(all(last).filter((node) => node.attrs?.["data-tree-row-id"])).toHaveLength(1);
    expect(last.parentNode).toBe(large);
    large._releaseRow(10099);
    expect(large.children).not.toContain(last);
  } finally {
    view.onUnmounted(); model.destroy(); vi.runOnlyPendingTimers(); vi.useRealTimers();
  }
});

it("handles delegated context menus, checkboxes and a pointer-transparent ghost with native targets", () => {
  vi.useFakeTimers();
  const model = TreePageModel();
  const view = TreePageView(model);
  const { dom } = buildAndRender(view);
  view.onMounted({ target: view.$elm });
  const find = (name: string) => all(dom).find((node) => node.attrs?.n === name);
  const list = find("tree-scroll");
  const row = (index: number) => {
    const wrapper = list._renderRow(index);
    vi.runOnlyPendingTimers();
    return all(wrapper).find((node) => node.attrs?.["data-tree-row-id"]);
  };
  try {
    const source = row(2), archive = row(9);
    source._getBoundingClientRect = () => ({ top: 56, left: 0, width: 500, height: 28 });
    archive._getBoundingClientRect = () => ({ top: 252, left: 0, width: 500, height: 28 });
    const checkbox = all(source).find((node) => node.attrs?.role === "checkbox");
    checkbox._dispatchNativeEvent("click");
    expect(checkbox.attrs["aria-checked"]).toBe("true");
    expect(model.checked.value).toContain("已勾选 1 项");
    expect(model.tree.selected.value).toBeNull();
    source._dispatchNativeEvent("contextmenu", { clientX: 120, clientY: 60 });
    expect(model.tree.selected.value).toBe("button");
    model.context.hide({ reason: "test" });
    source._dispatchNativeEvent("pointerdown", { button: 0, clientX: 10, clientY: 60 });
    archive._dispatchNativeEvent("pointermove", { clientX: 20, clientY: 266 });
    expect(model.tree.store.state.dragging).toBe(true);
    const ghost = find("tree-ghost");
    expect(ghost.type, JSON.stringify(ghost.style)).toBe("floating");
    expect(ghost.kind).toBe("fixed");
    expect(ghost.style["pointer-events"]).toBe("none");
    expect(ghost.style.left).toBe("10px");
    expect(model.tree.store.state.dropTarget?.kind).toBe("into");
    archive._dispatchNativeEvent("pointerup", { clientX: 20, clientY: 266 });
    expect(model.tree.get_node("button")?.parent_key).toBe("archive");
    expect(find("tree-ghost")).toBeUndefined();
  } finally {
    view.onUnmounted(); model.destroy(); vi.runOnlyPendingTimers(); vi.useRealTimers();
  }
});
