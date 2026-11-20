type Bounds = { x: number; y: number; width: number; height: number };
type Layer = { element: HTMLElement; width: number; height: number; text: boolean };
type Flight = {
  overlay: HTMLElement;
  layers: Layer[];
  animations: Animation[];
  restore: () => void;
  done: () => void;
};
const active = new WeakMap<Document, Map<string, Flight>>();
let snapshot_id = 0;

function bounds(element: HTMLElement): Bounds {
  const rect = element.getBoundingClientRect();
  return { x: rect.x ?? rect.left ?? 0, y: rect.y ?? rect.top ?? 0, width: rect.width, height: rect.height };
}

function geometry(rect: Bounds, layer: Layer) {
  const translate = `translate3d(${rect.x}px, ${rect.y}px, 0)`;
  // Text keeps its font size; stretching two raster-like text copies produces large ghost glyphs.
  return layer.text
    ? { transform: translate, width: `${rect.width}px`, height: `${rect.height}px` }
    : { transform: `${translate} scale(${rect.width / layer.width}, ${rect.height / layer.height})` };
}

/** Freeze a light-DOM view without copying event listeners or interactive identity. */
function snapshot(element: HTMLElement, doc: Document, rect: Bounds): Layer {
  const clone = element.cloneNode(true) as HTMLElement;
  const sources = [element, ...element.querySelectorAll<HTMLElement>("*")];
  const copies = [clone, ...clone.querySelectorAll<HTMLElement>("*")];
  const ids = new Map<string, string>();
  for (const copy of copies) {
    const id = copy.getAttribute("id");
    if (id) ids.set(id, `tt-shared-snapshot-${++snapshot_id}`);
  }
  const local_url = (value: string) => value.replace(/url\((["']?)([^"'#)]*)#([^"')]+)\1\)/g,
    (original, _quote, url, id) => (!url || url === doc.URL?.split("#")[0]) && ids.has(id) ? `url(#${ids.get(id)})` : original);
  for (let i = 0; i < sources.length; i++) {
    const source = sources[i], copy = copies[i];
    const style = doc.defaultView!.getComputedStyle(source);
    copy.style.cssText = Array.from(style).map(key => `${key}:${local_url(style.getPropertyValue(key))};`).join("");
    copy.removeAttribute("data-shared-element");
    const id = copy.getAttribute("id");
    if (id) copy.setAttribute("id", ids.get(id)!);
    for (const name of ["n", "data-n"]) {
      const semantic = copy.getAttribute(name);
      if (semantic) copy.setAttribute(name, `shared-element-snapshot:${semantic}`);
    }
    copy.removeAttribute("autofocus");
    for (const attribute of [...copy.attributes]) {
      if (/^on/i.test(attribute.name)) copy.removeAttribute(attribute.name);
      else if (attribute.value.startsWith("#") && ids.has(attribute.value.slice(1))) copy.setAttribute(attribute.name, `#${ids.get(attribute.value.slice(1))}`);
      else copy.setAttribute(attribute.name, local_url(attribute.value));
    }
    if ("value" in source) (copy as HTMLInputElement).value = (source as HTMLInputElement).value;
    if ("checked" in source) (copy as HTMLInputElement).checked = (source as HTMLInputElement).checked;
    if (source.tagName === "CANVAS") (copy as HTMLCanvasElement).getContext("2d")?.drawImage(source as HTMLCanvasElement, 0, 0);
    copy.style.setProperty("pointer-events", "none", "important");
    copy.style.setProperty("animation", "none", "important");
    copy.style.setProperty("transition", "none", "important");
  }
  Object.assign(clone.style, { position: "absolute", inset: "0", margin: "0", width: "100%", height: "100%", minWidth: "0", minHeight: "0", maxWidth: "none", maxHeight: "none", transform: "none" });
  clone.setAttribute("data-n", "shared-element-snapshot");
  const wrapper = doc.createElement("div");
  wrapper.setAttribute("data-n", "shared-element-snapshot-layer");
  Object.assign(wrapper.style, { position: "absolute", left: "0", top: "0", width: `${rect.width}px`, height: `${rect.height}px`, transformOrigin: "0 0", mixBlendMode: "plus-lighter", willChange: "transform, opacity" });
  wrapper.appendChild(clone);
  return { element: wrapper, width: rect.width, height: rect.height,
    text: element.children.length === 0 && !!element.textContent?.trim() };
}

export function transition_shared_elements(update: () => void, { duration }: { duration: number }): Promise<void> {
  const doc = document;
  const flights = active.get(doc) ?? new Map<string, Flight>();
  active.set(doc, flights);
  function finish(key: string, flight: Flight, remove = true) {
    if (flights.get(key) === flight) flights.delete(key);
    flight.restore();
    for (const animation of flight.animations) animation.cancel();
    if (remove) flight.overlay.remove();
    flight.done();
  }
  function elements() {
    const result = new Map<string, HTMLElement>(), duplicates = new Set<string>();
    for (const element of doc.querySelectorAll<HTMLElement>("[data-shared-element]")) {
      const key = element.getAttribute("data-shared-element")!;
      const rect = bounds(element);
      const style = doc.defaultView?.getComputedStyle(element);
      if (!key || rect.width <= 0 || rect.height <= 0 || style?.visibility === "hidden") continue;
      if (result.has(key)) duplicates.add(key);
      result.set(key, element);
    }
    for (const key of duplicates) result.delete(key);
    return result;
  }
  const before = elements();
  const immediate = duration === 0 || !doc.documentElement.animate || doc.defaultView?.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
  if (immediate) {
    for (const [key, flight] of flights) finish(key, flight);
    try { update(); return Promise.resolve(); } catch (error) { return Promise.reject(error); }
  }

  const sources = new Map<string, { rect: Bounds; overlay: HTMLElement; layers: Layer[]; opacity: number[] }>();
  try {
    for (const [key, element] of before) {
      const flight = flights.get(key);
      const rect = flight ? bounds(flight.layers[0].element) : bounds(element);
      const overlay = flight?.overlay ?? doc.createElement("div");
      const layers = flight?.layers ?? [snapshot(element, doc, rect)];
      const opacity = layers.map(layer => flight ? Number(doc.defaultView!.getComputedStyle(layer.element).opacity) : 1);
      for (let i = 0; i < layers.length; i++) {
        Object.assign(layers[i].element.style, geometry(rect, layers[i]));
        layers[i].element.style.opacity = String(opacity[i]);
      }
      if (flight) finish(key, flight, false);
      sources.set(key, { rect, overlay, layers, opacity });
    }
    // A route can remove all endpoints while a flight is still visible.
    for (const [key, flight] of flights) finish(key, flight);
    update();
    const after = elements();
    const finished: Promise<void>[] = [];
    for (const [key, source] of sources) {
      const target = after.get(key);
      if (!target) { source.overlay.remove(); continue; }
      const destination = bounds(target);
      const next = snapshot(target, doc, destination);
      const layers = source.layers.filter((layer, i) => {
        if (source.opacity[i] > .001) return true;
        layer.element.remove(); return false;
      });
      layers.push(next);
      const overlay = source.overlay;
      overlay.setAttribute("data-n", "shared-element-flight");
      overlay.setAttribute("aria-hidden", "true");
      overlay.inert = true;
      Object.assign(overlay.style, { position: "fixed", left: "0", top: "0", width: "0", height: "0", overflow: "visible", pointerEvents: "none", isolation: "isolate", contain: "layout style", zIndex: "2147483647" });
      for (const layer of layers) {
        Object.assign(layer.element.style, geometry(source.rect, layer));
        if (layer === next) layer.element.style.opacity = "0";
        overlay.appendChild(layer.element);
      }
      doc.body.appendChild(overlay);
      const opacity = target.style.getPropertyValue("opacity"), priority = target.style.getPropertyPriority("opacity");
      target.style.setProperty("opacity", "0", "important");
      let done!: () => void;
      finished.push(new Promise<void>(resolve => { done = resolve; }));
      const flight: Flight = { overlay, layers, animations: [], done, restore() {
        if (opacity) target.style.setProperty("opacity", opacity, priority);
        else target.style.removeProperty("opacity");
      } };
      flights.set(key, flight);
      flight.animations = layers.map(layer => layer.element.animate([
        { ...geometry(source.rect, layer), opacity: layer.element.style.opacity },
        { ...geometry(destination, layer), opacity: layer === next ? 1 : 0 },
      ], { duration, easing: "cubic-bezier(.4,0,.2,1)", fill: "both" }));
      void Promise.all(flight.animations.map(animation => animation.finished)).then(() => {
        if (flights.get(key) === flight) finish(key, flight);
      }, () => { if (flights.get(key) === flight) finish(key, flight); });
    }
    return Promise.all(finished).then(() => {});
  } catch (error) {
    for (const [key, flight] of flights) finish(key, flight);
    for (const source of sources.values()) source.overlay.remove();
    return Promise.reject(error);
  }
}
