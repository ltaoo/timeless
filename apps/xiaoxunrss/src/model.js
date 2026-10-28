import config from "../.tm.json";
import { computed, ref, TreeModel, vm } from "@timeless/timeless";

export const ARTICLE_BATCH_SIZE = 20;
export const ARTICLE_ROW_HEIGHT = 196;

export function ApplicationModel({ app, articles, subscriptions }) {
  const initial_index = articles.length >= 500 ? 499 : 0;
  function window_around(index, total) {
    const start = Math.max(
      0,
      Math.min(index - ARTICLE_BATCH_SIZE / 2, total - ARTICLE_BATCH_SIZE),
    );
    return { start, end: Math.min(total, start + ARTICLE_BATCH_SIZE) };
  }
  const state = ref({
    source: "all",
    article: articles[initial_index]?.id ?? null,
    read: articles.length ? [articles[initial_index].id] : [],
    ...window_around(initial_index, articles.length),
  });
  let list = null;
  let scroll_top = 0;
  let pending_top = null;
  let updating = false;
  let disposed = false;
  const window_error = ref("");
  const source_target = ref(null);
  const article_target = ref(null);
  const nodes = subscriptions.flatMap((node) => [
    node,
    ...(node.children ?? []),
  ]);
  const node_by_key = new Map(nodes.map((node) => [node.key, node]));
  const article_by_id = new Map(
    articles.map((article) => [article.id, article]),
  );
  const articles_by_source = new Map([["all", articles]]);
  function articles_for(key) {
    const cached = articles_by_source.get(key);
    if (cached) return cached;
    const node = node_by_key.get(key);
    if (!node) return [];
    const sources = new Set(node.children?.map((child) => child.key) ?? [key]);
    const available = articles.filter((article) => sources.has(article.source));
    articles_by_source.set(key, available);
    return available;
  }
  function select_source(key) {
    if (!node_by_key.has(key)) return false;
    close_menus();
    const available = articles_for(key);
    const article =
      available.find((item) => item.id === state.value.article) ?? available[0];
    state.set({
      source: key,
      article: article?.id ?? null,
      ...window_around(
        Math.max(0, available.indexOf(article)),
        available.length,
      ),
      read: [
        ...new Set([...state.value.read, ...(article ? [article.id] : [])]),
      ],
    });
    tree.select(key);
    seek_selected();
    return true;
  }
  function select_article(id) {
    if (!articles_for(state.value.source).some((article) => article.id === id))
      return false;
    close_menus();
    const available = articles_for(state.value.source);
    const index = available.findIndex((article) => article.id === id);
    const outside = index < state.value.start || index >= state.value.end;
    state.set({
      ...state.value,
      article: id,
      read: [...new Set([...state.value.read, id])],
      ...(outside ? window_around(index, available.length) : {}),
    });
    if (outside) seek_selected();
    return true;
  }
  function move_scroll(top) {
    pending_top = top === 0 || top === scroll_top ? null : top;
    scroll_top = top;
    list?.setScrollTop(top);
  }
  function seek_selected() {
    if (!list) return;
    const available = articles_for(state.value.source);
    const index = available.findIndex(
      (article) => article.id === state.value.article,
    );
    move_scroll(Math.max(0, index - state.value.start) * ARTICLE_ROW_HEIGHT);
  }
  function bind_article_list(target) {
    list = target;
    seek_selected();
    return () => {
      if (list === target) list = null;
    };
  }
  function load_more(direction) {
    if (disposed || updating) return false;
    const { start, end } = state.value;
    const total = articles_for(state.value.source).length;
    const before =
      direction === "before" ? Math.min(start, ARTICLE_BATCH_SIZE) : 0;
    const next_end =
      direction === "after" ? Math.min(total, end + ARTICLE_BATCH_SIZE) : end;
    if (!before && next_end === end) return false;
    updating = true;
    close_menus();
    state.set({ ...state.value, start: start - before, end: next_end });
    if (before) move_scroll(scroll_top + before * ARTICLE_ROW_HEIGHT);
    updating = false;
    return true;
  }
  function on_article_scroll(event) {
    if (!list || updating || disposed) return;
    const top = Math.max(0, event.scrollTop);
    if (pending_top !== null) {
      const expected = Math.max(
        0,
        Math.min(pending_top, event.scrollHeight - event.clientHeight),
      );
      if (Math.abs(top - expected) > 1) return;
      pending_top = null;
      scroll_top = top;
      return;
    }
    const previous = scroll_top;
    scroll_top = top;
    const threshold = ARTICLE_ROW_HEIGHT * 2;
    if (top < previous && top <= threshold) load_more("before");
    else if (
      top > previous &&
      top + event.clientHeight >= event.scrollHeight - threshold
    )
      load_more("after");
  }
  function set_read(ids, read) {
    const next = new Set(state.value.read);
    for (const id of ids) read ? next.add(id) : next.delete(id);
    state.set({ ...state.value, read: [...next] });
  }
  const source_menu = new vm.ContextMenuCore({
    items: [
      new vm.MenuItemCore({
        label: "查看文章",
        onClick: () => select_source(source_target.value),
      }),
      new vm.MenuItemCore({
        label: "全部标为已读",
        onClick() {
          set_read(
            articles_for(source_target.value).map((article) => article.id),
            true,
          );
          close_menus();
        },
      }),
      new vm.MenuItemCore({
        label: "全部标为未读",
        onClick() {
          set_read(
            articles_for(source_target.value).map((article) => article.id),
            false,
          );
          close_menus();
        },
      }),
    ],
  });
  const article_menu = new vm.ContextMenuCore({
    items: [
      new vm.MenuItemCore({
        label: "阅读文章",
        onClick: () => select_article(article_target.value),
      }),
      new vm.MenuItemCore({
        label: "标为已读",
        onClick() {
          set_read([article_target.value], true);
          close_menus();
        },
      }),
      new vm.MenuItemCore({
        label: "标为未读",
        onClick() {
          set_read([article_target.value], false);
          close_menus();
        },
      }),
      new vm.MenuItemCore({
        label: "在新窗口打开",
        onClick: () => open_article_window(article_target.value),
      }),
    ],
  });
  async function open_article_window(id) {
    const article = article_by_id.get(id);
    if (!article) return false;
    close_menus();
    window_error.set("");
    try {
      if (!app) throw Error("当前宿主未提供多窗口能力");
      const window_id = `article-${article.id}`;
      const article_window =
        app.getWindow(window_id) ??
        app.createWindow({
          template: "article",
          id: window_id,
          title: article.title,
          params: { article_id: article.id },
        });
      await article_window.show();
      if (!disposed) set_read([article.id], true);
      return true;
    } catch (error) {
      if (!disposed) window_error.set(`无法打开文章窗口：${error.message}`);
      return false;
    }
  }
  function close_menus() {
    for (const context of [source_menu, article_menu])
      if (context.menu.state.open)
        context.hide({ reason: "reader interaction" });
  }
  function open_source_menu(key, event) {
    close_menus();
    if (!node_by_key.has(key)) return false;
    event.preventDefault();
    event.stopPropagation();
    source_target.set(key);
    const available = articles_for(key).length > 0;
    for (const item of source_menu.state.items.slice(1))
      available ? item.enable() : item.disable();
    source_menu.show({ x: event.clientX, y: event.clientY });
    return true;
  }
  function open_article_menu(id, event) {
    close_menus();
    if (!articles_for(state.value.source).some((article) => article.id === id))
      return false;
    event.preventDefault();
    event.stopPropagation();
    article_target.set(id);
    article_menu.show({ x: event.clientX, y: event.clientY });
    return true;
  }
  const source_menu_title = computed(
    source_target,
    (key) => node_by_key.get(key)?.title ?? "订阅源",
  );
  const article_menu_title = computed(
    article_target,
    (id) => article_by_id.get(id)?.title ?? "文章",
  );
  const tree = TreeModel({
    nodes: subscriptions,
    default_expanded: "all",
    selected: "all",
    on_select: select_source,
  });
  const source_title = computed(
    state,
    (value) => node_by_key.get(value.source)?.title ?? "加载更多",
  );
  const article_rows = computed(state, (value) => {
    const read = new Set(value.read);
    return articles_for(value.source)
      .slice(value.start, value.end)
      .map((article) => ({
        ...article,
        source_title: node_by_key.get(article.source)?.title ?? article.source,
        selected: article.id === value.article,
        class_name:
          article.id === value.article
            ? "article-item article-item-selected"
            : "article-item",
        unread: read.has(article.id) ? "" : "●",
      }));
  });
  const list_count = computed(
    state,
    (value) =>
      `已加载 ${value.end - value.start} / ${articles_for(value.source).length} 篇`,
  );
  const loaded_range = computed(state, (value) =>
    value.end > value.start
      ? `第 ${value.start + 1}–${value.end} 篇 · 向上或向下滚动加载`
      : "暂无文章",
  );
  const empty = computed(article_rows, (rows) => rows.length === 0);
  const current = computed(
    state,
    (value) => article_by_id.get(value.article) ?? null,
  );
  const article_title = computed(
    current,
    (article) => article?.title ?? "这里还没有文章",
  );
  const article_meta = computed(current, (article) =>
    article
      ? `${article.author} · ${article.date}`
      : "选择其他订阅源，继续阅读。",
  );
  const reading_time = computed(
    current,
    (article) => article?.duration ?? "暂无内容",
  );
  const content = computed(
    current,
    (article) =>
      article?.content ??
      '<p data-n="empty-article-message">这个订阅源还没有文章。可以在左侧选择其他来源，或返回「加载更多」。</p>',
  );
  return {
    window_error,
    open_article_window,
    title: config.app.title,
    name: config.app.name,
    subscription_summary: `本地示例 · ${nodes.filter((node) => !node.children && node.key !== "all").length} 个订阅源`,
    tree,
    state,
    article_rows,
    source_title,
    list_count,
    loaded_range,
    empty,
    article_title,
    article_meta,
    reading_time,
    content,
    select_source,
    select_article,
    bind_article_list,
    on_article_scroll,
    load_more,
    source_menu,
    article_menu,
    source_menu_title,
    article_menu_title,
    open_source_menu,
    open_article_menu,
    close_menus,
    source_count(key) {
      return String(articles_for(key).length);
    },
    destroy() {
      disposed = true;
      list = null;
      close_menus();
      source_menu.menu.unmount();
      article_menu.menu.unmount();
      source_menu.destroy();
      article_menu.destroy();
      tree.destroy();
      for (const value of [
        window_error,
        source_title,
        list_count,
        loaded_range,
        empty,
        article_rows,
        article_title,
        article_meta,
        reading_time,
        content,
        current,
        state,
        source_target,
        article_target,
        source_menu_title,
        article_menu_title,
      ])
        value.destroy();
    },
  };
}

export function ArticleWindowModel({ article_id, articles }) {
  const article = articles.find((item) => item.id === article_id);
  if (!article) throw Error(`文章不存在：${article_id}`);
  return {
    article_title: article.title,
    article_meta: `${article.author} · ${article.date}`,
    reading_time: article.duration,
    content: article.content,
    destroy() {},
  };
}
