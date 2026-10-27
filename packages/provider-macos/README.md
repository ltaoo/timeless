# @timeless/provider-macos

为 `timeless-macos` 的 JavaScriptCore 运行时提供本地存储、HTTP 和 WebSocket。
沿用 `provider-web` 的 `provide_http_client` / `provide_socket_client` 接口，
业务层继续使用 `StorageCore`、`HttpClientCore` 和 `ChannelCore`。

本地存储使用 [UserDefaults](https://developer.apple.com/documentation/foundation/userdefaults)，
网络使用 [URLSession](https://developer.apple.com/documentation/foundation/urlsession) 和
[URLSessionWebSocketTask](https://developer.apple.com/documentation/foundation/urlsessionwebsockettask)。
原生桥接由 `timeless-macos` 自动安装，所有 JS 回调都在主线程执行。

## 本地存储

```js
import { kit } from "@timeless/timeless";
import { create_storage_client } from "@timeless/provider-macos";

const client = create_storage_client();
const storage = new kit.StorageCore({
  key: "settings",
  client,
  defaultValues: { theme: "light" },
  values: JSON.parse(client.getItem("settings") ?? "{}"),
});
storage.set("theme", "dark");

client.setItem("last-page", "/home/general");
client.getItem("last-page");
client.removeItem("last-page");
```

客户端同步读写字符串，缺失 key 返回 `null`，空字符串保留。
存储按应用的 bundle identifier 隔离，内部使用 `timeless.storage.` 前缀；
`clear()` 只删除该前缀的数据，保留其他原生设置。
`StorageCore.set` 沿用 core 的 100ms 防抖持久化行为。

## HTTP

```js
import { kit } from "@timeless/timeless";
import { provide_http_client } from "@timeless/provider-macos";

const http = provide_http_client(
  new kit.HttpClientCore({
    hostname: "https://api.example.com",
    headers: { Authorization: "Bearer ..." },
  }),
  { timeout: 30000 },
);
const result = await http.get("/items", { page: 1 });
await http.post("/items", { title: "示例" });
await http.put("/items/1", { title: "更新" });
await http.patch("/items/1", { title: "局部更新" });
await http.del("/items/1", { body: { revision: 2 } });

const pending = http.get("/slow", undefined, { id: "items", timeout: 5000 });
http.cancel("items");
await pending;
```

支持 `http:` / `https:`，JSON 请求体、查询参数、请求头和 HTTP 缓存策略。
非 2xx 状态及 JSON 错误体交给 `HttpClientCore` 转为 `Result.Err`；
空响应或非 JSON 响应与 Web provider 一样返回 `data: null`。
直接调用 `http.fetch` 时，网络失败抛错；`get/post/...` 将它转换为 `Result.Err`。

超时单位为毫秒，优先级为「单次请求 → client → provider」，`0` 禁用默认超时。
超时抛出名为 `TimeoutError` 的错误，按 ID 取消抛出 `AbortError`；
同一个 ID 的所有在途请求都会取消。也支持外部 `AbortSignal`。
JSON 之外的请求体（例如 `FormData`）不在此适配器的支持范围。

## WebSocket

```js
import { kit } from "@timeless/timeless";
import { provide_socket_client } from "@timeless/provider-macos";

const client = provide_socket_client(new kit.SocketClientCore(), {
  protocols: "events.v1",
});
const channel = new kit.ChannelCore("/events", {
  client,
  hostname: "wss://api.example.com",
  headers: { Authorization: "Bearer ..." },
  query: { topic: "updates" },
  onMessage(message) {
    console.log(message);
  },
});
await channel.connect();
await channel.send({ type: "subscribe" });
await channel.send(new Uint8Array([0, 128, 255]));
await channel.close();
```

支持 `ws:` / `wss:`，也会将 `http:` / `https:` 地址转换为对应 WS 协议。
相对 endpoint 需要显式 `hostname`。支持握手请求头、查询参数和子协议；
`protocols` 也可使用数组或接收 `SocketOpenOptions` 的函数。

字符串原样发送，对象序列化为 JSON；`ArrayBuffer` 和 TypedArray 按二进制发送。
接收的文本优先解析为 JSON，非 JSON 文本保持字符串，二进制返回 `ArrayBuffer`。
`send` 返回异步 `Result`，关闭、握手失败和取消均会结束对应操作。
关闭码支持 `1000` 和 `3000–4999`，原因最多 123 个 UTF-8 字节。

运行时补齐 `ChannelCore` 所需的 `AbortController` / `AbortSignal`
（abort、reason、监听器和 `throwIfAborted`），无需 DOM 或浏览器 WebSocket。
HMR 和运行时销毁时会取消 HTTP / WS，并丢弃旧应用的回调。

## 构建与验证

在 workspace 中安装依赖后：

```sh
pnpm --filter @timeless/provider-macos build
pnpm exec vitest run --config vitest.platform.config.ts packages/provider-macos/src/__tests__
swift test -c release --package-path packages/timeless-macos/native --filter MacOSProviderTests
```

原生联调测试还需要已构建的 `packages/timeless/dist/timeless.umd.min.js`
以及 Node.js。测试启动本地 HTTP / WS 服务，使用独立 UserDefaults 域，不访问外部服务。
应用接入此包后重新执行自己的 macOS 打包命令，确保包含最新原生桥接。

仓库内的交互示例位于 `apps/web-shadcn/index.macos.html`，包含存储、HTTP 和 WS 页面。
运行 `pnpm --filter ./apps/web-shadcn demo:provider-server` 启动回显服务，
再启动构建好的 macOS 应用即可操作。服务只监听 `127.0.0.1:3410`。
