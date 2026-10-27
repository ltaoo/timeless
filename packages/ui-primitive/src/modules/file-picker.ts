import { ref, computed, refobj } from "../core";
import { FilePicker as NativeFilePicker } from "../core";
import {
  View,
  ViewProps,
  ViewChildren,
  styleNames,
  ListenerManager,
} from "../core";
import { FilePickerCore } from "@timeless/inner-vm";

export function Root(
  props: ViewProps & { store?: FilePickerCore },
  children?: ViewChildren,
) {
  return View(props, children);
}

export function Input(
  props: ViewProps & { store: FilePickerCore; id?: string },
) {
  const { store, ...rest } = props;
  const state = refobj(store.state);
  return NativeFilePicker({
    ...rest,
    disabled: computed(state, (value) => value.disabled || value.loading),
    accept: computed(state, (value) => value.accept ?? ""),
    multiple: computed(state, (value) => value.multiple),
    onChange(event) {
      rest.onChange?.(event);
      const files = Array.from((event.target as HTMLInputElement)?.files ?? []);
      if (files.length) {
        store.handleDrop({ files: files as any });
        if (!store.value?.length) (event.target as any).value = "";
      }
    },
    onMounted(event) {
      const target = event.target as any;
      const input = target.get$elm?.() ?? target;
      store.focus = () => input.focus?.();
      const stop = store.onStateChange((value) => {
        state.as(value);
      });
      const clear = store.onChange((value) => {
        if (!value?.length) input.value = "";
      });
      const click = store.onClick(() => {
        if (target.click) target.click();
        else input.click?.();
      });
      const cleanup = rest.onMounted?.(event);
      return () => {
        stop();
        clear();
        click();
        cleanup?.();
      };
    },
  });
}

export function Clear(
  props: ViewProps & { store: FilePickerCore },
  children?: ViewChildren,
) {
  const { store, ...rest } = props;

  return View(
    {
      ...rest,
      onMounted(event) {
        const $e = event.target;
        const handleClick = (e: any) => {
          e.preventDefault();
          e.stopPropagation();
          store.clear();
          setTimeout(() => {
            store.focus();
          }, 0);
        };
        $e.addEventListener("click", handleClick);
        if (rest.onMounted) {
          rest.onMounted(event);
        }
        return () => {
          $e.removeEventListener("click", handleClick);
        };
      },
    },
    children,
  );
}

export function Loading(
  props: ViewProps & { store: FilePickerCore },
  children?: ViewChildren,
) {
  const { store, ...rest } = props;
  const loading_ = ref(store.loading || false);

  const listener$ = ListenerManager();

  return View(
    {
      ...rest,
      style: styleNames([
        rest.style,
        computed(loading_, (t) => {
          return {
            display: t ? "" : "none",
          };
        }),
      ]),
      onMounted(event) {
        listener$.add(
          store.onStateChange(() => {
            loading_.as(store.loading || false);
          }),
        );
        if (rest.onMounted) {
          listener$.add(rest.onMounted(event));
        }
        return listener$.clean;
      },
    },
    children,
  );
}

export function DropZone(
  props: ViewProps & { store: FilePickerCore; selectOnClick?: boolean },
  children?: ViewChildren,
) {
  const { store, selectOnClick = true, ...rest } = props;

  const state_ = refobj(store.state);
  const listener$ = ListenerManager();
  function handleDragOver(event: DragEvent) {
    if (store.disabled || store.loading) return;
    const files = Array.from(event.dataTransfer?.items ?? []);
    if (!files.some((file) => file.kind === "file")) return;
    event.preventDefault();
    store.handleDragOver({ files: files as any });
  }

  return View(
    {
      ...rest,
      attributes: {
        role: "button",
        tabindex: 0,
        "aria-disabled": computed(state_, (state) => String(state.disabled || state.loading)),
        ...rest.attributes,
      },
      onDragEnter: handleDragOver,
      onDragOver: handleDragOver,
      onDragLeave(event) {
        event.preventDefault();
        const related = event.relatedTarget as Node | null;
        if (related && (event.currentTarget as HTMLElement)?.contains?.(related)) return;
        store.handleDragLeave();
      },
      onDrop(event) {
        event.preventDefault();
        if (store.disabled || store.loading) return;
        store.handleDrop({ files: Array.from(event.dataTransfer?.files ?? []) as any });
      },
      onClick: selectOnClick ? (event) => {
        rest.onClick?.(event);
        if (event.defaultPrevented || store.disabled || store.loading) return;
        store.handleClick({ x: event.clientX, y: event.clientY });
      } : rest.onClick,
      onKeyDown: selectOnClick ? (event) => {
        rest.onKeyDown?.(event);
        if (event.defaultPrevented || store.disabled || store.loading) return;
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          store.handleClick({ x: 0, y: 0 });
        }
      } : rest.onKeyDown,
      onMounted(event) {
        listener$.add(
          store.onStateChange((state) => state_.as(state)),
        );
        if (rest.onMounted) {
          listener$.add(rest.onMounted(event));
        }
        return listener$.clean;
      },
    },
    children,
  );
}

export function Dragging(
  props: ViewProps & { store: FilePickerCore },
  children?: ViewChildren,
) {
  const { store, ...rest } = props;
  const dragging_ = ref(store.dragging || false);

  const listener$ = ListenerManager();

  return View(
    {
      ...rest,
      style: styleNames([
        rest.style,
        computed(dragging_, (t) => ({
          display: t ? "" : "none",
        })),
      ]),
      onMounted(event) {
        listener$.add(
          store.onStateChange(() => {
            dragging_.as(store.dragging || false);
          }),
        );
        if (rest.onMounted) {
          listener$.add(rest.onMounted(event));
        }
        return listener$.clean;
      },
    },
    children,
  );
}

export function DragInvalid(
  props: ViewProps & { store: FilePickerCore },
  children?: ViewChildren,
) {
  const { store, ...rest } = props;
  const invalid_ = ref(store.invalid || false);

  const listener$ = ListenerManager();

  return View(
    {
      ...rest,
      style: styleNames([
        rest.style,
        computed(invalid_, (t) => ({
          display: t ? "" : "none",
        })),
      ]),
      onMounted(event) {
        listener$.add(
          store.onStateChange(() => {
            invalid_.as(store.invalid || false);
          }),
        );
        if (rest.onMounted) {
          listener$.add(rest.onMounted(event));
        }
        return listener$.clean;
      },
    },
    children,
  );
}

export function Disabled(
  props: ViewProps & { store: FilePickerCore },
  children?: ViewChildren,
) {
  const { store, ...rest } = props;
  const disabled$ = ref(store.disabled || false);

  if (store.onStateChange) {
    store.onStateChange(() => {
      disabled$.as(store.disabled || false);
    });
  }

  return View(
    {
      ...rest,
      onMounted(event) {
        const $elm = event.target;
        const updateState = () => {
          if (disabled$.value) {
            $elm.setAttribute("data-disabled", "true");
          } else {
            $elm.removeAttribute("data-disabled");
          }
        };
        disabled$.subscribe({ onChange: updateState });
        updateState();
        if (rest.onMounted) rest.onMounted(event);
      },
    },
    children,
  );
}
