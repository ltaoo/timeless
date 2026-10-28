# Timeless CLI

`@timeless/cli` 提供 `tm` 与兼容的 `timeless` 命令。原有 SSR `dev`、`frontend`、`start` 保留。

```bash
cd apps/web-shadcn
tm dev --macos
tm build --macos
tm dev --web
tm build --web
tm build --windows
tm config                         # 生成 Web、macOS、Windows 配置
tm config --platform macos
```

全局安装后可直接使用 `tm`；仅安装在项目中时使用 `pnpm exec tm`。仓库开发时先运行 `pnpm --filter @timeless/cli build` 和 `pnpm install`，更新本地命令链接。

macOS 命令需要在 macOS 安装 Xcode / Swift，项目需安装 `vite`、`@timeless/timeless-macos`。CLI 使用**应用自己安装的 Vite** 及其原生配置文件，兼容当前示例的 Vite 8，不使用 CLI 内供旧 SSR 使用的 Vite 版本。

`tm dev --macos` 等待 Vite 首次构建成功，再编译 Debug `.app` 并启动窗口；后续 JS / CSS 改动经 Vite watch 和原生宿主的文件监听热重载。关闭窗口或 Ctrl+C 会停止 watcher 和本次启动的子进程。`.tm.json` 的修改在重启命令后生效。

`tm build --macos` 执行生产 JS 构建及 Swift Release 构建，生成 `build/<app.title>.app`，包含 JS、原生可执行文件、元数据、图标及许可证。编译、配置检查、ad-hoc 签名和签名校验成功后才替换旧产物。开发产物位于 `build/tm/dev/`，不会覆盖生产应用。

`tm dev --web` 启动项目 Vite 开发服务；`tm build --web` 构建 Web 页面，自动接入标题、favicon、manifest 和公共运行配置。`tm build --windows` 先构建 JS，再调用 Windows 宿主的 CMake 打包器；Windows 本机使用 C++ 工具链，其他系统使用当前 Docker context 的 MinGW 交叉编译环境。输出 `build/windows-x64/<app.name>.exe`，JS 作为 RCDATA 内嵌进 EXE，默认启动不依赖外部 `app.js`。窗口配置也已编译进 EXE；Windows 发布目录仅包含 EXE 和许可证文件，不携带项目配置或生成的 `tm.json`。显式指定脚本路径或使用 `--dev <bundle>` 时仍从外部加载脚本。

## `.tm.json`

在**应用根目录**放置 `.tm.json`，所有相对路径均相对于该目录：

```json
{
  "app": {
    "name": "my-application",
    "title": "My Application",
    "version": "1.2.3",
    "buildNumber": "4",
    "identifier": "com.example.application",
    "description": "Application description",
    "author": "Example",
    "logo": "assets/logo.png"
  },
  "window": {
    "width": 1200,
    "height": 800,
    "minWidth": 640,
    "minHeight": 480,
    "resizable": true
  },
  "platforms": {
    "macos": {
      "viteConfig": "vite.macos.config.ts",
      "bundle": "dist/macos/app.js",
      "minimumSystemVersion": "13.0",
      "category": "public.app-category.utilities",
      "entitlements": {}
    },
    "windows": {
      "viteConfig": "vite.windows.config.ts",
      "bundle": "dist/windows/app.js",
      "companyName": "Example",
      "executionLevel": "asInvoker"
    },
    "web": {
      "viteConfig": "vite.config.ts",
      "startUrl": "/",
      "display": "standalone",
      "themeColor": "#ffffff",
      "backgroundColor": "#ffffff"
    }
  }
}
```

公共字段是各平台配置的并集；差异字段放在 `platforms` 内。无需配置的字段可省略：版本默认 `1.0.0`、构建号 `1`、窗口 `800×560`，名称默认当前目录名，macOS 默认最低版本为宿主支持的 `13.0`。`version` 使用数字 `major.minor.patch`，不接受预发布后缀；每段不超过 65535。`buildNumber` 为正整数字符串。`app.name` 为安全文件名，`app.identifier` 为反向域名；标题、版本、尺寸及资源路径在构建前校验。

多窗口使用 `app.windows` 替代顶层 `window`，两者不能同时配置：

```json
{
  "app": {
    "name": "reader",
    "windows": [
      { "label": "main", "create": true, "width": 1200, "height": 800 },
      { "label": "article", "create": false, "width": 760, "height": 900, "minWidth": 480, "minHeight": 360 }
    ]
  }
}
```

`label` 必须唯一，`create` 默认 `true`；原生宿主在启动时打开所有 `create: true` 的窗口，至少需要一个启动窗口。旧 `window` 配置按 `label: "main"` 的单窗口处理。尺寸为内容区逻辑尺寸，每个窗口还支持 `title`、`resizable` 和最小宽高。Web 的额外窗口由用户操作触发，浏览器决定是否使用独立窗口、是否接受请求尺寸。

业务通过公共 API 创建窗口，`template` 引用配置的 `label`，`id` 标识具体实例：

```js
import { createWindowApplication } from "@timeless/timeless";

const app = createWindowApplication(config.app);
const article_window = app.createWindow({
  template: "article",
  id: "article-123",
  params: { article_id: "123" },
});
await article_window.show();
```

`createWindow` 同步校验并登记 ID；`show()` 首次分配宿主窗口，后续调用聚焦已有窗口。控制对象提供 `focus()`、`close()` 和 `onClosed(handler)`；应用提供 `getWindow(id)` 和 `currentWindow`（`id` / `template` / `params`）。关闭后释放 ID，旧控制对象不能再次显示。`params` 仅支持 JSON 数据。创建失败会拒绝 Promise，可重试；Web 必须在点击处理链中直接调用 `show()`，不要先等待网络请求。

每个原生窗口独立执行同一份平台 JS bundle，宿主在执行前注入窗口上下文；入口根据 `app.currentWindow.template` 选择 Model / View。原生 Vite 入口可以直接指定 `.js` 文件并输出单文件 IIFE，无需 HTML；Web 窗口仍加载同源 Web 页面。`app.destroy()` 取消当前上下文的监听，不关闭其他窗口。现有 primitive `Window` 继续表示页面内浮层。

`app.logo` 可省略；设置时须为方形 PNG。macOS 通过系统 `sips` / `iconutil` 生成各尺寸 ICNS；Windows 生成包含 PNG 的 ICO；Web 复制 PNG 并生成 manifest 引用。可使用 `platforms.macos.icon`（`.icns`）或 `platforms.windows.icon`（`.ico`）覆盖公共图标。在非 macOS 系统生成 Windows 图标时，公共 PNG 须不大于 256px，较大图片需提供 `.ico` 覆盖。

| 平台    | 生成文件（位于 `build/tm/<platform>/`）                            | 消费方式                                              |
| ------- | ------------------------------------------------------------------ | ----------------------------------------------------- |
| macOS   | `Info.plist`、`Entitlements.plist`、`tm.json`、可选 `AppIcon.icns` | `tm dev/build --macos` 自动打包，窗口读取 `tm.json`   |
| Windows | `app.manifest`、`app.rc`、`tm-config.h`、`tm.json`、可选 `app.ico` | `tm build --windows` 自动编译资源、配置窗口并导出 EXE |
| Web     | `manifest.webmanifest`、`tm.json`、可选 `logo.png`                 | `tm dev/build --web` 自动接入页面并提供静态资源       |

生成配置不修改源码中的平台配置文件，macOS 构建命令自动消费 `platforms.macos`。尚无 Timeless 宿主的 Linux / iOS / Android 不生成占位配置。

本地 ad-hoc 签名用于运行及验证；Developer ID 签名、公证、安装包和跨架构发行不在这两个命令的范围内。

## 验证

```bash
pnpm --filter @timeless/cli test
pnpm --filter @timeless/cli build
cd apps/web-shadcn
pnpm exec tm config
pnpm exec tm build --macos
```
