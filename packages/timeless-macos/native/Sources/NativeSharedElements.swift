import Cocoa
import QuartzCore

/// Snapshot overlays are visual only and never change the destination geometry.
final class NativeSharedElements {
    private struct Snapshot {
        let image: NSImage
        let frame: NSRect
        let radius: CGFloat
    }
    private struct Flight {
        let overlay: Overlay
        let target: NSView
        let alpha: CGFloat
        let source: Snapshot
        let destination: Snapshot
        let oldImage: NSView
        let newImage: NSView
    }
    private final class Overlay: NSView {
        override var isFlipped: Bool { true }
        override func hitTest(_ point: NSPoint) -> NSView? { nil }
        override func isAccessibilityElement() -> Bool { false }
    }
    private var flights: [String: Flight] = [:]
    private var completion: (() -> Void)?
    private var generation = 0

    deinit { finish() }

    private func restore(_ flight: Flight) {
        let shared = flight.target as? FlippedView
        let opacity = shared?.sharedElementOpacity ?? flight.alpha
        shared?.sharedElementOpacity = nil
        flight.target.alphaValue = opacity
    }

    static func blendedImage(_ source: NSImage, _ destination: NSImage, size: NSSize, oldOpacity: CGFloat, newOpacity: CGFloat) -> NSImage {
        guard let from = source.cgImage(forProposedRect: nil, context: nil, hints: nil),
              let to = destination.cgImage(forProposedRect: nil, context: nil, hints: nil),
              let colorSpace = CGColorSpace(name: CGColorSpace.sRGB) else { return source }
        let scale = max(1, max(CGFloat(from.width) / source.size.width, CGFloat(to.width) / destination.size.width))
        guard let context = CGContext(data: nil, width: Int(ceil(size.width * scale)), height: Int(ceil(size.height * scale)),
            bitsPerComponent: 8, bytesPerRow: 0, space: colorSpace, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return source }
        context.scaleBy(x: scale, y: scale)
        context.interpolationQuality = .high
        let rect = NSRect(origin: .zero, size: size)
        context.setAlpha(oldOpacity)
        context.draw(from, in: rect)
        context.setAlpha(newOpacity)
        context.draw(to, in: rect)
        guard let image = context.makeImage() else { return source }
        return NSImage(cgImage: image, size: size)
    }

    private func finish() {
        generation += 1
        for flight in flights.values {
            restore(flight)
            flight.overlay.removeFromSuperview()
        }
        flights.removeAll()
        let done = completion
        completion = nil
        done?()
    }

    func run(root: NSView?, duration: Double, elements: () -> [(String, NSView)], update: () -> Void, done: @escaping () -> Void) {
        var interrupted: [String: Snapshot] = [:]
        for (key, flight) in flights {
            let frame = flight.overlay.layer?.presentation()?.frame ?? flight.source.frame
            let image = Self.blendedImage(flight.source.image, flight.destination.image, size: frame.size,
                oldOpacity: CGFloat(flight.oldImage.layer?.presentation()?.opacity ?? 1),
                newOpacity: CGFloat(flight.newImage.layer?.presentation()?.opacity ?? 0))
            interrupted[key] = Snapshot(image: image, frame: frame,
                radius: flight.overlay.layer?.presentation()?.cornerRadius ?? flight.source.radius)
        }
        finish()
        guard let root = root, let host = root.window?.contentView,
              duration > 0, duration.isFinite,
              !NSWorkspace.shared.accessibilityDisplayShouldReduceMotion else { update(); done(); return }

        func unique() -> [String: NSView] {
            var found: [String: NSView] = [:]
            var duplicates = Set<String>()
            for (key, view) in elements() where !key.isEmpty && !view.isHiddenOrHasHiddenAncestor &&
                view.alphaValue > 0 && view.bounds.width > 0 && view.bounds.height > 0 {
                if found[key] != nil { duplicates.insert(key) }
                found[key] = view
            }
            for key in duplicates { found.removeValue(forKey: key) }
            return found
        }
        func snapshot(_ view: NSView) -> Snapshot? {
            guard let bitmap = view.bitmapImageRepForCachingDisplay(in: view.bounds) else { return nil }
            view.cacheDisplay(in: view.bounds, to: bitmap)
            let image = NSImage(size: view.bounds.size)
            image.addRepresentation(bitmap)
            var radius = view.layer?.cornerRadius ?? 0
            if let style = (view as? FlippedView)?.jsNode?.forProperty("style"), style.isObject,
               let value = style.forProperty("border-radius"), value.isString {
                radius = NativeViewRenderer.parsePx(value.toString())
            }
            return Snapshot(image: image, frame: view.convert(view.bounds, to: host), radius: radius)
        }
        var before: [String: Snapshot] = [:]
        for (key, view) in unique() { before[key] = interrupted[key] ?? snapshot(view) }
        update()
        let token = generation
        for (key, target) in unique() {
            guard let from = before[key], let to = snapshot(target), from.frame != to.frame else { continue }
            let overlay = Overlay(frame: from.frame)
            overlay.wantsLayer = true
            overlay.layer?.cornerRadius = from.radius
            overlay.layer?.masksToBounds = true
            func imageView(_ image: NSImage) -> NSView {
                let view = NSView(frame: overlay.bounds)
                view.wantsLayer = true
                // NSImageView resizes its internal image layer immediately during a shrink.
                view.layer?.contents = image.cgImage(forProposedRect: nil, context: nil, hints: nil)
                view.layer?.contentsGravity = .resize
                view.autoresizingMask = [.width, .height]
                view.setAccessibilityElement(false)
                overlay.addSubview(view)
                return view
            }
            let oldImage = imageView(from.image)
            let newImage = imageView(to.image)
            newImage.alphaValue = 0
            flights[key] = Flight(overlay: overlay, target: target, alpha: target.alphaValue, source: from,
                destination: to, oldImage: oldImage, newImage: newImage)
            (target as? FlippedView)?.sharedElementOpacity = target.alphaValue
            target.alphaValue = 0
            host.addSubview(overlay, positioned: .above, relativeTo: nil)
            NSAnimationContext.runAnimationGroup({ context in
                context.duration = duration / 1000
                context.timingFunction = CAMediaTimingFunction(controlPoints: 0.4, 0, 0.2, 1)
                context.allowsImplicitAnimation = true
                overlay.animator().frame = to.frame
                overlay.layer?.cornerRadius = to.radius
                oldImage.animator().alphaValue = 0
                newImage.animator().alphaValue = 1
            }, completionHandler: { [weak self] in
                guard let self = self, self.generation == token else { return }
                if let flight = self.flights.removeValue(forKey: key) {
                    self.restore(flight)
                }
                overlay.removeFromSuperview()
                if self.flights.isEmpty {
                    let complete = self.completion
                    self.completion = nil
                    complete?()
                }
            })
        }
        if flights.isEmpty { done() }
        else { completion = done }
    }
}
