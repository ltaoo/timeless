# Timeless macOS

`@timeless/timeless-macos` 是 macOS 宿主入口，复用 `@timeless/timeless-native` 的节点、响应式行为和 native CSS 协议。AppKit、JavaScriptCore、Yoga 与窗口生命周期的 Swift 实现在 `native/`，从 `apps/macos-demo` 提取，示例继续共用这份宿主。

```js
import { render } from "@timeless/timeless-macos";
```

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
