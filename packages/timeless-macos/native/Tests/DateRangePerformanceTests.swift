import Cocoa
import JavaScriptCore
import XCTest
@testable import TimelessMacOS

final class DateRangePerformanceTests: XCTestCase {
    func testOpeningSharedCalendar() throws {
        guard let path = ProcessInfo.processInfo.environment["TIMELESS_MACOS_TEST_BUNDLE"] else { throw XCTSkip("Set TIMELESS_MACOS_TEST_BUNDLE") }
        _ = NSApplication.shared
        let controller = RootViewController(devScriptPath: path)
        let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1000, height: 800), styleMask: [.titled], backing: .buffered, defer: false)
        window.contentViewController = controller
        defer { window.orderOut(nil) }
        let root = controller.view
        func all(_ view: NSView) -> [NSView] { [view] + view.subviews.flatMap(all) }
        func find(_ name: String) throws -> FlippedView {
            try XCTUnwrap(all(root).compactMap { $0 as? FlippedView }.first { $0.identifier?.rawValue == name }, name)
        }
        RunLoop.main.run(until: Date().addingTimeInterval(0.05))
        XCTAssertTrue(try find("nav-data_entry").accessibilityPerformPress())
        RunLoop.main.run(until: Date().addingTimeInterval(0.05))
        let trigger = try find("form-dates-trigger")
        trigger.scrollToVisible(trigger.bounds)
        // Wait for the asynchronous root mount before measuring the first interaction.
        let deadline = Date().addingTimeInterval(1)
        while try find("form-dates").jsNode?.forProperty("listeners")?.forProperty("dismiss")?.isObject != true && Date() < deadline {
            RunLoop.main.run(until: Date().addingTimeInterval(0.01))
        }
        let surface = try find("form-dates")
        XCTAssertTrue(surface.jsNode?.forProperty("listeners")?.forProperty("dismiss")?.isObject == true)
        XCTAssertFalse(all(surface).contains { ($0 as? FlippedView)?.jsNode?.forProperty("attrs")?.hasProperty("data-date") == true }, "Closed calendars defer native day controls")
        XCTAssertTrue(trigger.accessibilityPerformPress())
        let days = all(surface).filter { ($0 as? FlippedView)?.jsNode?.forProperty("attrs")?.hasProperty("data-date") == true }
        XCTAssertGreaterThanOrEqual(days.count, 56)
        XCTAssertTrue(trigger.accessibilityPerformPress())
        let context = try XCTUnwrap(trigger.jsNode?.context)
        context.evaluateScript("""
            globalThis.calendarStyles = 0;
            globalThis.calendarLayouts = 0;
            const calendarViewport = globalThis.__nativeBridge_viewport;
            globalThis.__nativeBridge_viewport = () => {
                calendarStyles++;
                return calendarViewport?.() ?? {width:1000,height:800};
            };
            const calendarRelayout = __nativeBridge_relayout;
            globalThis.__nativeBridge_relayout = () => { calendarLayouts++; calendarRelayout(); };
        """)
        for _ in 0..<3 {
            context.evaluateScript("calendarStyles = 0; calendarLayouts = 0")
            let start = CFAbsoluteTimeGetCurrent()
            XCTAssertTrue(trigger.accessibilityPerformPress())
            let elapsed = CFAbsoluteTimeGetCurrent() - start
            print("Calendar open: \(elapsed * 1000)ms")
            XCTAssertLessThan(elapsed, 0.1, "Opening a calendar must not rebuild it on the click")
            XCTAssertFalse(surface.isHiddenOrHasHiddenAncestor)
            XCTAssertGreaterThan(surface.frame.width, 500)
            XCTAssertEqual(context.objectForKeyedSubscript("calendarLayouts")!.toInt32(), 1)
            XCTAssertLessThanOrEqual(context.objectForKeyedSubscript("calendarStyles")!.toInt32(), 4)
            XCTAssertEqual(all(surface).filter { ($0 as? FlippedView)?.jsNode?.forProperty("attrs")?.hasProperty("data-date") == true }.map(ObjectIdentifier.init), days.map(ObjectIdentifier.init))
            XCTAssertTrue(trigger.accessibilityPerformPress())
            XCTAssertTrue(surface.isHiddenOrHasHiddenAncestor)
        }
        XCTAssertNil(context.exception)
    }
}
