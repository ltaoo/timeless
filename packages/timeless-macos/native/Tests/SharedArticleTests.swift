import Cocoa
import JavaScriptCore
import XCTest
@testable import TimelessMacOS

final class SharedArticleTests: XCTestCase {
    func testHTMLSelectionToolsAndLiveGeometry() throws {
        guard let path = ProcessInfo.processInfo.environment["TIMELESS_MACOS_TEST_BUNDLE"] else { throw XCTSkip("Set TIMELESS_MACOS_TEST_BUNDLE") }
        _ = NSApplication.shared
        let bridge = JSBridge(devScriptPath: path)
        let renderer = NativeViewRenderer(bridge: bridge)
        bridge.onRender = { _ = renderer.render($0, containerWidth: 1200, containerHeight: 1000) }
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
        func click(_ name: String) throws {
            let target = try find(name)
            let location = target.convert(NSPoint(x: target.bounds.midX, y: target.bounds.midY), to: nil)
            func mouse(_ type: NSEvent.EventType) throws -> NSEvent {
                try XCTUnwrap(NSEvent.mouseEvent(with: type, location: location, modifierFlags: [], timestamp: 0, windowNumber: window.windowNumber, context: nil, eventNumber: 1, clickCount: 1, pressure: 1))
            }
            let down = try mouse(.leftMouseDown)
            XCTAssertNotNil(renderer.floatingLayer?.handle(down))
            let point = root.superview!.convert(location, from: nil)
            let hit = try XCTUnwrap(root.hitTest(point))
            XCTAssertTrue(hit === target, "Mouse input must reach \(name)")
            hit.mouseDown(with: down); settle()
            hit.mouseUp(with: try mouse(.leftMouseUp)); settle()
        }
        func text(_ name: String) throws -> String { all(try find(name)).compactMap { ($0 as? NSTextField)?.stringValue }.joined() }
        func finishCard() throws {
            let finished = expectation(for: NSPredicate { _, _ in
                (try? text("article-word-card-progress"))?.contains("渲染完成") == true
            }, evaluatedWith: nil)
            wait(for: [finished], timeout: 12)
            settle()
            let progress = try text("article-word-card-progress")
            XCTAssertTrue(progress.contains("渲染完成"), progress + bridge.runtimeErrors.joined())
        }
        func properties() throws -> [String: Any] { try XCTUnwrap(JSONSerialization.jsonObject(with: Data(try text("article-selection-properties").utf8)) as? [String: Any]) }
        settle(); try press("nav-article")
        let article = try XCTUnwrap(find("article-content") as? NativeRichTextView)
        XCTAssertTrue(article.string.contains("HTML 解析后渲染"))
        XCTAssertFalse(article.string.contains("<strong>"))
        window.makeFirstResponder(article)
        let range = (article.string as NSString).range(of: "HTML 解析后渲染")
        XCTAssertNotEqual(range.location, NSNotFound)
        article.setSelectedRange(range); settle()
        XCTAssertEqual(try properties()["start"] as? Int, range.location)
        XCTAssertEqual(try properties()["end"] as? Int, NSMaxRange(range))
        XCTAssertFalse((try properties()["rects"] as? [Any] ?? []).isEmpty)
        let tools = try find("article-tools")
        XCTAssertTrue(renderer.floatingLayer?.presented.contains { $0.kind == "fixed" } == true)
        XCTAssertTrue(window.firstResponder === article, "Showing Tools must not interrupt text selection")
        XCTAssertGreaterThan(tools.frame.width, 100)
        try click("article-excerpt")
        XCTAssertEqual(try text("article-quote"), "HTML 解析后渲染")
        XCTAssertTrue(renderer.floatingLayer?.presented.contains { $0.kind == "popover" } == true)
        XCTAssertGreaterThanOrEqual(try find("article-excerpt-popover").frame.height, 192)
        XCTAssertTrue(try text("article-word-card-progress").contains("2s 后开始渲染"))
        XCTAssertFalse(all(root).contains { $0.identifier?.rawValue == "a2ui-surface:article-excerpt" })
        XCTAssertFalse(all(root).contains { $0.identifier?.rawValue == "a2ui-TextField:note:input" })
        try finishCard()
        XCTAssertEqual(try text("a2ui-Text:quote:content"), "HTML 解析后渲染")
        XCTAssertGreaterThan(try find("a2ui-Text:quote:content").frame.width, 0)
        XCTAssertGreaterThan(try find("a2ui-Text:quote:content").frame.height, 0)
        XCTAssertEqual(try text("a2ui-Text:range:content"), "UTF-16：\(range.location)–\(NSMaxRange(range)) · \(range.length) 个单位")
        XCTAssertGreaterThan(try find("article-excerpt-popover").frame.height, 40)
        XCTAssertEqual(try text("a2ui-Text:word:content"), "timeless")
        XCTAssertEqual(try text("a2ui-Text:pronunciation:content"), "/ˈtaɪmləs/")
        XCTAssertTrue(try text("a2ui-Text:translation:content").contains("永不过时的"))
        XCTAssertEqual(all(root).filter { $0.identifier?.rawValue == "a2ui-Text:example-en:content" }.count, 2)
        let note = try XCTUnwrap(find("a2ui-TextField:note:input") as? NSTextField)
        XCTAssertGreaterThan(note.frame.width, 100)
        if let bitmap = root.bitmapImageRepForCachingDisplay(in: root.bounds) {
            root.cacheDisplay(in: root.bounds, to: bitmap)
            try bitmap.representation(using: .png, properties: [:])?.write(to: URL(fileURLWithPath: "/private/tmp/timeless-word-card.png"))
        }
        XCTAssertTrue(window.makeFirstResponder(note))
        note.stringValue = "原生 Input 笔记"
        note.delegate?.controlTextDidChange?(Notification(name: NSControl.textDidChangeNotification, object: note)); settle()
        XCTAssertFalse(try XCTUnwrap(find("a2ui-Button:add:content") as? FlippedView).disabled)
        try click("a2ui-Button:add:content")
        XCTAssertTrue(try text("a2ui-Text:feedback:content").contains("已保存 timeless"))
        XCTAssertTrue(try text("a2ui-Text:feedback:content").contains("原生 Input 笔记"))
        XCTAssertEqual(try text("a2ui-Text:add-label:content"), "更新生词本笔记")
        try click("a2ui-Button:add:content")
        XCTAssertTrue(try text("a2ui-Text:feedback:content").contains("共 1 个词条"))
        try click("article-excerpt-close")
        XCTAssertFalse(renderer.floatingLayer?.presented.contains { $0.kind == "popover" } == true)
        try click("article-excerpt")
        try finishCard()
        XCTAssertEqual(try text("a2ui-Text:quote:content"), "HTML 解析后渲染")
        XCTAssertEqual((try find("a2ui-TextField:note:input") as? NSTextField)?.stringValue, "原生 Input 笔记")
        let expanded = NSRange(location: range.location, length: range.length + 8)
        article.setSelectedRange(expanded); settle()
        XCTAssertFalse(renderer.floatingLayer?.presented.contains { $0.kind == "popover" } == true)
        XCTAssertEqual(try properties()["length"] as? Int, expanded.length)
        try press("theme-toggle")
        XCTAssertEqual(article.selectedRange(), expanded, "Theme updates preserve selection")
        if let bitmap = root.bitmapImageRepForCachingDisplay(in: root.bounds) {
            root.cacheDisplay(in: root.bounds, to: bitmap)
            try bitmap.representation(using: .png, properties: [:])?.write(to: URL(fileURLWithPath: "/private/tmp/timeless-article-demo.png"))
        }
        let toolsNode = try XCTUnwrap((tools as? FlippedView)?.jsNode)
        let background = toolsNode.forProperty("style")?.forProperty("background-color")?.toString()
        let styleChanged = try XCTUnwrap(toolsNode.forProperty("_onStyleChange"))
        var closingBackgrounds: [String] = []
        let trackStyle: @convention(block) (JSValue) -> Void = { style in
            if let color = style.forProperty("background-color")?.toString() { closingBackgrounds.append(color) }
            styleChanged.call(withArguments: [style])
        }
        toolsNode.setValue(trackStyle, forProperty: "_onStyleChange")
        try press("article-clear")
        XCTAssertTrue(closingBackgrounds.allSatisfy { $0 == background }, "Closing Tools must preserve its resolved dark background until hidden")
        XCTAssertEqual(article.selectedRange().length, 0)
        XCTAssertFalse(all(root).contains { $0.identifier?.rawValue == "article-tools" && !$0.isHiddenOrHasHiddenAncestor })
        try press("nav-general"); try press("nav-article")
        XCTAssertEqual(try text("article-quote"), "HTML 解析后渲染")
        XCTAssertTrue(bridge.runtimeErrors.isEmpty, bridge.runtimeErrors.joined(separator: "\n"))
    }
}
