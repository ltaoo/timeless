import {
  Disclosure,
  Popover,
  Portal,
  RichText,
  Show,
  View,
} from "@timeless/timeless";
import { Button, Textarea } from "@timeless/shadcn";
import { renderMessages } from "@timeless/a2ui";
import "./article-word-card.css";

export function ArticlePageView(model) {
  let excerpt_trigger;
  return View(
    { class: "flex w-full flex-col gap-4", attributes: { n: "article-page" } },
    [
      View(
        { class: "text-2xl font-bold", attributes: { n: "article-title" } },
        ["Article / HTML 富文本"],
      ),
      View(
        {
          class: "text-sm tt-text-muted-foreground",
          attributes: { n: "article-description" },
        },
        [
          "选择文章中的文字，点击 Tools 中的「摘录」，每秒接收一条 JSONL 消息，逐步渲染单词卡片：音标、翻译、例句、笔记 Input 和添加到生词本。当前演示词条为 timeless。",
        ],
      ),
      View(
        {
          class: "flex flex-row flex-wrap items-start gap-4",
          attributes: { n: "article-reading-layout" },
        },
        [
          View(
            {
              class: "min-w-72 flex-1 rounded-lg border p-6",
              attributes: { n: "article-paper" },
            },
            [
              RichText({
                content: model.content,
                class: "text-base leading-relaxed",
                attributes: {
                  n: "article-content",
                  "aria-label": "HTML 文章正文",
                },
                onMounted: (event) => model.attach(event.target),
                onSelectionChange: model.on_selection,
                onPointerDown: model.on_pointer_down,
                onLinkPress: model.on_link,
              }),
            ],
          ),
          View(
            {
              class: "flex w-72 shrink-0 flex-col gap-3 rounded-lg border p-4",
              attributes: { n: "article-selection-panel" },
            },
            [
              View(
                {
                  class: "text-sm font-semibold",
                  attributes: { n: "article-selection-title" },
                },
                ["实时选区属性"],
              ),
              View(
                {
                  class: "whitespace-pre-wrap break-all font-mono text-xs",
                  attributes: { n: "article-selection-properties" },
                },
                [model.properties],
              ),
              View(
                {
                  class: "text-sm font-semibold",
                  attributes: { n: "article-quote-title" },
                },
                ["摘录"],
              ),
              View(
                {
                  class: "whitespace-pre-wrap break-all text-sm",
                  attributes: { n: "article-quote" },
                },
                [model.quote],
              ),
            ],
          ),
        ],
      ),
      View(
        {
          class: "text-sm tt-text-muted-foreground",
          attributes: {
            n: "article-status",
            role: "status",
            "aria-live": "polite",
          },
        },
        [model.status],
      ),
      Disclosure(
        {
          summary: ["查看或编辑 HTML 源代码"],
          attributes: { n: "article-source-disclosure" },
          triggerProps: {
            attributes: { n: "article-source-toggle" },
            class: "text-sm font-semibold",
          },
          contentProps: {
            attributes: { n: "article-source-editor" },
            class: "flex flex-col gap-3",
          },
        },
        [
          Textarea({
            store: model.source,
            class: "h-48 font-mono text-sm",
            attributes: { n: "article-html", "aria-label": "HTML 源代码" },
          }),
          Button({ store: model.render, attributes: { n: "article-render" } }, [
            "渲染 HTML",
          ]),
        ],
      ),
      Portal({}, [
        Show({
          when: model.visible,
          ok: () =>
            View(
              {
                class:
                  "fixed flex flex-row items-center justify-center gap-2 rounded-lg border tt-bg-background p-1 shadow-lg",
                style: model.tools_style,
                attributes: {
                  n: "article-tools",
                  role: "toolbar",
                  "aria-label": "选中文字工具",
                },
                onPointerDown(event) {
                  event.preventDefault();
                },
              },
              [
                View(
                  {
                    class: "text-xs tt-text-muted-foreground",
                    attributes: { n: "article-tools-label" },
                  },
                  ["Tools"],
                ),
                (excerpt_trigger = Button(
                  {
                    store: model.excerpt,
                    attributes: {
                      n: "article-excerpt",
                      "aria-haspopup": "dialog",
                      "aria-expanded": model.popover_open,
                      "aria-controls": "article-excerpt-popover",
                    },
                    onPointerDown(event) {
                      event.preventDefault();
                    },
                  },
                  ["摘录"],
                )),
                Button(
                  {
                    store: model.clear,
                    attributes: { n: "article-clear" },
                    onPointerDown(event) {
                      event.preventDefault();
                    },
                  },
                  ["清除选区"],
                ),
              ],
            ),
        }),
      ]),
      Popover(
        {
          open: model.popover_open,
          anchor: () => excerpt_trigger?.$elm,
          onClose: model.close_popover,
          id: "article-excerpt-popover",
          class:
            "flex min-h-48 w-96 max-w-full flex-col gap-3 rounded-lg border tt-bg-popover p-3 text-sm tt-text-popover-foreground shadow-lg",
          attributes: {
            n: "article-excerpt-popover",
            "aria-labelledby": "article-excerpt-popover-title",
          },
        },
        [
          Show({
            when: model.popover_open,
            ok() {
              const renderer = renderMessages([], {
                onClientMessage(message) {
                  const reply = model.on_word_action(message);
                  if (reply) renderer.processMessage(reply);
                },
              });
              const stop_stream = model.play_word_card((message) =>
                renderer.processMessage(message),
              );
              return View(
                {
                  class: "article-word-card flex flex-col gap-3",
                  attributes: { n: "article-excerpt-content" },
                  onUnmounted() {
                    stop_stream();
                    renderer.destroy();
                  },
                },
                [
                  View(
                    {
                      id: "article-excerpt-popover-title",
                      class: "font-semibold",
                      attributes: { n: "article-excerpt-popover-title" },
                    },
                    ["A2UI / JSONL 单词卡片"],
                  ),
                  View(
                    {
                      class: "text-xs tt-text-muted-foreground",
                      attributes: {
                        n: "article-word-card-progress",
                        role: "status",
                        "aria-live": "polite",
                      },
                    },
                    [model.stream_progress],
                  ),
                  renderer.element,
                  Button(
                    {
                      store: model.close_excerpt,
                      attributes: { n: "article-excerpt-close" },
                    },
                    ["关闭"],
                  ),
                ],
              );
            },
          }),
        ],
      ),
    ],
  );
}
