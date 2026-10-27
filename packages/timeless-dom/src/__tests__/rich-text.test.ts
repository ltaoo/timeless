import { afterEach, describe, expect, it, vi } from "vitest";
import { RichText } from "@timeless/timeless";

import { DOMRichText } from "@/host/rich-text";
import { build } from "@/renderer/build";

type FakeElement = {
  nodeType: number;
  innerHTML: string;
  style: { cssText: string };
  attributes: Map<string, string>;
  setAttribute(name: string, value: string): void;
  removeAttribute(name: string): void;
  addEventListener(): void;
  removeEventListener(): void;
};

function create_element(): FakeElement {
  return {
    nodeType: 1,
    innerHTML: "",
    style: { cssText: "" },
    attributes: new Map(),
    setAttribute(name, value) {
      this.attributes.set(name, value);
    },
    removeAttribute(name) {
      this.attributes.delete(name);
    },
    addEventListener() {},
    removeEventListener() {},
  };
}

describe("DOMRichText", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("handles Markdown links after hydration and refreshes callbacks during HMR", () => {
    const $element = create_element();
    const listeners = new Map<string, (event: any) => void>();
    $element.addEventListener = vi.fn((name: string, handler: any) =>
      listeners.set(name, handler),
    ) as any;
    const link = { getAttribute: () => "https://example.com" };
    ($element as any).contains = (value: any) => value === link;
    const first = vi.fn();
    const second = vi.fn();
    const element = RichText({
      content: "[link](https://example.com)",
      format: "markdown",
      onLinkPress: first,
    });
    const host = build(element) as DOMRichText;
    host.hydrate(element, $element as unknown as HTMLDivElement);
    const event = { target: { closest: () => link }, preventDefault: vi.fn() };
    listeners.get("click")?.(event);
    expect(first).toHaveBeenCalledWith("https://example.com");
    expect(event.preventDefault).toHaveBeenCalledOnce();
    host.setupEventListener({ onLinkPress: second });
    listeners.get("click")?.(event);
    expect(first).toHaveBeenCalledOnce();
    expect(second).toHaveBeenCalledWith("https://example.com");
    element.onUnmounted();
  });

  it("renders HTML and updates content", () => {
    const $element = create_element();
    vi.stubGlobal("document", {
      createElement: vi.fn(() => $element),
    });
    const element = {
      t: "rich-text",
      $elm: null,
      state: {
        content: "<p>First</p>",
        style: {},
        styleSet: ["article-body"],
        attributes: { "data-format": "html" },
        dataset: {},
      },
      events: {},
    } as any;

    const host = build(element) as DOMRichText;
    const $rendered = host.render() as unknown as FakeElement;

    expect(host.t).toBe("rich-text");
    expect(element.$elm).toBe(host);
    expect($rendered.innerHTML).toContain('data-n="rich-text-p">First</p>');
    expect($rendered.attributes.get("class")).toBe("article-body");
    expect($rendered.attributes.get("data-format")).toBe("html");

    host.setContent("<strong>Updated</strong>");

    expect($rendered.innerHTML).toContain(">Updated</strong>");
    expect($rendered.innerHTML).toContain("font-weight:700");
  });
});

it("reports UTF-16 selection offsets and geometry, updates on scroll and releases document listeners", () => {
  const listeners = new Map<string, () => void>();
  const root = create_element() as any;
  const text_node = {};
  const rect = { x: 20, y: 40, left: 20, top: 40, right: 70, bottom: 60, width: 50, height: 20 };
  const selection = {
    rangeCount: 1, isCollapsed: false,
    getRangeAt: () => ({ startContainer: text_node, endContainer: text_node, startOffset: 3,
      toString: () => "选择👋", getClientRects: () => [rect], getBoundingClientRect: () => rect }),
    removeAllRanges() { this.rangeCount = 0; },
  };
  root.contains = (node: any) => node === text_node;
  root.ownerDocument = {
    addEventListener: (name: string, handler: () => void) => listeners.set(name, handler),
    removeEventListener: (name: string) => listeners.delete(name),
    getSelection: () => selection,
    createRange: () => ({ selectNodeContents() {}, setEnd() {}, toString: () => "前三字" }),
    defaultView: { innerWidth: 1000, innerHeight: 800, addEventListener() {}, removeEventListener() {} },
  };
  const callback = vi.fn();
  const element = RichText({ content: "<p>前三字选择👋</p>", onSelectionChange: callback });
  const host = build(element) as DOMRichText;
  host.hydrate(element, root);
  listeners.get("selectionchange")?.();
  expect(callback).toHaveBeenLastCalledWith(expect.objectContaining({ start: 3, end: 7, text: "选择👋", rect }));
  rect.y = rect.top = 10;
  listeners.get("scroll")?.();
  expect(callback.mock.lastCall?.[0].rect.top).toBe(10);
  (host as any).clearSelection();
  expect(callback.mock.lastCall?.[0].text).toBe("");
  element.onUnmounted();
  expect(listeners.size).toBe(0);
});
