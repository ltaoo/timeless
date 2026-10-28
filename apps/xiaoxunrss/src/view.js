import {
  Button,
  computed,
  ListViewV2,
  Icon,
  registerIcons,
  RichText,
  ScrollView,
  Show,
  Tree,
  View,
  ui,
} from "@timeless/timeless";
import logo from "../assets/logo.json";
import { ARTICLE_ROW_HEIGHT } from "./model.js";
import "./style.css";

registerIcons({ xiaoxunrss: logo });

export function ApplicationView(model) {
  return View(
    {
      class: "xiaoxunrss-app",
      attributes: { n: "xiaoxunrss-app" },
      onUnmounted: () => model.destroy(),
    },
    [
      View(
        {
          class: "subscription-sidebar",
          attributes: {
            n: "subscriptions-column",
            role: "navigation",
            "aria-label": "订阅源",
          },
        },
        [
          View({ class: "brand", attributes: { n: "xiaoxunrss-brand" } }, [
            View(
              { class: "brand-logo", attributes: { n: "xiaoxunrss-logo" } },
              [
                Icon({
                  name: "xiaoxunrss",
                  size: 36,
                  attributes: {
                    n: "xiaoxunrss-logo-image",
                    "aria-label": "小讯 Logo",
                  },
                }),
              ],
            ),
            View(
              {
                class: "brand-names",
                attributes: { n: "xiaoxunrss-brand-names" },
              },
              [
                View(
                  {
                    class: "brand-title",
                    attributes: { n: "xiaoxunrss-heading" },
                  },
                  [model.title],
                ),
                View(
                  { class: "brand-name", attributes: { n: "xiaoxunrss-name" } },
                  [model.name],
                ),
              ],
            ),
          ]),
          View(
            {
              class: "sidebar-caption",
              attributes: { n: "subscription-heading" },
            },
            ["我的订阅"],
          ),
          View(
            {
              class: "subscription-tree",
              attributes: { n: "subscription-tree" },
            },
            [
              Tree({
                store: model.tree.store,
                classes: {
                  root: "feed-tree",
                  scroll: "feed-tree-scroll",
                  row: "feed-row",
                  rowSelected: "feed-row-selected",
                  caret: "feed-caret",
                  icon: "feed-icon",
                  title: "feed-title",
                  meta: "feed-count",
                  hint: "feed-hint",
                },
                itemHeight: 38,
                maxHeight: 0,
                dropRootHeight: 0,
                hintText: "",
                onRowContextMenu: (node, event) =>
                  model.open_source_menu(node?._id, event),
                renderIcon(node, directory) {
                  return [
                    View(
                      {
                        class: directory ? "folder-symbol" : "source-symbol",
                        attributes: {
                          n: "subscription-source-symbol",
                          "aria-hidden": "true",
                        },
                      },
                      [directory ? "▤" : "◉"],
                    ),
                  ];
                },
                renderMeta(node) {
                  return [model.source_count(node._id)];
                },
                attributes: { n: "feed-tree", "aria-label": "订阅源目录" },
              }),
            ],
          ),
          View(
            { class: "sidebar-footer", attributes: { n: "local-data-notice" } },
            [model.subscription_summary],
          ),
        ],
      ),
      View(
        {
          class: "article-list-column",
          attributes: {
            n: "articles-column",
            role: "region",
            "aria-label": "源文章列表",
          },
        },
        [
          View(
            {
              class: "column-header",
              attributes: { n: "article-list-header" },
            },
            [
              View(
                {
                  class: "column-title",
                  attributes: {
                    n: "article-list-title",
                    role: "heading",
                    "aria-level": "2",
                  },
                },
                [model.source_title],
              ),
              View(
                {
                  class: "column-subtitle",
                  attributes: { n: "article-list-count", role: "status" },
                },
                [model.list_count],
              ),
              View(
                {
                  class: "column-subtitle",
                  attributes: { n: "article-loaded-range", role: "status" },
                },
                [model.loaded_range],
              ),
            ],
          ),
          Show({
            when: model.empty,
            ok: () =>
              View(
                {
                  class: "empty-list",
                  attributes: { n: "article-list-empty", role: "status" },
                },
                ["还没有文章，看看其他订阅源吧。"],
              ),
            else: () =>
              ListViewV2({
                each: model.article_rows,
                key: "id",
                itemHeight: ARTICLE_ROW_HEIGHT,
                buffer: 2,
                recycle: () => "article",
                class: "article-list-scroll",
                attributes: {
                  n: "article-list-scroll",
                  "aria-label": "文章虚拟列表",
                },
                render: (article) => ArticleRowView(article, model),
                onMounted: (event) => model.bind_article_list(event.target),
                onScroll: model.on_article_scroll,
              }),
          }),
        ],
      ),
      ReaderColumnView(model),
      Show({
        when: computed(model.window_error, (message) => Boolean(message)),
        ok: () =>
          View(
            {
              class: "window-error",
              attributes: { n: "window-open-error", role: "alert" },
            },
            [model.window_error],
          ),
      }),
      ReaderMenuView(model.source_menu, model.source_menu_title, "source-menu"),
      ReaderMenuView(
        model.article_menu,
        model.article_menu_title,
        "article-menu",
      ),
    ],
  );
}

function ArticleRowView(article, model) {
  return Button(
    {
      class: computed(article, (item) => item.class_name),
      attributes: {
        n: computed(article, (item) => `article-${item.id}`),
        "aria-label": computed(article, (item) => item.title),
        "aria-pressed": computed(article, (item) => String(item.selected)),
      },
      onClick: () => model.select_article(article.value.id),
      onContextMenu: (event) =>
        model.open_article_menu(article.value.id, event),
    },
    [
      View(
        {
          class: "article-item-meta",
          attributes: { n: "article-summary-meta" },
        },
        [
          View(
            {
              class: "article-source",
              attributes: { n: "article-summary-source" },
            },
            [computed(article, (item) => item.source_title)],
          ),
          View(
            {
              class: "article-date",
              attributes: { n: "article-summary-date" },
            },
            [computed(article, (item) => item.date)],
          ),
        ],
      ),
      View(
        {
          class: "article-item-title",
          attributes: { n: "article-summary-title" },
        },
        [computed(article, (item) => item.title)],
      ),
      View(
        {
          class: "article-item-summary",
          attributes: { n: "article-summary-description" },
        },
        [computed(article, (item) => item.summary)],
      ),
      View(
        {
          class: "article-item-footer",
          attributes: { n: "article-summary-footer" },
        },
        [
          View(
            {
              class: "article-duration",
              attributes: { n: "article-summary-duration" },
            },
            [computed(article, (item) => item.duration)],
          ),
          View(
            {
              class: "unread-dot",
              attributes: {
                n: "article-unread-indicator",
                "aria-label": computed(article, (item) =>
                  item.unread ? "未读" : "已读",
                ),
              },
            },
            [computed(article, (item) => item.unread)],
          ),
        ],
      ),
    ],
  );
}

function ReaderMenuView(store, title, name) {
  return ui.ContextMenuPrimitive.Content(
    { store, class: "reader-menu", attributes: { n: name } },
    () => [
      ui.ContextMenuPrimitive.Label(
        { class: "reader-menu-label", attributes: { n: `${name}-label` } },
        [title],
      ),
      ...store.state.items.map((item, index) =>
        ui.ContextMenuPrimitive.Item(
          {
            store: item,
            class: "reader-menu-item",
            attributes: { n: `${name}-action-${index}` },
          },
          [item.label],
        ),
      ),
    ],
  );
}

export function ArticleWindowView(model) {
  return View(
    {
      class: "article-window",
      attributes: { n: "article-window" },
      onUnmounted: () => model.destroy(),
    },
    [ReaderColumnView(model)],
  );
}

function ReaderColumnView(model) {
  return View(
    {
      class: "reader-column",
      attributes: {
        n: "reader-column",
        role: "main",
        "aria-label": "文章详情",
      },
    },
    [
      View({ class: "reader-toolbar", attributes: { n: "reader-toolbar" } }, [
        View(
          {
            class: "reader-caption",
            attributes: { n: "reader-caption" },
          },
          ["文章详情"],
        ),
        View(
          {
            class: "reader-duration",
            attributes: { n: "reader-duration" },
          },
          [model.reading_time],
        ),
      ]),
      ScrollView(
        {
          class: "reader-scroll",
          horizontal: "hidden",
          attributes: { n: "reader-scroll" },
        },
        [
          View({ class: "article-paper", attributes: { n: "article-paper" } }, [
            View(
              {
                class: "reader-source",
                attributes: { n: "reader-article-meta" },
              },
              [model.article_meta],
            ),
            View(
              {
                class: "reader-title",
                attributes: {
                  n: "reader-article-title",
                  role: "heading",
                  "aria-level": "1",
                },
              },
              [model.article_title],
            ),
            RichText({
              content: model.content,
              class: "reader-content",
              attributes: {
                n: "reader-article-content",
                "aria-label": "文章富文本正文",
              },
            }),
            View(
              {
                class: "reading-end",
                attributes: { n: "article-reading-end" },
              },
              ["读到这里，也可以停一停。"],
            ),
          ]),
        ],
      ),
    ],
  );
}
