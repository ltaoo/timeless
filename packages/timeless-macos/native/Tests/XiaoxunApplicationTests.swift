import Cocoa
import XCTest
@testable import TimelessMacOS

final class XiaoxunApplicationTests: XCTestCase {
    func testLargeApplicationVirtualListsAndContextMenus() throws {
        guard let path = ProcessInfo.processInfo.environment["TIMELESS_XIAOXUN_BUNDLE"] else { throw XCTSkip("Set TIMELESS_XIAOXUN_BUNDLE") }
        _ = NSApplication.shared
        let bridge = JSBridge(devScriptPath: path)
        let renderer = NativeViewRenderer(bridge: bridge)
        bridge.onRender = { _ = renderer.render($0, containerWidth: 1200, containerHeight: 800) }
        bridge.onRelayout = { renderer.relayout() }
        bridge.run()
        let root = try XCTUnwrap(renderer.rootView)
        let window = NSWindow(contentRect: root.bounds, styleMask: [.titled], backing: .buffered, defer: false)
        window.contentView = root
        defer { window.orderOut(nil) }
        func all(_ view: NSView) -> [NSView] { [view] + view.subviews.flatMap(all) }
        func find(_ name: String) throws -> NSView { try XCTUnwrap(all(root).first { $0.identifier?.rawValue == name }, name) }
        func text(_ name: String) throws -> String { all(try find(name)).compactMap { ($0 as? NSTextField)?.stringValue }.joined() }
        func settle() { RunLoop.main.run(until: Date().addingTimeInterval(0.08)); renderer.relayout(); root.layoutSubtreeIfNeeded() }
        func waitFor(_ condition: () -> Bool) {
            let deadline = Date().addingTimeInterval(2)
            repeat { settle() } while !condition() && Date() < deadline
            XCTAssertTrue(condition())
        }
        func rightClick(_ target: NSView) throws {
            let point = target.convert(NSPoint(x: 40, y: target.bounds.midY), to: nil)
            let event = try XCTUnwrap(NSEvent.mouseEvent(with: .rightMouseDown, location: point, modifierFlags: [], timestamp: 0, windowNumber: window.windowNumber, context: nil, eventNumber: 1, clickCount: 1, pressure: 1))
            target.rightMouseDown(with: event)
            let deadline = Date().addingTimeInterval(1)
            repeat { settle() } while !all(root).contains(where: {
                ["source-menu-label", "article-menu-label"].contains($0.identifier?.rawValue ?? "") && !$0.isHiddenOrHasHiddenAncestor
            }) && Date() < deadline
        }
        settle()
        XCTAssertEqual(try find("subscriptions-column").frame.width, 224, accuracy: 1)
        XCTAssertEqual(try find("articles-column").frame.width, 320, accuracy: 1)
        XCTAssertEqual(try find("reader-column").frame.width, 656, accuracy: 1)
        XCTAssertEqual(try text("article-list-count"), "已加载 20 / 10000 篇")
        XCTAssertEqual(try text("local-data-notice"), "本地示例 · 2000 个订阅源")
        XCTAssertEqual(try text("reader-article-title"), "虚拟文章 500")
        let rich = try XCTUnwrap(all(try find("reader-article-content")).compactMap { $0 as? NSTextView }.first)
        XCTAssertTrue(rich.string.contains("把选择权交还给自己"))
        let tree = try XCTUnwrap(find("tree-scroll") as? NativeVirtualList)
        let articles = try XCTUnwrap(find("article-list-scroll") as? NativeVirtualList)
        XCTAssertEqual(tree.table.numberOfRows, 2002)
        XCTAssertEqual(articles.table.numberOfRows, 20)
        func checkVisibleRows() {
            for list in [tree, articles] {
                let count = list.jsNode?.forProperty("children")?.forProperty("length")?.toInt32() ?? 0
                XCTAssertGreaterThan(count, 0)
                XCTAssertLessThan(count, 40, "Only the visible window is rendered")
            }
        }
        checkVisibleRows()
        waitFor { abs(articles.contentView.bounds.minY - 1960) < 1 }
        XCTAssertNotNil(try find("article-fixture-499"))
        let folder = try XCTUnwrap(all(tree).compactMap { $0 as? FlippedView }.first {
            $0.jsNode?.forProperty("attrs")?.forProperty("data-tree-row-id")?.toString() == "large-folder"
        })
        let selectionStart = Date.timeIntervalSinceReferenceDate
        XCTAssertTrue(folder.accessibilityPerformPress())
        print("XiaoxunRSS subscription selection: \((Date.timeIntervalSinceReferenceDate - selectionStart) * 1000) ms")
        waitFor { (try? text("article-list-title")) == "示例订阅" }
        XCTAssertEqual(articles.table.numberOfRows, 20)
        XCTAssertEqual(try text("reader-article-title"), "虚拟文章 500")
        articles.contentView.scroll(to: .zero)
        articles.reflectScrolledClipView(articles.contentView); settle()
        waitFor { articles.table.numberOfRows == 40 && abs(articles.contentView.bounds.minY - 3920) < 1 }
        XCTAssertEqual(articles.table.numberOfRows, 40)
        XCTAssertEqual(articles.contentView.bounds.minY, 3920, accuracy: 1)
        XCTAssertNotNil(try find("article-fixture-489"))
        articles.contentView.scroll(to: NSPoint(x: 0, y: max(0, articles.table.bounds.height - articles.contentSize.height)))
        articles.reflectScrolledClipView(articles.contentView); settle()
        waitFor { articles.table.numberOfRows == 60 }
        XCTAssertEqual(articles.table.numberOfRows, 60)
        XCTAssertEqual(try text("article-list-count"), "已加载 60 / 10000 篇")
        tree.contentView.scroll(to: NSPoint(x: 0, y: max(0, tree.table.bounds.height - tree.contentSize.height)))
        tree.reflectScrolledClipView(tree.contentView); settle()
        checkVisibleRows()
        try rightClick(find("article-fixture-508"))
        XCTAssertEqual(try text("article-menu-label"), "虚拟文章 509")
        XCTAssertTrue(try XCTUnwrap(find("article-menu-action-0") as? FlippedView).accessibilityPerformPress()); settle()
        XCTAssertEqual(try text("reader-article-title"), "虚拟文章 509")
        let feed = try XCTUnwrap(all(root).compactMap { $0 as? FlippedView }.first {
            $0.jsNode?.forProperty("attrs")?.forProperty("data-tree-row-id")?.toString() == "feed-1999"
        })
        try rightClick(feed)
        XCTAssertEqual(try text("source-menu-label"), "订阅源 1999")
        XCTAssertTrue(try XCTUnwrap(find("source-menu-action-0") as? FlippedView).accessibilityPerformPress()); settle()
        XCTAssertEqual(try text("article-list-title"), "订阅源 1999")
        XCTAssertEqual(try text("article-list-count"), "已加载 5 / 5 篇")
        XCTAssertTrue(bridge.runtimeErrors.isEmpty, bridge.runtimeErrors.joined(separator: "\n"))
    }
}
