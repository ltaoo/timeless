import { afterEach, expect, it, vi } from "vitest";
import { DOMScrollView } from "../host/scroll-view";

afterEach(() => vi.unstubAllGlobals());

it.each([
  [{ maxHeight: "240px" }, "240px"],
  [{ "max-height": "180px" }, "180px"],
  [{}, "100%"],
])("honors explicit scroll limits instead of collapsing auto-sized popovers: %j", (style, expected) => {
  const element = {
    nodeType: 1, style: { cssText: "" },
    setAttribute: vi.fn(), removeAttribute: vi.fn(), appendChild: vi.fn(), addEventListener: vi.fn(),
  };
  vi.stubGlobal("document", {
    createElement: () => element,
    createDocumentFragment: () => ({ childNodes: [], appendChild: vi.fn() }),
  });
  const host = DOMScrollView({ build: vi.fn(), elm: { state: { style, attributes: {}, styleSet: [] }, children: [], events: {} } as any });
  host.render();
  const limits = [...element.style.cssText.matchAll(/max-height:\s*([^;]+)/g)];
  expect(limits.at(-1)?.[1]).toBe(expected);
});
