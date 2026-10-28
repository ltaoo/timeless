# Timeless macOS

`@timeless/timeless-macos` 是 macOS 宿主入口，复用 `@timeless/timeless-native` 的节点、响应式行为和 native CSS 协议。AppKit、JavaScriptCore、Yoga 与窗口生命周期的 Swift 实现在 `native/`，从 `apps/macos-demo` 提取，示例继续共用这份宿主。

```js
import { render } from "@timeless/timeless-macos";
```

`SplitView` / `SplitPane` 由 AppKit `NSSplitView` 实现分隔线拖动，Yoga 按每个面板的实际尺寸布局内容。支持横向、纵向、多面板、像素 / 百分比 / `auto` 尺寸、面板的像素 `minSize` / `maxSize`（`0` 表示无上限）和 `resizable: false`。`onResize` 回传面板的像素尺寸；窗口缩放、主题和其他响应式更新保留拖动结果，拖动不会用旧快照覆盖当前输入。分栏作为根节点时，浮层也不会被当成额外面板。

共享示例入口 `apps/web-shadcn/index.macos.html` 使用横向分栏组织侧栏与内容区，“布局与容器”页提供嵌套的纵向三栏示例。原生回归见 `NativeSplitViewTests`（包含真实鼠标拖动）和 `SharedSplitViewTests`。

原生更新按 JS 节点身份复用 AppKit 视图，兄弟节点通过身份索引匹配，避免列表更新时逐个扫描所有旧视图。布局不再统一要求未变化的节点重绘；外观、内容和几何变化由各自的更新路径使视图失效。普通文本的测量结果跨 Yoga 布局树复用，缓存键包含文字、字体、字号、换行方式和有效宽度，设置 2048 项及 2 MiB 成本上限，系统可随时回收。富文本保留独立测量路径，以正确处理异步图片。

这些优化继续使用 AppKit 控件和系统合成，尚未引入独立的统一 GPU 自绘后端。性能回归见 `native/Tests/NativeRenderingPerformanceTests.swift`，通过测量次数、视图身份和重绘标记检查重复工作，不依赖机器速度。

共享 native 样式运行时默认按选择器依赖更新样式，macOS 和 Windows 的所有页面自动生效，无需页面开关或适配代码。class、属性、交互状态和节点增删只影响相关选择器的目标；纯背景、边框等变化不向子树传播，继承值、CSS 变量和隐藏内容重新显示时才继续更新后代。全局主题和样式表替换仍会更新其实际影响的范围。回归覆盖见 [`style-invalidation.test.ts`](../timeless-native/src/__tests__/style-invalidation.test.ts)。

`Icon({ name, size, color })` 使用 primitive 的图标注册表渲染 SVG，支持自定义
`registerIcons()`、响应式属性和 HMR。默认 `currentColor` 跟随父级样式及明暗主题；
SVG 的固定颜色保留。未注册的名称继续使用 SF Symbols（例如 `house.fill`）。
SVG 由系统 `NSImage` 解码；已在 macOS 15.6 验证，最低版本 macOS 13 仍需实机验证。

在 macOS 上安装 Xcode 后，先构建应用 JS，再打包应用：

```bash
timeless-macos --bundle dist/app.js --output "build/My Application.app" \
  --name "My Application" --identifier com.example.application
```

命令使用本机 Swift Release 构建、复制 JS 和许可证、生成 Info.plist，并进行本地 ad-hoc 签名与校验。编译和签名成功后才替换旧产物。产物架构与当前 Mac 一致，最低系统版本 macOS 13；发布给其他用户前仍需 Developer ID 签名和公证。

推荐在应用目录配置 `.tm.json` 后使用 `tm dev --macos` / `tm build --macos`，统一处理 Vite、窗口配置、图标与打包，见 [CLI 说明](../cli/README.md)。开发时也可运行 `swift run --package-path <native目录> TimelessMacOS --dev <bundle路径>`；省略路径时保留读取当前目录 `dist/app.js` 的兼容行为。生产应用读取 `.app/Contents/Resources/app.js`，窗口尺寸读取资源中的 `tm.json`。

在仓库中验证宿主：

```bash
pnpm --filter @timeless/macos-demo build
TIMELESS_MACOS_TEST_BUNDLE="$PWD/apps/web-shadcn/dist/macos/app.js" \
  pnpm --filter @timeless/timeless-macos test:host
```

宿主能力和 CSS 子集沿用 [macOS 示例说明](../../apps/macos-demo/README.md)。`native` 是 Swift Package，不能在 OrbStack Linux 环境中编译 AppKit。

## 存储与网络

`@timeless/provider-macos` 提供 `StorageCore` 可用的同步存储客户端，以及
`HttpClientCore` / `SocketClientCore` 的原生适配。原生运行时自动注册桥接，
HTTP 和 WebSocket 在 HMR 或运行时销毁时统一清理。
用法和验证命令见 [provider-macos](../provider-macos/README.md)。

## 本地 RPC 库

打包时可加 `--rpc-library <dylib路径>`，将业务动态库复制到
`Contents/Frameworks/libtimeless_rpc.dylib` 并签名。库需要提供 C ABI：

```c
char *timeless_rpc_call(const char *request_json);
void timeless_rpc_free(char *response_json);
```

宿主注入 `__nativeBridge_rpc(request_json, (response_json, error) => {})`。
业务调用在后台串行队列运行，回调在 JSContext 主线程执行；成功时 `error` 为 `null`，
加载失败或无有效 UTF-8 结果时返回错误字符串。请求和响应均为 NUL 结尾的 UTF-8，
请求指针仅在调用期间有效；响应由库分配，宿主复制后调用库的释放函数。
关闭或 HMR 时丢弃在途回调，已执行的原生函数继续完成，动态库保留到进程退出。

可运行的 Go / Swift / Rust 示例、Promise 封装和 JSON 协议见 [小讯本地 RPC 示例](../../apps/xiaoxunrss/README.md#本地-rpc-示例go--swift--rustmacos)。
