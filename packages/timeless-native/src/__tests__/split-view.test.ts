import { SplitView, View } from "@timeless/timeless";
import { describe, expect, it, vi } from "vitest";

import { buildAndRender } from "@/renderer";

describe("NativeSplitView", () => {
  it("renders only panes and preserves fixed/auto sizes", () => {
    const split = SplitView({
      direction: "horizontal",
      panels: [
        { size: 280, style: {}, content: View({}, ["Sidebar"]) },
        { size: "auto", style: {}, content: View({}, ["Content"]) },
      ],
    });

    const { dom } = buildAndRender(split);

    expect(dom.defaultSizes).toEqual([280, 0]);
    expect(dom.children.map((child: any) => child.type)).toEqual([
      "split-pane",
      "split-pane",
    ]);
    expect(dom.children[1].style.flex).toBe("1");
    expect(dom.resizable).toBe(true);
    expect(dom.sizeSpecs).toEqual([280, "auto"]);
    expect(dom.maxSizes).toEqual([0, 0]);
  });

  it("preserves percentage sizes, pane constraints, disabled resizing and pixel resize events", () => {
    const resize = vi.fn();
    const split = SplitView({
      direction: "vertical",
      resizable: false,
      onResize: resize,
      panels: [
        { size: "30%", minSize: 50, maxSize: 180, attributes: { n: "top" }, style: {}, content: View() },
        { size: "auto", minSize: 60, style: {}, content: View() },
      ],
    });
    const { dom } = buildAndRender(split);
    expect(dom.direction).toBe("vertical");
    expect(dom.resizable).toBe(false);
    expect(dom.sizeSpecs).toEqual(["30%", "auto"]);
    expect(dom.minSizes).toEqual([50, 60]);
    expect(dom.maxSizes).toEqual([180, 0]);
    expect(dom.children[0].attrs.n).toBe("top");
    dom._onResize([120, 280]);
    expect(dom.sizes).toEqual([120, 280]);
    expect(resize).toHaveBeenCalledWith([120, 280]);
    dom._onResize([NaN, 280]);
    dom._onResize([120]);
    dom._onResize([-1, 280]);
    expect(resize).toHaveBeenCalledTimes(1);
    expect(dom.sizes).toEqual([120, 280]);
  });
});
