import Cocoa
import JavaScriptCore
import XCTest
@testable import TimelessMacOS

final class SharedCascaderTests: XCTestCase {
    func testSharedRegionSelectionAndKeyboard() throws {
        guard let path = ProcessInfo.processInfo.environment["TIMELESS_MACOS_TEST_BUNDLE"] else { throw XCTSkip("Set TIMELESS_MACOS_TEST_BUNDLE") }
        _ = NSApplication.shared
        let bridge = JSBridge(devScriptPath: path)
        let renderer = NativeViewRenderer(bridge: bridge)
        bridge.onRender = { _ = renderer.render($0, containerWidth: 1000, containerHeight: 800) }
        bridge.onRelayout = { renderer.relayout() }
        bridge.run()
        let root = try XCTUnwrap(renderer.rootView)
        let window = NSWindow(contentRect: root.bounds, styleMask: [.titled], backing: .buffered, defer: false)
        window.contentView = root
        defer { window.orderOut(nil) }
        func all(_ view: NSView) -> [NSView] { [view] + view.subviews.flatMap(all) }
        func element(_ name: String) throws -> FlippedView {
            try XCTUnwrap(all(root).first { $0.identifier?.rawValue == name } as? FlippedView, name)
        }
        func settle() {
            RunLoop.main.run(until: Date().addingTimeInterval(0.02))
            renderer.relayout()
        }
        func press(_ name: String) throws {
            XCTAssertTrue(try element(name).accessibilityPerformPress())
            settle()
        }
        func value() throws -> String {
            all(try element("form-region-value")).compactMap { ($0 as? NSTextField)?.stringValue }.joined()
        }
        let deadline = Date().addingTimeInterval(2)
        func mounted() -> Bool {
            bridge.rootElmJSValue?.context.evaluateScript("globalThis.__native_hmr.data.__root.state.rendered")?.toBool() == true
        }
        while !mounted() && Date() < deadline { settle() }
        XCTAssertTrue(mounted(), "Wait for component state subscriptions before interacting")
        try press("nav-data_entry")
        let trigger = try element("form-region-trigger")
        trigger.scrollToVisible(trigger.bounds)
        try press("form-region-trigger")
        var popup = try XCTUnwrap(renderer.floatingLayer?.presented.last)
        let disabled = try XCTUnwrap(all(popup.surface).compactMap { $0 as? FlippedView }.first { $0.jsNode?.forProperty("attrs")?.forProperty("data-value")?.toString() == "unavailable" })
        XCTAssertFalse(disabled.accessibilityPerformPress())
        for value in ["zhejiang", "hangzhou", "xihu"] {
            let option = try XCTUnwrap(all(popup.surface).compactMap { $0 as? FlippedView }.first { $0.jsNode?.forProperty("attrs")?.forProperty("data-value")?.toString() == value })
            XCTAssertGreaterThan(option.frame.width, 100)
            XCTAssertGreaterThan(option.frame.height, 20)
            XCTAssertTrue(option.accessibilityPerformPress())
            settle()
        }
        XCTAssertEqual(try value(), "浙江省 / 杭州市 / 西湖区")
        XCTAssertTrue(renderer.floatingLayer?.presented.isEmpty == true)
        try press("form-reset")
        XCTAssertEqual(try value(), "尚未选择地区")
        trigger.scrollToVisible(trigger.bounds)
        try press("form-region-trigger")
        popup = try XCTUnwrap(renderer.floatingLayer?.presented.last)
        for (code, key) in [(UInt16(124), "\u{F703}"), (124, "\u{F703}"), (36, "\r")] {
            let target = try XCTUnwrap(window.firstResponder as? FlippedView)
            let event = try XCTUnwrap(NSEvent.keyEvent(with: .keyDown, location: .zero, modifierFlags: [], timestamp: 0, windowNumber: window.windowNumber, context: nil, characters: key, charactersIgnoringModifiers: key, isARepeat: false, keyCode: code))
            target.keyDown(with: event)
            settle()
        }
        XCTAssertEqual(try value(), "浙江省 / 杭州市 / 西湖区")
        XCTAssertTrue(renderer.floatingLayer?.presented.isEmpty == true)
        try press("form-region-trigger")
        try press("nav-general")
        XCTAssertTrue(renderer.floatingLayer?.presented.isEmpty == true)
        try press("nav-data_entry")
        XCTAssertEqual(try value(), "浙江省 / 杭州市 / 西湖区")
        XCTAssertTrue(bridge.runtimeErrors.isEmpty, bridge.runtimeErrors.joined(separator: "\n"))
    }
}
