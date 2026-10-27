import type { TreeNode } from "./types";

export type TreeDataNode = TreeNode & {
  key: string;
  parent_key?: string | null;
  entity_key?: string;
  container?: boolean;
  selectable?: boolean;
  children_state?: "complete" | "partial" | "unloaded";
  children?: TreeDataNode[];
};
export type TreeSearchMode =
  | "preserve_ancestors"
  | "include_descendants"
  | "flat";
export type TreeProjectionOptions = {
  query?: string;
  match?: (node: TreeDataNode, text: string) => boolean;
  mode?: TreeSearchMode;
  predicate?: (node: TreeDataNode) => boolean;
  compare?: (a: TreeDataNode, b: TreeDataNode) => number;
  keys?: Set<string>;
};

// 树的纯结构快照，不依赖 Timeless、请求或业务类型。key 是展示身份，entity_key 是业务身份。
function normalize(node: TreeDataNode): TreeDataNode {
  const container =
    node.container ?? (node.type !== "file" && Array.isArray(node.children));
  return {
    ...node,
    kind: node.kind || node.type || "node",
    entity_key: node.entity_key ?? node.key,
    container,
    selectable: node.selectable !== false,
    children_state: node.children_state || "complete",
    data: node.data ?? node,
    ...(container ? { children: [] } : {}),
  };
}

function TreeStructureModel(roots: TreeDataNode[] = []) {
  const by_key = new Map<string, TreeDataNode>(),
    parents = new Map<string, string | null>(),
    ordered: TreeDataNode[] = [],
    nodes: TreeDataNode[] = [];
  const pending = roots
    .map((node) => ({ node, target: nodes, parent: null }))
    .reverse();
  while (pending.length) {
    const { node: raw, target, parent } = pending.pop();
    if (!raw || raw.key == null || by_key.has(raw.key)) continue;
    const node = normalize(raw);
    // 叶子不能因为遗留的 children: [] 被误当成可展开目录。
    if (!node.container) delete node.children;
    node.parent_key = parent;
    target.push(node);
    by_key.set(node.key, node);
    parents.set(node.key, parent);
    ordered.push(node);
    if (node.container)
      for (let i = (raw.children?.length || 0) - 1; i >= 0; i--)
        pending.push({
          node: raw.children[i],
          target: node.children,
          parent: node.key,
        });
  }
  function path(key: string) {
    const result = [];
    while (by_key.has(key)) {
      result.push(by_key.get(key));
      key = parents.get(key);
    }
    return result.reverse();
  }
  function descendants(key: string) {
    const result = [],
      stack = [...(by_key.get(key)?.children || [])].reverse();
    while (stack.length) {
      const node = stack.pop();
      result.push(node);
      for (let i = (node.children?.length || 0) - 1; i >= 0; i--)
        stack.push(node.children[i]);
    }
    return result;
  }
  function retain(keys: Set<string>) {
    const allowed = new Set();
    for (const key of keys) {
      let current = key;
      while (by_key.has(current) && !allowed.has(current)) {
        allowed.add(current);
        current = parents.get(current);
      }
    }
    return allowed;
  }
  function project({
    query = "",
    match = (node, text) =>
      String(node.title || "")
        .toLocaleLowerCase()
        .includes(text),
    mode = "preserve_ancestors",
    predicate = null,
    compare = null,
    keys = null,
  }: TreeProjectionOptions = {}) {
    const text = String(query).trim().toLocaleLowerCase();
    const matched = new Set<string>(),
      inherited = new Set<string>();
    for (const node of ordered) {
      const eligible = !predicate || predicate(node);
      if (
        eligible &&
        (!text ||
          match(node, text) ||
          (mode === "include_descendants" &&
            inherited.has(parents.get(node.key))))
      ) {
        matched.add(node.key);
        inherited.add(node.key);
      }
    }
    if (mode === "flat") {
      const result = ordered
        .filter(
          (node) => matched.has(node.key) && (!keys || keys.has(node.key)),
        )
        .map((node) => ({
          ...node,
          container: false,
          children: undefined,
          parent_key: null,
        }));
      if (compare) result.sort(compare);
      return TreeStructureModel(result);
    }
    const allowed = retain(matched),
      window = keys ? retain(keys) : null,
      copies = new Map<string, TreeDataNode>(),
      result: TreeDataNode[] = [];
    for (const node of ordered) {
      if (!allowed.has(node.key) || (window && !window.has(node.key))) continue;
      const copy = { ...node, ...(node.container ? { children: [] } : {}) };
      copies.set(node.key, copy);
      (copies.get(parents.get(node.key))?.children || result).push(copy);
    }
    if (compare) {
      result.sort(compare);
      for (const node of copies.values()) node.children?.sort(compare);
    }
    return TreeStructureModel(result);
  }
  function visible_rows(collapsed: Set<string> | Record<string, boolean> = {}) {
    const rows = [],
      stack = nodes.map((node) => ({ node, depth: 0 })).reverse();
    while (stack.length) {
      const { node, depth } = stack.pop();
      const folded =
        collapsed instanceof Set
          ? collapsed.has(node.key)
          : Boolean(collapsed[node.key]);
      rows.push({ ...node, depth, collapsed: folded });
      if (!folded)
        for (let i = (node.children?.length || 0) - 1; i >= 0; i--)
          stack.push({ node: node.children[i], depth: depth + 1 });
    }
    return rows;
  }
  return {
    nodes,
    by_key,
    ordered,
    get_node: (key) => by_key.get(key) || null,
    get_path: path,
    get_children: (key) =>
      key == null ? nodes : by_key.get(key)?.children || [],
    get_descendants: descendants,
    project,
    visible_rows,
  };
}

// 扁平父关系先消除孤儿和环，再组装。每条边只遍历一次；坏关系降为根，节点不丢失。
TreeStructureModel.from_rows = function (
  rows: TreeDataNode[] = [],
  { compare }: Pick<TreeProjectionOptions, "compare"> = {},
) {
  const map = new Map<string, TreeDataNode>();
  for (const raw of rows)
    if (raw?.key != null && !map.has(raw.key)) map.set(raw.key, normalize(raw));
  const parents = new Map<string, string | null>();
  for (const node of map.values()) {
    const parent = map.get(node.parent_key);
    parents.set(
      node.key,
      parent?.container && parent !== node ? parent.key : null,
    );
  }
  const done = new Set();
  for (const key of map.keys()) {
    const trail = new Set();
    let current = key;
    while (map.has(current) && !done.has(current)) {
      if (trail.has(current)) {
        parents.set(current, null);
        break;
      }
      trail.add(current);
      current = parents.get(current);
    }
    for (const item of trail) done.add(item);
  }
  const roots = [];
  for (const node of map.values())
    (map.get(parents.get(node.key))?.children || roots).push(node);
  if (compare) {
    roots.sort(compare);
    for (const node of map.values()) node.children?.sort(compare);
  }
  return TreeStructureModel(roots);
};

export { TreeStructureModel };
