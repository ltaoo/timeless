import { Tree, View } from "@timeless/timeless";
import {
  Button,
  ContextMenu,
  Input,
  Label,
  TREE_CLASSES,
} from "@timeless/shadcn";

export function TreePageView(model) {
  return View(
    {
      class: "flex w-full max-w-4xl flex-col gap-4",
      attributes: { n: "tree-page" },
    },
    [
      View({ class: "text-2xl font-bold", attributes: { n: "tree-title" } }, [
        "Tree / 树形组件",
      ]),
      View(
        {
          class: "text-sm tt-text-muted-foreground",
          attributes: { n: "tree-description" },
        },
        [
          "搜索保留祖先路径，清空搜索后恢复展开状态。支持右键菜单、父子联动勾选、拖拽移动和万级文件虚拟滚动。",
        ],
      ),
      Label({ for: "tree-search", attributes: { n: "tree-search-label" } }, [
        "搜索节点",
      ]),
      Input({
        store: model.search,
        id: "tree-search",
        attributes: { n: "tree-search" },
      }),
      View(
        {
          class: "flex flex-row flex-wrap gap-2",
          attributes: { n: "tree-actions" },
        },
        [
          ...model.actions.map((action) =>
            Button(
              { store: action.store, attributes: { n: `tree-${action.key}` } },
              [action.title],
            ),
          ),
          Button(
            {
              store: model.move,
              disabled: model.move_disabled,
              attributes: { n: "tree-move" },
            },
            ["将选中文件移到归档"],
          ),
        ],
      ),
      View(
        {
          class: "text-sm tt-text-muted-foreground",
          attributes: { n: "tree-summary" },
        },
        [model.summary],
      ),
      ContextMenu(
        { store: model.context, attributes: { n: "tree-context-menu" } },
        [
          Tree({
            store: model.tree.store,
            classes: {
              ...TREE_CLASSES,
              root: `${TREE_CLASSES.root} flex flex-col gap-2`,
              scroll: `${TREE_CLASSES.scroll} h-80 shrink-0`,
            },
            onRowContextMenu: model.on_context,
            maxHeight: 320,
            buffer: 4,
            emptyText: "没有匹配的节点，请修改或清空搜索。",
            hintText:
              "拖动行可排序或移入目录，ghost 跟随指针；右键打开操作菜单，勾选支持父子联动。",
            attributes: { n: "tree-demo", "aria-label": "文件树示例" },
          }),
        ],
      ),
      View(
        {
          class: "text-sm tt-text-muted-foreground",
          attributes: { n: "tree-checked-summary" },
        },
        [model.checked],
      ),
      View(
        {
          class: "rounded-lg border p-4 flex flex-col gap-2",
          attributes: { n: "tree-details" },
        },
        [
          View(
            {
              class: "text-sm font-semibold",
              attributes: { n: "tree-selection-title" },
            },
            ["选中路径"],
          ),
          View(
            { class: "break-all text-sm", attributes: { n: "tree-selection" } },
            [model.selection],
          ),
          View(
            {
              class: "text-sm tt-text-muted-foreground",
              attributes: {
                n: "tree-status",
                role: "status",
                "aria-live": "polite",
              },
            },
            [model.status],
          ),
        ],
      ),
      View(
        {
          class: "text-sm font-semibold",
          attributes: { n: "tree-usage-title" },
        },
        ["基本用法"],
      ),
      View(
        {
          class: "whitespace-pre-wrap rounded-lg border p-4 font-mono text-sm",
          attributes: { n: "tree-usage" },
        },
        [
          'const model = TreeModel({ nodes, default_expanded: "all" });\nTree({\n  store: model.store,\n  classes: { ...TREE_CLASSES, scroll: TREE_CLASSES.scroll + " h-80" },\n});',
        ],
      ),
    ],
  );
}
