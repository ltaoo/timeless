import Cocoa
import XCTest
@testable import TimelessMacOS

final class SharedElementTests: XCTestCase {
    func testShrinkingSnapshotKeepsSourceSizeAtAnimationStart() throws {
        _ = NSApplication.shared
        if NSWorkspace.shared.accessibilityDisplayShouldReduceMotion { throw XCTSkip("System requests reduced motion") }
        let root = FlippedView(frame: NSRect(x: 0, y: 0, width: 600, height: 400))
        let source = FlippedView(frame: NSRect(x: 20, y: 20, width: 180, height: 200))
        let target = FlippedView(frame: NSRect(x: 20, y: 280, width: 96, height: 72))
        for view in [source, target] {
            view.wantsLayer = true
            view.layer?.backgroundColor = NSColor.black.cgColor
        }
        root.addSubview(source)
        let window = NSWindow(contentRect: root.bounds, styleMask: [.titled], backing: .buffered, defer: false)
        window.contentView = root
        window.orderFrontRegardless()
        defer { window.orderOut(nil) }
        window.displayIfNeeded()
        CATransaction.flush()
        let transition = NativeSharedElements()
        var elements: [(String, NSView)] = [("card", source)]
        transition.run(root: root, duration: 10000, elements: { elements }, update: {
            source.removeFromSuperview()
            root.addSubview(target)
            elements = [("card", target)]
        }, done: {})
        CATransaction.flush()
        let overlay = try XCTUnwrap(root.subviews.last)
        func layers(_ layer: CALayer) -> [CALayer] { [layer] + (layer.sublayers ?? []).flatMap(layers) }
        let contentLayers = layers(try XCTUnwrap(overlay.layer)).filter { $0.contents != nil }
        XCTAssertEqual(contentLayers.count, 2)
        for layer in contentLayers {
            let animation = try XCTUnwrap(layer.animation(forKey: "bounds") as? CABasicAnimation,
                "The image pixels must shrink with the overlay instead of jumping to thumbnail size")
            XCTAssertEqual((animation.fromValue as? NSValue)?.rectValue, source.bounds)
            XCTAssertEqual(layer.bounds.size, target.bounds.size)
        }
        transition.run(root: root, duration: 0, elements: { elements }, update: {}, done: {})
    }

    func testInterruptedFrameBlendsBothSnapshotsInsteadOfReusingOnlyTheSource() throws {
        _ = NSApplication.shared
        func solid(_ components: [CGFloat]) -> NSImage {
            let space = CGColorSpace(name: CGColorSpace.sRGB)!
            let context = CGContext(data: nil, width: 10, height: 10, bitsPerComponent: 8, bytesPerRow: 0,
                space: space, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
            context.setFillColor(CGColor(colorSpace: space, components: components)!)
            context.fill(CGRect(x: 0, y: 0, width: 10, height: 10))
            return NSImage(cgImage: context.makeImage()!, size: NSSize(width: 10, height: 10))
        }
        let image = NativeSharedElements.blendedImage(solid([1, 0, 0, 1]), solid([0, 0, 1, 1]), size: NSSize(width: 40, height: 30), oldOpacity: 0.5, newOpacity: 0.5)
        let bitmap = NSBitmapImageRep(cgImage: try XCTUnwrap(image.cgImage(forProposedRect: nil, context: nil, hints: nil)))
        var pixel = [UInt](repeating: 0, count: 4)
        bitmap.getPixel(&pixel, atX: bitmap.pixelsWide / 2, y: bitmap.pixelsHigh / 2)
        let firstAlpha = bitmap.bitmapFormat.contains(.alphaFirst)
        let alpha = Double(pixel[firstAlpha ? 0 : 3])
        let divisor = bitmap.bitmapFormat.contains(.alphaNonpremultiplied) ? 255 : alpha
        XCTAssertEqual(Double(pixel[firstAlpha ? 1 : 0]) / divisor, 1.0 / 3, accuracy: 0.01)
        XCTAssertEqual(Double(pixel[firstAlpha ? 3 : 2]) / divisor, 2.0 / 3, accuracy: 0.01)
        XCTAssertEqual(alpha / 255, 0.75, accuracy: 0.01)
        XCTAssertEqual(image.size, NSSize(width: 40, height: 30))
    }

    func testCrossParentFlightKeepsLayoutAndRestoresAlphaWhenSuperseded() throws {
        _ = NSApplication.shared
        if NSWorkspace.shared.accessibilityDisplayShouldReduceMotion { throw XCTSkip("System requests reduced motion") }
        let root = FlippedView(frame: NSRect(x: 0, y: 0, width: 600, height: 300))
        let left = FlippedView(frame: NSRect(x: 20, y: 20, width: 120, height: 100))
        let right = FlippedView(frame: NSRect(x: 260, y: 20, width: 300, height: 260))
        root.addSubview(left); root.addSubview(right)
        let source = FlippedView(frame: NSRect(x: 0, y: 0, width: 80, height: 60))
        let target = FlippedView(frame: NSRect(x: 10, y: 20, width: 240, height: 180))
        source.wantsLayer = true; source.layer?.backgroundColor = NSColor.systemBlue.cgColor
        target.wantsLayer = true; target.layer?.backgroundColor = NSColor.systemPurple.cgColor
        target.alphaValue = 0.7
        left.addSubview(source)
        let window = NSWindow(contentRect: root.bounds, styleMask: [.titled], backing: .buffered, defer: false)
        window.contentView = root
        window.orderFrontRegardless()
        defer { window.orderOut(nil) }
        let transition = NativeSharedElements()
        var elements: [(String, NSView)] = [("photo:42", source)]
        var finished = 0
        let targetFrame = target.frame
        transition.run(root: root, duration: 10000, elements: { elements }, update: {
            source.removeFromSuperview(); right.addSubview(target)
            elements = [("photo:42", target)]
        }, done: { finished += 1 })
        XCTAssertEqual(finished, 0)
        XCTAssertEqual(target.frame, targetFrame, "The flight must not change Yoga geometry")
        XCTAssertEqual(target.alphaValue, 0)
        XCTAssertEqual(root.subviews.count, 3, "A visual overlay flies above both parents")
        let overlay = try XCTUnwrap(root.subviews.last)
        XCTAssertFalse(overlay.isAccessibilityElement())
        XCTAssertNil(overlay.hitTest(NSPoint(x: 1, y: 1)))
        NativeViewRenderer.applyStyle(["opacity": "0.4"], to: target)
        XCTAssertEqual(target.alphaValue, 0, "Style refreshes must not reveal the live destination mid-flight")
        transition.run(root: root, duration: 0, elements: { elements }, update: {}, done: { finished += 1 })
        XCTAssertEqual(finished, 2)
        XCTAssertEqual(target.alphaValue, 0.4)
        XCTAssertEqual(root.subviews.count, 2)
    }

    func testDemoUsesTheSamePrimitiveAndBridgeAcrossExpansionAndReturn() throws {
        guard let path = ProcessInfo.processInfo.environment["TIMELESS_MACOS_TEST_BUNDLE"] else { throw XCTSkip("Set TIMELESS_MACOS_TEST_BUNDLE") }
        if NSWorkspace.shared.accessibilityDisplayShouldReduceMotion { throw XCTSkip("System requests reduced motion") }
        _ = NSApplication.shared
        let bridge = JSBridge(devScriptPath: path)
        let renderer = NativeViewRenderer(bridge: bridge)
        bridge.onRender = { _ = renderer.render($0, containerWidth: 1000, containerHeight: 1100) }
        bridge.onRelayout = { renderer.relayout() }
        bridge.run()
        let root = try XCTUnwrap(renderer.rootView)
        let window = NSWindow(contentRect: root.bounds, styleMask: [.titled], backing: .buffered, defer: false)
        window.contentView = root
        window.orderFrontRegardless()
        defer { window.orderOut(nil) }
        func all(_ view: NSView) -> [NSView] { [view] + view.subviews.flatMap(all) }
        func find(_ name: String) throws -> NSView {
            try XCTUnwrap(all(root).first { $0.identifier?.rawValue == name }, name)
        }
        func press(_ name: String) throws {
            XCTAssertTrue(try XCTUnwrap(find(name) as? FlippedView).accessibilityPerformPress())
            renderer.relayout()
        }
        try press("nav-transition")
        let small = try find("shared-element-small")
        XCTAssertEqual(small.frame.size, NSSize(width: 96, height: 72))
        let smallTitle = try find("shared-element-small-title")
        let titleOrigin = smallTitle.convert(NSPoint.zero, to: root)
        let titleSize = smallTitle.frame.size
        let count = root.subviews.count
        try press("shared-element-open")
        let large = try find("shared-element-large")
        XCTAssertEqual(large.frame.size, NSSize(width: 180, height: 200))
        XCTAssertEqual(large.alphaValue, 0)
        let title = try find("shared-element-detail-title")
        XCTAssertEqual(all(title).compactMap { ($0 as? NSTextField)?.stringValue }.joined(), "Timeless")
        XCTAssertEqual(title.alphaValue, 0, "The title must have its own shared flight")
        XCTAssertEqual(title.frame.width, titleSize.width, accuracy: 1)
        XCTAssertEqual(title.frame.height, titleSize.height, accuracy: 1)
        XCTAssertGreaterThan(title.convert(NSPoint.zero, to: root).x, titleOrigin.x)
        XCTAssertEqual(root.subviews.count, count + 2)
        let titleSnapshots = root.subviews.flatMap { $0.subviews }.filter { view in
            guard let contents = view.layer?.contents else { return false }
            let image = contents as! CGImage
            return NSSize(width: CGFloat(image.width) / window.backingScaleFactor,
                height: CGFloat(image.height) / window.backingScaleFactor) == titleSize
        }
        XCTAssertEqual(titleSnapshots.count, 2, "Both title snapshots must use resolved font and layout")
        // Settle the first flight without depending on wall-clock progress.
        (large as? FlippedView)?.jsNode?.context.evaluateScript("__nativeBridge_transitionSharedElements(() => {}, 0, () => {})")
        XCTAssertEqual(large.alphaValue, 1)
        try press("shared-element-close")
        XCTAssertEqual(try find("shared-element-small").alphaValue, 0)
        XCTAssertEqual(try find("shared-element-small-title").alphaValue, 0)
        XCTAssertEqual(root.subviews.count, count + 2, "Reversal replaces both flights")
        try press("nav-general")
        XCTAssertEqual(root.subviews.count, count, "Leaving the page clears snapshots")
        try press("nav-transition")
        let cardPage = try find("page-transition")
        let detailPage = try find("page-shared_detail")
        for (action, detailVisible) in [("shared-route-open", true), ("shared-route-return", false),
                                       ("route-forward", true), ("route-back", false)] {
            try press(action)
            XCTAssertEqual(cardPage.isHidden, detailVisible)
            XCTAssertEqual(detailPage.isHidden, !detailVisible)
            let path = all(try find("route-path")).compactMap { ($0 as? NSTextField)?.stringValue }.joined()
            XCTAssertEqual(path, detailVisible ? "/home/transition/detail" : "/home/transition")
            let artwork = try find(detailVisible ? "shared-route-large" : "shared-route-small")
            let heading = try find(detailVisible ? "shared-route-detail-title" : "shared-route-small-title")
            XCTAssertEqual(artwork.alphaValue, 0, "The card must fly between page containers")
            XCTAssertEqual(heading.alphaValue, 0, "The heading must fly between page containers")
            XCTAssertEqual(root.subviews.count, count + 2)
            (artwork as? FlippedView)?.jsNode?.context.evaluateScript("__nativeBridge_transitionSharedElements(() => {}, 0, () => {})")
            XCTAssertEqual(artwork.alphaValue, 1)
            XCTAssertEqual(heading.alphaValue, 1)
            XCTAssertEqual(root.subviews.count, count)
        }
        try press("shared-route-open")
        try press("nav-general")
        XCTAssertEqual(root.subviews.count, count, "Navigating away cancels cross-page snapshots")
        XCTAssertTrue(bridge.runtimeErrors.isEmpty, bridge.runtimeErrors.prefix(2).joined(separator: "\n"))
    }

    func testUnavailableHostAndDuplicateKeysStillUpdateExactlyOnce() {
        let transition = NativeSharedElements()
        var updates = 0, completions = 0
        transition.run(root: nil, duration: 300, elements: { [] }, update: { updates += 1 }, done: { completions += 1 })
        XCTAssertEqual(updates, 1)
        XCTAssertEqual(completions, 1)
        _ = NSApplication.shared
        let root = FlippedView(frame: NSRect(x: 0, y: 0, width: 300, height: 200))
        let a = FlippedView(frame: NSRect(x: 0, y: 0, width: 80, height: 60))
        let b = FlippedView(frame: NSRect(x: 100, y: 0, width: 80, height: 60))
        root.addSubview(a); root.addSubview(b)
        let window = NSWindow(contentRect: root.bounds, styleMask: [.titled], backing: .buffered, defer: false)
        window.contentView = root
        defer { window.orderOut(nil) }
        transition.run(root: root, duration: 300, elements: { [("same", a), ("same", b)] }, update: { updates += 1 }, done: { completions += 1 })
        XCTAssertEqual(updates, 2)
        XCTAssertEqual(completions, 2)
        XCTAssertEqual(root.subviews.count, 2)
    }
}
