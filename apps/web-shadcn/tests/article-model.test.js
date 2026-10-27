import { expect, it, vi } from "vitest";
import { ArticlePageModel } from "../src/examples/simple/pages/article-model.js";

it("shows Tools and live offsets and rectangles, excerpts text and clears the host selection", () => {
  const model = ArticlePageModel();
  let cleared = 0;
  model.attach({ clearSelection() { cleared++; } });
  try {
    expect(model.visible.value).toBe(false);
    model.on_selection({ text: "你好👋", start: 2, end: 6, rect: { x: 850, y: 100, left: 850, top: 100, right: 900, bottom: 120, width: 50, height: 20 }, rects: [], viewport: { width: 1000, height: 800 } });
    expect(model.visible.value).toBe(true);
    model.on_pointer_down();
    expect(model.visible.value).toBe(false);
    expect(model.selection.value.text).toBe("你好👋");
    expect(cleared).toBe(0);
    model.on_selection({ ...model.selection.value, end: 7 });
    expect(model.visible.value).toBe(true);
    model.on_selection({ ...model.selection.value, end: 6 });
    expect(JSON.parse(model.properties.value)).toMatchObject({ start: 2, end: 6, length: 4, text: "你好👋" });
    expect(model.tools_style.value.left).toBe("772px");
    expect(model.tools_style.value.top).toBe("56px");
    model.excerpt.click();
    expect(model.quote.value).toBe("你好👋");
    expect(model.popover_open.value).toBe(true);
    expect(model.excerpt_messages.value).toHaveLength(6);
    expect(model.excerpt_messages.value.find((message) => message.updateDataModel?.path === "/excerpt").updateDataModel.value).toEqual({
      text: "你好👋", range: "UTF-16：2–6 · 4 个单位",
    });
    model.close_excerpt.click();
    expect(model.popover_open.value).toBe(false);
    model.excerpt.click();
    model.clear.click();
    expect(model.popover_open.value).toBe(false);
    model.excerpt.click();
    expect(model.popover_open.value).toBe(false);
    expect(cleared).toBe(1);
    expect(model.visible.value).toBe(false);
    model.source.setValue("<h2>新的文章</h2>"); model.render.click();
    expect(model.content.value).toBe("<h2>新的文章</h2>");
  } finally { model.destroy(); }
});

it("waits two seconds, delivers one JSONL message per second and cancels on close, restart and destroy", () => {
  vi.useFakeTimers();
  const model = ArticlePageModel();
  const deliver = vi.fn();
  try {
    model.on_selection({ ...model.selection.value, text: "timeless", start: 0, end: 8 });
    model.excerpt.click();
    model.play_word_card(deliver);
    expect(deliver).not.toHaveBeenCalled();
    expect(model.stream_progress.value).toContain("2s 后开始渲染");
    vi.advanceTimersByTime(1999);
    expect(deliver).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(deliver).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(999);
    expect(deliver).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    expect(deliver).toHaveBeenCalledTimes(2);
    model.close_popover();
    vi.advanceTimersByTime(5000);
    expect(deliver).toHaveBeenCalledTimes(2);
    model.excerpt.click();
    model.play_word_card(deliver);
    vi.advanceTimersByTime(7000);
    expect(deliver.mock.calls.slice(2).map(([message]) => message)).toEqual(model.excerpt_messages.value);
    expect(model.stream_progress.value).toContain("渲染完成");
    model.play_word_card(deliver);
    model.destroy();
    vi.advanceTimersByTime(5000);
    expect(deliver).toHaveBeenCalledTimes(8);
  } finally { model.destroy(); vi.useRealTimers(); }
});

it("ignores unrelated or invalid wordbook actions", () => {
  const model = ArticlePageModel();
  try {
    for (const message of [
      { error: { message: "Invalid message" } },
      { action: { name: "other", surfaceId: "article-excerpt" } },
      { action: { name: "add_to_wordbook", surfaceId: "other" } },
      { action: { name: "add_to_wordbook", surfaceId: "article-excerpt", context: { word: "timeless", note: 42 } } },
    ]) expect(model.on_word_action(message)).toBeUndefined();
    expect(model.wordbook.value).toEqual([]);
  } finally { model.destroy(); }
});
