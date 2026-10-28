# 小讯 / XiaoxunRSS

三端共享的 Timeless 三列 RSS 阅读界面：订阅源 Tree、文章列表、富文本详情。应用标识为 `com.funzm.xiaoxunrss`，初始版本 `0.1.0`。名称、版本、窗口尺寸、图标和平台参数统一维护在 [`.tm.json`](./.tm.json)。Model / View 位于 `src/model.js` 和 `src/view.js`，Web / macOS / Windows 入口只负责接入对应宿主。

在仓库根目录安装依赖并构建 CLI：

```bash
pnpm install --frozen-lockfile
pnpm build
pnpm --filter @timeless/inner-vite-plugin --filter @timeless/timeless-native \
  --filter @timeless/timeless-macos --filter @timeless/timeless-windows -r build
pnpm --filter @timeless/cli build
pnpm install --frozen-lockfile
cd apps/xiaoxunrss
```

本机已安装 `tm` 时可直接运行下列命令；否则使用 `pnpm exec tm ...`。第二次安装用于在 CLI 首次构建后补齐本地命令链接。

| 目标        | 开发                                         | 生产构建             | 产物                               |
| ----------- | -------------------------------------------- | -------------------- | ---------------------------------- |
| Web         | `tm dev --web`                               | `tm build --web`     | `dist/web/`                        |
| macOS       | `tm dev --macos`                             | `tm build --macos`   | `build/小讯.app`                   |
| Windows x64 | 原生宿主支持 `XiaoxunRSS.exe --dev <bundle>` | `tm build --windows` | `build/windows-x64/XiaoxunRSS.exe` |

也可以运行 `pnpm dev:web`、`pnpm dev:macos`、`pnpm build:web`、`pnpm build:macos`、`pnpm build:windows`。

macOS 构建需要本机 Xcode / Swift。Windows 上使用 CMake、Git 和 C++ 编译器；macOS / Linux 上使用 Docker 与 MinGW 交叉编译。首次构建会取得固定版本的 QuickJS、Yoga、NanoSVG 和容器工具链，之后复用 `build/tm/windows-sources/` 缓存。Docker 使用当前 context（本仓开发机为 OrbStack）。

Windows 生产构建将 `app.js` 内嵌到 EXE，无需旁置 JS；名称、图标和窗口配置也已编译进 EXE，单独复制 EXE 即可启动。Windows 发布目录仅包含 EXE 和许可证文件；项目配置与构建中间配置不随应用分发。开发时可运行 `XiaoxunRSS.exe --dev <bundle>`，显式脚本路径优先于内嵌资源。构建与导出成功后才替换旧目录。macOS 为当前 Mac 架构的 Release `.app`，采用本地 ad-hoc 签名。

## Logo

`assets/logo.svg` 原样复制自 `/Users/mayfair/Documents/workspaces/xiaoxunrss/dist/logo.svg`。`logo.json` 是保持图形顺序的 Timeless Icon 数据，用于三端共享 View；`logo.png`（1024px）和 `logo.ico`（256px）是同源派生资源。所有资源均已提交，正常构建不依赖原始项目的绝对路径。

Web 构建自动生成标题、favicon 和 Web App Manifest；macOS 生成 ICNS、Info.plist；Windows 将 ICO、版本、应用标识和中文名称编译进 EXE，并使用项目配置设置窗口。

macOS 使用独立的 `assets/logo.macos.svg` → `logo.macos.png` / `logo.macos.icns`，由 `.tm.json` 的 `platforms.macos.icon` 引用。参考 [Apple App icons](https://developer.apple.com/design/human-interface-guidelines/app-icons) 的 1024×1024 画布与简洁图形，保留原始头像，在透明画布中使用 824×824 平滑圆角底板，四边各留 100px。此留边是现有 ICNS 管线的兼容与视觉选择，不是 Apple 对前景尺寸的强制要求；该资源不是 Icon Composer 分层图标。

修改 macOS SVG 后，在 macOS 上运行 `pnpm generate:icon:macos` 重新导出全部 16–1024px 标准 / Retina 尺寸，再运行 `tm build --macos`。导出需要 `rsvg-convert`（librsvg）、`xmllint` 和系统 `iconutil`；常规应用构建直接使用已导出的 ICNS。

## 验证

```bash
pnpm test
# 三端构建后检查 native bundle
pnpm test:native
pnpm build:test-fixture
```

AppKit 渲染回归可在仓库根目录运行：

```bash
TIMELESS_XIAOXUN_BUNDLE="$PWD/apps/xiaoxunrss/build/小讯.app/Contents/Resources/app.js" \
  swift test --package-path packages/timeless-macos/native --filter XiaoxunApplicationTests
```

Windows 可在实机执行 `XiaoxunRSS.exe --test-application` 验证加载、窗口绘制及配置标题。Wine 可用于补充启动验证，不替代 Windows 实机验收。当前使用 `src/data.js` 中的本地示例订阅与文章，支持 Tree 展开折叠、按来源或目录筛选、文章选中与当前会话已读状态；三个区域独立滚动，Web 窄屏纵向排列。尚未接入 RSS 抓取、同步与持久化。

订阅源使用 `Tree` 内置的 `ListViewV2`，文章区也使用 `ListViewV2`，通过稳定的文章 ID 与响应式行数据支持视口渲染及原生行复用。文章行固定 196px，标题和摘要在行内截断，完整正文在详情列阅读。右键菜单复用 `ContextMenuPrimitive` / `ContextMenuCore`：订阅源可查看文章、全部标为已读或未读；文章可阅读、标为已读或未读，也可“在新窗口打开”。菜单按右键目标操作，右键本身不会切换文章或自动标为已读。

`.tm.json` 的 `app.windows` 定义 `main`（启动时打开，1200×800）和 `article`（按需打开，760×900）模板。`src/application.js` 创建应用窗口控制对象并按 `currentWindow` 选择 Model / View；macOS / Windows 都直接从 JS 入口构建同一个平台 bundle，无需 HTML 入口文件。文章窗口只显示详情，复用主界面的阅读视图；相同文章聚焦已有窗口，不同文章可以同时打开。窗口打开成功后才在主窗口标为已读，打开失败会显示错误，主窗口选中项不变。

关闭主窗口不会关闭仍在阅读的文章窗口；原生宿主在最后一个窗口关闭后退出。各窗口有独立 JS 上下文，参数仅传文章 ID，从同一示例数据读取内容。当前文章窗口只读，已读状态仍由主窗口维护。Web 需要浏览器允许弹窗，尺寸与聚焦由浏览器策略决定。
