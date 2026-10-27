import {
  destroyElement,
  isRef,
  ref,
  View,
  type Ref,
  type ListViewV2Element,
  type TimelessElement,
  type VNodeView,
} from "@timeless/timeless";
import {
  batchNativeStyles,
  detachNativeStyles,
  refreshNativeStyles,
  requestNativeLayout,
} from "../stylesheet";
import { NativeScrollView } from "./scroll-view";

// The native host requests only visible rows and owns their scroll viewport.
export function NativeListViewV2(props: {
  build: (elm: TimelessElement) => VNodeView<any>;
  elm: TimelessElement;
}) {
  const element = props.elm as ListViewV2Element<Record<string, unknown>>;
  const host = NativeScrollView(props);
  const node = host.get$elm() as any;
  // shortcut: Use declared itemHeight; add native measurement for content-driven row heights.
  const rows = new Map<
    number,
    {
      child: TimelessElement;
      dom: any;
      item: Ref<Record<string, unknown>>;
      index: Ref<number>;
      timer: ReturnType<typeof setTimeout>;
      reuse_key: unknown;
    }
  >();
  const pool: NonNullable<ReturnType<typeof rows.get>>[] = [];
  const cleanups: (() => void)[] = [];
  const read = (value: any) => (isRef(value) ? value.value : value);
  function readNumber(value: unknown) {
    const raw = read(value);
    const number =
      typeof raw === "string"
        ? Number(raw.trim().replace(/px$/, ""))
        : Number(raw);
    return Number.isFinite(number) && number >= 0 ? number : 0;
  }
  let destroyed = false;
  let reachedBottom = false;

  function dispose(row: NonNullable<ReturnType<typeof rows.get>>) {
    clearTimeout(row.timer);
    row.child.beforeUnmounted?.();
    destroyElement(row.child);
    row.item.destroy();
    row.index.destroy();
    detachNativeStyles(row.dom);
  }

  function release(index: number, recycle = true) {
    const row = rows.get(index);
    if (!row) return false;
    node.children = node.children.filter((child: any) => child !== row.dom);
    rows.delete(index);
    if (recycle && element.config.recycle && !destroyed) {
      pool.push(row);
      if (pool.length > 6) dispose(pool.shift()!);
      return true;
    }
    dispose(row);
    return false;
  }

  function sync() {
    if (destroyed) return;
    [...rows.keys()].forEach((index) => release(index, false));
    pool.splice(0).forEach(dispose);
    const source = read(element.source);
    element.model.setItems(Array.isArray(source) ? source : []);
    element.model.setLayout(
      read(element.config.itemHeight) ?? 40,
      readNumber(element.config.gutter),
    );
    node.rowCount = element.model.items.length;
    node.contentHeight =
      element.model.getTotalHeight() + readNumber(element.config.paddingBottom);
    node.revision += 1;
    reachedBottom = false;
    requestNativeLayout();
  }

  Object.assign(node, {
    type: "list-view-v2",
    horizontal: "hidden",
    revision: 0,
    _rowHeight: (index: number) =>
      element.model.getOffset(index + 1) - element.model.getOffset(index),
    _rowOffset: (index: number) => element.model.getOffset(index),
    _visibleRange: (top: number, height: number) =>
      element.model.getRange(top, height, 2),
    _renderRow(index: number) {
      if (destroyed || index < 0 || index >= element.model.items.length)
        return null;
      if (rows.has(index)) return rows.get(index)!.child.$elm.get$elm();
      return batchNativeStyles(() => {
        const reuse_key = element.config.recycle?.(element.model.items[index], index);
        const pooled = element.config.recycle ? pool.findIndex((row) => row.reuse_key === reuse_key) : -1;
        if (pooled >= 0) {
          const row = pool.splice(pooled, 1)[0]!;
          rows.set(index, row);
          node.children.push(row.dom);
          row.index.as(index);
          row.item.as(element.model.items[index]);
          row.child.$elm.setAttribute("data-index", String(index));
          refreshNativeStyles(row.dom, false);
          return row.dom;
        }
        const item = ref(element.model.items[index]);
        const position = ref(index);
        const child = View(
          {
            attributes: { n: "virtual-list-row", "data-index": String(index) },
          },
          [element.renderItem(item, position)],
        );
        const dom = props.build(child).render();
        dom.parentNode = node;
        node.children.push(dom);
        refreshNativeStyles(dom);
        const timer = setTimeout(
          () => child.onMounted?.({ target: child.$elm }),
          0,
        );
        rows.set(index, { child, dom, item, index: position, timer, reuse_key });
        return dom;
      });
    },
    _releaseRow: release,
  });

  return {
    ...host,
    t: "list-view-v2" as const,
    // Preserve the scroll coordinate accessors when extending the host.
    get scrollTop() {
      return host.scrollTop;
    },
    set scrollTop(value: number) {
      host.scrollTop = value;
    },
    get scrollLeft() {
      return host.scrollLeft;
    },
    set scrollLeft(value: number) {
      host.scrollLeft = value;
    },
    get scrollHeight() {
      return host.scrollHeight;
    },
    get scrollWidth() {
      return host.scrollWidth;
    },
    setScrollTop(value: number) {
      host.scrollTop = value;
    },
    render() {
      // shortcut: Native lists own their scroll viewport; add external-scroll integration when needed.
      if (
        read(element.config.externalScroll) ||
        element.config.scrollTop !== undefined ||
        element.config.viewportHeight !== undefined
      ) {
        throw new Error("Native ListViewV2 requires its own scroll viewport");
      }
      host.render();
      node.horizontal = "hidden";
      node.listeners.scroll = (event: any) => {
        element.config.onScroll?.({ ...event, target: node });
        const nearBottom =
          node.rowCount > 0 &&
          event.scrollTop + event.clientHeight >=
            node.contentHeight - element.model.estimatedItemHeight * 2;
        if (nearBottom && !reachedBottom)
          element.config.onReachBottom?.({ ...event, target: node });
        reachedBottom = nearBottom;
      };
      for (const source of [
        element.source,
        element.config.itemHeight,
        element.config.gutter,
        element.config.paddingBottom,
      ]) {
        if (isRef(source))
          cleanups.push(source.subscribe({ onChange: sync, onPatch: sync }));
      }
      sync();
      return node;
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      cleanups.splice(0).forEach((cleanup) => cleanup());
      [...rows.keys()].forEach((index) => release(index));
      pool.splice(0).forEach(dispose);
      node.listeners = {};
    },
  };
}
