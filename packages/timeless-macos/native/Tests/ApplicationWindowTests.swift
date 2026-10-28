import Cocoa
import XCTest
@testable import TimelessMacOS

final class ApplicationWindowTests: XCTestCase {
    func testTemplatesContextDimensionsReuseAndClose() throws {
        _ = NSApplication.shared
        let script = FileManager.default.temporaryDirectory.appendingPathComponent("window-test-\(UUID().uuidString).js")
        try """
            __nativeBridge_render({type:'view',style:{},listeners:{},attrs:{n:'window-content'},children:[
              {type:'text',value:__timelessWindow.template + ':' + (__timelessWindow.params.article_id || ''),style:{}}
            ]});
            """.write(to: script, atomically: true, encoding: .utf8)
        defer { try? FileManager.default.removeItem(at: script) }
        let manager = ApplicationWindowManager(config: ["app": ["title": "Windows", "windows": [
            ["label": "main", "create": true, "width": 1000, "height": 700],
            ["label": "article", "create": false, "width": 760, "height": 900, "minWidth": 480, "resizable": false]
        ]]], devScriptPath: script.path)
        defer { for entry in Array(manager.entries.values) { entry.window.close() } }
        try manager.start()
        XCTAssertEqual(manager.entries.count, 1)
        XCTAssertEqual(manager.entries["main"]?.window.contentView?.frame.width, 1000)
        let options: [String: Any] = ["id": "article-123", "template": "article", "params": ["article_id": "123"], "title": "Article"]
        try manager.show(options)
        let entry = try XCTUnwrap(manager.entries["article-123"])
        XCTAssertEqual(entry.window.contentView?.frame.width, 760)
        XCTAssertEqual(entry.window.contentMinSize.width, 480)
        XCTAssertFalse(entry.window.styleMask.contains(.resizable))
        XCTAssertEqual(entry.window.title, "Article [DEV]")
        XCTAssertEqual(entry.context["params"] as? [String: String], ["article_id": "123"])
        try manager.show(options)
        XCTAssertTrue(manager.entries["article-123"]?.window === entry.window)
        XCTAssertEqual(manager.entries.count, 2)
        entry.window.close()
        XCTAssertEqual(manager.entries.count, 1)
        try manager.show(options)
        XCTAssertFalse(manager.entries["article-123"]?.window === entry.window)
        manager.entries["main"]?.window.close()
        XCTAssertNotNil(manager.entries["article-123"])
        XCTAssertThrowsError(try manager.show(["id": "bad", "template": "missing", "params": [:]]))
        XCTAssertThrowsError(try manager.show(["id": "bad", "template": "article", "params": [:], "width": 0]))
    }

    func testArticleContextMenuCreatesAnIndependentReader() throws {
        guard let path = ProcessInfo.processInfo.environment["TIMELESS_XIAOXUN_BUNDLE"] else { throw XCTSkip("Set TIMELESS_XIAOXUN_BUNDLE") }
        _ = NSApplication.shared
        let configURL = URL(fileURLWithPath: path).deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent().appendingPathComponent(".tm.json")
        let config = try XCTUnwrap(JSONSerialization.jsonObject(with: Data(contentsOf: configURL)) as? [String: Any])
        let manager = ApplicationWindowManager(config: config, devScriptPath: path)
        defer { for entry in Array(manager.entries.values) { entry.window.close() } }
        try manager.start()
        let main = try XCTUnwrap(manager.entries["main"])
        func all(_ view: NSView) -> [NSView] { [view] + view.subviews.flatMap(all) }
        func settle() { RunLoop.main.run(until: Date().addingTimeInterval(0.1)); main.controller.view.layoutSubtreeIfNeeded() }
        func openArticle() throws {
            let deadline = Date().addingTimeInterval(2)
            repeat { settle() } while !all(main.controller.view).contains(where: { $0.identifier?.rawValue == "article-fixture-499" }) && Date() < deadline
            let row = try XCTUnwrap(all(main.controller.view).first { $0.identifier?.rawValue == "article-fixture-499" })
            let point = row.convert(NSPoint(x: 40, y: row.bounds.midY), to: nil)
            let event = try XCTUnwrap(NSEvent.mouseEvent(with: .rightMouseDown, location: point, modifierFlags: [], timestamp: 0, windowNumber: main.window.windowNumber, context: nil, eventNumber: 1, clickCount: 1, pressure: 1))
            row.rightMouseDown(with: event)
            settle()
            let action = try XCTUnwrap(all(main.controller.view).first { $0.identifier?.rawValue == "article-menu-action-3" } as? FlippedView)
            XCTAssertTrue(action.accessibilityPerformPress())
            settle()
        }
        try openArticle()
        let article = try XCTUnwrap(manager.entries["article-fixture-499"])
        let texts = all(article.controller.view).compactMap { ($0 as? NSTextField)?.stringValue }
        XCTAssertTrue(texts.contains("虚拟文章 500"))
        XCTAssertFalse(all(article.controller.view).contains { $0.identifier?.rawValue == "subscriptions-column" })
        XCTAssertEqual(article.window.contentView?.frame.width, 760)
        try openArticle()
        XCTAssertEqual(manager.entries.count, 2)
        XCTAssertTrue(manager.entries["article-fixture-499"]?.window === article.window)
        article.window.close()
        settle()
        try openArticle()
        XCTAssertNotNil(manager.entries["article-fixture-499"])
        main.window.close()
        XCTAssertEqual(manager.entries.count, 1)
    }
}
