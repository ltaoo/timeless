import { expect, it, vi } from "vitest";
import { TreePageModel } from "../src/examples/simple/pages/tree-model.js";

function action(model, key) {
  model.actions.find((item) => item.key === key).store.click();
}

it("searches with ancestors, restores expansion and retains moved nodes across searches", async () => {
  vi.useFakeTimers();
  const model = TreePageModel();
  try {
    expect(model.tree.rows.value).toHaveLength(10);
    expect(model.move_disabled.value).toBe(true);
    model.tree.collapse("components");
    model.search.setValue("Tree.ts");
    expect(model.tree.rows.value.map((node) => node.key)).toEqual([
      "workspace",
      "components",
      "tree",
    ]);
    expect(model.move_disabled.value).toBe(true);
    model.search.setValue("");
    expect(model.tree.rows.value.some((node) => node.key === "tree")).toBe(
      false,
    );
    model.tree.expand("components");
    model.tree.select("button");
    expect(model.selection.value).toBe("Timeless / 组件 / Button.ts");
    expect(model.move_disabled.value).toBe(false);
    model.move.click();
    await Promise.resolve();
    expect(model.selection.value).toBe("归档 / Button.ts");
    expect(model.move_disabled.value).toBe(true);
    model.search.setValue("Button.ts");
    expect(model.tree.rows.value.map((node) => node.key)).toEqual([
      "archive",
      "button",
    ]);
    model.search.setValue("");
    expect(model.tree.get_node("button").parent_key).toBe("archive");
    action(model, "reset");
    expect(model.tree.get_node("button").parent_key).toBe("components");
    expect(model.selection.value).toBe("尚未选择");
  } finally {
    model.destroy();
    vi.runAllTimers();
    vi.useRealTimers();
  }
});

it("loads a large tree on demand and restores the small example", () => {
  vi.useFakeTimers();
  const model = TreePageModel();
  try {
    action(model, "large");
    expect(model.tree.rows.value).toHaveLength(10100);
    model.search.setValue("10000");
    expect(model.tree.rows.value.map((node) => node.key)).toEqual([
      "folder-99",
      "file-99-99",
    ]);
    action(model, "reset");
    expect(model.search.value).toBe("");
    expect(model.tree.rows.value).toHaveLength(10);
    action(model, "collapse");
    expect(model.tree.rows.value).toHaveLength(2);
    action(model, "expand");
    expect(model.tree.rows.value).toHaveLength(10);
  } finally {
    model.destroy();
    vi.runAllTimers();
    vi.useRealTimers();
  }
});
