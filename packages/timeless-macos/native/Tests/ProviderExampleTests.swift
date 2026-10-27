import Cocoa
import XCTest
@testable import TimelessMacOS

final class LocalProviderExampleServer {
    private let process = Process()
    private let portFile = FileManager.default.temporaryDirectory.appendingPathComponent("provider-port-\(UUID().uuidString)")
    private(set) var port = ""
    var baseURL: String { "http://127.0.0.1:\(port)" }

    init() throws {
        let repository = URL(fileURLWithPath: #filePath).deletingLastPathComponent().appendingPathComponent("../../../..").standardizedFileURL
        process.executableURL = URL(fileURLWithPath: "/usr/bin/env")
        process.arguments = ["node", repository.appendingPathComponent("packages/provider-macos/examples/server.cjs").path, "--port-file", portFile.path]
        try process.run()
        do {
            let deadline = Date().addingTimeInterval(5)
            while !FileManager.default.fileExists(atPath: portFile.path) && Date() < deadline {
                RunLoop.main.run(until: Date().addingTimeInterval(0.01))
            }
            port = try String(contentsOf: portFile, encoding: .utf8)
        } catch { stop(); throw error }
    }
    func stop() {
        if process.isRunning { process.terminate(); process.waitUntilExit() }
        try? FileManager.default.removeItem(at: portFile)
    }
    deinit { stop() }
}

final class ProviderExampleTests: XCTestCase {
    func testStorageHTTPAndSocketPagesWithNativeControls() throws {
        guard let path = ProcessInfo.processInfo.environment["TIMELESS_MACOS_TEST_BUNDLE"] else { throw XCTSkip("Set TIMELESS_MACOS_TEST_BUNDLE") }
        _ = NSApplication.shared
        let server = try LocalProviderExampleServer()
        defer { server.stop() }
        let bridge = JSBridge(devScriptPath: path)
        let renderer = NativeViewRenderer(bridge: bridge)
        bridge.onRender = { _ = renderer.render($0, containerWidth: 800, containerHeight: 560) }
        bridge.onRelayout = { renderer.relayout() }
        bridge.run()
        let root = try XCTUnwrap(renderer.rootView)
        let context = try XCTUnwrap(bridge.rootElmJSValue?.context)
        let suite = "timeless-provider-pages-\(UUID().uuidString)"
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
        let provider = MacOSProviderBridge(context: context, defaults: defaults)
        defer { provider.reset(); defaults.removePersistentDomain(forName: suite) }
        let window = NSWindow(contentRect: root.bounds, styleMask: [.titled], backing: .buffered, defer: false)
        window.contentView = root
        defer { window.orderOut(nil) }
        func all(_ view: NSView) -> [NSView] { [view] + view.subviews.flatMap(all) }
        func element(_ name: String) throws -> NSView { try XCTUnwrap(all(root).first { $0.identifier?.rawValue == name }, name) }
        func text(_ name: String) throws -> String { all(try element(name)).compactMap { ($0 as? NSTextField)?.stringValue }.joined() }
        func settle() { RunLoop.main.run(until: Date().addingTimeInterval(0.02)) }
        func press(_ name: String) throws {
            let button = try XCTUnwrap(element(name) as? FlippedView)
            button.scrollToVisible(button.bounds)
            XCTAssertTrue(button.accessibilityPerformPress(), name)
            settle()
        }
        func input(_ name: String, _ value: String) throws {
            let view = try element(name)
            if let field = view as? NSTextField {
                field.stringValue = value
                field.delegate?.controlTextDidChange?(Notification(name: NSControl.textDidChangeNotification, object: field))
            } else {
                let editor = try XCTUnwrap((view as? NSScrollView)?.documentView as? NSTextView)
                editor.string = value
                editor.delegate?.textDidChange?(Notification(name: NSText.didChangeNotification, object: editor))
            }
            settle()
        }
        func waitFor(_ name: String, _ expected: String) throws {
            let deadline = Date().addingTimeInterval(5)
            while !(try text(name)).contains(expected) && Date() < deadline { settle() }
            let actual = try text(name)
            XCTAssertTrue(actual.contains(expected), actual)
        }
        func capture(_ name: String) throws {
            guard let directory = ProcessInfo.processInfo.environment["TIMELESS_MACOS_SCREENSHOTS"] else { return }
            try FileManager.default.createDirectory(atPath: directory, withIntermediateDirectories: true)
            let bitmap = try XCTUnwrap(root.bitmapImageRepForCachingDisplay(in: root.bounds))
            root.cacheDisplay(in: root.bounds, to: bitmap)
            try XCTUnwrap(bitmap.representation(using: .png, properties: [:])).write(to: URL(fileURLWithPath: directory).appendingPathComponent("\(name).png"))
        }
        settle()
        let menu = try XCTUnwrap(element("sider-menu-scroll") as? NativeScrollView)
        XCTAssertGreaterThan(menu.documentView?.frame.height ?? 0, menu.contentSize.height, "All example links must remain reachable by scrolling")
        try press("nav-storage")
        try input("storage-value", "原生持久化示例")
        try press("storage-save")
        XCTAssertEqual(defaults.string(forKey: "timeless.storage.web-shadcn.example.note"), "原生持久化示例")
        try input("storage-value", "草稿")
        try press("storage-read")
        let editor = try XCTUnwrap((element("storage-value") as? NSScrollView)?.documentView as? NSTextView)
        XCTAssertEqual(editor.string, "原生持久化示例")
        XCTAssertEqual(try text("storage-saved"), "原生持久化示例")
        try capture("provider-storage")
        try press("storage-remove")
        XCTAssertNil(defaults.string(forKey: "timeless.storage.web-shadcn.example.note"))

        try press("nav-http")
        XCTAssertFalse(try element("http-cancel").isAccessibilityEnabled())
        try input("http-url", server.baseURL + "/json")
        try press("http-send")
        try waitFor("http-status", "HTTP 200")
        XCTAssertTrue(try text("http-response").contains("GET"))
        try capture("provider-http")
        try input("http-url", server.baseURL + "/slow")
        try press("http-send")
        try press("nav-general")
        try waitFor("http-status", "请求已取消")

        try press("nav-socket")
        XCTAssertFalse(try element("socket-send").isAccessibilityEnabled())
        try input("socket-url", server.baseURL.replacingOccurrences(of: "http:", with: "ws:") + "/events")
        try press("socket-connect")
        try waitFor("socket-status", "已连接")
        XCTAssertTrue(try element("socket-send").isAccessibilityEnabled())
        try input("socket-message", "原生回显消息")
        try press("socket-send")
        try waitFor("socket-log", "收到：原生回显消息")
        try capture("provider-websocket")
        try press("nav-general")
        XCTAssertEqual(try text("socket-status"), "已断开")
        XCTAssertFalse(try element("socket-send").isAccessibilityEnabled())
        XCTAssertTrue(bridge.runtimeErrors.isEmpty, bridge.runtimeErrors.joined(separator: "\n"))
    }
}
