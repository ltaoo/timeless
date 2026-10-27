import { expect, it, vi } from "vitest";
import { ArticlePageModel } from "../../../../apps/web-shadcn/src/examples/simple/pages/article-model.js";
import { ArticlePageView } from "../../../../apps/web-shadcn/src/examples/simple/pages/article-view.js";
import { buildAndRender } from "../renderer";
import { View } from "@timeless/timeless";
import { compileWebStyles } from "../../../vite-plugin/src/web-styles";
import { registerWebStyleSheet } from "../web-styles";

function all(node: any): any[] { return [node, ...(node.children ?? []).flatMap(all)]; }
it("renders safe parsed HTML spans and exposes an interactive Tools surface for host selections", () => {
  vi.useFakeTimers();
  const model = ArticlePageModel();
  const view = ArticlePageView(model);
  const { dom } = buildAndRender(view);
  view.onMounted({ target: view.$elm });
  const find = (name: string) => all(dom).find((node) => node.attrs?.n === name);
  try {
    const content = find("article-content");
    expect(content.richText.spans.some((span: any) => span.style["font-weight"] === "700")).toBe(true);
    content._onSelectionChange({ text: "HTML", start: 10, end: 14, rect: { x: 100, y: 120, left: 100, top: 120, right: 140, bottom: 140, width: 40, height: 20 }, rects: [], viewport: { width: 900, height: 800 } });
    const tools = find("article-tools");
    expect(tools.type).toBe("floating");
    expect(tools.kind).toBe("fixed");
    expect(tools.style.left).toBe("100px");
    content._dispatchNativeEvent("pointerdown");
    expect(find("article-tools")).toBeUndefined();
    expect(model.selection.value.text).toBe("HTML");
    content._onSelectionChange({ ...model.selection.value, end: 15 });
    expect(find("article-tools")).toBeDefined();
    find("article-excerpt")._dispatchNativeEvent("click");
    expect(model.quote.value).toBe("HTML");
    const popover = find("article-excerpt-popover");
    expect(popover.kind).toBe("popover");
    expect(popover.open).toBe(true);
    expect(popover.anchor).toBe(find("article-excerpt"));
    const a2ui_text = (id: string) => all(find(`a2ui-Text:${id}:content`)).filter((node) => node.type === "text").map((node) => node.value).join("");
    expect(find("a2ui-Text:word:content")).toBeUndefined();
    expect(find("a2ui-surface:article-excerpt")).toBeUndefined();
    vi.advanceTimersByTime(1999);
    expect(find("a2ui-surface:article-excerpt")).toBeUndefined();
    vi.advanceTimersByTime(1);
    expect(find("a2ui-surface:article-excerpt")).toBeDefined();
    vi.advanceTimersByTime(1000);
    expect(a2ui_text("word")).toBe("");
    vi.advanceTimersByTime(1000);
    expect(a2ui_text("word")).toBe("timeless");
    expect(find("a2ui-TextField:note:input")).toBeUndefined();
    vi.advanceTimersByTime(2999);
    expect(find("a2ui-TextField:note:input")).toBeUndefined();
    vi.advanceTimersByTime(1);
    expect(a2ui_text("quote")).toBe("HTML");
    expect(a2ui_text("range")).toBe("UTF-16：10–15 · 5 个单位");
    expect(a2ui_text("word")).toBe("timeless");
    expect(a2ui_text("pronunciation")).toBe("/ˈtaɪmləs/");
    expect(a2ui_text("translation")).toContain("永不过时的");
    expect(all(dom).filter((node) => node.attrs?.n === "a2ui-Text:example-en:content")).toHaveLength(2);
    const note = find("a2ui-TextField:note:input");
    note.value = "联想：不受时间限制";
    note._dispatchNativeEvent("input");
    find("a2ui-Button:add:content")._dispatchNativeEvent("click");
    expect(model.wordbook.value).toMatchObject([{ word: "timeless", note: "联想：不受时间限制", excerpt: "HTML" }]);
    expect(a2ui_text("feedback")).toContain("已保存 timeless");
    expect(a2ui_text("add-label")).toBe("更新生词本笔记");
    note.value = "新的笔记";
    note._dispatchNativeEvent("input");
    find("a2ui-Button:add:content")._dispatchNativeEvent("click");
    expect(model.wordbook.value).toHaveLength(1);
    expect(model.wordbook.value[0].note).toBe("新的笔记");
    find("article-excerpt-close")._dispatchNativeEvent("click");
    expect(popover.open).toBe(false);
    expect(find("a2ui-surfaces")).toBeUndefined();
    find("article-excerpt")._dispatchNativeEvent("click");
    vi.advanceTimersByTime(7000);
    expect(a2ui_text("quote")).toBe("HTML");
    expect(find("a2ui-TextField:note:input").value).toBe("新的笔记");
    content._onSelectionChange({ ...model.selection.value, text: "你好👋", start: 1, end: 5 });
    expect(popover.open).toBe(false);
    find("article-excerpt")._dispatchNativeEvent("click");
    vi.advanceTimersByTime(7000);
    expect(a2ui_text("quote")).toBe("你好👋");
    popover._dispatchNativeEvent("dismiss");
    expect(popover.open).toBe(false);
    find("article-excerpt")._dispatchNativeEvent("click");
    find("article-clear")._dispatchNativeEvent("click");
    vi.advanceTimersByTime(5000);
    expect(popover.open).toBe(false);
    expect(find("a2ui-surfaces")).toBeUndefined();
    expect(find("article-tools")).toBeUndefined();
    model.source.setValue('<p onclick="bad()">安全<strong>内容</strong></p><script>bad()</script>'); model.render.click();
    expect(content.richText.text).toBe("安全内容");
    expect(content.richText.html).not.toMatch(/onclick|script|bad/);
  } finally { view.onUnmounted(); model.destroy(); vi.runOnlyPendingTimers(); vi.useRealTimers(); }
});

it.each(["pointerdown", "clear"])("does not repaint closing Tools with light theme colors on %s", (action) => {
  vi.useFakeTimers();
  registerWebStyleSheet("article-close", compileWebStyles(`
    :root { --background: #fff; }
    .dark { --background: #090909; }
    .tt-bg-background { background-color: var(--background); }
  `, "article-close.css"));
  const model = ArticlePageModel();
  const view = View({ class: "dark", attributes: { n: "article-test-root" } }, [ArticlePageView(model)]);
  const { dom } = buildAndRender(view);
  view.onMounted({ target: view.$elm });
  const find = (name: string) => all(dom).find((node) => node.attrs?.n === name);
  try {
    const content = find("article-content");
    content._onSelectionChange({ text: "HTML", start: 10, end: 14, rect: { left: 100, top: 120, bottom: 140 }, rects: [], viewport: { width: 900, height: 800 } });
    const tools = find("article-tools");
    expect(tools.style["background-color"]).toBe("#090909ff");
    const paints: string[] = [];
    tools._onStyleChange = (style: any) => paints.push(style["background-color"]);
    if (action === "pointerdown") content._dispatchNativeEvent("pointerdown");
    else find("article-clear")._dispatchNativeEvent("click");
    vi.runOnlyPendingTimers();
    expect(find("article-tools")).toBeUndefined();
    expect(paints).not.toContain("#ffffffff");
  } finally {
    view.onUnmounted(); model.destroy(); vi.runOnlyPendingTimers(); vi.useRealTimers();
    registerWebStyleSheet("article-close", { rules: [], properties: {} });
  }
});
