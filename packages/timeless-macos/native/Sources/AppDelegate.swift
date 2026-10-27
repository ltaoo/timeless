import Cocoa

class AppDelegate: NSObject, NSApplicationDelegate {
    var window: NSWindow?

    func applicationDidFinishLaunching(_ notification: Notification) {
        setupMainMenu()

        // Dev mode: pass --dev to load JS from dist/app.js and enable HMR
        let devScriptPath = resolveDevScriptPath()
        if devScriptPath != nil {
            print("[Dev] Running in dev mode with HMR")
        }

        let rootVC = RootViewController(devScriptPath: devScriptPath)
        let config = AppConfiguration.load()
        var style: NSWindow.StyleMask = [.titled, .closable, .miniaturizable]
        if config.resizable { style.insert(.resizable) }

        window = NSWindow(
            contentRect: NSRect(x: 0, y: 0, width: config.width, height: config.height),
            styleMask: style,
            backing: .buffered,
            defer: false
        )
        let name = Bundle.main.object(forInfoDictionaryKey: "CFBundleDisplayName") as? String ?? "Timeless macOS"
        window?.title = devScriptPath != nil ? "\(name) [DEV]" : name
        window?.contentMinSize = NSSize(width: config.minWidth, height: config.minHeight)
        window?.contentViewController = rootVC
        window?.center()
        window?.makeKeyAndOrderFront(nil)
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
        return true
    }

    /// Accept an explicit bundle path; keep the legacy --dev fallback.
    private func resolveDevScriptPath() -> String? {
        let cwd = FileManager.default.currentDirectoryPath
        guard let distPath = AppConfiguration.devScript(arguments: ProcessInfo.processInfo.arguments, directory: cwd) else { return nil }

        guard FileManager.default.fileExists(atPath: distPath) else {
            print("[Dev] Warning: JS bundle not found at \(distPath)")
            print("[Dev] Run 'tm dev --macos' to build and watch the application.")
            return nil
        }

        return distPath
    }

    private func setupMainMenu() {
        let mainMenu = NSMenu()

        // App menu
        let appMenuItem = NSMenuItem()
        let appMenu = NSMenu()
        appMenu.addItem(withTitle: "Quit", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        appMenuItem.submenu = appMenu
        mainMenu.addItem(appMenuItem)

        // Edit menu — required for ⌘A, ⌘C, ⌘V, ⌘X, ⌘Z in text fields
        let editMenuItem = NSMenuItem()
        let editMenu = NSMenu(title: "Edit")
        editMenu.addItem(withTitle: "Undo", action: Selector(("undo:")), keyEquivalent: "z")
        editMenu.addItem(withTitle: "Redo", action: Selector(("redo:")), keyEquivalent: "Z")
        editMenu.addItem(NSMenuItem.separator())
        editMenu.addItem(withTitle: "Cut", action: #selector(NSText.cut(_:)), keyEquivalent: "x")
        editMenu.addItem(withTitle: "Copy", action: #selector(NSText.copy(_:)), keyEquivalent: "c")
        editMenu.addItem(withTitle: "Paste", action: #selector(NSText.paste(_:)), keyEquivalent: "v")
        editMenu.addItem(withTitle: "Select All", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
        editMenuItem.submenu = editMenu
        mainMenu.addItem(editMenuItem)

        NSApplication.shared.mainMenu = mainMenu
    }
}
