import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { transition_shared_elements } from "../shared-element";

function deferred() {
  let resolve!: () => void, reject!: (error: unknown) => void;
  const promise = new Promise<void>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
let animations: any[];
class Element {
  tagName = "DIV";
  textContent = "";
  attrs = new Map<string, string>();
  children: Element[] = [];
  parent: Element | null = null;
  style: any = {};
  priority = new Map<string, string>();
  presentedRect?: { x: number; y: number; width: number; height: number };
  presentedOpacity?: string;
  constructor(key = "", public width = 96) {
    if (key) this.attrs.set("data-shared-element", key);
    this.style.getPropertyValue = (name: string) => this.style[name] ?? "";
    this.style.getPropertyPriority = (name: string) => this.priority.get(name) ?? "";
    this.style.setProperty = (name: string, value: string, priority = "") => { this.style[name] = value; this.priority.set(name, priority); };
    this.style.removeProperty = (name: string) => { delete this.style[name]; this.priority.delete(name); };
  }
  get attributes() { return [...this.attrs].map(([name, value]) => ({ name, value })); }
  getAttribute(name: string) { return this.attrs.get(name) ?? null; }
  setAttribute(name: string, value: string) { this.attrs.set(name, value); }
  removeAttribute(name: string) { this.attrs.delete(name); }
  appendChild(child: Element) { child.remove(); this.children.push(child); child.parent = this; }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter(child => child !== this); this.parent = null; }
  querySelectorAll(selector: string): Element[] {
    return this.children.flatMap(child => [child, ...child.querySelectorAll("*")]).filter(child => selector === "*" || child.attrs.has("data-shared-element"));
  }
  cloneNode() { const clone = new Element(); clone.attrs = new Map(this.attrs); clone.textContent = this.textContent; for (const child of this.children) clone.appendChild(child.cloneNode()); return clone; }
  getBoundingClientRect() { return this.presentedRect ?? { x: 0, y: 0, width: this.width, height: 72 }; }
  animate(keyframes: any, options: any) {
    const finished = deferred();
    const animation = { keyframes, options, finished: finished.promise, finish: finished.resolve, cancel: vi.fn(() => finished.reject(new Error("cancelled"))) };
    animations.push(animation); return animation;
  }
}
let nodes: Element[];
let doc: any;
beforeEach(() => {
  nodes = [new Element("photo:42")]; animations = [];
  doc = {
    documentElement: new Element(), body: new Element(),
    createElement: () => new Element(),
    querySelectorAll: () => nodes,
    defaultView: {
      matchMedia: () => ({ matches: false }),
      getComputedStyle: (element: Element) => Object.assign([], {
        visibility: "visible", opacity: element.presentedOpacity ?? element.style.opacity ?? "1",
        getPropertyValue: element.style.getPropertyValue,
      }),
    },
  };
  vi.stubGlobal("document", doc);
});
afterEach(() => vi.unstubAllGlobals());

it("animates only transforms and opacity, preserving names and cleaning up snapshots", async () => {
  const old = nodes[0]; old.setAttribute("id", "artwork"); old.setAttribute("n", "photo"); old.setAttribute("filter", "url(#artwork)"); old.style.setProperty("view-transition-name", "user-name", "important");
  const next = new Element("photo:42", 300); next.style.setProperty("opacity", ".8", "important");
  const done = transition_shared_elements(() => { nodes = [next]; }, { duration: 450 });
  expect(doc.body.children).toHaveLength(1);
  expect(doc.body.children[0].getAttribute("aria-hidden")).toBe("true");
  expect(doc.body.children[0].querySelectorAll("[data-shared-element]")).toHaveLength(0);
  const copy = doc.body.children[0].children[0].children[0];
  expect(copy.getAttribute("id")).not.toBe("artwork");
  expect(copy.getAttribute("filter")).toBe(`url(#${copy.getAttribute("id")})`);
  expect(copy.getAttribute("n")).toBe("shared-element-snapshot:photo");
  expect(copy.style.getPropertyValue("pointer-events")).toBe("none");
  expect(next.style.opacity).toBe("0");
  expect(animations).toHaveLength(2);
  expect(animations[1].keyframes).toEqual([
    { transform: "translate3d(0px, 0px, 0) scale(0.32, 1)", opacity: "0" },
    { transform: "translate3d(0px, 0px, 0) scale(1, 1)", opacity: 1 },
  ]);
  expect(animations[1].options.duration).toBe(450);
  animations.forEach(animation => animation.finish()); await done;
  expect(next.style.opacity).toBe(".8");
  expect(next.style.getPropertyPriority("opacity")).toBe("important");
  expect(old.style.getPropertyValue("view-transition-name")).toBe("user-name");
  expect(doc.body.children).toHaveLength(0);
});

it("keeps plain text at its original font size instead of stretching overlapping glyphs", async () => {
  nodes[0].textContent = "Timeless";
  const target = new Element("photo:42", 300); target.textContent = "Timeless";
  const done = transition_shared_elements(() => { nodes = [target]; }, { duration: 450 });
  expect(animations[0].keyframes[0]).toMatchObject({ transform: "translate3d(0px, 0px, 0)", width: "96px" });
  expect(animations[1].keyframes[0]).toMatchObject({ transform: "translate3d(0px, 0px, 0)", width: "96px" });
  expect(animations[1].keyframes[1]).toMatchObject({ transform: "translate3d(0px, 0px, 0)", width: "300px" });
  animations.forEach(animation => animation.finish()); await done;
});

it.each(["unsupported", "reduced", "zero", "duplicate", "hidden"])("updates once without animation for %s", async mode => {
  if (mode === "unsupported") doc.documentElement.animate = undefined;
  if (mode === "reduced") doc.defaultView.matchMedia = () => ({ matches: true });
  if (mode === "duplicate") nodes.push(new Element("photo:42"));
  if (mode === "hidden") nodes = [new Element("photo:42", 0)];
  const update = vi.fn();
  await transition_shared_elements(update, { duration: mode === "zero" ? 0 : 300 });
  expect(update).toHaveBeenCalledOnce();
  expect(animations).toHaveLength(0);
  expect(doc.body.children).toHaveLength(0);
});

it("retargets immediately from the visible frame and blend, including a third geometry", async () => {
  const states: number[] = [];
  const change = (width: number) => () => { states.push(width); nodes = [new Element("photo:42", width)]; };
  const first = transition_shared_elements(change(300), { duration: 450 });
  const overlay = doc.body.children[0];
  for (let i = 0; i < overlay.children.length; i++) {
    overlay.children[i].presentedRect = { x: 40, y: 20, width: 150, height: 72 };
    overlay.children[i].presentedOpacity = i === 0 ? ".75" : ".25";
  }
  const second = transition_shared_elements(change(400), { duration: 450 });
  await first;
  expect(states).toEqual([300, 400]);
  expect(doc.body.children).toEqual([overlay]);
  expect(animations[0].cancel).toHaveBeenCalledOnce();
  expect(animations[2].keyframes[0]).toEqual({ transform: "translate3d(40px, 20px, 0) scale(1.5625, 1)", opacity: "0.75" });
  expect(animations[4].keyframes[0]).toEqual({ transform: "translate3d(40px, 20px, 0) scale(0.375, 1)", opacity: "0" });
  animations.slice(2).forEach(animation => animation.finish()); await second;
  expect(nodes[0].style.opacity).toBeUndefined();
  expect(doc.body.children).toHaveLength(0);
});

it("cancels on zero-duration navigation and rejects update failures without retrying", async () => {
  const first = transition_shared_elements(() => { nodes = [new Element("photo:42", 300)]; }, { duration: 450 });
  const previous = nodes[0];
  await transition_shared_elements(() => { nodes = []; }, { duration: 0 }); await first;
  expect(previous.style.opacity).toBeUndefined();
  expect(doc.body.children).toHaveLength(0);
  nodes = [new Element("photo:42")];
  const update = vi.fn(() => { throw new Error("update failed"); });
  await expect(transition_shared_elements(update, { duration: 300 })).rejects.toThrow("update failed");
  expect(update).toHaveBeenCalledOnce();
  expect(doc.body.children).toHaveLength(0);
});
