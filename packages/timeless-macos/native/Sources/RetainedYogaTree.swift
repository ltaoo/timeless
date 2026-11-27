import Cocoa
import JavaScriptCore
import yoga

private struct LayoutInputs: Equatable {
    var kind = 0
    var style: [String: String]
    var numbers: [CGFloat] = []
    var strings: [String] = []
    var document: NSDictionary?

    private static let paintProperties: Set<String> = ["background", "opacity", "border-radius", "box-shadow", "outline", "outline-width", "outline-offset", "outline-style", "translate", "transform", "-timeless-animation"]

    private static func isPaint(_ key: String) -> Bool {
        key.contains("color") || paintProperties.contains(key) || key.hasPrefix("animation-") || key.hasPrefix("transition-")
    }

    static func == (left: Self, right: Self) -> Bool {
        guard left.kind == right.kind, left.numbers == right.numbers, left.strings == right.strings, left.document == right.document else { return false }
        if left.style == right.style { return true }
        return left.style.allSatisfy { isPaint($0.key) || right.style[$0.key] == $0.value } &&
            right.style.allSatisfy { isPaint($0.key) || left.style[$0.key] == $0.value }
    }

    static func kind(of node: NativeNode) -> Int {
        switch node {
        case .view: return 0
        case .text: return 1
        case .button: return 2
        case .input: return 3
        case .textarea: return 4
        case .numberInput: return 5
        case .checkbox: return 6
        case .radio: return 7
        case .select: return 8
        case .img: return 9
        case .icon: return 10
        case .row: return 11
        case .column: return 12
        case .aspectRatio: return 13
        case .splitView: return 14
        case .splitPane: return 15
        case .scrollView: return 16
        case .floating: return 17
        case .tabView: return 18
        case .tabPane: return 19
        }
    }

    init(_ node: NativeNode) {
        kind = Self.kind(of: node)
        style = node.style
        switch node {
        case .text(_, _, let js): document = js?.forProperty("richText")?.toDictionary() as NSDictionary?
        case .icon(_, _, _, let size, _, _): numbers = [size]
        case .aspectRatio(let ratio, _, _, _): numbers = [ratio]
        case .splitView(let direction, let sizes, _, _, _, _, _): strings = [direction]; numbers = sizes
        case .scrollView(let horizontal, let vertical, _, let js):
            strings = [horizontal, vertical]
            numbers = ["contentWidth", "contentHeight"].map { key in
                guard let value = js?.forProperty(key), value.isNumber else { return -1 }
                return CGFloat(value.toDouble())
            }
        default: break
        }
    }
}

/// Owns Yoga nodes for one native layout boundary, retaining unchanged children by JS identity.
final class RetainedYogaTree {
    private final class Entry {
        let yoga = YGNodeNew()!
        var node: NativeNode
        var inputs: LayoutInputs?
        var children: [Entry] = []
        var styleChanged = false
        var subtreeRevision: Double?
        var volatileLayout = false
        var includesSplitContents: Bool?

        init(_ node: NativeNode) { self.node = node; RetainedYogaTree.nodeCreations += 1 }
        deinit {
            YGNodeRemoveAllChildren(yoga)
            YogaLayoutEngine.freeContext(yoga)
            YGNodeFree(yoga)
        }

        func synchronize(_ next: NativeNode, layoutSplitContents: Bool, forceStyle: Bool = false) -> Bool {
            let key = LayoutInputs(next)
            let sourceRevision = next.javascriptValue?.forProperty("_nativeSubtreeRevision")
            let revision = sourceRevision?.isNumber == true ? sourceRevision?.toDouble() : nil
            if !forceStyle, let revision, subtreeRevision == revision, inputs == key, !volatileLayout, includesSplitContents == layoutSplitContents {
                styleChanged = false
                node = next
                return false
            }
            styleChanged = inputs != key || forceStyle
            var changed = styleChanged
            if styleChanged {
                let fresh = inputs == nil ? yoga : YGNodeNew()!
                YogaLayoutEngine.applyNodeStyles(fresh, node: next)
                if case .view(let style, _, _) = next { YogaLayoutEngine.applyGridMapping(fresh, style: style) }
                if fresh != yoga {
                    YGNodeCopyStyle(yoga, fresh)
                    YogaLayoutEngine.freeContext(yoga)
                    YGNodeSetContext(yoga, YGNodeGetContext(fresh))
                    YGNodeSetContext(fresh, nil)
                }
                if case .text = next {
                    YGNodeSetMeasureFunc(yoga, YogaLayoutEngine.textMeasure)
                    YGNodeMarkDirty(yoga)
                }
                if fresh != yoga { YGNodeFree(fresh) }
            } else if case .text(let value, _, _) = next, let pointer = YGNodeGetContext(yoga) {
                let context = Unmanaged<TextMeasureContext>.fromOpaque(pointer).takeUnretainedValue()
                // Async attachments can change size without changing the rich-text document.
                if context.document != nil { YGNodeMarkDirty(yoga); changed = true }
                if context.text != value {
                    if context.needsLayout(for: value) { YGNodeMarkDirty(yoga); context.measurements.removeAll(); changed = true }
                    context.text = value
                }
            }
            let oldChildren = children
            let nativeBoundary: Bool
            if !layoutSplitContents, case .splitView = next,
               let width = next.style["width"], !["auto", "fit-content"].contains(width),
               let height = next.style["height"], !["auto", "fit-content"].contains(height) { nativeBoundary = true }
            else { nativeBoundary = false }
            let nodes = nativeBoundary ? [] : YogaLayoutEngine.nodeChildren(next)
            let resetChildStyles = (inputs?.style["display"] == "grid" && key.style["display"] != "grid") || (key.kind == 14 && inputs?.numbers != key.numbers)
            var indexed: [JSValueRef: Entry] = [:]
            for child in oldChildren { if let js = child.node.javascriptValue { indexed[js.jsValueRef] = child } }
            if next.style["display"] != "none" || !nodes.isEmpty || nativeBoundary {
                children = nodes.enumerated().map { index, child in
                    let existing = child.javascriptValue.flatMap { indexed[$0.jsValueRef] } ??
                        (child.javascriptValue == nil && index < oldChildren.count ? oldChildren[index] : nil)
                    let entry = existing?.inputs?.kind == LayoutInputs.kind(of: child) ? existing! : Entry(child)
                    if entry.synchronize(child, layoutSplitContents: layoutSplitContents, forceStyle: resetChildStyles) { changed = true }
                    return entry
                }
            }
            let reordered = YGNodeGetChildCount(yoga) != children.count || children.enumerated().contains { YGNodeGetChild(yoga, $0.offset) != $0.element.yoga }
            if reordered {
                YGNodeRemoveAllChildren(yoga)
                for (index, child) in children.enumerated() { YGNodeInsertChild(yoga, child.yoga, index) }
                changed = true
            }
            if styleChanged || reordered || children.contains(where: { $0.styleChanged }) {
                YogaLayoutEngine.applyChildStyles(yoga, node: next, children: nodes)
            }
            inputs = key
            node = next
            subtreeRevision = revision
            includesSplitContents = layoutSplitContents
            volatileLayout = next.style["display"] != "none" && (key.document != nil || children.contains { $0.volatileLayout })
            return changed
        }
    }

    private var root: Entry?
    private var width: Float = .nan
    private var height: Float = .nan
    private var scrollerStyle: NSScroller.Style?
    private(set) static var nodeCreations = 0
    private(set) var calculations = 0

    func layout(_ node: NativeNode, width: Float, height: Float = .nan, layoutSplitContents: Bool = false) -> YGNodeRef {
        if root?.inputs?.kind != LayoutInputs.kind(of: node) || root?.node.javascriptValue?.jsValueRef != node.javascriptValue?.jsValueRef { root = Entry(node) }
        let changed = root!.synchronize(node, layoutSplitContents: layoutSplitContents)
        let sameWidth = self.width == width || (self.width.isNaN && width.isNaN)
        let sameHeight = self.height == height || (self.height.isNaN && height.isNaN)
        if changed || !sameWidth || !sameHeight || scrollerStyle != NSScroller.preferredScrollerStyle {
            YogaLayoutEngine.resetScrollbars(root!.yoga)
            YogaLayoutEngine.calculateLayout(root!.yoga, width: width, height: height)
            calculations += 1
        }
        self.width = width; self.height = height
        scrollerStyle = NSScroller.preferredScrollerStyle
        return root!.yoga
    }
}
