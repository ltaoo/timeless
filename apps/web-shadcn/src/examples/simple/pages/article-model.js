import { computed, ref, vm } from "@timeless/timeless";
import word_card_jsonl from "./article-word-card.jsonl?raw";

const WORD_CARD_MESSAGES = word_card_jsonl
  .trim()
  .split(/\r?\n/)
  .map((line) => JSON.parse(line));

const SAMPLE_HTML = `<article>
<h1>让文字成为可交互内容</h1>
<p>Good design has a timeless quality. 选中 <strong>timeless</strong> 后点击「摘录」，体验 JSONL 单词卡片、学习笔记和生词本。</p>
<p>这是一篇由 <strong>HTML 解析后渲染</strong>的文章。拖动鼠标选中任意文字，Tools 会出现在选区旁边，右侧同步显示选中文字、起止位置和矩形坐标。</p>
<h2>跨段落选择</h2>
<p>选区可以跨过<strong>粗体</strong>、<em>斜体</em>和 <code>行内代码</code>，也可以覆盖多个段落。试着在拖动时观察位置的连续变化。</p>
<blockquote>选区信息来自宿主的真实排版结果，而不是根据字符数量估算。</blockquote>
<h2>包含中文与 Emoji</h2>
<p>你好，Timeless 👋。选区的 start / end 以 UTF-16 为单位，Emoji 可能占用两个单位。</p>
<ul><li>选中文字后点击「摘录」，保存本次选中的片段。</li><li>点击「清除选区」或文章中的空白处关闭工具栏。</li><li>展开下方 HTML 编辑区，修改内容后点击「渲染 HTML」。</li></ul>
<p>这是一个 <a href="https://example.com/article">链接示例</a>。HTML 中的脚本、事件处理属性和不安全链接会在解析时被过滤。</p>
</article>`;

function empty_selection() {
  return {
    text: "",
    start: 0,
    end: 0,
    rect: null,
    rects: [],
    viewport: { width: 0, height: 0 },
  };
}

export function ArticlePageModel() {
  const content = ref(SAMPLE_HTML);
  const source = new vm.InputCore({ defaultValue: SAMPLE_HTML });
  const selection = ref(empty_selection());
  const quote = ref("尚未摘录文字。");
  const excerpt_messages = ref([]);
  const stream_progress = ref("");
  const wordbook = ref([]);
  const popover_open = ref(false);
  let stream_timer;
  function stop_stream() {
    clearTimeout(stream_timer);
    stream_timer = undefined;
  }
  function close_popover() {
    stop_stream();
    popover_open.set(false);
  }
  const status = ref("在文章中拖动鼠标选择文字，查看实时选区信息。");
  let article;
  const visible = ref(false);
  const tools_style = computed(selection, ({ rect, viewport }) => ({
    position: "fixed",
    zIndex: 60,
    width: 220,
    height: 40,
    left: `${Math.max(8, Math.min(rect?.left ?? 8, viewport.width - 228))}px`,
    top: `${Math.max(8, Math.min((rect?.top ?? 52) >= 52 ? (rect?.top ?? 52) - 44 : (rect?.bottom ?? 0) + 8, viewport.height - 48))}px`,
  }));
  const properties = computed(selection, (value) =>
    JSON.stringify(
      {
        text: value.text,
        start: value.start,
        end: value.end,
        length: value.end - value.start,
        rect: value.rect,
        rects: value.rects,
      },
      null,
      2,
    ),
  );
  function clear() {
    close_popover();
    article?.clearSelection?.();
    selection.set(empty_selection());
    visible.set(false);
  }
  return {
    content,
    source,
    selection,
    visible,
    tools_style,
    properties,
    quote,
    excerpt_messages,
    stream_progress,
    play_word_card(deliver) {
      stop_stream();
      const messages = excerpt_messages.value;
      let index = 0;
      function next() {
        const message = messages[index++];
        if (index < messages.length) stream_timer = setTimeout(next, 1000);
        deliver(message);
        stream_progress.set(
          `JSONL：${index}/${messages.length} · ${index === messages.length ? "渲染完成" : "每条间隔 1s"}`,
        );
      }
      stream_progress.set(`JSONL：0/${messages.length} · 2s 后开始渲染`);
      stream_timer = setTimeout(next, 2000);
      return stop_stream;
    },
    wordbook,
    on_word_action(message) {
      const action = message.action;
      if (
        action?.name !== "add_to_wordbook" ||
        action.surfaceId !== "article-excerpt"
      )
        return;
      const entry = action.context;
      if (typeof entry?.word !== "string" || typeof entry.note !== "string")
        return;
      wordbook.set([
        ...wordbook.value.filter((item) => item.word !== entry.word),
        { ...entry },
      ]);
      status.set(
        `已保存 ${entry.word} 到生词本（当前会话共 ${wordbook.value.length} 个词条）。`,
      );
      return {
        version: "v0.9.1",
        updateDataModel: {
          surfaceId: "article-excerpt",
          path: "/save",
          value: {
            label: "更新生词本笔记",
            result: `已保存 ${entry.word} · 共 ${wordbook.value.length} 个词条${entry.note ? ` · 笔记：${entry.note}` : ""}`,
          },
        },
      };
    },
    popover_open,
    close_popover,
    close_excerpt: new vm.ButtonCore({
      variant: "outline",
      onClick: close_popover,
    }),
    status,
    attach(target) {
      article = target;
    },
    on_selection(value) {
      close_popover();
      selection.set(value);
      visible.set(Boolean(value.text && value.rect));
    },
    on_pointer_down() {
      close_popover();
      visible.set(false);
    },
    on_link(url) {
      status.set(`点击链接：${url}`);
    },
    dismiss: clear,
    render: new vm.ButtonCore({
      onClick() {
        clear();
        content.set(String(source.value ?? ""));
        status.set("已重新解析并渲染 HTML。");
      },
    }),
    excerpt: new vm.ButtonCore({
      variant: "ghost",
      size: "sm",
      onClick() {
        if (!selection.value.text) return;
        close_popover();
        quote.set(selection.value.text);
        excerpt_messages.set([
          ...WORD_CARD_MESSAGES.slice(0, 3),
          {
            version: "v0.9.1",
            updateDataModel: {
              surfaceId: "article-excerpt",
              path: "/note",
              value:
                wordbook.value.find((item) => item.word === "timeless")?.note ??
                "",
            },
          },
          {
            version: "v0.9.1",
            updateDataModel: {
              surfaceId: "article-excerpt",
              path: "/excerpt",
              value: {
                text: selection.value.text,
                range: `UTF-16：${selection.value.start}–${selection.value.end} · ${selection.value.end - selection.value.start} 个单位`,
              },
            },
          },
          // Restore bound data before the input components arrive.
          WORD_CARD_MESSAGES[3],
        ]);
        popover_open.set(true);
        status.set(
          `已摘录 ${selection.value.end - selection.value.start} 个 UTF-16 单位。`,
        );
      },
    }),
    clear: new vm.ButtonCore({ variant: "ghost", size: "sm", onClick: clear }),
    destroy() {
      stop_stream();
      article = null;
      for (const value of [
        visible,
        tools_style,
        properties,
        content,
        source,
        selection,
        quote,
        excerpt_messages,
        stream_progress,
        wordbook,
        popover_open,
        status,
        this.render,
        this.excerpt,
        this.clear,
        this.close_excerpt,
      ])
        value.destroy();
    },
  };
}
