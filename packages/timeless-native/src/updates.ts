export const NativeUpdate = { paint: 1, layout: 2, structure: 4, text: 8 } as const;

const clock = ((globalThis as any).__timeless_native_updates ??= { revision: 0 });

export function notifyNativeUpdate(node: any, kind: number) {
  if (!node?._nativeTracked) return;
  const revision = ++clock.revision;
  node._nativeRevision = revision;
  for (let current = node, depth = 0; current && depth < 4096; current = current.parentNode, depth++)
    current._nativeSubtreeRevision = revision;
  (globalThis as any).__nativeBridge_notifyUpdate?.(node, kind);
}

/** Track host values, including values written back by the native input controls. */
export function trackNativeNode(node: any) {
  if (!node || node._nativeTracked) return;
  Object.defineProperty(node, "_nativeTracked", { value: true });
  node._nativeRevision = node._nativeSubtreeRevision = ++clock.revision;
  for (const key of Object.keys(node)) {
    // Native viewport metrics are observations; scrollRequest carries programmatic changes.
    if (key.startsWith("_") || [
      "style", "attrs", "children", "listeners", "parentNode",
      "scrollTop", "scrollLeft", "scrollWidth", "scrollHeight", "clientWidth", "clientHeight",
    ].includes(key)) continue;
    const descriptor = Object.getOwnPropertyDescriptor(node, key)!;
    if (!descriptor.configurable || descriptor.get || typeof descriptor.value === "function") continue;
    let value = descriptor.value;
    Object.defineProperty(node, key, {
      configurable: true,
      enumerable: descriptor.enumerable,
      get: () => value,
      set(next) {
        if (Object.is(value, next)) return;
        value = next;
        const kind = key === "type" || node.type === "select-option" || node.type === "select-option-group" || key === "revision"
          ? NativeUpdate.structure
          : key === "value" && node.type === "text" ? NativeUpdate.text
          : ["value", "placeholder", "checked", "indeterminate", "svg", "name", "color"].includes(key)
            ? NativeUpdate.paint : NativeUpdate.layout;
        notifyNativeUpdate(node, kind);
      },
    });
  }
}
