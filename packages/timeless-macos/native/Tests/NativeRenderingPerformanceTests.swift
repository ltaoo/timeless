import Cocoa
import JavaScriptCore
import XCTest
@testable import TimelessMacOS

final class NativeRenderingPerformanceTests: XCTestCase {
    func testSharedRouteSwitchLatency() throws {
        guard let path = ProcessInfo.processInfo.environment["TIMELESS_MACOS_TEST_BUNDLE"] else { throw XCTSkip("Set TIMELESS_MACOS_TEST_BUNDLE") }
        _ = NSApplication.shared
        let bridge = JSBridge(devScriptPath: path)
        let renderer = NativeViewRenderer(bridge: bridge)
        bridge.onRender = { _ = renderer.render($0, containerWidth: 1000, containerHeight: 800) }
        var layoutTime = 0.0
        var layoutCount = 0
        bridge.onRelayout = {
            let start = CFAbsoluteTimeGetCurrent()
            renderer.relayout()
            layoutTime += CFAbsoluteTimeGetCurrent() - start
            layoutCount += 1
        }
        bridge.run()
        RunLoop.main.run(until: Date().addingTimeInterval(0.02))
        let root = try XCTUnwrap(renderer.rootView)
        func find(_ view: NSView, _ name: String) -> NSView? {
            if view.identifier?.rawValue == name { return view }
            return view.subviews.lazy.compactMap { find($0, name) }.first
        }
        for pass in 0..<2 {
            for page in ["data_entry", "floating", "navigation", "data_display", "layout", "table", "scroll", "transition", "general"] {
                let button = try XCTUnwrap(find(root, "nav-" + page) as? FlippedView)
                layoutTime = 0
                layoutCount = 0
                let start = CFAbsoluteTimeGetCurrent()
                XCTAssertTrue(button.accessibilityPerformPress())
                let elapsed = CFAbsoluteTimeGetCurrent() - start
                print("Route \(page): event=\(elapsed * 1000)ms layout=\(layoutTime * 1000)ms passes=\(layoutCount)")
                if pass > 0 { XCTAssertLessThan(elapsed, 0.1, "Cached routes must not block the click for 100ms") }
                XCTAssertEqual(button.jsNode?.forProperty("attrs")?.forProperty("aria-current")?.toString(), "page")
                XCTAssertEqual(layoutCount, 1, "A route switch must finish in one layout pass")
                RunLoop.main.run(until: Date().addingTimeInterval(0.02))
            }
        }
        XCTAssertTrue(bridge.runtimeErrors.isEmpty, bridge.runtimeErrors.joined(separator: "\n"))
    }

    func testPlainTextMeasurementsAreReusedAcrossLayoutTrees() {
        _ = NSApplication.shared
        let text = "Cached text \(UUID().uuidString)"
        let font = NSFont.systemFont(ofSize: 14)
        let first = TextMeasureContext(text: text, font: font)
        let before = TextMeasureContext.measurementCount
        let size = first.plainTextSize(text, width: 200, widthMode: .atMost)
        XCTAssertEqual(TextMeasureContext.measurementCount, before + 1)
        for _ in 0..<100 {
            let next = TextMeasureContext(text: text, font: font)
            XCTAssertEqual(next.plainTextSize(text, width: 200, widthMode: .exactly), size)
        }
        XCTAssertEqual(TextMeasureContext.measurementCount, before + 1, "Rebuilding Yoga must reuse text measurements")
        let narrow = first.plainTextSize(text, width: 40, widthMode: .atMost)
        XCTAssertGreaterThan(narrow.height, size.height, "Wrap width is part of the cache key")
        first.style["white-space"] = "nowrap"
        let unwrapped = first.plainTextSize(text, width: 40, widthMode: .atMost)
        XCTAssertLessThan(unwrapped.height, narrow.height)
        let count = TextMeasureContext.measurementCount
        XCTAssertEqual(first.plainTextSize(text, width: 400, widthMode: .atMost), unwrapped)
        XCTAssertEqual(TextMeasureContext.measurementCount, count, "No-wrap text has no width constraint")
        let bold = TextMeasureContext(text: text, font: NSFont.boldSystemFont(ofSize: 14))
        let beforeBold = TextMeasureContext.measurementCount
        _ = bold.plainTextSize(text, width: 200, widthMode: .atMost)
        XCTAssertEqual(TextMeasureContext.measurementCount, beforeBold + 1, "Font traits are part of the cache key")
        let larger = TextMeasureContext(text: text, font: NSFont.systemFont(ofSize: 24))
        XCTAssertGreaterThan(larger.plainTextSize(text, width: 200, widthMode: .atMost).height, size.height)
    }

    func testWideSiblingUpdatesRetainViewsWithoutRedrawingUnchangedLabels() throws {
        _ = NSApplication.shared
        let script = FileManager.default.temporaryDirectory.appendingPathComponent("native-reuse-\(UUID().uuidString).js")
        try """
            var nodes = Array.from({length:256}, (_, i) => ({type:'text', value:'Row '+i, attrs:{n:'row-'+i}, style:{}}));
            var scene = {type:'view', style:{}, attrs:{n:'scene'}, listeners:{}, children:nodes};
            __nativeBridge_render(scene);
            """.write(to: script, atomically: true, encoding: .utf8)
        defer { try? FileManager.default.removeItem(at: script) }
        let bridge = JSBridge(devScriptPath: script.path)
        let renderer = NativeViewRenderer(bridge: bridge)
        var root: NSView?
        bridge.onRender = { root = renderer.render($0, containerWidth: 400, containerHeight: 10000) }
        bridge.run()
        let view = try XCTUnwrap(root)
        let labels = view.subviews
        labels.forEach { $0.needsDisplay = false }
        let measurements = TextMeasureContext.measurementCount
        renderer.relayout()
        XCTAssertEqual(TextMeasureContext.measurementCount, measurements)
        XCTAssertEqual(view.subviews.count, labels.count)
        for (current, previous) in zip(view.subviews, labels) {
            XCTAssertTrue(current === previous)
            XCTAssertFalse(current.needsDisplay, "Unchanged geometry and content must not repaint")
        }
        let children = try XCTUnwrap(bridge.rootElmJSValue?.forProperty("children"))
        children.invokeMethod("reverse", withArguments: [])
        renderer.relayout()
        XCTAssertEqual(view.subviews.count, labels.count)
        XCTAssertGreaterThan(labels[0].frame.minY, labels[255].frame.minY)
        children.invokeMethod("pop", withArguments: [])
        renderer.relayout()
        XCTAssertEqual(view.subviews.count, labels.count - 1)
        XCTAssertNil(labels[0].superview)
        XCTAssertTrue(bridge.runtimeErrors.isEmpty)
    }
}
