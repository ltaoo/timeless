import {
  TimelessElement,
  VNodeView,
  parseRichText,
  type RichTextDocument,
} from "@timeless/timeless";

import { HostElement } from "./box";

export type DOMRichText = VNodeView<HTMLDivElement> & {
  t: "rich-text";
  setContent(content: string): void;
  setDocument(document: RichTextDocument): void;
  render(): HTMLDivElement;
  hydrate(elm: TimelessElement, $dom: HTMLDivElement): void;
};

export function DOMRichText(props: {
  build: (elm: TimelessElement) => VNodeView;
  elm: TimelessElement;
}): DOMRichText {
  const t = "rich-text";
  const box$ = HostElement({ $elm: null, t, build: props.build });
  let selection_handler = (props.elm.events as any)?.onSelectionChange;
  const cleanups: (() => void)[] = [];
  let previous_selection = "";
  let link_handler = (props.elm.events as any)?.onLinkPress;
  const link_press = (event: Event) => {
    const $elm = box$.methods.get$elm();
    const link = (event.target as Element)?.closest?.("a");
    if (link && $elm?.contains(link) && link_handler) {
      event.preventDefault();
      link_handler(link.getAttribute("href") ?? "");
    }
  };

  function publish_selection() {
    if (!selection_handler) return;
    const root = box$.methods.get$elm();
    const selection = root?.ownerDocument.getSelection();
    const range = selection?.rangeCount ? selection.getRangeAt(0) : null;
    const view = root?.ownerDocument.defaultView;
    let result: any = {
      text: "",
      start: 0,
      end: 0,
      rect: null,
      rects: [],
      viewport: {
        width: view?.innerWidth ?? 0,
        height: view?.innerHeight ?? 0,
      },
    };
    if (
      range &&
      root.contains(range.startContainer) &&
      root.contains(range.endContainer)
    ) {
      const prefix = root.ownerDocument.createRange();
      prefix.selectNodeContents(root);
      prefix.setEnd(range.startContainer, range.startOffset);
      const start = prefix.toString().length,
        text = range.toString();
      const plain = (rect: DOMRect) => ({
        x: rect.x,
        y: rect.y,
        left: rect.left,
        top: rect.top,
        right: rect.right,
        bottom: rect.bottom,
        width: rect.width,
        height: rect.height,
      });
      const rects = selection.isCollapsed
        ? []
        : Array.from(range.getClientRects())
            .filter((rect) => rect.width > 0 && rect.height > 0)
            .map(plain);
      result = {
        ...result,
        start,
        end: start + text.length,
        text,
        rects,
        rect: rects.length ? plain(range.getBoundingClientRect()) : null,
      };
    }
    const serialized = JSON.stringify(result);
    if (serialized === previous_selection) return;
    previous_selection = serialized;
    selection_handler(result);
  }
  function bind_selection(root: HTMLDivElement) {
    const doc = root.ownerDocument;
    if (!selection_handler || !doc || cleanups.length) return;
    doc.addEventListener("selectionchange", publish_selection);
    doc.addEventListener("scroll", publish_selection, true);
    doc.defaultView?.addEventListener("resize", publish_selection);
    cleanups.push(() => {
      doc.removeEventListener("selectionchange", publish_selection);
      doc.removeEventListener("scroll", publish_selection, true);
      doc.defaultView?.removeEventListener("resize", publish_selection);
    });
  }

  const methods = {
    set_document(document: RichTextDocument) {
      const $elm = box$.methods.get$elm();
      if ($elm) {
        $elm.innerHTML = document.html;
      }
    },
  };

  return {
    ...box$.methods,
    setupEventListener(events: any) {
      link_handler = events?.onLinkPress;
      selection_handler = events?.onSelectionChange;
      const root = box$.methods.get$elm();
      if (root) bind_selection(root);
      box$.methods.setupEventListener(events);
    },
    t,
    clearSelection() {
      box$.methods.get$elm()?.ownerDocument.getSelection()?.removeAllRanges();
      publish_selection();
    },
    destroy() {
      cleanups.splice(0).forEach((cleanup) => cleanup());
      const root = box$.methods.get$elm();
      root?.removeEventListener("click", link_press);
    },
    getType() {
      return "view";
    },
    isDocumentFragment() {
      return false;
    },
    setContent(content: string) {
      methods.set_document(parseRichText(content, props.elm.state.format));
    },
    setDocument(document: RichTextDocument) {
      methods.set_document(document);
    },
    render() {
      const $elm = document.createElement("div");
      box$.methods.set$elm($elm);
      box$.methods.applyState(props.elm.state, { initial: true });
      methods.set_document(
        props.elm.state.document ??
          parseRichText(props.elm.state.content || "", props.elm.state.format),
      );
      box$.methods.setupEventListener(props.elm.events);
      $elm.addEventListener("click", link_press);
      bind_selection($elm);
      return $elm;
    },
    hydrate(elm: TimelessElement, $elm: HTMLDivElement) {
      box$.methods.set$elm($elm);
      box$.methods.setupEventListener(elm.events);
      link_handler = (elm.events as any)?.onLinkPress;
      $elm.addEventListener("click", link_press);
      bind_selection($elm);
    },
  };
}

export function isDOMRichText(value: any): value is DOMRichText {
  return value.t === "rich-text";
}
