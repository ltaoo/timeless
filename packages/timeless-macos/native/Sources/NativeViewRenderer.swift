import Cocoa
import JavaScriptCore
import yoga

/// Converts a `NativeNode` tree into an AppKit (NSView) hierarchy
/// using Yoga for layout calculation. Registers HMR change callbacks
/// on JSValue $elm objects so that property and structural changes
/// propagate to NSViews without a full rebuild.
class NativeViewRenderer {

    /// Reference to the bridge for parsing child JSValues during structural changes.
    private weak var bridge: JSBridge?

    /// The last container width used for layout (needed for relayout).
    private(set) var lastContainerWidth: CGFloat = 0
    private(set) var lastContainerHeight: CGFloat = 0

    /// The root NSView produced by the last `render` call.
    private(set) var rootView: NSView?
    private(set) var floatingLayer: NativeFloatingLayer?
    private let bindings = NSMapTable<NSView, JSValue>.weakToStrongObjects()
    private let textMeasurements = NSMapTable<NSTextField, TextMeasureContext>.weakToStrongObjects()
    private let layoutTrees = NSMapTable<NSView, RetainedYogaTree>.weakToStrongObjects()
    private let controlBindings = NSMapTable<NSView, JSValue>.weakToStrongObjects()
    private let frameRevisions = NSMapTable<NSView, NSNumber>.weakToStrongObjects()

    private let sharedElements = NativeSharedElements()

    init(bridge: JSBridge) {
        self.bridge = bridge
        bridge.onSharedElementTransition = { [weak self] update, duration, done in
            guard let self = self else { update.call(withArguments: []); done.call(withArguments: []); return }
            self.sharedElements.run(root: self.rootView, duration: duration, elements: {
                var result: [(String, NSView)] = []
                func visit(_ view: NSView) {
                    if let attrs = self.bindings.object(forKey: view)?.forProperty("attrs"), attrs.isObject,
                       let match = attrs.forProperty("data-shared-element"), match.isString {
                        result.append((match.toString(), view))
                    }
                    for child in view.subviews { visit(child) }
                }
                if let root = self.rootView { visit(root) }
                return result
            }, update: {
                update.call(withArguments: [])
                self.relayout()
            }, done: { done.call(withArguments: []) })
        }
    }

    // MARK: - Public API

    /// Build an NSView tree from a NativeNode, laid out with Yoga at the given width.
    func render(_ node: NativeNode, containerWidth: CGFloat, containerHeight: CGFloat) -> NSView? {
        lastContainerWidth = containerWidth
        lastContainerHeight = containerHeight
        let tree = RetainedYogaTree()
        let yogaRoot = tree.layout(node, width: Float(containerWidth), height: Float(containerHeight), layoutSplitContents: true)
        let view = buildNSView(node: node, yogaNode: yogaRoot)
        if let view { layoutTrees.setObject(tree, forKey: view) }
        rootView = view
        if let view = view {
            floatingLayer = NativeFloatingLayer(root: view, renderer: self)
            floatingLayer?.refresh()
        }
        return view
    }

    /// Re-layout existing NSView tree using updated $elm data.
    /// Called after JS patch() modifies the $elm tree.
    func relayout(containerWidth: CGFloat? = nil, containerHeight: CGFloat? = nil) {
        if let width = containerWidth { lastContainerWidth = width }
        if let height = containerHeight { lastContainerHeight = height }
        guard let bridge = bridge,
              let rootJSValue = bridge.rootElmJSValue,
              let rootNode = bridge.parseNode(rootJSValue),
              let rootView = rootView,
              lastContainerWidth > 0,
              lastContainerHeight > 0 else { return }

        let yogaRoot = layout(rootNode, in: rootView, width: Float(lastContainerWidth), height: Float(lastContainerHeight))
        updateFrames(view: rootView, yogaNode: yogaRoot, node: rootNode)

        // Update the document view height if inside a scroll view
        if let docView = rootView.superview {
            if docView.frame.size != rootView.frame.size { docView.frame.size = rootView.frame.size }
        }
        floatingLayer?.refresh()
        let identities = Set(bindings.objectEnumerator()?.allObjects.compactMap { ($0 as? JSValue)?.jsValueRef } ?? [])
        bridge.pruneParsedNodes(retaining: identities)
    }

    // MARK: - Frame Update (Relayout)

    private func layout(_ node: NativeNode, in view: NSView, width: Float, height: Float = .nan) -> YGNodeRef {
        let tree = layoutTrees.object(forKey: view) ?? RetainedYogaTree()
        layoutTrees.setObject(tree, forKey: view)
        return tree.layout(node, width: width, height: height)
    }

    /// Walk NSView + Yoga trees in parallel, updating only frames.
    /// Only recurses into FlippedView containers — native controls (NSButton,
    /// NSImageView, NSTextField, etc.) have internal subviews that must not
    /// be overwritten with Yoga child frames.
    private func updateFrames(view: NSView, yogaNode: YGNodeRef, node: NativeNode) {
        let frame = Self.translatedFrame(YogaLayoutEngine.frame(of: yogaNode), style: node.style)
        let revision = node.javascriptValue?.forProperty("_nativeSubtreeRevision")
        if let revision, revision.isNumber {
            let value = revision.toDouble()
            if frameRevisions.object(forKey: view)?.doubleValue == value && view.frame == frame && !YGNodeGetHasNewLayout(yogaNode) { return }
            frameRevisions.setObject(NSNumber(value: value), forKey: view)
        }
        YGNodeSetHasNewLayout(yogaNode, false)
        if let attrs = node.javascriptValue?.forProperty("attrs"), attrs.isObject,
           let name = attrs.forProperty("n"), name.isString {
            let identifier = name.toString() ?? ""
            view.identifier = NSUserInterfaceItemIdentifier(view is NativeFloatingPlaceholder ? identifier + "-placeholder" : identifier)
        }
        if view.frame != frame { view.frame = frame }
        // Keep hidden native children cached until their page is shown again.
        if node.style["display"] == "none" { return }
        if case .text = node, let label = view as? NSTextField {
            if node.style["white-space"] != "nowrap" { label.preferredMaxLayoutWidth = frame.width }
            if let pointer = YGNodeGetContext(yogaNode) {
                textMeasurements.setObject(Unmanaged<TextMeasureContext>.fromOpaque(pointer).takeUnretainedValue(), forKey: label)
            }
        }

        if let placeholder = view as? NativeFloatingPlaceholder {
            placeholder.node = node
            return
        }

        if let split = view as? NativeSplitView {
            split.synchronize(node)
            return
        }

        if !(view is FlippedView), node.style["border-radius"] != nil { Self.applyStyle(node.style, to: view) }

        synchronizeControl(view, node: node)
        if let list = view as? NativeVirtualList { list.synchronizeDocument(); return }
        let children = YogaLayoutEngine.nodeChildren(node)
        let container = (view as? NativeScrollView)?.documentView ?? view
        guard container is FlippedView else { return }
        let previous = container.subviews.filter { bindings.object(forKey: $0) != nil }
        var byIdentity: [JSValueRef: NSView] = [:]
        for view in previous {
            if let js = bindings.object(forKey: view) { byIdentity[js.jsValueRef] = view }
        }
        var retained: Set<ObjectIdentifier> = []
        for (index, child) in children.enumerated() {
            guard let childYoga = YGNodeGetChild(yogaNode, index) else { continue }
            let existing = child.javascriptValue.flatMap { byIdentity[$0.jsValueRef] }
            if let childView = existing ?? buildNSView(node: child, yogaNode: childYoga) {
                if childView.superview !== container { container.addSubview(childView) }
                retained.insert(ObjectIdentifier(childView))
                updateFrames(view: childView, yogaNode: childYoga, node: child)
            }
        }
        for old in previous where !retained.contains(ObjectIdentifier(old)) { old.removeFromSuperview() }
        (view as? NativeScrollView)?.synchronizeDocument()
    }

    private func synchronizeControl(_ view: NSView, node: NativeNode) {
        switch node {
        case .select(let items, _, let js):
            guard let popup = view as? NSPopUpButton, let js = js else { return }
            let placeholder = js.forProperty("placeholder")?.toString() ?? ""
            let titles = (placeholder.isEmpty ? [] : [placeholder]) + items.map { $0.label }
            if popup.itemTitles != titles {
                popup.removeAllItems()
                for (index, title) in titles.enumerated() {
                    popup.menu?.addItem(NSMenuItem(title: title, action: nil, keyEquivalent: ""))
                    let offset = placeholder.isEmpty ? index : index - 1
                    popup.item(at: index)?.representedObject = offset >= 0 ? items[offset].value : ""
                    popup.item(at: index)?.isEnabled = offset >= 0 && !items[offset].disabled
                }
            }
            for (index, item) in items.enumerated() {
                let menuItem = popup.item(at: index + (placeholder.isEmpty ? 0 : 1))
                menuItem?.representedObject = item.value
                menuItem?.isEnabled = !item.disabled
            }
            popup.autoenablesItems = false
            let selected = js.forProperty("value")?.toString() ?? ""
            if let index = items.firstIndex(where: { $0.value == selected }) {
                popup.selectItem(at: index + (placeholder.isEmpty ? 0 : 1))
            } else { popup.selectItem(at: placeholder.isEmpty ? -1 : 0) }
            popup.synchronizeTitleAndSelectedItem()
            let style = js.forProperty("style")?.toDictionary() as? [String: String] ?? [:]
            popup.attributedTitle = NSAttributedString(string: popup.titleOfSelectedItem ?? "", attributes: [
                .font: YogaLayoutEngine.resolveFont(style),
                .foregroundColor: NativeViewRenderer.parseColor(style["color"] ?? "#18181b") ?? NSColor.labelColor,
            ])
            bindControl(popup, jsValue: js)
        case .checkbox(let checked, _, let js), .radio(let checked, _, let js):
            guard let button = view as? NSButton else { return }
            button.state = checked ? .on : .off
            bindControl(button, jsValue: js)
        case .numberInput(let value, _, _, _, let js):
            if let field = view as? NSTextField, field.stringValue != value { field.stringValue = value }
            bindControl(view, jsValue: js)
        case .textarea(let value, _, _, _, let js):
            if let scroll = view as? NSScrollView, let text = scroll.documentView as? NSTextView {
                if text.string != value { text.string = value }
                scroll.tile()
                let size = scroll.contentSize
                text.minSize = NSSize(width: 0, height: size.height)
                text.maxSize = NSSize(width: 1_000_000, height: 1_000_000)
                text.frame.size = NSSize(width: size.width, height: max(size.height, text.frame.height))
                text.textContainer?.containerSize = NSSize(width: size.width, height: 1_000_000)
                text.needsDisplay = true
            }
            bindControl(view, jsValue: js)
        default: break
        }
    }

    private func synchronizeControlAttributes(_ view: NSView, js: JSValue) {
        let attrs = js.forProperty("attrs")
        if let name = attrs?.forProperty("n"), !name.isUndefined { view.identifier = NSUserInterfaceItemIdentifier(name.toString()) }
        if let label = attrs?.forProperty("aria-label"), !label.isUndefined { view.setAccessibilityLabel(label.toString()) }
        let disabled = attrs?.forProperty("disabled")
        let readonly = attrs?.forProperty("readonly")
        let enabled = (disabled == nil || disabled!.isUndefined || disabled!.isNull) && (readonly == nil || readonly!.isUndefined || readonly!.isNull)
        (view as? NSControl)?.isEnabled = enabled
        if let text = (view as? NSScrollView)?.documentView as? NSTextView { text.isEditable = enabled }
    }

    private func bindControl(_ view: NSView, jsValue: JSValue?) {
        guard let js = jsValue else { return }
        synchronizeControlAttributes(view, js: js)
        if controlBindings.object(forKey: view)?.isEqual(to: js) == true { return }
        controlBindings.setObject(js, forKey: view)
        let attributesChanged: @convention(block) (String, JSValue) -> Void = { [weak self, weak view, weak js] key, value in
            guard let self, let view, let js else { return }
            self.synchronizeControlAttributes(view, js: js)
            if key == "placeholder", let field = view as? NSTextField {
                let placeholder = value.isUndefined || value.isNull ? nil : value.toString()
                if field.placeholderString != placeholder { field.placeholderString = placeholder }
            }
            if key == "placeholder", let text = (view as? NSScrollView)?.documentView as? PlaceholderTextView {
                text.placeholder = value.isUndefined || value.isNull ? "" : value.toString()
                text.needsDisplay = true
            }
        }
        js.setValue(attributesChanged, forProperty: "_onAttributeChange")
        let valueChanged: @convention(block) (String) -> Void = { [weak view] value in
            if let field = view as? NSTextField, field.stringValue != value { field.stringValue = value }
            if let text = (view as? NSScrollView)?.documentView as? NSTextView, text.string != value { text.string = value }
            if let popup = view as? NSPopUpButton {
                let item = popup.itemArray.first { ($0.representedObject as? String) == value }
                if let item { popup.select(item) }
                else { popup.selectItem(at: (popup.itemArray.first?.representedObject as? String) == "" ? 0 : -1) }
                popup.synchronizeTitleAndSelectedItem()
            }
        }
        js.setValue(valueChanged, forProperty: "_onValueChange")
        let checkedChanged: @convention(block) (Bool, Bool) -> Void = { [weak view] checked, mixed in
            guard let button = view as? NSButton else { return }
            button.allowsMixedState = mixed
            button.state = mixed ? .mixed : checked ? .on : .off
        }
        js.setValue(checkedChanged, forProperty: "_onCheckedChange")
        let styleChanged: @convention(block) (JSValue) -> Void = { [weak view] value in
            guard let view = view else { return }
            let style = value.toDictionary() as? [String: String] ?? [:]
            NativeViewRenderer.applyStyle(style, to: view)
            if let field = view as? NSTextField { NativeViewRenderer.applyTextStyle(style, to: field) }
        }
        js.setValue(styleChanged, forProperty: "_onStyleChange")
    }

    // MARK: - View Builder

    private func buildNSView(node: NativeNode, yogaNode: YGNodeRef) -> NSView? {
        let frame = Self.translatedFrame(YogaLayoutEngine.frame(of: yogaNode), style: node.style)
        if case .splitView = node, YGNodeGetChildCount(yogaNode) == 0, !YogaLayoutEngine.nodeChildren(node).isEmpty {
            let complete = YogaLayoutEngine.buildYogaTree(from: node)
            defer { YogaLayoutEngine.freeTree(complete) }
            YogaLayoutEngine.calculateLayout(complete, width: Float(frame.width), height: Float(frame.height))
            let view = buildNSView(node: node, yogaNode: complete)
            view?.frame = frame
            return view
        }
        let result = buildView(node: node, yogaNode: yogaNode, frame: frame)
        if let view = result {
            if let js = node.javascriptValue { bindings.setObject(js, forKey: view) }
            synchronizeControl(view, node: node)
        }
        return result
    }

    private func buildView(node: NativeNode, yogaNode: YGNodeRef, frame: NSRect) -> NSView? {
        switch node {
        case .floating(let style, let children, let js):
            let content = NativeNode.view(style: style, children: js?.forProperty("open")?.toBool() == true ? children : [], jsValue: js)
            let yoga = YogaLayoutEngine.buildYogaTree(from: content)
            YogaLayoutEngine.calculateLayout(yoga, width: Float(lastContainerWidth))
            let surface = buildNSView(node: content, yogaNode: yoga)!
            YogaLayoutEngine.freeTree(yoga)
            surface.isHidden = true
            return NativeFloatingPlaceholder(node: node, surface: surface)
        case .text(let value, let style, let jsValue):
            if let js = jsValue, let document = js.forProperty("richText"), document.isObject, !document.isNull {
                return NativeRichTextView(frame: frame, node: js, style: style)
            }
            let label = NSTextField(labelWithString: value)
            label.isEditable = false
            label.isBezeled = false
            label.drawsBackground = false
            label.maximumNumberOfLines = 0
            if style["white-space"] != "nowrap" {
                label.lineBreakMode = .byWordWrapping
                label.cell?.wraps = true
                label.cell?.isScrollable = false
            }
            label.preferredMaxLayoutWidth = frame.width
            NativeViewRenderer.applyTextStyle(style, to: label)
            label.frame = frame
            if let pointer = YGNodeGetContext(yogaNode) {
                textMeasurements.setObject(Unmanaged<TextMeasureContext>.fromOpaque(pointer).takeUnretainedValue(), forKey: label)
            }

            if let jsValue = jsValue {
                let onContentChange: @convention(block) (String) -> Bool = { [weak self, weak label] newValue in
                    guard let label = label else { return true }
                    label.stringValue = newValue
                    return self?.textMeasurements.object(forKey: label)?.needsLayout(for: newValue) ?? true
                }
                jsValue.setValue(onContentChange, forProperty: "_onContentChange")

                let onStyleChange: @convention(block) (JSValue) -> Void = { [weak label] styleJS in
                    guard let label = label else { return }
                    let style = styleJS.toDictionary() as? [String: String] ?? [:]
                    NativeViewRenderer.applyTextStyle(style, to: label)
                }
                jsValue.setValue(onStyleChange, forProperty: "_onStyleChange")
            }

            return label

        case .view(let style, let children, let jsValue):
            let container = FlippedView(frame: frame)
            NativeViewRenderer.applyStyle(style, to: container)
            addChildren(children, to: container, yogaParent: yogaNode)
            registerContainerCallbacks(jsValue: jsValue, view: container)
            if jsValue?.forProperty("type")?.toString() == "label" {
                container.labelAction = { [weak self, weak container] in
                    guard let container = container else { return }
                    self?.activateLabel(container)
                }
            }
            return container

        case .img(let src, let style, let jsValue):
            let imageView = NSImageView(frame: frame)
            imageView.imageScaling = .scaleProportionallyUpOrDown
            NativeViewRenderer.applyStyle(style, to: imageView)
            NativeImageLoader.load(src) { [weak imageView] image in imageView?.image = image }

            if let jsValue = jsValue {
                let onStyleChange: @convention(block) (JSValue) -> Void = { [weak imageView] styleJS in
                    guard let view = imageView else { return }
                    let s = styleJS.toDictionary() as? [String: String] ?? [:]
                    NativeViewRenderer.applyStyle(s, to: view)
                }
                jsValue.setValue(onStyleChange, forProperty: "_onStyleChange")
            }

            return imageView

        case .button(let style, let children, let jsValue):
            let button = FlippedView(frame: frame)
            NativeViewRenderer.applyStyle(style, to: button)
            addChildren(children, to: button, yogaParent: yogaNode)
            registerContainerCallbacks(jsValue: jsValue, view: button)
            button.bind(jsValue, button: true)
            return button

        case .input(let value, let placeholder, let style, let jsValue):
            let textField = StyledTextField(frame: frame)
            textField.stringValue = value
            textField.placeholderString = placeholder
            textField.isEditable = true
            textField.isBezeled = false
            textField.drawsBackground = false
            NativeViewRenderer.applyStyle(style, to: textField)
            NativeViewRenderer.applyTextStyle(style, to: textField)
            if let jsValue = jsValue {
                textField.bind(jsValue)
                let delegate = LiveTextFieldInputDelegate(jsValue: jsValue)
                textField.delegate = delegate
                objc_setAssociatedObject(textField, "inputDelegate", delegate, .OBJC_ASSOCIATION_RETAIN_NONATOMIC)

                let onStyleChange: @convention(block) (JSValue) -> Void = { [weak textField] styleJS in
                    guard let tf = textField else { return }
                    let s = styleJS.toDictionary() as? [String: String] ?? [:]
                    NativeViewRenderer.applyStyle(s, to: tf)
                    NativeViewRenderer.applyTextStyle(s, to: tf)
                }
                jsValue.setValue(onStyleChange, forProperty: "_onStyleChange")
            }
            return textField

        case .checkbox(let checked, let style, let jsValue):
            let button = NSButton(checkboxWithTitle: "", target: nil, action: nil)
            button.state = checked ? .on : .off
            button.frame = frame
            NativeViewRenderer.applyStyle(style, to: button)
            if let jsValue = jsValue {
                let helper = LiveCheckboxClickHelper(button: button, jsValue: jsValue)
                button.target = helper
                button.action = #selector(LiveCheckboxClickHelper.handleClick)
                objc_setAssociatedObject(button, "checkboxHelper", helper, .OBJC_ASSOCIATION_RETAIN_NONATOMIC)
            }
            return button

        case .textarea(let value, let placeholder, let disabled, let style, let jsValue):
            let scrollView = StyledTextareaScrollView(frame: frame)
            scrollView.hasVerticalScroller = true
            scrollView.autohidesScrollers = true
            scrollView.borderType = .noBorder
            scrollView.drawsBackground = false
            scrollView.contentView.drawsBackground = false
            let textView = PlaceholderTextView(frame: NSRect(origin: .zero, size: frame.size))
            textView.placeholder = placeholder
            textView.string = value
            textView.isEditable = !disabled
            textView.isRichText = false
            textView.drawsBackground = false
            textView.focusRingType = .none
            textView.jsNode = jsValue
            textView.textContainer?.lineFragmentPadding = 0
            textView.isVerticallyResizable = true
            textView.autoresizingMask = [.width]
            textView.textContainer?.widthTracksTextView = true
            scrollView.documentView = textView
            NativeViewRenderer.applyStyle(style, to: scrollView)
            if let jsValue = jsValue {
                let delegate = LiveTextViewInputDelegate(placeholder: placeholder, jsValue: jsValue)
                textView.delegate = delegate
                objc_setAssociatedObject(textView, "textViewDelegate", delegate, .OBJC_ASSOCIATION_RETAIN_NONATOMIC)
            }
            return scrollView

        case .numberInput(let value, let placeholder, let disabled, let style, let jsValue):
            let textField = StyledTextField(frame: frame)
            textField.stringValue = value
            textField.placeholderString = placeholder
            textField.isEditable = !disabled
            textField.isBezeled = false
            textField.drawsBackground = false
            let formatter = NumberFormatter()
            formatter.numberStyle = .decimal
            textField.formatter = formatter
            NativeViewRenderer.applyStyle(style, to: textField)
            NativeViewRenderer.applyTextStyle(style, to: textField)
            if let jsValue = jsValue {
                textField.bind(jsValue)
                let delegate = LiveTextFieldInputDelegate(jsValue: jsValue)
                textField.delegate = delegate
                objc_setAssociatedObject(textField, "inputDelegate", delegate, .OBJC_ASSOCIATION_RETAIN_NONATOMIC)
            }
            return textField

        case .radio(let checked, let style, let jsValue):
            let button = NSButton(radioButtonWithTitle: "", target: nil, action: nil)
            button.state = checked ? .on : .off
            button.frame = frame
            NativeViewRenderer.applyStyle(style, to: button)
            if let jsValue = jsValue {
                let helper = LiveCheckboxClickHelper(button: button, jsValue: jsValue)
                button.target = helper
                button.action = #selector(LiveCheckboxClickHelper.handleClick)
                objc_setAssociatedObject(button, "radioHelper", helper, .OBJC_ASSOCIATION_RETAIN_NONATOMIC)
            }
            return button

        case .row(let style, let children, let jsValue):
            let container = FlippedView(frame: frame)
            NativeViewRenderer.applyStyle(style, to: container)
            addChildren(children, to: container, yogaParent: yogaNode)
            registerContainerCallbacks(jsValue: jsValue, view: container)
            return container

        case .column(let style, let children, let jsValue):
            let container = FlippedView(frame: frame)
            NativeViewRenderer.applyStyle(style, to: container)
            addChildren(children, to: container, yogaParent: yogaNode)
            registerContainerCallbacks(jsValue: jsValue, view: container)
            return container

        case .select(_, let style, let jsValue):
            let popUp = StyledPopUpButton(frame: frame, pullsDown: false)
            popUp.isBordered = false
            NativeViewRenderer.applyStyle(style, to: popUp)
            if let jsValue = jsValue {
                let helper = LivePopUpButtonChangeHelper(popUp: popUp, jsValue: jsValue)
                popUp.target = helper
                popUp.action = #selector(LivePopUpButtonChangeHelper.handleChange)
                objc_setAssociatedObject(popUp, "popUpHelper", helper, .OBJC_ASSOCIATION_RETAIN_NONATOMIC)
            }
            return popUp

        case .icon(let name, let svg, let color, let size, let style, let jsValue):
            let imageView = NSImageView(frame: frame)
            NativeIconLoader.apply(to: imageView, name: name, svg: svg, color: color, size: size, style: style)

            if let jsValue = jsValue {
                let attrs = jsValue.forProperty("attrs")
                if let name = attrs?.forProperty("n"), !name.isUndefined { imageView.identifier = NSUserInterfaceItemIdentifier(name.toString()) }
                if let label = attrs?.forProperty("aria-label"), !label.isUndefined { imageView.setAccessibilityLabel(label.toString()) }
                if attrs?.forProperty("aria-hidden")?.toString() == "true" { imageView.setAccessibilityElement(false) }
                let update = { [weak imageView] in
                    guard let view = imageView else { return }
                    let style = jsValue.forProperty("style")?.toDictionary() as? [String: String] ?? [:]
                    let svg = jsValue.forProperty("svg")
                    NativeIconLoader.apply(
                        to: view,
                        name: jsValue.forProperty("name")?.toString() ?? "",
                        svg: svg == nil || svg!.isNull || svg!.isUndefined ? nil : svg!.toString(),
                        color: jsValue.forProperty("color")?.toString() ?? "currentColor",
                        size: CGFloat(jsValue.forProperty("size")?.toDouble() ?? 24),
                        style: style
                    )
                }
                let onStyleChange: @convention(block) (JSValue) -> Void = { _ in update() }
                let onIconChange: @convention(block) () -> Void = { update() }
                jsValue.setValue(onStyleChange, forProperty: "_onStyleChange")
                jsValue.setValue(onIconChange, forProperty: "_onIconChange")
            }

            return imageView

        case .aspectRatio(_, let style, let children, let jsValue):
            let container = FlippedView(frame: frame)
            container.wantsLayer = true
            container.layer?.masksToBounds = true
            NativeViewRenderer.applyStyle(style, to: container)
            addChildren(children, to: container, yogaParent: yogaNode)
            // Images inside aspect-ratio should fill the container
            for subview in container.subviews {
                if let imageView = subview as? NSImageView {
                    imageView.imageScaling = .scaleAxesIndependently
                    imageView.frame = container.bounds
                }
            }
            registerContainerCallbacks(jsValue: jsValue, view: container)
            return container

        case .splitView(_, _, _, _, _, let children, let jsValue):
            let splitView = NativeSplitView(frame: frame)
            splitView.renderer = self
            for (index, child) in children.enumerated() {
                if let childYoga = YGNodeGetChild(yogaNode, index), let view = buildNSView(node: child, yogaNode: childYoga) {
                    splitView.addArrangedSubview(view)
                }
            }
            registerContainerCallbacks(jsValue: jsValue, view: splitView)
            splitView.synchronize(node)
            return splitView

        case .splitPane(_, _, _, _, _, let children, let jsValue):
            let container = FlippedView(frame: frame)
            container.wantsLayer = true
            NativeViewRenderer.applyStyle(node.style, to: container)
            addChildren(children, to: container, yogaParent: yogaNode)
            registerContainerCallbacks(jsValue: jsValue, view: container)
            return container

        case .scrollView(let horizontal, let vertical, let children, let jsValue):
            if let js = jsValue, js.forProperty("type")?.toString() == "list-view-v2" {
                let list = NativeVirtualList(frame: frame, node: js, renderer: self)
                registerContainerCallbacks(jsValue: js, view: list)
                Self.applyStyle(node.style, to: list)
                list.synchronizeDocument()
                return list
            }
            let scrollView = NativeScrollView(frame: frame)
            scrollView.bind(jsValue)
            NativeViewRenderer.applyStyle(jsValue?.forProperty("style")?.toDictionary() as? [String: String] ?? [:], to: scrollView)
            scrollView.hasVerticalScroller = vertical != "hidden"
            scrollView.hasHorizontalScroller = horizontal != "hidden"
            scrollView.autohidesScrollers = true
            scrollView.autoresizingMask = [.width, .height]
            scrollView.drawsBackground = false
            
            let contentContainer = FlippedView(frame: NSRect(x: 0, y: 0, width: frame.width, height: frame.height))
            addChildren(children, to: contentContainer, yogaParent: yogaNode)
            scrollView.documentView = contentContainer
            
            registerContainerCallbacks(jsValue: jsValue, view: scrollView, contentView: contentContainer)
            scrollView.synchronizeDocument()
            return scrollView

        case .tabView(let activeIndex, let position, let children, let jsValue):
            let container = FlippedView(frame: frame)
            container.wantsLayer = true
            
            // Tab bar at top
            let tabBar = NSTabView(frame: NSRect(x: 0, y: 0, width: frame.width, height: frame.height))
            tabBar.tabViewType = .topTabsBezelBorder
            tabBar.controlSize = .regular
            
            // Add tab view items for each child
            for (i, child) in children.enumerated() {
                let tabItem = NSTabViewItem(identifier: i)
                let contentView = FlippedView(frame: NSRect(x: 0, y: 0, width: frame.width - 20, height: frame.height - 30))
                
                // Get child node for yoga layout
                var childNode = child
                if case .tabPane(_, _, let tabChildren, _) = child {
                    if let firstChild = tabChildren.first {
                        childNode = firstChild
                    }
                }
                
                if let childYoga = YGNodeGetChild(yogaNode, i) {
                    addChildren([childNode], to: contentView, yogaParent: childYoga)
                }
                
                tabItem.view = contentView
                
                // Get label from tab-pane child
                if case .tabPane(let label, _, _, _) = child {
                    tabItem.label = label
                } else {
                    tabItem.label = "Tab \(i + 1)"
                }
                
                tabBar.addTabViewItem(tabItem)
            }
            
            // Set active tab
            if activeIndex < tabBar.numberOfTabViewItems {
                tabBar.selectTabViewItem(at: activeIndex)
            }
            
            container.addSubview(tabBar)
            tabBar.frame = container.bounds
            tabBar.autoresizingMask = [.width, .height]
            
            registerContainerCallbacks(jsValue: jsValue, view: container)
            return container

        case .tabPane(_, _, let children, let jsValue):
            let container = FlippedView(frame: frame)
            container.wantsLayer = true
            addChildren(children, to: container, yogaParent: yogaNode)
            registerContainerCallbacks(jsValue: jsValue, view: container)
            return container
        }
    }

    // MARK: - Container Callbacks (structural + style)

    private func activateLabel(_ label: NSView) {
        func findID(_ view: NSView, id: String) -> NSView? {
            if let attrs = bindings.object(forKey: view)?.forProperty("attrs"), attrs.isObject,
               let value = attrs.forProperty("id"), value.isString, value.toString() == id { return view }
            return view.subviews.lazy.compactMap { findID($0, id: id) }.first
        }
        func focusTarget(_ view: NSView) -> NSView? {
            guard !view.isHiddenOrHasHiddenAncestor else { return nil }
            if let control = view as? NSControl, !control.isEnabled { return nil }
            if let control = view as? FlippedView, control.disabled { return nil }
            if let text = (view as? NSScrollView)?.documentView as? NSTextView {
                return text.isEditable ? text : nil
            }
            if view.acceptsFirstResponder { return view }
            return view.subviews.lazy.compactMap(focusTarget).first
        }
        let target: NSView?
        if let controlID = bindings.object(forKey: label)?.forProperty("attrs")?.forProperty("for"), !controlID.isUndefined, !controlID.isNull {
            guard let root = rootView, let id = controlID.toString(), !id.isEmpty else { return }
            target = findID(root, id: id)
        } else {
            target = label.subviews.lazy.compactMap(focusTarget).first
        }
        guard let associated = target, let control = focusTarget(associated) else { return }
        control.scrollToVisible(control.bounds)
        label.window?.makeFirstResponder(control)
        if let button = control as? NSButton { button.performClick(nil) }
        if let button = control as? FlippedView,
           let role = button.jsNode?.forProperty("attrs")?.forProperty("role")?.toString(),
           role == "checkbox" || role == "switch" { _ = button.accessibilityPerformPress() }
    }

    func layoutFloatingSurface(_ placeholder: NativeFloatingPlaceholder, available: NSSize) {
        guard case .floating(var style, let children, let js) = placeholder.node else { return }
        let drawerSide = js?.forProperty("drawerSide")
        let edge = drawerSide != nil && !drawerSide!.isUndefined ? drawerSide!.toString() : nil
        let inset: CGFloat = edge == nil ? 32 : 0
        let maxWidth = max(0, available.width - inset)
        let limit: CGFloat
        if let value = style["max-width"], value.hasSuffix("%"), let percent = Double(value.dropLast()) {
            limit = available.width * CGFloat(percent) / 100
        } else if let value = style["max-width"], let pixels = Double(value.replacingOccurrences(of: "px", with: "")) {
            limit = CGFloat(pixels)
        } else { limit = maxWidth }
        style["max-width"] = "\(max(0, min(maxWidth, limit)))px"
        if style["width"] == "fit-content" { style["width"] = "auto" }
        style["max-height"] = "\(max(0, available.height - inset))px"
        if let edge = edge {
            if edge == "left" || edge == "right" { style["height"] = "\(available.height)px" }
            else { style["width"] = "\(available.width)px" }
        }
        let node = NativeNode.view(style: style, children: children, jsValue: js)
        let yoga = layout(node, in: placeholder.surface, width: Float.nan)
        updateFrames(view: placeholder.surface, yogaNode: yoga, node: node)
    }

    func layoutSplitPane(_ node: NativeNode, view: NSView) {
        let current = node.javascriptValue.flatMap { bridge?.parseNode($0) } ?? node
        var style = current.style
        style["width"] = "\(view.frame.width)px"
        style["height"] = "\(view.frame.height)px"
        let content = NativeNode.view(style: style, children: YogaLayoutEngine.nodeChildren(current), jsValue: current.javascriptValue)
        let frame = view.frame
        let yoga = layout(content, in: view, width: Float(frame.width), height: Float(frame.height))
        updateFrames(view: view, yogaNode: yoga, node: content)
        view.frame = frame
    }

    func buildListRow(_ js: JSValue, width: CGFloat, height: CGFloat) -> NSView? {
        guard let node = bridge?.parseNode(js) else { return nil }
        let tree = RetainedYogaTree()
        let yoga = tree.layout(node, width: Float(width), height: Float(height), layoutSplitContents: true)
        let view = buildNSView(node: node, yogaNode: yoga)
        if let view { layoutTrees.setObject(tree, forKey: view) }
        return view
    }

    func layoutListRow(_ js: JSValue, view: NSView, width: CGFloat, height: CGFloat) {
        guard let node = bridge?.parseNode(js) else { return }
        let yoga = layout(node, in: view, width: Float(width), height: Float(height))
        updateFrames(view: view, yogaNode: yoga, node: node)
    }

    /// Register `_onStyleChange`, `_onChildInserted`, `_onChildRemoved`, `_onChildReplaced`
    /// on container JSValues (view, row, column, aspectRatio).
    private func registerContainerCallbacks(jsValue: JSValue?, view: NSView, contentView: NSView? = nil) {
        guard let jsValue = jsValue else { return }
        let container = contentView ?? view
        (view as? FlippedView)?.bind(jsValue)

        let onStyleChange: @convention(block) (JSValue) -> Void = { [weak view] styleJS in
            guard let view = view else { return }
            let style = styleJS.toDictionary() as? [String: String] ?? [:]
            NativeViewRenderer.applyStyle(style, to: view)
        }
        jsValue.setValue(onStyleChange, forProperty: "_onStyleChange")

        let onChildInserted: @convention(block) (Int, JSValue) -> Void = { [weak self, weak container] index, childJS in
            guard let self = self, let parentView = container else { return }
            guard let childNode = self.bridge?.parseNode(childJS) else { return }
            // Build a minimal Yoga node for sizing (will be properly laid out on relayout)
            let childYoga = YogaLayoutEngine.buildYogaTree(from: childNode)
            YogaLayoutEngine.calculateLayout(childYoga, width: Float(parentView.frame.width))
            if let childView = self.buildNSView(node: childNode, yogaNode: childYoga) {
                let clampedIndex = min(index, parentView.subviews.count)
                parentView.addSubview(childView, positioned: .above,
                                      relativeTo: clampedIndex > 0 ? parentView.subviews[clampedIndex - 1] : nil)
            }
            YogaLayoutEngine.freeTree(childYoga)
        }
        jsValue.setValue(onChildInserted, forProperty: "_onChildInserted")

        let onChildRemoved: @convention(block) (Int) -> Void = { [weak container] index in
            guard let parentView = container else { return }
            if index < parentView.subviews.count {
                parentView.subviews[index].removeFromSuperview()
            }
        }
        jsValue.setValue(onChildRemoved, forProperty: "_onChildRemoved")

        let onChildReplaced: @convention(block) (Int, JSValue) -> Void = { [weak self, weak container] index, newChildJS in
            guard let self = self, let parentView = container else { return }
            guard index < parentView.subviews.count else { return }
            guard let childNode = self.bridge?.parseNode(newChildJS) else { return }
            let childYoga = YogaLayoutEngine.buildYogaTree(from: childNode)
            YogaLayoutEngine.calculateLayout(childYoga, width: Float(parentView.frame.width))
            if let newView = self.buildNSView(node: childNode, yogaNode: childYoga) {
                let oldView = parentView.subviews[index]
                parentView.replaceSubview(oldView, with: newView)
                newView.frame = oldView.frame
            }
            YogaLayoutEngine.freeTree(childYoga)
        }
        jsValue.setValue(onChildReplaced, forProperty: "_onChildReplaced")
    }

    /// Add child views by walking the NativeNode children and matching Yoga child nodes.
    private func addChildren(
        _ children: [NativeNode],
        to parent: NSView,
        yogaParent: YGNodeRef
    ) {
        for (i, child) in children.enumerated() {
            guard let childYoga = YGNodeGetChild(yogaParent, i),
                  let childView = buildNSView(node: child, yogaNode: childYoga) else { continue }
            parent.addSubview(childView)
        }
    }

    // MARK: - Style

    static func translatedFrame(_ frame: CGRect, style: [String: String]) -> CGRect {
        let values = (style["translate"] ?? "none").split(whereSeparator: { $0.isWhitespace }).map(String.init)
        guard !values.isEmpty, values[0] != "none" else { return frame }
        func offset(_ value: String, extent: CGFloat) -> CGFloat {
            if value.hasSuffix("%"), let percent = Double(value.dropLast()) { return extent * percent / 100 }
            return parsePx(value)
        }
        return frame.offsetBy(dx: offset(values[0], extent: frame.width), dy: values.count > 1 ? offset(values[1], extent: frame.height) : 0)
    }

    static func applyStyle(_ style: [String: String], to view: NSView) {
        (view as? StyledTextField)?.applyContentStyle(style)
        (view as? StyledTextareaScrollView)?.applyContentStyle(style)
        (view as? StyledPopUpButton)?.contentStyle = style
        view.wantsLayer = true
        if style["display"] == "contents" { view.clipsToBounds = false; view.layer?.masksToBounds = false }
        view.layer?.backgroundColor = parseColor(style["background-color"] ?? style["background"] ?? "transparent")?.cgColor
        view.layer?.borderColor = parseColor(style["border-color"] ?? "black")?.cgColor
        view.layer?.borderWidth = parsePx(style["border-width"])
        let radius = parsePx(style["border-radius"])
        if let decoration = (view as? FlippedView)?.decoration ?? (view as? StyledTextField)?.decoration ?? (view as? StyledTextareaScrollView)?.decoration { decoration.apply(style) }
        else { view.layer?.cornerRadius = min(max(0, radius), max(0, min(view.bounds.width, view.bounds.height) / 2)) }
        let opacity = CGFloat(Double(style["opacity"] ?? "1") ?? 1)
        if let shared = view as? FlippedView, shared.sharedElementOpacity != nil {
            shared.sharedElementOpacity = opacity
            view.alphaValue = 0
        } else { view.alphaValue = opacity }
        view.isHidden = style["display"] == "none" || style["visibility"] == "hidden" || view.superview is NativeFloatingPlaceholder
        (view as? FlippedView)?.animation.apply(style)
    }

    static func applyTextStyle(_ style: [String: String], to label: NSTextField) {
        label.font = YogaLayoutEngine.resolveFont(style)
        if label is StyledTextField, let placeholder = label.placeholderAttributedString?.string ?? label.placeholderString {
            label.placeholderAttributedString = NSAttributedString(string: placeholder, attributes: [.font: label.font!, .foregroundColor: NSColor.gray])
        }
        label.alignment = style["text-align"] == "center" ? .center : style["text-align"] == "right" ? .right : .left

        if let color = style["color"] {
            if let c = parseColor(color) {
                label.textColor = c
            }
        } else {
            label.textColor = .labelColor
        }
    }

    // MARK: - Parsing

    static func parsePx(_ value: String?) -> CGFloat {
        guard let value = value else { return 0 }
        let trimmed = value.trimmingCharacters(in: .whitespaces)
            .replacingOccurrences(of: "px", with: "")
        return CGFloat(Double(trimmed) ?? 0)
    }

    static func parseColor(_ value: String) -> NSColor? {
        switch value.lowercased() {
        case "transparent": return .clear
        case "black": return .black
        case "white": return .white
        default: break
        }
        guard value.hasPrefix("#") else { return nil }
        var hex = String(value.dropFirst())
        if hex.count == 3 || hex.count == 4 { hex = hex.map { "\($0)\($0)" }.joined() }
        if hex.count == 6 { hex += "ff" }
        guard hex.count == 8, let rgba = UInt64(hex, radix: 16) else { return nil }
        return NSColor(
            srgbRed: CGFloat((rgba >> 24) & 0xFF) / 255.0,
            green: CGFloat((rgba >> 16) & 0xFF) / 255.0,
            blue: CGFloat((rgba >> 8) & 0xFF) / 255.0,
            alpha: CGFloat(rgba & 0xFF) / 255.0
        )
    }
}

// MARK: - Live event helpers (read from $elm.listeners on each invocation)

/// Checkbox/radio dispatch the shared click and change events.
class LiveCheckboxClickHelper: NSObject {
    weak var button: NSButton?
    let jsValue: JSValue

    init(button: NSButton, jsValue: JSValue) {
        self.button = button
        self.jsValue = jsValue
    }

    @objc func handleClick() {
        let isChecked = button?.state == .on
        jsValue.setObject(isChecked, forKeyedSubscript: "checked" as NSString)
        jsValue.forProperty("_dispatchNativeEvent")?.call(withArguments: ["click", [:]])
        jsValue.forProperty("_dispatchNativeEvent")?.call(withArguments: ["change", [:]])
    }
}

/// Reads `$elm.listeners.input` live for text fields.
private func dispatchTextCommand(_ textView: NSTextView, selector: Selector, node: JSValue) -> Bool {
    guard !textView.hasMarkedText() else { return false }
    let key: String
    switch NSStringFromSelector(selector) {
    case "moveUp:": key = "ArrowUp"
    case "moveDown:": key = "ArrowDown"
    case "moveLeft:": key = "ArrowLeft"
    case "moveRight:": key = "ArrowRight"
    case "insertNewline:": key = "Enter"
    case "cancelOperation:": key = "Escape"
    case "insertTab:", "insertBacktab:": key = "Tab"
    default: return false
    }
    let flags = NSApp.currentEvent?.modifierFlags ?? []
    let payload: [String: Any] = ["key": key, "shiftKey": flags.contains(.shift) || NSStringFromSelector(selector) == "insertBacktab:",
                                  "ctrlKey": flags.contains(.control), "altKey": flags.contains(.option), "metaKey": flags.contains(.command)]
    return node.forProperty("_dispatchNativeEvent")?.call(withArguments: ["keydown", payload])?.toBool() ?? false
}

class LiveTextFieldInputDelegate: NSObject, NSTextFieldDelegate {
    let jsValue: JSValue

    init(jsValue: JSValue) {
        self.jsValue = jsValue
    }

    func control(_ control: NSControl, textView: NSTextView, doCommandBy commandSelector: Selector) -> Bool {
        dispatchTextCommand(textView, selector: commandSelector, node: jsValue)
    }

    func controlTextDidBeginEditing(_ obj: Notification) {
        (obj.object as? StyledTextField)?.setFocused(true)
    }

    func controlTextDidEndEditing(_ obj: Notification) {
        (obj.object as? StyledTextField)?.setFocused(false)
    }

    func controlTextDidChange(_ obj: Notification) {
        guard let textField = obj.object as? NSTextField else { return }
        let event: [String: Any] = ["target": ["value": textField.stringValue]]
        jsValue.setValue(textField.stringValue, forProperty: "value")
        let listeners = jsValue.forProperty("listeners")
        for type in ["input", "change"] {
            if let handler = listeners?.forProperty(type), handler.isObject { handler.call(withArguments: [event]) }
        }
    }
}

/// Reads `$elm.listeners.input` live for text views (textarea).
class LiveTextViewInputDelegate: NSObject, NSTextViewDelegate {
    let placeholder: String
    let jsValue: JSValue

    init(placeholder: String, jsValue: JSValue) {
        self.placeholder = placeholder
        self.jsValue = jsValue
    }

    func textView(_ textView: NSTextView, doCommandBy commandSelector: Selector) -> Bool {
        dispatchTextCommand(textView, selector: commandSelector, node: jsValue)
    }

    func textDidChange(_ notification: Notification) {
        guard let textView = notification.object as? NSTextView else { return }
        jsValue.setValue(textView.string, forProperty: "value")
        let event: [String: Any] = ["target": ["value": textView.string]]
        guard let listeners = jsValue.forProperty("listeners"),
              let inputHandler = listeners.forProperty("input"),
              !inputHandler.isUndefined else { return }
        inputHandler.call(withArguments: [event])
    }
}

/// Reads `$elm.listeners.change` live for popup buttons (select).
class LivePopUpButtonChangeHelper: NSObject {
    weak var popUp: NSPopUpButton?
    let jsValue: JSValue

    init(popUp: NSPopUpButton, jsValue: JSValue) {
        self.popUp = popUp
        self.jsValue = jsValue
    }

    @objc func handleChange() {
        let selected = popUp?.selectedItem?.representedObject as? String ?? ""
        jsValue.setValue(selected, forProperty: "value")
        let event: [String: Any] = ["target": ["value": selected]]
        guard let listeners = jsValue.forProperty("listeners"),
              let changeHandler = listeners.forProperty("change"),
              !changeHandler.isUndefined else { return }
        changeHandler.call(withArguments: [event])
    }
}

private final class PlaceholderTextView: NSTextView {
    var placeholder = ""
    var jsNode: JSValue?
    private var focused = false

    override func becomeFirstResponder() -> Bool {
        guard super.becomeFirstResponder() else { return false }
        setFocused(true)
        return true
    }

    override func resignFirstResponder() -> Bool {
        guard super.resignFirstResponder() else { return false }
        setFocused(false)
        return true
    }

    private func setFocused(_ value: Bool) {
        guard focused != value else { return }
        focused = value
        jsNode?.forProperty("_setStyleState")?.call(withArguments: ["focus", value])
        jsNode?.forProperty("_setStyleState")?.call(withArguments: ["focus-visible", value])
        jsNode?.forProperty("_dispatchNativeEvent")?.call(withArguments: [value ? "focus" : "blur", [:]])
    }

    override func draw(_ dirtyRect: NSRect) {
        super.draw(dirtyRect)
        if string.isEmpty && !placeholder.isEmpty {
            (placeholder as NSString).draw(at: NSPoint(x: textContainerInset.width, y: textContainerInset.height), withAttributes: [.font: font ?? NSFont.systemFont(ofSize: 14), .foregroundColor: NSColor.gray])
        }
    }
    override var string: String {
        didSet { needsDisplay = true }
    }
}

private final class StyledTextareaScrollView: NSScrollView {
    lazy var decoration = NativeViewDecoration(view: self)

    override func setFrameSize(_ newSize: NSSize) {
        super.setFrameSize(newSize)
        decoration.updateFrame()
    }

    func applyContentStyle(_ style: [String: String]) {
        guard let text = documentView as? NSTextView else { return }
        text.textContainerInset = NSSize(width: NativeViewRenderer.parsePx(style["padding-left"]), height: NativeViewRenderer.parsePx(style["padding-top"]))
        text.font = YogaLayoutEngine.resolveFont(style)
        text.textColor = NativeViewRenderer.parseColor(style["color"] ?? "#18181b")
        text.needsDisplay = true
    }

    override func draw(_ dirtyRect: NSRect) {
        super.draw(dirtyRect)
        guard let layer = layer, layer.borderWidth > 0, let color = layer.borderColor else { return }
        NSColor(cgColor: color)?.setStroke()
        let path = NSBezierPath(roundedRect: bounds.insetBy(dx: layer.borderWidth / 2, dy: layer.borderWidth / 2), xRadius: layer.cornerRadius, yRadius: layer.cornerRadius)
        path.lineWidth = layer.borderWidth
        path.stroke()
    }

    override func tile() {
        super.tile()
        let border = layer?.borderWidth ?? 0
        contentView.frame = contentView.frame.insetBy(dx: border, dy: border)
    }
}

/// Keep AppKit's menu, keyboard handling and accessibility while class styles paint the trigger.
private final class StyledPopUpButton: NSPopUpButton {
    var contentStyle: [String: String] = [:]

    override func draw(_ dirtyRect: NSRect) {
        let font = YogaLayoutEngine.resolveFont(contentStyle)
        let color = NativeViewRenderer.parseColor(contentStyle["color"] ?? "#18181b") ?? NSColor.labelColor
        let lineHeight = ceil(font.ascender - font.descender + font.leading)
        let left = NativeViewRenderer.parsePx(contentStyle["padding-left"])
        let textRect = NSRect(x: left, y: (bounds.height - lineHeight) / 2, width: max(0, bounds.width - left - 30), height: lineHeight)
        ((titleOfSelectedItem ?? "") as NSString).draw(in: textRect, withAttributes: [.font: font, .foregroundColor: color])
        color.setStroke()
        let arrow = NSBezierPath()
        let direction: CGFloat = isFlipped ? 1 : -1
        arrow.move(to: NSPoint(x: bounds.maxX - 19, y: bounds.midY - 2 * direction))
        arrow.line(to: NSPoint(x: bounds.maxX - 15, y: bounds.midY + 2 * direction))
        arrow.line(to: NSPoint(x: bounds.maxX - 11, y: bounds.midY - 2 * direction))
        arrow.lineWidth = 1
        arrow.stroke()
    }
}
