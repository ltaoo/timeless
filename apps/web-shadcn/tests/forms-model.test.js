import { expect, it, vi } from "vitest";
import { FormPageModel } from "../src/examples/simple/pages/forms-model.js";

it("keeps the selected region on route changes and clears it on reset", () => {
  vi.useFakeTimers();
  const model = FormPageModel();
  try {
    model.region.setValue(["zhejiang", "hangzhou", "xihu"]);
    expect(model.regionText.value).toBe("浙江省 / 杭州市 / 西湖区");
    model.region.show();
    model.dismiss();
    expect(model.region.open).toBe(false);
    expect(model.region.value).toEqual(["zhejiang", "hangzhou", "xihu"]);
    model.reset.click();
    expect(model.region.value).toBeNull();
    expect(model.regionText.value).toBe("尚未选择地区");
  } finally {
    model.destroy();
    vi.runAllTimers();
    vi.useRealTimers();
  }
});
