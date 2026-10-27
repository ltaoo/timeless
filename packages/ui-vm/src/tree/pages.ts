export type TreePage = {
  rows: string[];
  loading?: boolean;
  error?: string;
  has_more?: boolean;
  has_previous?: boolean;
  next_cursor?: unknown;
  previous_cursor?: unknown;
  total_rows?: number;
  complete?: boolean;
  meta?: unknown;
  [key: string]: unknown;
};
export type TreePageOptions = {
  reset?: boolean;
  before?: boolean;
  anchor?: string;
};
export type TreePagesProps = {
  get_page: () => TreePage;
  set_page: (page: TreePage) => void;
  request: (
    options: TreePageOptions & { page: TreePage },
  ) => Promise<unknown> | unknown;
  apply: (result: any, options: TreePageOptions) => unknown;
  error_message?: string;
};

// 数据源只提供请求与应用快照；本模块统一并发、重试、错误和销毁后的过期响应处理。
function TreePagesModel({
  get_page,
  set_page,
  request,
  apply,
  error_message = "树列表加载失败",
}: TreePagesProps) {
  let revision = 0,
    pending: Promise<unknown> | null = null,
    disposed = false,
    last_options: TreePageOptions = {};
  async function load({
    reset = false,
    before = false,
    anchor,
  }: TreePageOptions = {}) {
    if (disposed) return;
    const page = get_page();
    if (
      !reset &&
      (pending || page.loading || !(before ? page.has_previous : page.has_more))
    )
      return;
    const run = ++revision;
    last_options = { reset, before, anchor };
    set_page({ ...page, loading: true, error: "" });
    const task = (async () => {
      try {
        const result = await request({ page, reset, before, anchor });
        if (!disposed && run === revision)
          return await apply(result, { reset, before, anchor });
      } catch (error) {
        if (!disposed && run === revision)
          set_page({
            ...get_page(),
            loading: false,
            error: error?.message || error_message,
          });
      }
    })().finally(() => {
      if (pending === task) pending = null;
    });
    pending = task;
    return task;
  }
  return {
    load,
    refresh: (options: TreePageOptions = {}) =>
      load({ ...options, reset: true }),
    load_next: () => load(),
    load_previous: () => load({ before: true }),
    retry: () => load(last_options),
    destroy() {
      disposed = true;
      revision++;
      pending = null;
    },
  };
}

// 游标两端独立更新，前插不能覆盖末端游标；辅助祖先不进入 rows。
function mergeTreePage(
  previous: TreePage,
  page: TreePage,
  { reset = true, before = false }: TreePageOptions = {},
): TreePage {
  return {
    ...previous,
    ...page,
    loading: false,
    error: "",
    rows: reset
      ? [...new Set(page.rows)]
      : [
          ...new Set(
            before
              ? [...page.rows, ...previous.rows]
              : [...previous.rows, ...page.rows],
          ),
        ],
    ...(!reset && before
      ? { has_more: previous.has_more, next_cursor: previous.next_cursor }
      : {}),
    ...(!reset && !before
      ? {
          has_previous: previous.has_previous,
          previous_cursor: previous.previous_cursor,
        }
      : {}),
  };
}

export { TreePagesModel, mergeTreePage };
