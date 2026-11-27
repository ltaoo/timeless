import { addNativeEventListener } from "../events";
import { NativeUpdate, notifyNativeUpdate, trackNativeNode } from "../updates";
import { nativeWindowHost } from "../windows";
import { type TimelessElement, isElement, patch, getPlatform, setPlatform } from "@timeless/timeless";
import {
  batchNativeStyles,
  bindNativeStyleRoot,
  clearNativeLayout,
  flushNativeStyles,
  detachNativeStyles,
  refreshNativeStyles,
  invalidateNativeStyles,
} from "../stylesheet";

declare const __nativeBridge_transitionSharedElements: ((update: () => void, duration: number, done: () => void) => void) | undefined;

declare const __nativeBridge_render: (tree: any) => void;
declare const __nativeBridge_relayout: (() => void) | undefined;

import { NativeView } from "@/host/view";
import { NativeModal } from "@/host/modal";
import { NativeTooltip } from "@/host/tooltip";
import { NativeText } from "@/host/text";
import { NativeRichText } from "@/host/rich-text";
import { NativeImg } from "@/host/img";
import { NativeButton } from "@/host/button";
import { NativeInput } from "@/host/input";
import { NativeRow } from "@/host/row";
import { NativeColumn } from "@/host/column";
import { NativeCheckbox } from "@/host/checkbox";
import { NativeRadio } from "@/host/radio";
import { NativeTextarea } from "@/host/textarea";
import { NativeFor } from "@/host/for";
import { NativeShow } from "@/host/show";
import { NativeMatch } from "@/host/match";
import { NativeFragment } from "@/host/fragment";
import { NativePortal } from "@/host/portal";
import { NativeLazyView } from "@/host/lazy-view";
import { NativeGrid } from "@/host/grid";
import { NativeLabel } from "@/host/label";
import { NativeIcon } from "@/host/icon";
import { NativeFilePicker } from "@/host/file-picker";
import { NativeNumberInput } from "@/host/number-input";
import { NativeSelect, NativeSelectOption } from "@/host/select";
import { NativeAspectRatio } from "@/host/aspect-ratio";
import { NativeSplitView, NativeSplitPane } from "@/host/split-view";
import { NativeScrollView } from "@/host/scroll-view";
import { NativeTabView, NativeTabPane } from "@/host/tab-view";
import { NativeTable, isNativeTableType } from "@/host/table";
import { NativeForm } from "@/host/form";
import { NativeListViewV2 } from "@/host/list-view-v2";

function build(elm: TimelessElement): any {
  const host = buildHost(elm);
  const render = host.render;
  host.render = (...args: any[]) =>
    batchNativeStyles(() => {
      const node = render.apply(host, args);
      trackNativeNode(node);
      return node;
    });
  // Reactive lists and Show also mutate outside native event callbacks (RPC, timers).
  for (const name of [
    "insertChildren",
    "removeChildren",
    "insert",
    "remove",
    "move",
    "swap",
    "refresh",
    "replaceChildren",
  ]) {
    const mutate = host[name];
    if (mutate)
      host[name] = (...args: any[]) =>
        batchNativeStyles(() => mutate.apply(host, args));
  }
  for (const name of ["addEventListener", "removeEventListener"]) {
    const listener = host[name];
    if (listener) host[name] = (...args: any[]) => {
      const result = listener.apply(host, args);
      notifyNativeUpdate(host.get$elm(), NativeUpdate.layout);
      return result;
    };
  }
  return host;
}

function buildHost(elm: TimelessElement): any {
  if (elm.t === "list-view-v2") {
    const list = NativeListViewV2({ build, elm });
    elm.$elm = list;
    return list;
  }
  if (elm.t === "form") {
    const form = NativeForm({ build, elm });
    elm.$elm = form;
    return form;
  }
  if (isNativeTableType(elm.t)) {
    const table = NativeTable({ build, elm });
    elm.$elm = table;
    return table;
  }
  if (elm.t === "rich-text") {
    const host = NativeRichText({ build, elm });
    elm.$elm = host;
    return host;
  }
  if (elm.t === "modal" || elm.t === "popover") {
    const surface = NativeModal({ build, elm });
    elm.$elm = surface;
    return surface;
  }
  if (elm.t === "tooltip") {
    const tooltip = NativeTooltip({ build, elm });
    elm.$elm = tooltip;
    return tooltip;
  }
  if (elm.t === "view") {
    const view$ = NativeView({ build, elm });
    elm.$elm = view$;
    return view$;
  }
  if (elm.t === "text") {
    const text$ = NativeText({ elm });
    // @ts-ignore
    elm.$elm = text$;
    return text$;
  }
  if (elm.t === "img") {
    const img$ = NativeImg({ build, elm });
    elm.$elm = img$;
    return img$;
  }
  if (elm.t === "button") {
    const button$ = NativeButton({ build, elm });
    elm.$elm = button$;
    return button$;
  }
  if (elm.t === "input") {
    const input$ = NativeInput({ build, elm });
    elm.$elm = input$;
    return input$;
  }
  if (elm.t === "row") {
    const row$ = NativeRow({ build, elm });
    elm.$elm = row$;
    return row$;
  }
  if (elm.t === "column") {
    const column$ = NativeColumn({ build, elm });
    elm.$elm = column$;
    return column$;
  }
  if (elm.t === "aspect-ratio") {
    const ratio$ = NativeAspectRatio({ build, elm });
    elm.$elm = ratio$;
    return ratio$;
  }
  if (elm.t === "checkbox") {
    const checkbox$ = NativeCheckbox({ build, elm });
    elm.$elm = checkbox$;
    return checkbox$;
  }
  if (elm.t === "radio") {
    const radio$ = NativeRadio({ build, elm });
    elm.$elm = radio$;
    return radio$;
  }
  if (elm.t === "textarea") {
    const textarea$ = NativeTextarea({ build, elm });
    elm.$elm = textarea$;
    return textarea$;
  }
  if (elm.t === "for") {
    const for$ = NativeFor({ build, elm });
    elm.$elm = for$;
    return for$;
  }
  if (elm.t === "show") {
    const show$ = NativeShow({ build, elm });
    elm.$elm = show$;
    return show$;
  }
  if (elm.t === "match") {
    const match$ = NativeMatch({ build, elm });
    elm.$elm = match$;
    return match$;
  }
  if (elm.t === "fragment") {
    const fragment$ = NativeFragment({ build, elm });
    elm.$elm = fragment$;
    return fragment$;
  }
  if (elm.t === "portal") {
    const portal$ = NativePortal({ build, elm });
    elm.$elm = portal$;
    return portal$;
  }
  if (elm.t === "lazy-view") {
    const lazyView$ = NativeLazyView({ build, elm });
    elm.$elm = lazyView$;
    return lazyView$;
  }
  if (elm.t === "grid") {
    const grid$ = NativeGrid({ build, elm });
    elm.$elm = grid$;
    return grid$;
  }
  if (elm.t === "label") {
    const label$ = NativeLabel({ build, elm });
    elm.$elm = label$;
    return label$;
  }
  if (elm.t === "icon") {
    const icon$ = NativeIcon({ build, elm });
    elm.$elm = icon$;
    return icon$;
  }
  if (elm.t === "file-picker") {
    const filePicker$ = NativeFilePicker({ build, elm });
    elm.$elm = filePicker$;
    return filePicker$;
  }
  if (elm.t === "number-input") {
    const numberInput$ = NativeNumberInput({ build, elm });
    elm.$elm = numberInput$;
    return numberInput$;
  }
  if (elm.t === "select-option" || elm.t === "select-option-group") {
    const option = NativeSelectOption({ build, elm });
    elm.$elm = option;
    return option;
  }
  if (elm.t === "select") {
    const select$ = NativeSelect({ build, elm });
    elm.$elm = select$;
    return select$;
  }
  if (elm.t === "split-view") {
    const splitView$ = NativeSplitView({ build, elm });
    elm.$elm = splitView$;
    return splitView$;
  }
  if (elm.t === "split-pane") {
    const splitPane$ = NativeSplitPane({ build, elm });
    elm.$elm = splitPane$;
    return splitPane$;
  }
  if (elm.t === "scroll-view") {
    const scrollView$ = NativeScrollView({ build, elm });
    elm.$elm = scrollView$;
    return scrollView$;
  }
  if (elm.t === "tab-view") {
    const tabView$ = NativeTabView({ build, elm });
    elm.$elm = tabView$;
    return tabView$;
  }
  if (elm.t === "tab-pane") {
    const tabPane$ = NativeTabPane({ build, elm });
    elm.$elm = tabPane$;
    return tabPane$;
  }
  return NativeView({ build, elm });
}

// ─── buildAndRender ───────────────────────────────────────────────────────────

export function buildAndRender(elm: TimelessElement) {
  return batchNativeStyles(() => {
    const vnode = build(elm);
    const dom = vnode.render();
    refreshNativeStyles(dom);
    return { vnode, dom };
  });
}

// ─── nativePlatform ───────────────────────────────────────────────────────────

export function nativePlatform() {
  return {
    hasParent(dom: any) {
      return !!dom.parentNode;
    },
    replaceChild(oldDom: any, newDom: any) {
      const parent = oldDom.parentNode;
      if (!parent) return;
      const idx = parent.children.indexOf(oldDom);
      if (idx !== -1) {
        parent.children[idx] = newDom;
        newDom.parentNode = parent;
        detachNativeStyles(oldDom);
        refreshNativeStyles(newDom);
        invalidateNativeStyles(parent, "structure", ["children"]);
        if (typeof parent._onChildReplaced === "function") {
          parent._onChildReplaced(idx, newDom);
        }
      }
    },
    removeChild(dom: any) {
      const parent = dom.parentNode;
      if (!parent) return;
      const idx = parent.children.indexOf(dom);
      if (idx !== -1) {
        parent.children.splice(idx, 1);
        detachNativeStyles(dom);
        invalidateNativeStyles(parent, "structure", ["children"]);
        if (typeof parent._onChildRemoved === "function") {
          parent._onChildRemoved(idx);
        }
      }
    },
    insertChild(parentDom: any, childDom: any, index: number) {
      parentDom.children.splice(index, 0, childDom);
      childDom.parentNode = parentDom;
      refreshNativeStyles(childDom);
      invalidateNativeStyles(parentDom, "structure", ["children"]);
      if (typeof parentDom._onChildInserted === "function") {
        parentDom._onChildInserted(index, childDom);
      }
    },
    insertBeforeAnchor(anchorDom: any, childDom: any) {
      // Native: children go INSIDE the anchor-based element, not as siblings
      anchorDom.children.push(childDom);
      childDom.parentNode = anchorDom;
      refreshNativeStyles(childDom);
      invalidateNativeStyles(anchorDom, "structure", ["children"]);
      if (typeof anchorDom._onChildInserted === "function") {
        anchorDom._onChildInserted(anchorDom.children.length - 1, childDom);
      }
    },
  };
}

// ─── render ───────────────────────────────────────────────────────────────────

export function render(elm: TimelessElement) {
  if (!elm) {
    console.error("[Render] Element is null");
    return;
  }

  if (isElement(elm)) {
    // HMR path: diff + patch instead of full rebuild
    const hmr = (globalThis as any).__native_hmr;
    if (hmr?.data?.__root) {
      console.log("[Native HMR] Patching existing tree...");
      patch(hmr.data.__root, elm, {
        buildAndRender,
        platform: nativePlatform(),
      });
      hmr.data.__root = elm;
      bindNativeStyleRoot(elm.$elm.get$elm());
      if (typeof __nativeBridge_relayout !== "undefined") {
        notifyNativeUpdate(elm.$elm.get$elm(), NativeUpdate.structure);
        clearNativeLayout();
        __nativeBridge_relayout();
      }
      // Re-trigger onMounted so timers/effects are re-established after HMR
      setTimeout(() => {
        if (typeof elm.onMounted === "function") {
          elm.onMounted({ target: elm.$elm?.get$elm?.() || elm.$elm });
        }
      }, 0);
      console.log("[Native HMR] Patch + relayout complete.");
      return;
    }

    const host$ = build(elm);

    if (!host$) {
      console.error("[Render] Element render return null", elm.t);
      return;
    }
    const $root = batchNativeStyles(() => {
      const node = host$.render();
      bindNativeStyleRoot(node);
      return node;
    });
    clearNativeLayout();
    __nativeBridge_render($root);

    // Store root for HMR patching
    if (hmr) {
      hmr.data.__root = elm;
    }

    setTimeout(() => {
      if (typeof elm.onMounted === "function") {
        elm.onMounted({ target: $root });
      }
    }, 0);
    return;
  }
  console.error("[Render] Root Element can't be lazy element");
  return;
}

setPlatform({ ...getPlatform(),
  transitionSharedElements(update, { duration }) {
    if (typeof __nativeBridge_transitionSharedElements !== "function") {
      update();
      return Promise.resolve();
    }
    return new Promise<void>((resolve, reject) => {
      let failed = false;
      __nativeBridge_transitionSharedElements(() => {
        try { update(); flushNativeStyles(); clearNativeLayout(); }
        catch (error) { failed = true; reject(error); }
      }, duration, () => { if (!failed) resolve(); });
    });
  },
  windows: nativeWindowHost(), addEventListener: addNativeEventListener, patchBodyStyle() {} });
