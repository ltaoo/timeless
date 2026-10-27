import Cocoa
import JavaScriptCore
import XCTest
@testable import TimelessMacOS

final class SharedSplitViewTests: XCTestCase {
    func testSharedShellAndNestedVerticalSplitRetainSizes() throws {
        guard let path = ProcessInfo.processInfo.environment["TIMELESS_MACOS_TEST_BUNDLE"] else { throw XCTSkip("Set TIMELESS_MACOS_TEST_BUNDLE") }
        _ = NSApplication.shared
        let controller = RootViewController(devScriptPath: path)
        let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1000, height: 800), styleMask: [.titled, .resizable], backing: .buffered, defer: false)
        window.contentViewController = controller
        window.setContentSize(NSSize(width: 1000, height: 800))
        defer { window.orderOut(nil) }
        let root = controller.view
        func all(_ view: NSView) -> [NSView] { [view] + view.subviews.flatMap(all) }
        func find(_ name: String) throws -> NSView {
            try XCTUnwrap(all(root).first { $0.identifier?.rawValue == name }, name)
        }
        func settle() {
            RunLoop.main.run(until: Date().addingTimeInterval(0.05))
            root.layoutSubtreeIfNeeded()
            controller.viewDidLayout()
        }
        func press(_ name: String) throws {
            XCTAssertTrue(try XCTUnwrap(find(name) as? FlippedView).accessibilityPerformPress())
            settle()
        }
        settle()
        let shell = try XCTUnwrap(find("application-split") as? NativeSplitView)
        XCTAssertEqual(shell.arrangedSubviews.count, 2)
        XCTAssertEqual(shell.accessibilityLabel(), "侧栏与内容分栏")
        XCTAssertEqual(shell.arrangedSubviews[0].frame.width, 192, accuracy: 1)
        XCTAssertEqual(shell.frame.width, 1000, accuracy: 1)
        shell.setPosition(260, ofDividerAt: 0)
        XCTAssertEqual(shell.arrangedSubviews[0].frame.width, 260, accuracy: 1)
        try press("nav-layout")
        let vertical = try XCTUnwrap(find("layout-vertical-split") as? NativeSplitView)
        XCTAssertFalse(vertical.isVertical)
        XCTAssertEqual(vertical.arrangedSubviews.count, 3)
        XCTAssertEqual(vertical.arrangedSubviews[0].frame.height, 80, accuracy: 1)
        XCTAssertEqual(vertical.arrangedSubviews[2].frame.height, 64, accuracy: 1)
        vertical.setPosition(130, ofDividerAt: 0)
        XCTAssertEqual(vertical.arrangedSubviews[0].frame.height, 130, accuracy: 1)
        let content = try find("layout-split-content-2")
        XCTAssertEqual(content.frame.size, vertical.arrangedSubviews[1].bounds.size)
        try press("theme-toggle")
        XCTAssertEqual(shell.arrangedSubviews[0].frame.width, 260, accuracy: 1)
        XCTAssertEqual(vertical.arrangedSubviews[0].frame.height, 130, accuracy: 1)
        try press("nav-general")
        try press("nav-layout")
        XCTAssertTrue(try find("layout-vertical-split") === vertical)
        XCTAssertEqual(vertical.arrangedSubviews[0].frame.height, 130, accuracy: 1)
        window.setContentSize(NSSize(width: 1200, height: 800))
        settle()
        XCTAssertEqual(shell.frame.width, 1200, accuracy: 1)
        XCTAssertEqual(shell.arrangedSubviews[0].frame.width, 260, accuracy: 1)
        XCTAssertEqual(vertical.arrangedSubviews[0].frame.height, 130, accuracy: 1)
        shell.setPosition(10, ofDividerAt: 0)
        XCTAssertGreaterThanOrEqual(shell.arrangedSubviews[0].frame.width, 160)
        shell.setPosition(1199, ofDividerAt: 0)
        XCTAssertGreaterThanOrEqual(shell.arrangedSubviews[1].frame.width, 320)
        let context = try XCTUnwrap((try find("nav-layout") as? FlippedView)?.jsNode?.context)
        XCTAssertNil(context.exception)
    }
}
