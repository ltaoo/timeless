import { computed, refobj, View } from "@timeless/timeless";
import {
  Button,
  Field,
  Input,
  Label,
  Select,
  Textarea,
} from "@timeless/shadcn";

function page(name, title, description, children) {
  return View(
    {
      class: "flex w-full max-w-2xl flex-col gap-6",
      attributes: { n: `${name}-example` },
    },
    [
      View(
        { class: "text-2xl font-bold", attributes: { n: `${name}-title` } },
        [title],
      ),
      View(
        {
          class: "text-sm tt-text-muted-foreground",
          attributes: { n: `${name}-description` },
        },
        [description],
      ),
      ...children,
    ],
  );
}
function field(name, title, control) {
  return Field(
    { class: "flex w-full flex-col gap-3", attributes: { n: `${name}-field` } },
    [
      Label({ for: name, attributes: { n: `${name}-label` } }, [title]),
      control,
    ],
  );
}
function actions(name, children) {
  return View(
    {
      class: "flex flex-row flex-wrap gap-3",
      attributes: { n: `${name}-actions` },
    },
    children,
  );
}
function action(name, store, title) {
  const state = refobj(store.state);
  const stop = store.onStateChange((value) => state.as({ ...value }));
  return Button(
    {
      store,
      disabled: computed(state, (value) => value.disabled || value.loading),
      attributes: { n: name },
      onUnmounted: stop,
    },
    [title],
  );
}
function output(name, value) {
  return View(
    {
      class:
        "whitespace-pre-wrap break-all rounded-lg border p-4 font-mono text-sm",
      attributes: { n: name },
    },
    [value],
  );
}
function status(name, value) {
  return View(
    {
      class: "text-sm tt-text-muted-foreground",
      attributes: {
        n: `${name}-status`,
        role: "status",
        "aria-live": "polite",
      },
    },
    [value],
  );
}
function server_hint(name) {
  return View(
    {
      class: "whitespace-pre-wrap break-all text-sm tt-text-muted-foreground",
      attributes: { n: `${name}-server-hint` },
    },
    [
      "本机示例服务启动命令：\npnpm --filter ./apps/web-shadcn demo:provider-server\n也可以修改地址，连接自己的服务。",
    ],
  );
}

export function StorageExampleView(model) {
  return page(
    "storage",
    "本地存储",
    "保存一段文本，退出并重新打开应用后仍可读取。删除只影响这一条示例记录。",
    [
      View(
        {
          class: "break-all text-sm tt-text-muted-foreground",
          attributes: { n: "storage-key" },
        },
        ["记录名称：", model.key],
      ),
      field(
        "storage-value",
        "保存内容",
        Textarea({
          store: model.value,
          id: "storage-value",
          attributes: { n: "storage-value" },
        }),
      ),
      actions("storage", [
        action("storage-save", model.save, "保存"),
        action("storage-read", model.read, "读取"),
        action("storage-remove", model.remove, "删除示例记录"),
      ]),
      status("storage", model.status),
      View(
        {
          class: "text-sm font-semibold",
          attributes: { n: "storage-saved-label" },
        },
        ["已保存内容"],
      ),
      output("storage-saved", model.stored),
    ],
  );
}

export function HttpExampleView(model) {
  return page(
    "http",
    "HTTP 请求",
    "发送 GET 或 JSON POST 请求，查看响应状态和内容。请求超过 10 秒会自动超时。",
    [
      server_hint("http"),
      field(
        "http-url",
        "请求地址",
        Input({
          store: model.url,
          id: "http-url",
          attributes: { n: "http-url" },
        }),
      ),
      field(
        "http-method",
        "请求方法",
        Select({
          store: model.method,
          id: "http-method",
          attributes: { n: "http-method" },
        }),
      ),
      field(
        "http-body",
        "JSON 请求体（POST 时使用）",
        Textarea({
          store: model.body,
          id: "http-body",
          attributes: { n: "http-body" },
        }),
      ),
      actions("http", [
        action("http-send", model.send, "发送请求"),
        action("http-cancel", model.cancel, "取消请求"),
      ]),
      status("http", model.status),
      output("http-response", model.response),
    ],
  );
}

export function SocketExampleView(model) {
  return page(
    "socket",
    "WebSocket",
    "连接服务端，发送文本或 JSON 并查看回显。切换页面时会自动断开连接。",
    [
      server_hint("socket"),
      field(
        "socket-url",
        "连接地址",
        Input({
          store: model.url,
          id: "socket-url",
          attributes: { n: "socket-url" },
        }),
      ),
      actions("socket-connection", [
        action("socket-connect", model.connect, "连接"),
        action("socket-close", model.close, "断开"),
      ]),
      status("socket", model.status),
      field(
        "socket-message",
        "消息内容（文本或 JSON）",
        Textarea({
          store: model.message,
          id: "socket-message",
          attributes: { n: "socket-message" },
        }),
      ),
      actions("socket-message", [
        action("socket-send", model.send, "发送消息"),
      ]),
      output("socket-log", model.log),
    ],
  );
}
