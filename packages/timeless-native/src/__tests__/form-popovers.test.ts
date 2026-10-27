import { afterEach, expect, it, vi } from "vitest";
import { View, vm } from "@timeless/timeless";
import { Cascader } from "../../../shadcn/src/modules/cascader";
import { DateRangePicker } from "../../../shadcn/src/modules/date-range-picker";
import { buildAndRender } from "../renderer";

function all(node: any): any[] {
  return [node, ...(node.children ?? []).flatMap(all)];
}

afterEach(() => {
  vi.runOnlyPendingTimers();
  vi.useRealTimers();
});

it("mounts the dual calendar once and opens it immediately without rebuilding days", () => {
  vi.useFakeTimers();
  const store = vm.DateRangePickerCore({ today: new Date(2026, 9, 26) });
  const view = DateRangePicker({ store, attributes: { n: "dates" } });
  const { dom } = buildAndRender(view);
  view.onMounted({ target: view.$elm });
  const popup = all(dom).find((node) => node.type === "floating");
  const trigger = all(dom).find((node) => node.attrs?.n === "dates-trigger");
  const days = all(dom).filter((node) => node.attrs?.["data-date"]);
  expect(days.length).toBeGreaterThanOrEqual(56);
  expect(popup.open).toBe(false);
  for (let i = 0; i < 3; i++) {
    trigger._dispatchNativeEvent("click", {});
    expect(popup.open).toBe(true);
    expect(popup.anchor).toBe(trigger);
    popup.listeners.dismiss();
    expect(popup.open).toBe(false);
    const current = all(dom).filter((node) => node.attrs?.["data-date"]);
    expect(current.length).toBe(days.length);
    expect(current.every((day, index) => day === days[index])).toBe(true);
  }
  store.$presence.show();
  view.onUnmounted();
  expect(popup.open).toBe(false);
});

it("supports Cascader mouse, keyboard, disabled options, clearing and dismissal", () => {
  vi.useFakeTimers();
  const store = new vm.CascaderCore({
    allowClear: true,
    options: [
      { value: "disabled", label: "Unavailable", disabled: true },
      { value: "province", label: "Province", children: [
        { value: "city", label: "City", children: [
          { value: "district", label: "District" },
        ] },
      ] },
    ],
  });
  const view = View({}, [Cascader({ store, attributes: { n: "region" } })]);
  const { dom } = buildAndRender(view);
  view.onMounted({ target: view.$elm });
  const find = (name: string) => all(dom).find((node) => node.attrs?.n === name);
  const trigger = find("region-trigger");
  const option = (value: string) => all(dom).find((node) => node.attrs?.["data-value"] === value);
  trigger._dispatchNativeEvent("click", {});
  vi.runAllTimers();
  let popup = find("region");
  expect(popup).toMatchObject({ type: "floating", open: true, anchor: trigger });
  expect(trigger.attrs["aria-expanded"]).toBe("true");
  option("disabled")._dispatchNativeEvent("click", {});
  expect(store.value).toBeNull();
  expect(store.open).toBe(true);
  option("province")._dispatchNativeEvent("click", {});
  vi.runAllTimers();
  expect(find("cascader-panel-1").type).toBe("scroll-view");
  option("city")._dispatchNativeEvent("click", {});
  vi.runAllTimers();
  option("district")._dispatchNativeEvent("click", {});
  vi.runAllTimers();
  expect(store.value).toEqual(["province", "city", "district"]);
  expect(store.displayText).toBe("Province / City / District");
  expect(store.open).toBe(false);
  trigger._dispatchNativeEvent("mouseenter", {});
  vi.runAllTimers();
  find("cascader-clear")._dispatchNativeEvent("click", {});
  vi.runAllTimers();
  expect(store.value).toBeNull();
  trigger._dispatchNativeEvent("keydown", { key: "ArrowDown" });
  vi.runAllTimers();
  popup = find("region");
  for (const key of ["ArrowDown", "ArrowRight", "ArrowRight", "Enter"]) {
    popup._dispatchNativeEvent("keydown", { key });
    vi.runAllTimers();
  }
  expect(store.value).toEqual(["province", "city", "district"]);
  trigger._dispatchNativeEvent("click", {});
  vi.runAllTimers();
  find("region").listeners.dismiss();
  vi.runAllTimers();
  expect(store.open).toBe(false);
  view.onUnmounted();
});
