import { afterEach, expect, it, vi } from "vitest";
import { Button, Input, LazyView, NumberInput, Popover, ScrollView, Show, Textarea, Text, View, ref } from "@timeless/timeless";
import { buildAndRender } from "../renderer";
import { NativeUpdate } from "../updates";

afterEach(() => {
  if (vi.isFakeTimers()) vi.runOnlyPendingTimers();
  vi.useRealTimers();
  delete (globalThis as any).__nativeBridge_notifyUpdate;
  delete (globalThis as any).__nativeBridge_relayout;
});

it("reports actual host mutations and propagates revisions without treating events as updates", () => {
  const value = ref("");
  const input = Input({ value, attributes: { n: "field" } });
  const button = Button({ attributes: { n: "action" }, onClick() {} }, ["Click"]);
  const { dom } = buildAndRender(View({ attributes: { n: "root" } }, [input, button]));
  const notify = vi.fn();
  (globalThis as any).__nativeBridge_notifyUpdate = notify;
  const revision = dom._nativeSubtreeRevision;
  dom.children[1]._dispatchNativeEvent("click", {});
  dom.children[1]._setStyleState("hover", true);
  expect(notify).not.toHaveBeenCalled();
  expect(dom._nativeSubtreeRevision).toBe(revision);
  value.as("Text");
  expect(notify).toHaveBeenCalledWith(dom.children[0], NativeUpdate.paint);
  expect(dom._nativeSubtreeRevision).toBeGreaterThan(revision);
  notify.mockClear();
  input.$elm.setValue("Text");
  expect(notify).not.toHaveBeenCalled();
  dom.children[0].value = "Native edit";
  expect(notify).toHaveBeenCalledWith(dom.children[0], NativeUpdate.paint);
});

it.each([Input, Textarea, NumberInput])("pushes field values directly without requesting page layout", (factory) => {
  vi.useFakeTimers();
  const { dom, vnode } = buildAndRender(factory({ attributes: { n: "local-field" } } as any));
  vi.runAllTimers();
  const relayout = vi.fn();
  const changed = vi.fn();
  (globalThis as any).__nativeBridge_relayout = relayout;
  dom._onValueChange = changed;
  for (let index = 0; index < 100; index++) vnode.setValue(String(index));
  vi.runAllTimers();
  expect(changed).toHaveBeenCalledTimes(100);
  expect(dom.value).toBe("99");
  expect(relayout).not.toHaveBeenCalled();
  changed.mockClear();
  vnode.setValue("99");
  expect(changed).not.toHaveBeenCalled();
});

it("keeps live viewport observations out of layout invalidation while preserving scroll commands", () => {
  vi.useFakeTimers();
  const scroll = ScrollView({ attributes: { n: "viewport" } });
  const { dom } = buildAndRender(View({ attributes: { n: "page" } }, [scroll]));
  vi.runAllTimers();
  const notify = vi.fn();
  (globalThis as any).__nativeBridge_notifyUpdate = notify;
  const revision = dom._nativeSubtreeRevision;
  for (let index = 0; index < 100; index++)
    Object.assign(dom.children[0], {
      scrollTop: index,
      scrollLeft: index,
      clientWidth: 800,
      clientHeight: 600,
      scrollWidth: 1600,
      scrollHeight: 10000,
    });
  expect(notify).not.toHaveBeenCalled();
  expect(dom._nativeSubtreeRevision).toBe(revision);
  scroll.$elm.scrollTop = 200;
  expect(dom.children[0].scrollRequest).toEqual({ top: 200 });
  expect(notify).toHaveBeenCalledWith(dom.children[0], NativeUpdate.layout);
});

it("distinguishes text sizing, metadata, style and structural updates", () => {
  const text = Text("Before");
  const view = View({ attributes: { n: "content" } }, [text]);
  const { dom } = buildAndRender(view);
  const notify = vi.fn();
  (globalThis as any).__nativeBridge_notifyUpdate = notify;
  text.$elm.setText("After");
  expect(notify).toHaveBeenCalledWith(dom.children[0], NativeUpdate.text);
  view.$elm.setAttribute("aria-label", "Content");
  expect(notify).toHaveBeenCalledWith(dom, NativeUpdate.paint);
  view.$elm.setStyleValue("width", "200px");
  expect(notify).toHaveBeenCalledWith(dom, NativeUpdate.layout);
  (view.$elm as any).insert(1, [View({ attributes: { n: "inserted" } })]);
  expect(notify).toHaveBeenCalledWith(dom, NativeUpdate.structure);
});

it("invalidates lazy content and floating content inserted through logical containers", () => {
  vi.useFakeTimers();
  const open = ref(false);
  const lazy = LazyView({}, () => View({ attributes: { n: "loaded" } }));
  const { dom } = buildAndRender(View({ attributes: { n: "lazy-root" } }, [lazy, Show({ when: open, ok: () => Popover({ open: true, anchor: () => dom }, ["Choices"]) })]));
  const before = dom._nativeSubtreeRevision;
  (lazy.$elm as any).replaceChildren([View({ attributes: { n: "replacement" } })]);
  expect(dom.children[0].children[0].parentNode).toBe(dom.children[0]);
  expect(dom._nativeSubtreeRevision).toBeGreaterThan(before);
  const revision = dom._nativeSubtreeRevision;
  open.as(true);
  expect(dom.children[1].children[0].type).toBe("floating");
  expect(dom._nativeSubtreeRevision).toBeGreaterThan(revision);
});
