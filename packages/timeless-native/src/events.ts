const listeners = new Map<string, Set<(event: any) => void>>();

export function addNativeEventListener(
  name: string,
  handler: (event: any) => void,
) {
  const handlers = listeners.get(name) ?? new Set();
  handlers.add(handler);
  listeners.set(name, handlers);
  return () => {
    handlers.delete(handler);
    if (!handlers.size) listeners.delete(name);
  };
}

export function dispatchNativeGlobalEvent(name: string, event: any) {
  for (const handler of [...(listeners.get(name) ?? [])]) handler(event);
}

/** The host supplies ancestry and geometry for shared delegated interactions. */
export function bindNativeEventTarget(node: any) {
  node.getAttribute = (name: string) => node.attrs?.[name] ?? null;
  node.getBoundingClientRect = () =>
    node._getBoundingClientRect?.() ?? {
      x: 0,
      y: 0,
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      width: 0,
      height: 0,
    };
  node.closest = (selector: string) => {
    // shortcut: Support type and attribute selectors used by delegated controls; extend for other selectors when needed.
    const selectors = selector.split(",").map((value) => value.trim());
    for (let target = node; target; target = target.parentNode) {
      if (
        selectors.some((part) => {
          const attribute = part.match(
            /^\[([\w-]+)(?:=["']?([^"'\]]+)["']?)?\]$/,
          );
          return attribute
            ? target.attrs?.[attribute[1]] != null &&
                (attribute[2] === undefined ||
                  String(target.attrs[attribute[1]]) === attribute[2])
            : target.type === part;
        })
      )
        return target;
    }
    return null;
  };
}
