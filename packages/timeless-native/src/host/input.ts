import { TimelessElement, VNodeView } from "@timeless/timeless";

import { HostElement, BoxMethods } from "./box";

export type NativeInput = VNodeView<any> & {
  t: "input";
  render(): any;
  setValue(value: string): void;
};

export function NativeInput(props: {
  build: (elm: TimelessElement) => VNodeView<any>;
  elm: TimelessElement;
}): NativeInput {
  const t = "input";
  const box$ = HostElement({ t, $elm: null, build: props.build });

  const $elm = {
    type: "input",
    value: "" as string,
    placeholder: "" as string,
    style: {} as Record<string, string>,
    attrs: {} as Record<string, string>,
    listeners: {} as Record<string, any>,
  };

  const methods: BoxMethods = box$.methods;

  return {
    ...methods,
    t,
    get $elm() {
      return $elm;
    },
    getType() {
      return "input";
    },
    isDocumentFragment() {
      return false;
    },
    setStyle(style: any) {
      methods.setStyle(style);
    },
    setStyleValue(key: string, value: string) {
      methods.setStyleValue(key, value);
    },
    setStyleSet(names: string[]) {
      methods.setStyleSet(names);
    },
    setAttribute(key: string, value: string) {
      methods.setAttribute(key, value);
      if (key === "value") {
        $elm.value = value;
      }
      if (key === "placeholder") {
        $elm.placeholder = value;
      }
    },
    removeAttribute(key: string) {
      methods.removeAttribute(key);
    },
    setValue(value: string) {
      if ($elm.value === value) return;
      $elm.value = value;
      ($elm as any)._onValueChange?.(value);
    },
    addEventListener(
      type: string,
      handler: (event: any) => void,
      options?: any,
    ) {
      $elm.listeners[type] = handler;
    },
    removeEventListener(
      type: string,
      handler: (event: any) => void,
      options?: any,
    ) {
      delete $elm.listeners[type];
    },
    getBoundingClientRect() {
      return {
        x: 0,
        y: 0,
        width: 0,
        height: 0,
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
      };
    },
    render() {
      methods.set$elm($elm);
      methods.applyState(props.elm.state, { initial: true });
      if (props.elm.state.id !== undefined) methods.setAttribute("id", props.elm.state.id);
      methods.setupEventListener(props.elm.events);
      if (props.elm.state.value !== undefined) {
        $elm.value = String(props.elm.state.value);
      }
      if (props.elm.state.placeholder !== undefined) {
        $elm.placeholder = String(props.elm.state.placeholder);
      }
      if (!$elm.style["height"]) {
        methods.setDefaultStyle({ height: "28px" });
      }
      return $elm;
    },
    hydrate(elm: TimelessElement, $dom: any) {
      methods.set$elm($dom);
      methods.setupEventListener(elm.events);
    },
    buildChildren(children: (TimelessElement | null)[]) {
      return methods.buildChildren(children);
    },
    insertChildren(children: (TimelessElement | null)[]) {
      methods.insertChildren(children);
    },
    removeChildren() {
      methods.removeChildren();
    },
    getParent() {
      return null;
    },
    get$elm() {
      return $elm;
    },
    getChildren() {
      return methods.getChildren();
    },
  };
}
