import Cocoa
import XCTest
@testable import TimelessMacOS

final class RootScrollTests: XCTestCase {
    func testRootOverflowControlsTheWindowScrollContainer() throws {
        _ = NSApplication.shared
        for overflow in ["hidden", "visible"] {
            let source = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString + ".js")
            try "__nativeBridge_render({type:'view',style:{height:'900px',overflow:'\(overflow)'},listeners:{},attrs:{n:'root'},children:[]});".write(to: source, atomically: true, encoding: .utf8)
            defer { try? FileManager.default.removeItem(at: source) }
            let controller = RootViewController(devScriptPath: source.path)
            let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 760, height: 520), styleMask: [.titled], backing: .buffered, defer: false)
            window.contentViewController = controller
            window.layoutIfNeeded()
            let scroll = try XCTUnwrap(controller.view.subviews.first as? NSScrollView)
            XCTAssertEqual(scroll.hasVerticalScroller, overflow != "hidden")
            let document = try XCTUnwrap(scroll.documentView)
            if overflow == "hidden" {
                XCTAssertEqual(document.frame.height, scroll.contentSize.height)
            } else {
                XCTAssertGreaterThan(document.frame.height, scroll.contentSize.height)
            }
            XCTAssertTrue(controller.applicationErrors.isEmpty, controller.applicationErrors.joined(separator: "\n"))
            controller.disposeApplication()
            window.orderOut(nil)
        }
    }
}
