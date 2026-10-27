import { ref, type Ref, type DerivedRef } from "@timeless/inner-reactive";
import { TreeCore, type TreeCoreProps } from "./index";
import {
  TreeStructureModel,
  type TreeDataNode,
  type TreeSearchMode,
} from "./structure";
import {
  TreePagesModel,
  mergeTreePage,
  type TreePage,
  type TreePageOptions,
} from "./pages";

type TreeSourceValue<T> = T | Ref<T> | DerivedRef<T>;
export type TreeDataSource = {
  capabilities?: { filter?: boolean; sort?: boolean; move?: boolean };
  load: (
    options: TreePageOptions & {
      page: TreePage;
      limit: number;
      query: string;
      filter: unknown;
      sort: unknown;
      collapsed: string[];
    },
  ) => Promise<
    Omit<TreePage, "rows"> & { nodes: TreeDataNode[]; row_keys: string[] }
  >;
};
export type TreeModelProps = {
  nodes?: TreeSourceValue<TreeDataNode[]>;
  source?: TreeDataSource;
  query?: TreeSourceValue<string>;
  match?: (node: TreeDataNode, text: string) => boolean;
  search_mode?: TreeSearchMode;
  default_expanded?: "all" | string[];
  collapsed?: TreeSourceValue<Record<string, boolean>>;
  selected?: TreeSourceValue<string | null>;
  page_size?: number;
  draggable?: TreeSourceValue<boolean>;
  allow_root_drop?: boolean;
  checkable?: boolean;
  check_child_nodes_auto?: boolean;
  on_check?: TreeCoreProps["onCheck"];
  on_select?: (key: string, node: TreeDataNode) => void;
  on_move?: (
    info: Parameters<NonNullable<TreeCoreProps["onMove"]>>[0],
    context: Parameters<NonNullable<TreeCoreProps["onMove"]>>[1],
  ) => unknown;
  on_expansion_change?: (key: string, open: boolean) => void;
};
export type TreeModelState = {
  nodes: TreeDataNode[];
  rows: ReturnType<ReturnType<typeof TreeStructureModel>["visible_rows"]>;
  query: string;
  sort: unknown;
  filter: unknown;
  selected: string | null;
  expanded_keys: string[];
  page: number;
  pages: number;
  total_rows: number;
  has_next: boolean;
  has_previous: boolean;
  next_cursor?: unknown;
  previous_cursor?: unknown;
  meta?: unknown;
  loading: boolean;
  error: string;
};

function source_value<T>(
  value: TreeSourceValue<T> | undefined,
  fallback?: T,
): T {
  return value && typeof value === "object" && "value" in value
    ? value.value
    : value === undefined
      ? fallback
      : (value as T);
}
function subscribe_source<T>(
  source: TreeSourceValue<T>,
  handler: (value: T) => void,
) {
  return source && typeof source === "object" && "subscribe" in source
    ? source.subscribe({ onChange: handler })
    : null;
}

/**
 * 无头树组件。nodes 可为数组或响应式树；source 可提供远程 load 和 capabilities。
 * 远程 load 返回 { nodes: 扁平节点, row_keys, ...游标字段 }，分页单位为展开后的行。
 * 本地分页先筛选/同级排序/展开，再切行窗口；祖先仅作为上下文，不占分页名额。
 * 业务计数、权限、写接口和勾选约束由调用方提供，不从已加载子节点推算总量。
 */
function TreeModel({
  nodes: input = [],
  source = null,
  query: query_source = "",
  match,
  search_mode = "preserve_ancestors",
  default_expanded = [],
  collapsed = null,
  selected: selected_source = null,
  page_size = 0,
  draggable = false,
  allow_root_drop = true,
  checkable = false,
  check_child_nodes_auto = true,
  on_check,
  on_select,
  on_move,
  on_expansion_change,
}: TreeModelProps = {}) {
  const query = ref(String(source_value(query_source, "")));
  const selected = ref(source_value(selected_source, null));
  const nodes = ref<TreeDataNode[]>([]),
    rows = ref<TreeModelState["rows"]>([]),
    state = ref<TreeModelState>(null);
  const expanded = new Set(default_expanded === "all" ? [] : default_expanded);
  const expansion_overrides = new Map<string, boolean>(),
    search_expansion = new Map<string, boolean>();
  let structure = TreeStructureModel(source_value(input, [])),
    projected = structure;
  let predicate: ((node: TreeDataNode) => boolean) | null = null,
    compare: ((a: TreeDataNode, b: TreeDataNode) => number) | null = null,
    sort: unknown = null,
    filter: unknown = null,
    move_error = "",
    page = 1,
    restoring = false,
    disposed = false;
  let remote_page: TreePage = {
      rows: [],
      total_rows: 0,
      loading: false,
      error: "",
    },
    remote_nodes = new Map<string, TreeDataNode>(),
    store: TreeCore,
    pager: ReturnType<typeof TreePagesModel>;

  function is_expanded(node: TreeDataNode) {
    if (query.value.trim()) return search_expansion.get(node.key) ?? true;
    if (collapsed) return !source_value(collapsed, {})[node.key];
    return (
      expansion_overrides.get(node.key) ??
      (default_expanded === "all" || expanded.has(node.key))
    );
  }
  function sync_selection() {
    const node = structure.get_node(selected.value);
    if (node && !node.disabled && node.selectable !== false)
      store.select(node.key);
    else for (const key of store.state.selectedKeys) store.select(key, true);
  }
  function render() {
    if (disposed) return;
    // 远程查询/排序在数据源上执行，不能对一页数据再次过滤或重排。
    projected = source
      ? structure.project({ keys: new Set(remote_page.rows) })
      : structure.project({
          query: query.value,
          match,
          mode: search_mode,
          predicate,
          compare,
        });
    const folded = new Set(
      projected.ordered
        .filter((node) => node.container && !is_expanded(node))
        .map((node) => node.key),
    );
    const all_rows = projected.visible_rows(folded);
    const pages =
      !source && page_size > 0
        ? Math.max(1, Math.ceil(all_rows.length / page_size))
        : 1;
    page = Math.max(1, Math.min(page, pages));
    const page_keys = source ? new Set(remote_page.rows) : null;
    const visible = source
      ? all_rows.filter((row) => page_keys.has(row.key))
      : page_size > 0
        ? all_rows.slice((page - 1) * page_size, page * page_size)
        : all_rows;
    const display =
      !source && page_size > 0
        ? projected.project({ keys: new Set(visible.map((row) => row.key)) })
            .nodes
        : projected.nodes;
    nodes.set(display);
    rows.set(visible);
    state.set({
      nodes: display,
      rows: visible,
      query: query.value,
      sort,
      filter,
      selected: selected.value,
      expanded_keys: projected.ordered
        .filter((node) => node.container && is_expanded(node))
        .map((node) => node.key),
      page,
      pages,
      total_rows: source ? remote_page.total_rows : all_rows.length,
      has_next: source ? Boolean(remote_page.has_more) : page < pages,
      has_previous: source ? Boolean(remote_page.has_previous) : page > 1,
      next_cursor: remote_page.next_cursor,
      previous_cursor: remote_page.previous_cursor,
      meta: remote_page.meta,
      loading: Boolean(remote_page.loading),
      error: move_error || remote_page.error || "",
    });
    if (!store) return;
    restoring = true;
    try {
      store.setNodes(display);
      // TreeCore 单次 expand/collapse 会重建行。多数节点折叠时先批量收起，避免 N 次全树重算。
      const containers = projected.ordered.filter((node) => node.container);
      const open = containers.filter(is_expanded),
        closed = containers.filter((node) => !is_expanded(node));
      const current = store.collapsedKeys;
      if (
        containers.some(
          (node) => Boolean(current?.has(node.key)) === is_expanded(node),
        )
      ) {
        if (open.length < closed.length) {
          store.collapseAll();
          for (const node of open) store.expand(node.key);
        } else {
          store.expandAll();
          for (const node of closed) store.collapse(node.key);
        }
      }
      store.draggable =
        Boolean(source_value(draggable, false)) &&
        !query.value.trim() &&
        !predicate &&
        !sort &&
        (!page_size || pages === 1) &&
        (!source ||
          (source.capabilities?.move === true &&
            remote_page.complete === true));
      // 全局导航状态由调用方持有；空值或已被删除的节点必须清除 TreeCore 的旧高亮。
      sync_selection();
    } finally {
      restoring = false;
    }
  }
  function expansion_change(key: string, open: boolean) {
    if (restoring || disposed) return;
    const node = structure.get_node(key);
    if (!node?.container) return;
    if (is_expanded(node) === open) return;
    if (query.value.trim()) search_expansion.set(key, open);
    else {
      expansion_overrides.set(key, open);
      // 通知之后由调用方同步受控 collapsed，程序回填不触发业务回调。
      on_expansion_change?.(key, open);
    }
    render();
    if (pager) return pager.refresh();
  }
  function choose(key: string, notify = true) {
    const node = structure.get_node(key);
    if (!node || node.disabled || node.selectable === false || disposed)
      return false;
    const changed = selected.value !== key;
    selected.set(key);
    state.set({ ...state.value, selected: key });
    if (store) {
      restoring = true;
      try {
        store.select(key);
      } finally {
        restoring = false;
      }
    }
    if (changed && notify) on_select?.(key, node);
    return true;
  }
  render();
  store = new TreeCore({
    nodes: nodes.value,
    expandedKeys: new Set(
      projected.ordered.filter(is_expanded).map((node) => node.key),
    ),
    draggable: Boolean(source_value(draggable, false)),
    allowRootDrop: allow_root_drop,
    checkable,
    checkChildNodesAuto: check_child_nodes_auto,
    onCheck: on_check,
    onExpand: expansion_change,
    onSelect(key) {
      if (!restoring && !choose(key)) {
        restoring = true;
        try {
          sync_selection();
        } finally {
          restoring = false;
        }
      }
    },
    onMove(info, context) {
      move_error = "";
      const failure = (error) => {
        if (!disposed) {
          move_error = error?.message || "移动失败";
          render();
        }
      };
      try {
        return Promise.resolve(on_move?.(info, context)).then(render, failure);
      } catch (error) {
        failure(error);
      }
    },
  });
  pager = source
    ? TreePagesModel({
        get_page: () => remote_page,
        set_page(value) {
          remote_page = value;
          render();
        },
        request: (options) =>
          source.load({
            ...options,
            limit: page_size > 0 ? page_size : 100,
            query: query.value,
            filter,
            sort,
            collapsed: structure.ordered
              .filter((node) => node.container && !is_expanded(node))
              .map((node) => node.key),
          }),
        apply(result, options) {
          if (options.reset) remote_nodes = new Map();
          for (const node of result.nodes) remote_nodes.set(node.key, node);
          remote_page = mergeTreePage(
            remote_page,
            { ...result, rows: result.row_keys },
            options,
          );
          const tree = TreeStructureModel.from_rows([...remote_nodes.values()]);
          const ranks = new Map(
            remote_page.rows.map((key, index) => [key, index]),
          );
          for (let i = tree.ordered.length - 1; i >= 0; i--) {
            const node = tree.ordered[i];
            if (node.parent_key != null)
              ranks.set(
                node.parent_key,
                Math.min(
                  ranks.get(node.parent_key) ?? Infinity,
                  ranks.get(node.key) ?? Infinity,
                ),
              );
          }
          structure = tree.project({
            compare: (a, b) =>
              (ranks.get(a.key) ?? Infinity) - (ranks.get(b.key) ?? Infinity),
          });
          render();
        },
      })
    : null;
  const unlistens = [
    subscribe_source(input, (value) => {
      structure = TreeStructureModel(value);
      if (selected.value == null || !reveal_loaded(selected.value)) render();
    }),
    subscribe_source(collapsed, render),
    subscribe_source(draggable, render),
    subscribe_source(query_source, search),
    subscribe_source(selected_source, (key) => {
      selected.set(key);
      if (key != null) reveal_loaded(key);
      else render();
    }),
  ];

  function search(value: string) {
    query.set(String(value || ""));
    search_expansion.clear();
    page = 1;
    if (pager) return pager.refresh();
    render();
  }
  function reveal_loaded(key: string) {
    const path = structure.get_path(key);
    if (!path.length) return false;
    for (const node of path.slice(0, -1)) {
      if (query.value.trim()) search_expansion.set(node.key, true);
      else expansion_overrides.set(node.key, true);
    }
    // 受控折叠状态也通过统一入口通知，确保持久化状态与画面相同。
    if (collapsed)
      for (const node of path.slice(0, -1))
        if (source_value(collapsed, {})[node.key])
          on_expansion_change?.(node.key, true);
    render();
    if (!source && page_size > 0) {
      const index = projected
        .visible_rows(
          new Set(
            projected.ordered
              .filter((node) => node.container && !is_expanded(node))
              .map((node) => node.key),
          ),
        )
        .findIndex((row) => row.key === key);
      if (index < 0) return false;
      page = Math.floor(index / page_size) + 1;
      render();
    }
    return projected.by_key.has(key);
  }
  const model = {
    store,
    nodes,
    rows,
    state,
    query,
    selected,
    search,
    set_filter(value: unknown) {
      if (
        source &&
        (!source.capabilities?.filter || typeof value === "function")
      )
        return false;
      filter = value;
      predicate =
        typeof value === "function"
          ? (value as (node: TreeDataNode) => boolean)
          : null;
      page = 1;
      return pager ? pager.refresh() : render();
    },
    set_sort(value: unknown) {
      if (source && (!source.capabilities?.sort || typeof value === "function"))
        return false;
      sort = value;
      compare =
        typeof value === "function"
          ? (value as (a: TreeDataNode, b: TreeDataNode) => number)
          : value === "name" || value === "name_desc"
            ? (a, b) =>
                (value === "name_desc" ? -1 : 1) *
                String(a.title).localeCompare(String(b.title), undefined, {
                  numeric: true,
                  sensitivity: "base",
                })
            : null;
      page = 1;
      return pager ? pager.refresh() : render();
    },
    refresh: (options?: TreePageOptions) =>
      pager ? pager.refresh(options) : render(),
    load_next() {
      if (pager) return pager.load_next();
      page++;
      render();
    },
    load_previous() {
      if (pager) return pager.load_previous();
      page = Math.max(1, page - 1);
      render();
    },
    set_page(value) {
      if (source) return false;
      page = Math.max(1, Math.trunc(Number(value)) || 1);
      render();
    },
    retry: () => pager?.retry(),
    expand: (key) => expansion_change(key, true),
    collapse: (key) => expansion_change(key, false),
    toggle(key) {
      const node = structure.get_node(key);
      if (node) expansion_change(key, !is_expanded(node));
    },
    expand_all() {
      for (const node of structure.ordered)
        if (node.container) {
          if (!query.value.trim() && !is_expanded(node))
            on_expansion_change?.(node.key, true);
          if (query.value.trim()) search_expansion.set(node.key, true);
          else expansion_overrides.set(node.key, true);
        }
      render();
      if (pager) return pager.refresh();
    },
    collapse_all() {
      for (const node of structure.ordered)
        if (node.container) {
          if (!query.value.trim() && is_expanded(node))
            on_expansion_change?.(node.key, false);
          if (query.value.trim()) search_expansion.set(node.key, false);
          else expansion_overrides.set(node.key, false);
        }
      render();
      if (pager) return pager.refresh();
    },
    select: choose,
    async reveal(key) {
      if (pager && !projected.by_key.has(key))
        await pager.refresh({ anchor: key });
      return reveal_loaded(key);
    },
    get_node: (key) => structure.get_node(key),
    get_path: (key) => structure.get_path(key),
    get_children: (key) => structure.get_children(key),
    get_descendants: (key) => structure.get_descendants(key),
    destroy() {
      if (disposed) return;
      disposed = true;
      pager?.destroy();
      for (const unlisten of unlistens) unlisten?.();
      store.destroy();
      for (const value of [query, selected, nodes, rows, state])
        value.destroy?.();
    },
  };
  if (selected.value == null || !reveal_loaded(selected.value)) render();
  return model;
}

export { TreeModel };
