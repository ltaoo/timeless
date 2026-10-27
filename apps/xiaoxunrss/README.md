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

订阅源使用 `Tree` 内置的 `ListViewV2`，文章区也使用 `ListViewV2`，通过稳定的文章 ID 与响应式行数据支持视口渲染及原生行复用。文章行固定 196px，标题和摘要在行内截断，完整正文在详情列阅读。右键菜单复用 `ContextMenuPrimitive` / `ContextMenuCore`：订阅源可查看文章、全部标为已读或未读；文章可阅读、标为已读或未读。菜单按右键目标操作，右键本身不会切换文章或自动标为已读。

三端主应用使用 `src/data.js` 中的 2000 个示例订阅源、10000 篇示例文章库，每个源 5 篇；Tree 另外包含「加载更多」与分组节点，总计 2002 行。原来的小数据与文章模板保留在 `src/sample-data.js`。`tests/reader-fixture.js` 复用主应用数据，Web 开发服务的 `/tests/virtual-reader.html` 也提供同一份数据。原生测试直接验证实际 macOS 应用 bundle，检查挂载行数有界，并验证双向加载、滚动锚点及复用后的右键目标。

「加载更多」默认选中第 500 篇文章（标题编号从 1 开始），初始仅加载它附近的 20 篇。接近上沿或下沿时每批补入 20 篇；向上补入时按固定行高补偿滚动位置，保留可见文章。数据仍来自本地 10000 篇示例文章库，非网络请求。
