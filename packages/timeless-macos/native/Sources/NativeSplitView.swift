import Cocoa
import JavaScriptCore

/// AppKit owns divider interaction; Yoga lays out each pane within its native bounds.
final class NativeSplitView: NSSplitView, NSSplitViewDelegate {
    override var isFlipped: Bool { true }
    weak var renderer: NativeViewRenderer?
    private var panes: [NativeNode] = []
    private var js: JSValue?
    private var specs: [Any] = []
    private var minimums: [CGFloat] = []
    private var maximums: [CGFloat] = []
    private var resizable = true
    private var updating = false

    override init(frame frameRect: NSRect) {
        super.init(frame: frameRect)
        delegate = self
        arrangesAllSubviews = false
        dividerStyle = .thin
    }
    required init?(coder: NSCoder) { fatalError("init(coder:) has not been implemented") }

    func synchronize(_ node: NativeNode) {
        guard case .splitView(let direction, let sizes, let mins, let maxs, _, let children, let value) = node else { return }
        js = value
        panes = children
        specs = value?.forProperty("sizeSpecs")?.toArray() ?? sizes
        minimums = children.indices.map { $0 < mins.count && mins[$0].isFinite ? max(0, mins[$0]) : 0 }
        maximums = children.indices.map { index in
            index < maxs.count && maxs[index].isFinite && maxs[index] > 0 ? max(minimums[index], maxs[index]) : .greatestFiniteMagnitude
        }
        let enabled = value?.forProperty("resizable")
        resizable = enabled == nil || enabled!.isUndefined || enabled!.toBool()
        isVertical = direction == "horizontal"
        if let name = value?.forProperty("attrs")?.forProperty("n"), !name.isUndefined {
            identifier = NSUserInterfaceItemIdentifier(name.toString())
        }
        if let label = value?.forProperty("attrs")?.forProperty("aria-label"), !label.isUndefined {
            setAccessibilityLabel(label.toString())
        }
        NativeViewRenderer.applyStyle(node.style, to: self)
        layoutPanes()
    }

    private func layoutPanes() {
        guard !updating, !panes.isEmpty, arrangedSubviews.count == panes.count else { return }
        updating = true
        defer { updating = false }
        let extent = isVertical ? bounds.width : bounds.height
        let available = max(0, extent - dividerThickness * CGFloat(panes.count - 1))
        let saved = js?.forProperty("sizes")?.toArray() as? [CGFloat]
        var flexible: [Int] = []
        var sizes = panes.indices.map { index -> CGFloat in
            let spec = index < specs.count ? specs[index] : "auto"
            let size: CGFloat
            if let number = spec as? NSNumber { size = CGFloat(number.doubleValue) }
            else if let text = spec as? String, text.hasSuffix("%"), let percent = Double(text.dropLast()) { size = available * CGFloat(percent) / 100 }
            else if let text = spec as? String, let pixels = Double(text.replacingOccurrences(of: "px", with: "")) { size = CGFloat(pixels) }
            else { flexible.append(index); size = 0 }
            let desired = saved?.count == panes.count ? saved![index] : size
            return min(maximums[index], max(minimums[index], desired.isFinite ? desired : 0))
        }
        if flexible.isEmpty { flexible = [panes.count - 1] }
        for _ in panes.indices {
            let remaining = available - sizes.reduce(0, +)
            if abs(remaining) < 0.01 { break }
            let targets = flexible.filter { remaining > 0 ? sizes[$0] < maximums[$0] : sizes[$0] > minimums[$0] }
            if targets.isEmpty { break }
            for index in targets {
                sizes[index] = min(maximums[index], max(minimums[index], sizes[index] + remaining / CGFloat(targets.count)))
            }
        }
        // A window smaller than all minimums must still produce finite, nonnegative frames.
        let total = sizes.reduce(0, +)
        if total > available && total > 0 { sizes = sizes.map { $0 * available / total } }
        var offset: CGFloat = 0
        for (index, view) in arrangedSubviews.enumerated() {
            let frame = isVertical
                ? NSRect(x: offset, y: 0, width: sizes[index], height: bounds.height)
                : NSRect(x: 0, y: offset, width: bounds.width, height: sizes[index])
            if view.frame != frame { view.frame = frame }
            renderer?.layoutSplitPane(panes[index], view: view)
            offset += sizes[index] + dividerThickness
        }
    }

    func splitView(_ splitView: NSSplitView, resizeSubviewsWithOldSize oldSize: NSSize) { layoutPanes() }

    func splitViewDidResizeSubviews(_ notification: Notification) {
        guard !updating, arrangedSubviews.count == panes.count else { return }
        updating = true
        for (index, view) in arrangedSubviews.enumerated() { renderer?.layoutSplitPane(panes[index], view: view) }
        updating = false
        let sizes = arrangedSubviews.map { isVertical ? $0.frame.width : $0.frame.height }
        let update: @convention(block) () -> Void = { [weak self] in
            self?.js?.setValue(sizes, forProperty: "sizes")
            if let handler = self?.js?.forProperty("_onResize"), handler.isObject {
                handler.call(withArguments: [sizes])
            }
        }
        if let batch = js?.forProperty("_batchStyleUpdates"), batch.isObject { batch.call(withArguments: [update]) }
        else { update() }
    }

    func splitView(_ splitView: NSSplitView, constrainMinCoordinate proposedMinimumPosition: CGFloat, ofSubviewAt dividerIndex: Int) -> CGFloat {
        let left = arrangedSubviews[dividerIndex].frame
        let right = arrangedSubviews[dividerIndex + 1].frame
        let start = isVertical ? left.minX : left.minY
        let end = isVertical ? right.maxX : right.maxY
        if !resizable { return isVertical ? left.maxX : left.maxY }
        return max(proposedMinimumPosition, start + minimums[dividerIndex], end - dividerThickness - maximums[dividerIndex + 1])
    }

    func splitView(_ splitView: NSSplitView, constrainMaxCoordinate proposedMaximumPosition: CGFloat, ofSubviewAt dividerIndex: Int) -> CGFloat {
        let left = arrangedSubviews[dividerIndex].frame
        let right = arrangedSubviews[dividerIndex + 1].frame
        let start = isVertical ? left.minX : left.minY
        let end = isVertical ? right.maxX : right.maxY
        if !resizable { return isVertical ? left.maxX : left.maxY }
        return min(proposedMaximumPosition, start + maximums[dividerIndex], end - dividerThickness - minimums[dividerIndex + 1])
    }

    func splitView(_ splitView: NSSplitView, effectiveRect proposedEffectiveRect: NSRect, forDrawnRect drawnRect: NSRect, ofDividerAt dividerIndex: Int) -> NSRect {
        resizable ? proposedEffectiveRect : .zero
    }

    func splitView(_ splitView: NSSplitView, canCollapseSubview subview: NSView) -> Bool { false }
}
