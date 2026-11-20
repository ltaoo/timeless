import Cocoa
import XCTest
@testable import TimelessMacOS

final class SharedFlowTests: XCTestCase {
    func testWorkflowNodeDragsOnNative() throws {
        guard let path = ProcessInfo.processInfo.environment["TIMELESS_MACOS_TEST_BUNDLE"] else { throw XCTSkip("Set TIMELESS_MACOS_TEST_BUNDLE") }
        _ = NSApplication.shared
        let bridge = JSBridge(devScriptPath: path)
        let renderer = NativeViewRenderer(bridge: bridge)
        bridge.onRender = { _ = renderer.render($0, containerWidth: 1200, containerHeight: 950) }
        bridge.onRelayout = { renderer.relayout() }
        bridge.run()
        let root = try XCTUnwrap(renderer.rootView)
        let window = NSWindow(contentRect: root.bounds, styleMask: [.titled], backing: .buffered, defer: false)
        window.contentView = root
        defer { window.orderOut(nil) }
        func all(_ view: NSView) -> [NSView] { [view] + view.subviews.flatMap(all) }
        func settle() { RunLoop.main.run(until: Date().addingTimeInterval(0.03)); renderer.relayout(); root.layoutSubtreeIfNeeded() }
        func press(_ name: String) throws {
            XCTAssertTrue(try XCTUnwrap(all(root).first { $0.identifier?.rawValue == name } as? FlippedView).accessibilityPerformPress())
            settle()
        }
        func node(_ id: String) throws -> NSView {
            try XCTUnwrap(all(root).compactMap { $0 as? FlippedView }.first {
                $0.jsNode?.forProperty("attrs")?.forProperty("data-flow-node-id")?.toString() == id
            }, id)
        }
        func text(_ name: String) throws -> String {
            let view = try XCTUnwrap(all(root).first { $0.identifier?.rawValue == name })
            return all(view).compactMap { ($0 as? NSTextField)?.stringValue }.joined()
        }
        func mouse(_ type: NSEvent.EventType, _ target: NSView, dx: CGFloat = 0) throws -> NSEvent {
            let point = target.convert(NSPoint(x: target.bounds.midX + dx, y: target.bounds.midY), to: nil)
            return try XCTUnwrap(NSEvent.mouseEvent(with: type, location: point, modifierFlags: [], timestamp: 0, windowNumber: window.windowNumber, context: nil, eventNumber: 0, clickCount: 1, pressure: 1))
        }
        settle()
        try press("nav-workflow")
        let trigger = try node("trigger")
        XCTAssertGreaterThan(trigger.frame.width, 1)
        XCTAssertGreaterThan(trigger.frame.height, 1)
        let start = trigger.convert(NSPoint.zero, to: root)
        trigger.mouseDown(with: try mouse(.leftMouseDown, trigger))
        trigger.mouseDragged(with: try mouse(.leftMouseDragged, trigger, dx: 60)); settle()
        trigger.mouseUp(with: try mouse(.leftMouseUp, trigger, dx: 60)); settle()
        let end = trigger.convert(NSPoint.zero, to: root)
        XCTAssertEqual(end.x - start.x, 60, accuracy: 1, "Dragging must move the node on native")
        XCTAssertEqual(end.y - start.y, 0, accuracy: 1)
        XCTAssertTrue(try text("workflow-status").contains("trigger · x=84 y=160"))
        XCTAssertTrue(bridge.runtimeErrors.isEmpty, bridge.runtimeErrors.joined(separator: "\n"))
    }
}
