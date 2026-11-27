import Cocoa
import JavaScriptCore
import XCTest
@testable import TimelessMacOS

final class FormUpdatePerformanceTests: XCTestCase {
    func testRepeatedFieldEditsDoNotDecodeOrLayOutThePage() throws {
        guard let path = ProcessInfo.processInfo.environment["TIMELESS_MACOS_TEST_BUNDLE"] else { throw XCTSkip("Set TIMELESS_MACOS_TEST_BUNDLE") }
        _ = NSApplication.shared
        let bridge = JSBridge(devScriptPath: path)
        let renderer = NativeViewRenderer(bridge: bridge)
        var layouts = 0
        bridge.onRender = { _ = renderer.render($0, containerWidth: 1000, containerHeight: 800) }
        bridge.onRelayout = { layouts += 1; renderer.relayout() }
        bridge.run()
        let root = try XCTUnwrap(renderer.rootView)
        let window = NSWindow(contentRect: root.bounds, styleMask: [.titled], backing: .buffered, defer: false)
        window.contentView = root
        defer { window.orderOut(nil) }
        func all(_ view: NSView) -> [NSView] { [view] + view.subviews.flatMap(all) }
        func find(_ name: String) throws -> NSView { try XCTUnwrap(all(root).first { $0.identifier?.rawValue == name }, name) }
        func settle() { RunLoop.main.run(until: Date().addingTimeInterval(0.03)) }
        settle()
        XCTAssertTrue(try XCTUnwrap(find("nav-data_entry") as? FlippedView).accessibilityPerformPress())
        settle()
        for name in ["form-name", "form-quantity", "form-bio"] {
            let field = try find(name)
            func edit(_ value: String) {
                if let input = field as? NSTextField {
                    input.stringValue = value
                    input.delegate?.controlTextDidChange?(Notification(name: NSControl.textDidChangeNotification, object: input))
                } else if let text = (field as? NSScrollView)?.documentView as? NSTextView {
                    text.string = value
                    text.delegate?.textDidChange?(Notification(name: NSText.didChangeNotification, object: text))
                }
            }
            edit("1"); settle()
            let before = layouts, reads = bridge.parsedNodeCount, creations = RetainedYogaTree.nodeCreations
            for index in 2..<102 { edit(String(index)) }
            settle()
            XCTAssertEqual(layouts, before, "\(name): typing must not lay out the page")
            XCTAssertEqual(bridge.parsedNodeCount, reads, "\(name): typing must not decode the tree")
            XCTAssertEqual(RetainedYogaTree.nodeCreations, creations)
        }
        XCTAssertTrue(bridge.runtimeErrors.isEmpty, bridge.runtimeErrors.joined(separator: "\n"))
    }
}
