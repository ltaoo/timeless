import Cocoa
import XCTest
@testable import TimelessMacOS

final class SharedTreeTests: XCTestCase {
    func testTreeSelectionSearchMoveAndVirtualRows() throws {
        guard let path = ProcessInfo.processInfo.environment["TIMELESS_MACOS_TEST_BUNDLE"] else { throw XCTSkip("Set TIMELESS_MACOS_TEST_BUNDLE") }
        _ = NSApplication.shared
        let bridge = JSBridge(devScriptPath: path)
        let renderer = NativeViewRenderer(bridge: bridge)
        bridge.onRender = { _ = renderer.render($0, containerWidth: 1100, containerHeight: 950) }
        bridge.onRelayout = { renderer.relayout() }
        bridge.run()
        let root = try XCTUnwrap(renderer.rootView)
        let window = NSWindow(contentRect: root.bounds, styleMask: [.titled], backing: .buffered, defer: false)
        window.contentView = root
        defer { window.orderOut(nil) }
        func all(_ view: NSView) -> [NSView] { [view] + view.subviews.flatMap(all) }
        func find(_ name: String) throws -> NSView { try XCTUnwrap(all(root).first { $0.identifier?.rawValue == name }, name) }
        func settle() { RunLoop.main.run(until: Date().addingTimeInterval(0.03)); renderer.relayout(); root.layoutSubtreeIfNeeded() }
        func press(_ name: String) throws {
            XCTAssertTrue(try XCTUnwrap(find(name) as? FlippedView).accessibilityPerformPress())
            settle()
        }
        func text(_ name: String) throws -> String { all(try find(name)).compactMap { ($0 as? NSTextField)?.stringValue }.joined() }
        func search(_ value: String) throws {
            let field = try XCTUnwrap(find("tree-search") as? NSTextField)
            field.stringValue = value
            field.delegate?.controlTextDidChange?(Notification(name: NSControl.textDidChangeNotification, object: field))
            settle()
        }
        func checkRows(_ list: NativeVirtualList) {
            let count = list.jsNode?.forProperty("children")?.forProperty("length")?.toInt32() ?? 0
            XCTAssertGreaterThan(count, 0)
            XCTAssertLessThan(count, 40, "Tree must request only visible rows")
            XCTAssertEqual(list.frame.height, 320, accuracy: 1)
        }
        settle()
        try press("nav-tree")
        var list = try XCTUnwrap(find("tree-scroll") as? NativeVirtualList)
        XCTAssertEqual(list.table.numberOfRows, 10)
        checkRows(list)
        let button = try XCTUnwrap(all(list).compactMap { $0 as? FlippedView }.first {
            $0.jsNode?.forProperty("attrs")?.forProperty("data-tree-row-id")?.toString() == "button"
        })
        let components = try XCTUnwrap(all(list).compactMap { $0 as? FlippedView }.first {
            $0.jsNode?.forProperty("attrs")?.forProperty("data-tree-row-id")?.toString() == "components"
        })
        let parentIcon = try XCTUnwrap(all(components).first { $0.identifier?.rawValue == "tree-icon" })
        let childIcon = try XCTUnwrap(all(button).first { $0.identifier?.rawValue == "tree-icon" })
        let placeholder = try XCTUnwrap(all(button).first { $0.identifier?.rawValue == "tree-caret-placeholder" })
        XCTAssertTrue(placeholder.isHidden)
        XCTAssertEqual(placeholder.frame.width, 16, accuracy: 0.01)
        XCTAssertEqual(childIcon.convert(.zero, to: root).x - parentIcon.convert(.zero, to: root).x, 18, accuracy: 0.01)
        let guide = try XCTUnwrap(all(childIcon).compactMap { $0 as? FlippedView }.first {
            $0.jsNode?.forProperty("attrs")?.forProperty("data-tree-guide")?.toString() == "1"
        })
        XCTAssertEqual(guide.convert(NSPoint(x: guide.bounds.midX, y: 0), to: root).x,
                       parentIcon.convert(NSPoint(x: parentIcon.bounds.midX, y: 0), to: root).x, accuracy: 1)
        XCTAssertTrue(button.accessibilityPerformPress())
        settle()
        XCTAssertEqual(try text("tree-selection"), "Timeless / 组件 / Button.ts")
        try press("tree-move")
        XCTAssertEqual(try text("tree-selection"), "归档 / Button.ts")
        XCTAssertFalse(try XCTUnwrap(find("tree-move") as? FlippedView).accessibilityPerformPress())
        try search("Button.ts")
        list = try XCTUnwrap(find("tree-scroll") as? NativeVirtualList)
        XCTAssertEqual(list.table.numberOfRows, 2)
        XCTAssertTrue(all(list).contains { ($0 as? NSTextField)?.stringValue == "归档" })
        try press("nav-general")
        try press("nav-tree")
        XCTAssertEqual(try text("tree-selection"), "归档 / Button.ts")
        XCTAssertEqual((try find("tree-search") as? NSTextField)?.stringValue, "Button.ts")
        try press("tree-reset")
        try press("tree-collapse")
        list = try XCTUnwrap(find("tree-scroll") as? NativeVirtualList)
        XCTAssertEqual(list.table.numberOfRows, 2)
        try press("tree-expand")
        XCTAssertEqual(list.table.numberOfRows, 10)
        // Row content must retain shape while the same theme changes.
        try press("theme-toggle")
        checkRows(list)
        try press("theme-toggle")
        try press("tree-large")
        XCTAssertEqual(list.table.numberOfRows, 10100)
        checkRows(list)
        list.contentView.scroll(to: NSPoint(x: 0, y: 28000))
        list.reflectScrolledClipView(list.contentView)
        settle()
        checkRows(list)
        try search("10000")
        list = try XCTUnwrap(find("tree-scroll") as? NativeVirtualList)
        XCTAssertEqual(list.table.numberOfRows, 2)
        XCTAssertTrue(all(list).contains { ($0 as? NSTextField)?.stringValue == "文件 10000.md" })
        try search("不存在的文件")
        XCTAssertTrue(all(root).contains { $0.identifier?.rawValue == "tree-empty" })
        try press("tree-reset")
        list = try XCTUnwrap(find("tree-scroll") as? NativeVirtualList)
        XCTAssertEqual(list.table.numberOfRows, 10)
        checkRows(list)
        if let bitmap = root.bitmapImageRepForCachingDisplay(in: root.bounds) {
            root.cacheDisplay(in: root.bounds, to: bitmap)
            if let image = bitmap.representation(using: .png, properties: [:]) {
                try image.write(to: URL(fileURLWithPath: "/private/tmp/timeless-tree-demo.png"))
            }
        }
        XCTAssertTrue(bridge.runtimeErrors.isEmpty, bridge.runtimeErrors.joined(separator: "\n"))
    }
    func testContextCheckboxAndGhostDrag() throws {
        guard let path = ProcessInfo.processInfo.environment["TIMELESS_MACOS_TEST_BUNDLE"] else { throw XCTSkip("Set TIMELESS_MACOS_TEST_BUNDLE") }
        _ = NSApplication.shared
        let bridge = JSBridge(devScriptPath: path)
        let renderer = NativeViewRenderer(bridge: bridge)
        bridge.onRender = { _ = renderer.render($0, containerWidth: 1100, containerHeight: 950) }
        bridge.onRelayout = { renderer.relayout() }
        bridge.run()
        let root = try XCTUnwrap(renderer.rootView)
        let window = NSWindow(contentRect: root.bounds, styleMask: [.titled], backing: .buffered, defer: false)
        window.contentView = root
        defer { window.orderOut(nil) }
        func all(_ node: NSView) -> [NSView] { [node] + node.subviews.flatMap(all) }
        func find(_ name: String) throws -> NSView { try XCTUnwrap(all(root).first { $0.identifier?.rawValue == name }, name) }
        func settle() { RunLoop.main.run(until: Date().addingTimeInterval(0.03)); renderer.relayout() }
        func press(_ name: String) throws { XCTAssertTrue(try XCTUnwrap(find(name) as? FlippedView).accessibilityPerformPress()); settle() }
        func row(_ key: String) throws -> FlippedView { try XCTUnwrap(all(root).compactMap { $0 as? FlippedView }.first { $0.jsNode?.forProperty("attrs")?.forProperty("data-tree-row-id")?.toString() == key }, key) }
        func mouse(_ type: NSEvent.EventType, _ target: NSView) throws -> NSEvent {
            let point = target.convert(NSPoint(x: 70, y: target.bounds.midY), to: nil)
            return try XCTUnwrap(NSEvent.mouseEvent(with: type, location: point, modifierFlags: [], timestamp: 0, windowNumber: window.windowNumber, context: nil, eventNumber: 0, clickCount: 1, pressure: 1))
        }
        settle(); try press("nav-tree")
        let list = try XCTUnwrap(find("tree-scroll") as? NativeVirtualList)
        XCTAssertTrue(try row("components").accessibilityPerformPress()); settle()
        XCTAssertEqual(list.table.numberOfRows, 10)
        func toggleComponents() throws {
            let caret = try XCTUnwrap(all(try row("components")).compactMap { $0 as? FlippedView }.first { $0.identifier?.rawValue == "tree-caret" })
            XCTAssertTrue(caret.accessibilityPerformPress()); settle()
        }
        try toggleComponents()
        XCTAssertEqual(list.table.numberOfRows, 7)
        XCTAssertTrue(try row("components").accessibilityPerformPress()); settle()
        XCTAssertEqual(list.table.numberOfRows, 7)
        try toggleComponents()
        XCTAssertEqual(list.table.numberOfRows, 10)
        let source = try row("button")
        let checkbox = try XCTUnwrap(all(source).compactMap { $0 as? FlippedView }.first { $0.jsNode?.forProperty("attrs")?.forProperty("role")?.toString() == "checkbox" })
        XCTAssertTrue(checkbox.accessibilityPerformPress()); settle()
        XCTAssertEqual(checkbox.jsNode?.forProperty("attrs")?.forProperty("aria-checked")?.toString(), "true")
        source.rightMouseDown(with: try mouse(.rightMouseDown, source)); settle()
        XCTAssertFalse(renderer.floatingLayer?.presented.isEmpty ?? true)
        let item = try XCTUnwrap(renderer.floatingLayer?.presented.flatMap { all($0.surface) }.compactMap { $0 as? FlippedView }.first { $0.jsNode?.forProperty("attrs")?.forProperty("role")?.toString() == "menuitem" && all($0).contains { ($0 as? NSTextField)?.stringValue == "勾选 / 取消勾选" } })
        XCTAssertTrue(item.accessibilityPerformPress()); settle()
        let dragSource = try row("button"), destination = try row("archive")
        dragSource.mouseDown(with: try mouse(.leftMouseDown, dragSource))
        dragSource.mouseDragged(with: try mouse(.leftMouseDragged, destination)); settle()
        XCTAssertTrue(all(try find("tree-hint")).contains { ($0 as? NSTextField)?.stringValue.contains("松手移入 归档") == true })
        let ghost = try find("tree-ghost")
        XCTAssertTrue(ghost.isDescendant(of: root))
        XCTAssertGreaterThan(ghost.frame.width, 100)
        XCTAssertTrue(renderer.floatingLayer?.presented.contains { $0.kind == "fixed" } == true)
        XCTAssertEqual(ghost.alphaValue, 1)
        if let bitmap = root.bitmapImageRepForCachingDisplay(in: root.bounds) {
            root.cacheDisplay(in: root.bounds, to: bitmap)
            try bitmap.representation(using: .png, properties: [:])?.write(to: URL(fileURLWithPath: "/private/tmp/timeless-tree-ghost.png"))
        }
        dragSource.mouseUp(with: try mouse(.leftMouseUp, destination)); settle()
        XCTAssertFalse(all(root).contains { $0.identifier?.rawValue == "tree-ghost" && !$0.isHiddenOrHasHiddenAncestor })
        let selection = all(try find("tree-selection")).compactMap { ($0 as? NSTextField)?.stringValue }.joined()
        // Dragging does not implicitly change the row selection set by the context menu.
        XCTAssertEqual(selection, "归档 / Button.ts")
        let cancelled = try row("input")
        cancelled.mouseDown(with: try mouse(.leftMouseDown, cancelled))
        cancelled.mouseDragged(with: try mouse(.leftMouseDragged, try row("archive"))); settle()
        let escape = try XCTUnwrap(NSEvent.keyEvent(with: .keyDown, location: .zero, modifierFlags: [], timestamp: 0, windowNumber: window.windowNumber, context: nil, characters: "\u{1b}", charactersIgnoringModifiers: "\u{1b}", isARepeat: false, keyCode: 53))
        XCTAssertNotNil(renderer.floatingLayer?.handle(escape), "Ghost must allow Escape to reach the drag source")
        cancelled.keyDown(with: escape); settle()
        XCTAssertFalse(all(root).contains { $0.identifier?.rawValue == "tree-ghost" && !$0.isHiddenOrHasHiddenAncestor })
        XCTAssertTrue((try row("input")).accessibilityPerformPress()); settle()
        XCTAssertEqual(all(try find("tree-selection")).compactMap { ($0 as? NSTextField)?.stringValue }.joined(), "Timeless / 组件 / Input.ts")
        XCTAssertTrue(bridge.runtimeErrors.isEmpty, bridge.runtimeErrors.joined(separator: "\n"))
    }

}
