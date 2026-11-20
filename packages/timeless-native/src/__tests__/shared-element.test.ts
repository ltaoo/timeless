import { afterEach, expect, it, vi } from "vitest";
import { SharedElement, View, getPlatform, setPlatform, transitionSharedElements } from "@timeless/timeless";
import { buildAndRender } from "../renderer";

const platform = getPlatform();
afterEach(() => { setPlatform(platform); vi.unstubAllGlobals(); });

it("exports a portable shared element with ordinary view props and children", () => {
  const view = SharedElement({ match: "photo:42", attributes: { n: "photo-detail" }, style: { width: 180 } }, ["Photo"]);
  const { dom } = buildAndRender(view);
  expect(dom.attrs).toMatchObject({ n: "photo-detail", "data-shared-element": "photo:42" });
  expect(dom.style.width).toBe("180");
  expect(view.t).toBe(View().t);
  expect(() => SharedElement({ match: " " })).toThrow(TypeError);
});

it("forwards a state change and duration through the host exactly once", async () => {
  const update = vi.fn();
  const host = vi.fn(async (change) => change());
  setPlatform({ ...platform, transitionSharedElements: host });
  await transitionSharedElements(update);
  expect(host).toHaveBeenCalledWith(update, { duration: 300 });
  expect(update).toHaveBeenCalledOnce();
  await transitionSharedElements(update, { duration: 0 });
  expect(host).toHaveBeenLastCalledWith(update, { duration: 0 });
});

it("works without host animation and rejects invalid durations before changing state", async () => {
  setPlatform({ ...platform, transitionSharedElements: undefined });
  const update = vi.fn();
  const finished = transitionSharedElements(update);
  expect(update).toHaveBeenCalledOnce();
  await finished;
  for (const duration of [-1, NaN, Infinity]) {
    expect(() => transitionSharedElements(update, { duration })).toThrow(RangeError);
  }
  expect(update).toHaveBeenCalledOnce();
  const failure = vi.fn(() => { throw new Error("fallback failed"); });
  await expect(transitionSharedElements(failure)).rejects.toThrow("fallback failed");
  expect(failure).toHaveBeenCalledOnce();
});

it("uses the native bridge and propagates update errors without rerunning the model", async () => {
  const bridge = vi.fn((update, _duration, done) => { update(); done(); });
  vi.stubGlobal("__nativeBridge_transitionSharedElements", bridge);
  const update = vi.fn(() => { throw new Error("model failed"); });
  await expect(transitionSharedElements(update)).rejects.toThrow("model failed");
  expect(update).toHaveBeenCalledOnce();
  expect(bridge).toHaveBeenCalledOnce();
  await transitionSharedElements(() => {}, { duration: 450 });
  expect(bridge.mock.calls[1][1]).toBe(450);
});
