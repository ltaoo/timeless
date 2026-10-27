import { refobj, computed } from "../core";
import { Logger } from "../core";
import {
  Button,
  Popover,
  View,
  ViewProps,
  ViewChildren,
  Input as NativeInput,
  Show,
  ListenerManager,
} from "../core";
import { CascaderCore, CascaderOption } from "@timeless/inner-vm";

import * as PopperPrimitive from "./popper";

const logger = Logger({ prefix: "primitive", scope: "modules/cascader" });

export function Root(
  props: ViewProps & { store: CascaderCore<any> },
  children?: ViewChildren,
) {
  return PopperPrimitive.Root(
    {
      ...props,
      store: props.store.popper,
    },
    children,
  );
}

export function Trigger(
  props: ViewProps & { store: CascaderCore<any>; id?: string },
  children: ViewChildren = [],
) {
  const { store, ...rest } = props;

  const state = refobj(store.state);
  const listener = ListenerManager([state]);
  return Button(
    {
      ...rest,
      disabled: computed(state, (value) => value.disabled),
      attributes: {
        ...rest.attributes,
        role: "combobox",
        "aria-haspopup": "dialog",
        "aria-expanded": computed(state, (value) => value.open),
      },
      onClick(event) {
        rest.onClick?.(event);
        if (event.defaultPrevented) return;
        if (store.open) store.hide();
        else store.show();
      },
      onKeyDown(event) {
        rest.onKeyDown?.(event);
        if (event.defaultPrevented) return;
        if (event.key === "ArrowDown") {
          event.preventDefault();
          store.show();
        }
        if (event.key === "Escape") store.hide();
      },
      onMounted(event) {
        const element = event.target;
        store.popper.setReference(
          {
            $el: element.get$elm(),
            getRect: () => element.getBoundingClientRect(),
          },
          { force: true },
        );
        listener.add(store.onStateChange((value) => state.as(value)));
        listener.add(rest.onMounted?.(event));
        return listener.destroy;
      },
    },
    children,
  );
}

export function Value(
  props: ViewProps & { store: CascaderCore<any> },
  children?: ViewChildren,
) {
  const { store, ...rest } = props;
  const state_ = refobj(store.state);

  const listener$ = ListenerManager([]);

  return View(
    {
      ...rest,
      onMounted(event) {
        listener$.add(
          store.onStateChange((v) => {
            state_.as(v);
          }),
        );
        if (rest.onMounted) {
          listener$.add(rest.onMounted(event));
        }
        return listener$.destroy;
      },
    },
    [
      computed(state_, (d) => {
        if (d.displayText) {
          return d.displayText;
        }
        return d.placeholder || "请选择";
      }),
    ],
  );
}

export function Icon(
  props: ViewProps & { store?: CascaderCore<any> },
  children: ViewChildren,
) {
  const { store, ...rest } = props as any;
  return View(rest, children);
}

export function Clear(
  props: ViewProps & { store: CascaderCore<any> },
  children: ViewChildren,
) {
  const { store, ...rest } = props;

  return View(
    {
      ...rest,
      onPointerDown(e: PointerEvent) {
        e.preventDefault();
        e.stopPropagation();
      },
      onClick(e: MouseEvent) {
        e.preventDefault();
        e.stopPropagation();
        store.clear();
        store.hide();
      },
    },
    children,
  );
}

export function Content(
  props: ViewProps & {
    store: CascaderCore<any>;
    animation?: { in: string; out: string };
  },
  children: ViewChildren | (() => ViewChildren),
) {
  const { store, animation, onMounted, ...rest } = props;

  const state = refobj(store.state);
  const listener = ListenerManager([state]);

  const handleKeyDown = (e: KeyboardEvent) => {
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        store.focusNextOption();
        break;
      case "ArrowUp":
        e.preventDefault();
        store.focusPrevOption();
        break;
      case "ArrowRight":
        e.preventDefault();
        store.focusNextPanel();
        break;
      case "ArrowLeft":
        e.preventDefault();
        store.focusPrevPanel();
        break;
      case "Enter":
        e.preventDefault();
        store.selectFocusedOption();
        break;
      case "Escape":
        e.preventDefault();
        store.hide();
        break;
    }
  };

  return Show({
    when: computed(state, (value) => value.open),
    onMounted(event) {
      listener.add(store.onStateChange((value) => state.as(value)));
      listener.add(onMounted?.(event));
      return listener.destroy;
    },
    ok: () =>
      Popover(
        {
          ...rest,
          open: true,
          anchor: () => store.popper.reference?.$el,
          onClose: () => store.hide(),
          onKeyDown(event) {
            rest.onKeyDown?.(event);
            if (!event.defaultPrevented) handleKeyDown(event);
          },
        },
        typeof children === "function" ? children() : children,
      ),
  });
}

export function Panels(
  props: ViewProps & { store: CascaderCore<any> },
  children: ViewChildren,
) {
  return View(props, children);
}

export function Panel(
  props: ViewProps & {
    store: CascaderCore<any>;
    panelIndex: number;
    options: (CascaderOption<any> & { selected: boolean; focused: boolean })[];
  },
  children: ViewChildren,
) {
  return View(props, children);
}

export function Item(
  props: ViewProps & {
    store: CascaderCore<any>;
    panelIndex: number;
    option: CascaderOption<any>;
  },
  children: ViewChildren,
) {
  const { store, panelIndex, option, ...rest } = props;

  return Button(
    {
      ...rest,
      disabled: !!option.disabled,
      attributes: {
        ...rest.attributes,
        "data-value": String(option.value),
      },
      onClick() {
        store.clickOption(panelIndex, option);
      },
      onMouseEnter() {
        logger.log("[]Item - onMouseEnter", panelIndex, option);
        store.hoverOption(panelIndex, option);
      },
    },
    children,
  );
}

export function ItemText(props: ViewProps, children: ViewChildren) {
  return View({ ...props }, children);
}

export function ItemIndicator(
  props: ViewProps & {
    store: CascaderCore<any>;
    hasChildren: boolean;
  },
  children: ViewChildren,
) {
  const { store, hasChildren, ...rest } = props;

  return Show({
    when: hasChildren,
    ok() {
      return [View(rest, children)];
    },
  });
}

export function Search(
  props: ViewProps & { store: CascaderCore<any> },
  children?: ViewChildren,
) {
  const { store, ...rest } = props;
  const state_ = refobj(store.state);
  const listener$ = ListenerManager();

  return Show({
    when: computed(state_, (s) => Boolean(s.search)),
    onMounted() {
      listener$.add(
        store.onStateChange((v) => {
          state_.as(v);
        }),
      );
      return listener$.destroy;
    },
    ok() {
      return [
        NativeInput({
          ...rest,
          placeholder: computed(state_, (s) => s.searchPlaceholder),
          value: computed(state_, (s) => s.searchKeyword),
          onInput(e: Event) {
            const target = e.target;
            // @ts-ignore
            store.setSearchKeyword(target.value);
          },
          onMounted(event) {
            const $elm = event.target;
            setTimeout(() => {
              // @ts-ignore
              $elm.focus();
            }, 0);
            if (rest.onMounted) {
              listener$.add(rest.onMounted(event));
            }
            return listener$.clean;
          },
          onClick(e: Event) {
            e.stopPropagation();
          },
          onKeyDown(e: KeyboardEvent) {
            e.stopPropagation();
          },
        }),
      ];
    },
  });
}

export function SearchResults(
  props: ViewProps & { store: CascaderCore<any> },
  children: ViewChildren,
) {
  const { store, ...rest } = props;
  const state_ = refobj(store.state);

  return Show({
    onMounted() {
      return store.onStateChange((value) => state_.as(value));
    },
    when: computed(state_, (s) =>
      Boolean(s.search && s.searchKeyword && s.searchResults.length > 0),
    ),
    ok() {
      return [View(rest, children)];
    },
  });
}

export function SearchResultItem(
  props: ViewProps & {
    store: CascaderCore<any>;
    result: { path: CascaderOption<any>[]; value: any[] };
  },
  children: ViewChildren,
) {
  const { store, result, ...rest } = props;

  return View(
    {
      ...rest,
      onClick() {
        store.selectSearchResult(result);
      },
    },
    children,
  );
}
