import { kit, ref, vm } from "@timeless/timeless";
import {
  create_storage_client,
  provide_http_client,
  provide_socket_client,
} from "@timeless/provider-macos";

const STORAGE_KEY = "web-shadcn.example.note";

function StorageExampleModel() {
  const client = create_storage_client();
  const value = new vm.InputCore({ defaultValue: "Hello from macOS" });
  const stored = ref("暂无保存内容");
  const status = ref("修改内容后保存，再重新打开应用验证持久化。");
  function read() {
    try {
      const saved = client.getItem(STORAGE_KEY);
      stored.as(saved === null ? "暂无保存内容" : saved);
      if (saved !== null) value.setValue(saved);
      status.as(saved === null ? "示例记录不存在。" : "已读取保存内容。");
    } catch (error) {
      status.as(`读取失败：${error.message}`);
    }
  }
  read();
  return {
    key: STORAGE_KEY,
    value,
    stored,
    status,
    read: new vm.ButtonCore({ variant: "outline", onClick: read }),
    save: new vm.ButtonCore({
      onClick() {
        try {
          client.setItem(STORAGE_KEY, value.value);
          stored.as(client.getItem(STORAGE_KEY));
          status.as("已保存，关闭并重新打开应用后仍可读取。");
        } catch (error) {
          status.as(`保存失败：${error.message}`);
        }
      },
    }),
    remove: new vm.ButtonCore({
      variant: "secondary",
      onClick() {
        try {
          client.removeItem(STORAGE_KEY);
          stored.as("暂无保存内容");
          status.as("示例记录已删除。");
        } catch (error) {
          status.as(`删除失败：${error.message}`);
        }
      },
    }),
  };
}

function HttpExampleModel() {
  const client = provide_http_client(new kit.HttpClientCore(), {
    timeout: 10000,
  });
  const url = new vm.InputCore({ defaultValue: "http://127.0.0.1:3410/json" });
  const method = new vm.SelectCore({
    defaultValue: "GET",
    options: ["GET", "POST"].map(
      (value) => new vm.SelectItemCore({ value, label: value }),
    ),
  });
  const body = new vm.InputCore({
    defaultValue: '{"message":"Hello from macOS"}',
  });
  const status = ref("等待请求");
  const response = ref("响应内容会显示在这里。");
  let disposed = false;
  const cancel = new vm.ButtonCore({
    variant: "outline",
    disabled: true,
    onClick: cancel_request,
  });
  function cancel_request() {
    if (!client.cancel("provider-example-http").error)
      status.as("请求已取消。");
  }
  const send = new vm.ButtonCore({
    onClick: async () => {
      const endpoint = url.value.trim();
      if (!/^https?:\/\//i.test(endpoint)) {
        status.as("请输入 http:// 或 https:// 地址。");
        return;
      }
      let data;
      if (method.value === "POST") {
        try {
          data = JSON.parse(body.value);
        } catch {
          status.as("请求体不是有效的 JSON。");
          return;
        }
      }
      send.setLoading(true);
      cancel.enable();
      status.as("请求中…");
      response.as("");
      const started = Date.now();
      try {
        const result = await client.fetch({
          url: endpoint,
          method: method.value,
          data,
          id: "provider-example-http",
          cache: "no-store",
        });
        if (disposed) return;
        status.as(`HTTP ${result.status} · ${Date.now() - started} ms`);
        response.as(JSON.stringify(result.data, null, 2));
      } catch (error) {
        if (!disposed)
          status.as(
            error.name === "AbortError"
              ? "请求已取消。"
              : `请求失败：${error.message}`,
          );
      } finally {
        if (!disposed) {
          send.setLoading(false);
          cancel.disable();
        }
      }
    },
  });
  return {
    url,
    method,
    body,
    status,
    response,
    send,
    cancel,
    dismiss() {
      method.hide();
      cancel_request();
    },
    destroy() {
      disposed = true;
      cancel_request();
    },
  };
}

function SocketExampleModel() {
  const client = provide_socket_client(new kit.SocketClientCore());
  const url = new vm.InputCore({ defaultValue: "ws://127.0.0.1:3410/events" });
  const message = new vm.InputCore({
    defaultValue: '{"message":"Hello from macOS"}',
  });
  const status = ref("未连接");
  const log = ref("连接后发送消息，查看服务端回显。");
  let channel = null;
  let messages = [];
  function append(value) {
    // shortcut: retain the latest 30 demo messages; use a virtual list for longer histories.
    messages = [...messages, value].slice(-30);
    log.as(messages.join("\n"));
  }
  function disconnect() {
    if (!channel) return;
    const previous = channel;
    channel = null;
    previous.destroy();
    status.as("已断开");
    connect.setLoading(false);
    connect.enable();
    send.setLoading(false);
    send.disable();
    close.disable();
  }
  const connect = new vm.ButtonCore({
    onClick: async () => {
      const endpoint = url.value.trim();
      if (!/^wss?:\/\//i.test(endpoint)) {
        status.as("请输入 ws:// 或 wss:// 地址。");
        return;
      }
      disconnect();
      const current = new kit.ChannelCore(endpoint, {
        client,
        reconnect: { enabled: false },
      });
      channel = current;
      current.onStatusChange((state) => {
        if (channel !== current) return;
        status.as(
          {
            connecting: "连接中…",
            connected: "已连接",
            closed: "已断开",
            failed: "连接失败",
            closing: "断开中…",
          }[state] ?? state,
        );
        connect.setLoading(state === "connecting");
        if (state === "connected") {
          connect.disable();
          send.enable();
        } else {
          connect.enable();
          send.disable();
        }
        if (state === "connecting" || state === "connected") close.enable();
        else close.disable();
      });
      current.onMessage((data) => {
        if (channel === current)
          append(
            `收到：${typeof data === "string" ? data : JSON.stringify(data)}`,
          );
      });
      current.onFailed((error) => {
        if (channel === current) {
          status.as(`连接失败：${error.message}`);
          append(`错误：${error.message}`);
        }
      });
      current.onClose((reason) => {
        if (channel === current)
          append(`连接关闭：${reason.code ?? ""} ${reason.reason ?? ""}`);
      });
      await current.connect();
    },
  });
  const close = new vm.ButtonCore({
    variant: "outline",
    disabled: true,
    onClick: disconnect,
  });
  const send = new vm.ButtonCore({
    disabled: true,
    onClick: async () => {
      const current = channel;
      if (!current) return;
      let data = message.value;
      try {
        data = JSON.parse(data);
      } catch {}
      send.setLoading(true);
      const result = await current.send(data);
      if (channel !== current) return;
      send.setLoading(false);
      append(
        result.error
          ? `发送失败：${result.error.message}`
          : `发送：${message.value}`,
      );
    },
  });
  return {
    url,
    message,
    status,
    log,
    connect,
    close,
    send,
    dismiss: disconnect,
    destroy: disconnect,
  };
}

export function ProviderExamplesModel() {
  const storage = StorageExampleModel();
  const http = HttpExampleModel();
  const socket = SocketExampleModel();
  return {
    storage,
    http,
    socket,
    dismiss() {
      http.dismiss();
      socket.dismiss();
    },
    destroy() {
      http.destroy();
      socket.destroy();
    },
  };
}
