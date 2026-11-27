import Cocoa
import JavaScriptCore
import XCTest
import yoga
@testable import TimelessMacOS

final class NativeSplitViewTests: XCTestCase {
    func testNativeDividerConstraintsPersistenceAndPaneLayout() throws {
        _ = NSApplication.shared
        let script = FileManager.default.temporaryDirectory.appendingPathComponent("native-split-\(UUID().uuidString).js")
        try """
            function pane(name) {
                return {type:'split-pane', style:{}, attrs:{n:name}, listeners:{}, children:[
                    {type:'view', style:{width:'100%',height:'100%'}, attrs:{n:name+'-content'}, listeners:{}, children:[]}
                ]};
            }
            var split = {type:'split-view', direction:'horizontal', resizable:true,
                sizeSpecs:[180,'auto',100], defaultSizes:[180,0,100],
                minSizes:[100,120,60], maxSizes:[240,0,160],
                attrs:{n:'split'}, listeners:{}, style:{width:'100%',height:'100%'},
                children:[pane('left'),pane('middle'),pane('right')],
                _onResize(sizes) { split.sizes=sizes; globalThis.lastSizes=sizes; }
            };
            __nativeBridge_render(split);
            """.write(to: script, atomically: true, encoding: .utf8)
        defer { try? FileManager.default.removeItem(at: script) }
        let bridge = JSBridge(devScriptPath: script.path)
        let renderer = NativeViewRenderer(bridge: bridge)
        bridge.onRender = { _ = renderer.render($0, containerWidth: 800, containerHeight: 320) }
        bridge.run()
        let split = try XCTUnwrap(renderer.rootView as? NativeSplitView)
        let node = try XCTUnwrap(bridge.rootElmJSValue.flatMap { bridge.parseNode($0) })
        let boundary = YogaLayoutEngine.buildYogaTree(from: node, layoutNativeContainers: false)
        XCTAssertEqual(YGNodeGetChildCount(boundary), 0, "Root relayout must leave explicitly sized split contents to AppKit")
        YogaLayoutEngine.calculateLayout(boundary, width: 800, height: 320)
        XCTAssertEqual(YogaLayoutEngine.frame(of: boundary).size, split.frame.size)
        YogaLayoutEngine.freeTree(boundary)
        let window = NSWindow(contentRect: split.bounds, styleMask: [.titled], backing: .buffered, defer: false)
        window.contentView = split
        defer { window.orderOut(nil) }
        let panes = split.arrangedSubviews
        XCTAssertEqual(panes.count, 3)
        XCTAssertEqual(panes[0].frame.width, 180, accuracy: 1)
        XCTAssertEqual(panes[2].frame.width, 100, accuracy: 1)
        let content = try XCTUnwrap(panes[1].subviews.first)
        XCTAssertEqual(content.frame.size, panes[1].bounds.size)
        split.setPosition(230, ofDividerAt: 0)
        XCTAssertEqual(panes[0].frame.width, 230, accuracy: 1)
        XCTAssertEqual(content.frame.size, panes[1].bounds.size)
        XCTAssertEqual(bridge.rootElmJSValue?.forProperty("sizes")?.atIndex(0)?.toDouble(), 230)
        renderer.relayout()
        XCTAssertEqual(panes[0].frame.width, 230, accuracy: 1, "Unrelated root layouts must retain divider positions")
        renderer.relayout(containerWidth: 1000, containerHeight: 400)
        XCTAssertEqual(panes[0].frame.width, 230, accuracy: 1)
        XCTAssertEqual(panes[2].frame.width, 100, accuracy: 1)
        XCTAssertEqual(content.frame.size, panes[1].bounds.size)
        split.setPosition(9999, ofDividerAt: 0)
        XCTAssertLessThanOrEqual(panes[0].frame.width, 240)
        split.setPosition(-9999, ofDividerAt: 0)
        XCTAssertGreaterThanOrEqual(panes[0].frame.width, 100)
        XCTAssertGreaterThanOrEqual(panes[1].frame.width, 120)
        let context = try XCTUnwrap(bridge.rootElmJSValue?.context)
        context.evaluateScript("""
            split.children[1].children[0].children.push({type:'number-input', value:'42', placeholder:'', style:{height:'32px'}, attrs:{n:'number'}, listeners:{}, children:[]});
        """)
        renderer.relayout()
        let number = try XCTUnwrap(content.subviews.first as? NSTextField)
        context.evaluateScript("split.children[1].children[0].children[0].value='73'")
        number.stringValue = "73"
        split.setPosition(200, ofDividerAt: 0)
        XCTAssertEqual(number.stringValue, "73", "Dragging must not restore an old snapshot over current input")

        let divider = NSPoint(x: panes[0].frame.maxX + split.dividerThickness / 2, y: split.bounds.midY)
        XCTAssertTrue(split.hitTest(divider) === split, "The native divider must receive pointer events")
        func pointer(_ type: NSEvent.EventType, x: CGFloat) throws -> NSEvent {
            let point = split.convert(NSPoint(x: x, y: divider.y), to: nil)
            return try XCTUnwrap(NSEvent.mouseEvent(with: type, location: point, modifierFlags: [], timestamp: 0, windowNumber: window.windowNumber, context: nil, eventNumber: 0, clickCount: 1, pressure: 1))
        }
        NSApp.postEvent(try pointer(.leftMouseDragged, x: divider.x + 25), atStart: false)
        NSApp.postEvent(try pointer(.leftMouseUp, x: divider.x + 25), atStart: false)
        split.mouseDown(with: try pointer(.leftMouseDown, x: divider.x))
        XCTAssertEqual(panes[0].frame.width, 225, accuracy: 1, "AppKit pointer tracking must resize the pane")

        context.evaluateScript("""
            split.sizes=undefined; split.direction='vertical'; split.sizeSpecs=['25%','auto',60];
            split.minSizes=[20,40,30]; split.maxSizes=[100,0,120];
        """)
        renderer.relayout(containerWidth: 600, containerHeight: 400)
        XCTAssertFalse(split.isVertical)
        XCTAssertEqual(panes[0].frame.height, (400 - 2 * split.dividerThickness) / 4, accuracy: 1)
        XCTAssertEqual(panes[0].frame.minY, 0)
        XCTAssertGreaterThan(panes[1].frame.minY, panes[0].frame.minY)
        XCTAssertEqual(panes[2].frame.maxY, 400, accuracy: 1)
        XCTAssertEqual(content.frame.size, panes[1].bounds.size)
        split.setPosition(150, ofDividerAt: 0)
        XCTAssertLessThanOrEqual(panes[0].frame.height, 100)
        context.evaluateScript("split.resizable=false")
        renderer.relayout()
        let fixed = panes[0].frame.height
        split.setPosition(40, ofDividerAt: 0)
        XCTAssertEqual(panes[0].frame.height, fixed, accuracy: 1)
        renderer.relayout(containerWidth: 300, containerHeight: 40)
        XCTAssertTrue(panes.allSatisfy { $0.frame.height.isFinite && $0.frame.height >= 0 })
        context.evaluateScript("split._onResize=undefined; split.resizable=true")
        renderer.relayout(containerWidth: 600, containerHeight: 400)
        split.setPosition(80, ofDividerAt: 0)
        renderer.relayout()
        XCTAssertEqual(panes[0].frame.height, 80, accuracy: 1, "The native host retains sizes even without a JS callback")
        XCTAssertNil(context.exception)
        XCTAssertTrue(bridge.runtimeErrors.isEmpty, bridge.runtimeErrors.joined(separator: "\n"))
    }
}
