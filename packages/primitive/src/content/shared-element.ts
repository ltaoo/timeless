import { getPlatform } from "../platform";
import { View, type ViewProps } from "./view";
import type { ViewChildren } from "./type";

/** Marks two views as the same visual element across a state change. */
export function SharedElement(
  props: ViewProps & { match: string },
  children?: ViewChildren,
) {
  const { match, ...rest } = props;
  if (typeof match !== "string" || !match.trim()) {
    throw new TypeError("SharedElement.match must be a non-empty string");
  }
  return View({
    ...rest,
    attributes: { n: "shared-element", ...rest.attributes, "data-shared-element": match },
  }, children);
}

/** Run a synchronous state change, animating matching views in the same window. */
export function transitionSharedElements(
  update: () => void,
  options: { duration?: number } = {},
): Promise<void> {
  const duration = options.duration ?? 300;
  if (!Number.isFinite(duration) || duration < 0) {
    throw new RangeError("Shared element duration must be finite and non-negative");
  }
  try {
    const transition = getPlatform().transitionSharedElements;
    if (transition) return transition(update, { duration });
    update();
    return Promise.resolve();
  } catch (error) {
    return Promise.reject(error);
  }
}
