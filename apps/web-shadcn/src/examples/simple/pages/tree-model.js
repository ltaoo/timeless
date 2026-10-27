import { computed, ref, TreeModel, vm } from "@timeless/timeless";

function demo_nodes() {
  return [
    {
      key: "workspace",
      title: "Timeless",
      children: [
        {
          key: "components",
          title: "组件",
          children: [
            { key: "button", title: "Button.ts" },
            { key: "input", title: "Input.ts" },
            { key: "tree", title: "Tree.ts" },
          ],
        },
        {
          key: "guides",
          title: "使用指南",
          children: [
            { key: "start", title: "快速开始.md" },
            { key: "theme", title: "主题设计.md" },
          ],
        },
        { key: "readme", title: "README.md" },
      ],
    },
    { key: "archive", title: "归档", children: [] },
  ];
}

export function TreePageModel() {
  const nodes = ref(demo_nodes());
  const search = new vm.InputCore({
    defaultValue: "",
    placeholder: "搜索文件或目录",
    allowClear: true,
  });
  const query = ref("");
  const status = ref("点击文件查看完整路径，或将选中的文件移到归档。");
  const checked = ref("尚未勾选");
  const tree = TreeModel({
    nodes,
    query,
    default_expanded: "all",
    draggable: true,
    checkable: true,
    on_move(info) {
      nodes.set(info.tree.children);
      status.set(
        `已移动「${info.node.title}」到「${info.to.parentKey ? tree.get_node(info.to.parentKey)?.title : "根级"}」。`,
      );
    },
  });
  const stop_search = search.onChange((value) => query.set(value ?? ""));
  const stop_tree = tree.store.onStateChange((state) => checked.set(
    state.checkedKeys.size || state.halfCheckedKeys.size
      ? `已勾选 ${state.checkedKeys.size} 项，半选 ${state.halfCheckedKeys.size} 项`
      : "尚未勾选",
  ));
  const selection = computed(tree.state, (state) =>
    state.selected == null
      ? "尚未选择"
      : tree
          .get_path(state.selected)
          .map((node) => node.title)
          .join(" / "),
  );
  function can_move() {
    const node = tree.get_node(tree.selected.value);
    return Boolean(
      node &&
      !node.container &&
      node.parent_key !== "archive" &&
      tree.get_node("archive"),
    );
  }
  const move_disabled = computed(
    tree.state,
    () => !can_move() || Boolean(query.value.trim()),
  );
  const summary = computed(
    tree.state,
    (state) => `当前可见 ${state.total_rows} 行，只渲染视口中的节点。`,
  );
  const move = new vm.ButtonCore({
    variant: "outline",
    onClick() {
      if (!can_move() || query.value.trim()) return;
      tree.store.moveNode(
        tree.selected.value,
        "archive",
        tree.get_children("archive").length,
      );
    },
  });
  const context = new vm.ContextMenuCore({
    align: "start",
    items: [
      new vm.MenuItemCore({
        label: "展开目录",
        onClick() {
          tree.expand(tree.selected.value);
          context.hide({ reason: "selection" });
        },
      }),
      new vm.MenuItemCore({
        label: "折叠目录",
        onClick() {
          tree.collapse(tree.selected.value);
          context.hide({ reason: "selection" });
        },
      }),
      new vm.MenuItemCore({
        label: "勾选 / 取消勾选",
        onClick() {
          tree.store.check(tree.selected.value);
          context.hide({ reason: "selection" });
        },
      }),
      new vm.MenuItemCore({
        label: "移到归档",
        onClick() {
          move.click();
          context.hide({ reason: "selection" });
        },
      }),
    ],
  });
  function on_context(node, event) {
    if (!node) return;
    event.preventDefault();
    tree.select(node.key);
    const directory = Boolean(node.children);
    for (let i = 0; i < 2; i++)
      directory ? context.state.items[i].enable() : context.state.items[i].disable();
    if (can_move() && !query.value.trim()) context.state.items[3].enable();
    else context.state.items[3].disable();
    context.show({ x: event.clientX, y: event.clientY });
  }
  function replace_nodes(value) {
    tree.store.uncheckAll();
    checked.set("尚未勾选");
    tree.selected.set(null);
    search.setValue("");
    nodes.set(value);
  }
  const actions = [
    ["expand", "展开全部", () => tree.expand_all()],
    ["collapse", "折叠全部", () => tree.collapse_all()],
    [
      "large",
      "加载 10000 个文件",
      () => {
        replace_nodes(
          Array.from({ length: 100 }, (_, folder) => ({
            key: `folder-${folder}`,
            title: `目录 ${String(folder + 1).padStart(3, "0")}`,
            children: Array.from({ length: 100 }, (_, file) => ({
              key: `file-${folder}-${file}`,
              title: `文件 ${String(folder * 100 + file + 1).padStart(5, "0")}.md`,
            })),
          })),
        );
        status.set(
          "已加载 100 个目录和 10000 个文件。滚动查看，或搜索「10000」定位最后一个文件。",
        );
      },
    ],
    [
      "reset",
      "恢复示例",
      () => {
        replace_nodes(demo_nodes());
        tree.expand_all();
        status.set("已恢复示例文件树。");
      },
    ],
  ].map(([key, title, onClick]) => ({
    key,
    title,
    store: new vm.ButtonCore({ variant: "outline", onClick }),
  }));
  return {
    tree,
    context,
    on_context,
    checked,
    dismiss() {
      context.hide({ reason: "route" });
      tree.store.cancelDrag();
    },
    search,
    selection,
    move,
    move_disabled,
    summary,
    status,
    actions,
    destroy() {
      stop_search();
      stop_tree();
      for (const value of [
        checked,
        context,
        selection,
        move_disabled,
        summary,
        status,
        search,
        move,
        ...actions.map((action) => action.store),
      ])
        value.destroy();
      tree.destroy();
      nodes.destroy();
      query.destroy();
    },
  };
}
