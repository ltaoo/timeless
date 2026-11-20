import { afterEach, expect, it, vi } from "vitest";
import { getPlatform, setPlatform } from "@timeless/timeless";
import { SimplePageModel } from "../src/examples/simple/model.js";

const platform = getPlatform();
afterEach(() => { setPlatform(platform); vi.clearAllTimers(); vi.useRealTimers(); });

it("shares elements across real routes for opening, returning, back and forward", () => {
  vi.useFakeTimers();
  const transitions = [];
  let model;
  setPlatform({ ...platform, transitionSharedElements(update, { duration }) {
    const before = model?.path.value;
    update();
    if (duration === 500) transitions.push([before, model.path.value]);
    return Promise.resolve();
  } });
  model = SimplePageModel();
  try {
    const cards = "/home/transition", detail = "/home/transition/detail";
    model.navigate(cards);
    model.transition.openDetail.click();
    expect(model.path.value).toBe(detail);
    expect(model.title.value).toBe("Timeless 详情");
    expect(model.pages.find((page) => page.key === "transition").current.value).toBe("page");
    expect(model.pages.some((page) => page.key === "shared_detail")).toBe(false);
    expect(model.routePages.filter((page) => page.pageClass.value !== "hidden").map((page) => page.key)).toEqual(["shared_detail"]);
    model.transition.returnToCards.click();
    expect(model.path.value).toBe(cards);
    expect(model.forwardDisabled.value).toBe(false);
    model.forward.click();
    expect(model.path.value).toBe(detail);
    model.back.click();
    expect(model.path.value).toBe(cards);
    expect(transitions).toEqual([[cards, detail], [detail, cards], [cards, detail], [detail, cards]]);
    model.navigate(cards);
    expect(transitions).toHaveLength(4);
    model.navigate("/home/general");
    expect(model.path.value).toBe("/home/general");
    expect(transitions).toHaveLength(4);
    expect(model.forwardDisabled.value).toBe(true);
  } finally { model.destroy(); }
});
