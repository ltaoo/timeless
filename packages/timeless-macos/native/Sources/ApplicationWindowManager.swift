import Cocoa

final class ApplicationWindowManager: NSObject, NSWindowDelegate {
    struct Entry {
        let window: NSWindow
        let controller: RootViewController
        let context: [String: Any]
    }
    private(set) var entries: [String: Entry] = [:]
    let templates: [[String: Any]]
    let title: String
    let devScriptPath: String?

    init(config: [String: Any] = ApplicationWindowManager.loadConfiguration(), devScriptPath: String? = nil) {
        let app = config["app"] as? [String: Any] ?? [:]
        title = app["title"] as? String ?? Bundle.main.object(forInfoDictionaryKey: "CFBundleDisplayName") as? String ?? "Timeless macOS"
        templates = app["windows"] as? [[String: Any]] ?? [(config["window"] as? [String: Any] ?? [:]).merging(["label": "main", "create": true]) { _, new in new }]
        self.devScriptPath = devScriptPath
    }

    static func loadConfiguration() -> [String: Any] {
        guard let url = Bundle.main.url(forResource: "tm", withExtension: "json"), let data = try? Data(contentsOf: url) else { return [:] }
        return (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] ?? [:]
    }

    func start() throws {
        for template in templates where template["create"] as? Bool ?? true {
            let label = template["label"] as? String ?? "main"
            try show(template.merging(["id": label, "template": label, "params": [:]]) { _, new in new })
        }
    }

    func request(_ action: String, _ json: String) -> String {
        do {
            guard let data = json.data(using: .utf8), let input = try JSONSerialization.jsonObject(with: data) as? [String: Any],
                  let id = input["id"] as? String else { throw failure("Invalid window request") }
            var value: Any = NSNull()
            switch action {
            case "get": value = entries[id]?.context ?? NSNull() as Any
            case "show": try show(input)
            case "focus":
                guard let entry = entries[id] else { throw failure("Window is not open: \(id)") }
                entry.window.deminiaturize(nil)
                entry.window.makeKeyAndOrderFront(nil)
            case "close":
                guard let entry = entries[id] else { throw failure("Window is not open: \(id)") }
                // The JS caller must return before its own runtime can be released.
                DispatchQueue.main.async { entry.window.close() }
            default: throw failure("Unknown window action: \(action)")
            }
            return encode(["value": value])
        } catch { return encode(["error": error.localizedDescription]) }
    }

    func show(_ input: [String: Any]) throws {
        guard let id = input["id"] as? String, id.range(of: "^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$", options: .regularExpression) != nil,
              let name = input["template"] as? String,
              let template = templates.first(where: { ($0["label"] as? String ?? "main") == name }),
              let params = input["params"] as? [String: Any], JSONSerialization.isValidJSONObject(params) else { throw failure("Invalid window options or template") }
        if let entry = entries[id] {
            entry.window.deminiaturize(nil)
            entry.window.makeKeyAndOrderFront(nil)
            return
        }
        let options = template.merging(input) { _, new in new }
        let config = AppConfiguration(data: try JSONSerialization.data(withJSONObject: ["window": options]))
        for (key, fallback) in [("width", 800), ("height", 560), ("minWidth", min(Int(config.width), 400)), ("minHeight", min(Int(config.height), 300))] {
            if let value = options[key], !(value is NSNumber) { throw failure("Invalid window \(key)") }
            let number = options[key] as? NSNumber ?? NSNumber(value: fallback)
            guard CFGetTypeID(number) != CFBooleanGetTypeID(), number.doubleValue.rounded() == number.doubleValue, number.doubleValue > 0, number.doubleValue <= 16384 else { throw failure("Invalid window \(key)") }
        }
        if let minimum = options["minWidth"] as? Double, minimum > config.width { throw failure("Invalid minimum width") }
        if let minimum = options["minHeight"] as? Double, minimum > config.height { throw failure("Invalid minimum height") }
        let context: [String: Any] = ["id": id, "template": name, "params": params]
        let controller = RootViewController(devScriptPath: devScriptPath, windowContext: context, windowManager: self)
        var style: NSWindow.StyleMask = [.titled, .closable, .miniaturizable]
        if config.resizable { style.insert(.resizable) }
        let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: config.width, height: config.height), styleMask: style, backing: .buffered, defer: false)
        window.isReleasedWhenClosed = false
        window.identifier = NSUserInterfaceItemIdentifier(id)
        window.title = (options["title"] as? String ?? title) + (devScriptPath == nil ? "" : " [DEV]")
        window.contentMinSize = NSSize(width: config.minWidth, height: config.minHeight)
        window.delegate = self
        entries[id] = Entry(window: window, controller: controller, context: context)
        window.contentViewController = controller
        window.setContentSize(NSSize(width: config.width, height: config.height))
        guard controller.isApplicationReady else {
            let errors = controller.applicationErrors.joined(separator: "\n")
            controller.disposeApplication()
            entries.removeValue(forKey: id)
            window.contentViewController = nil
            window.close()
            throw failure("Window failed to render: \(errors)")
        }
        window.center()
        window.makeKeyAndOrderFront(nil)
    }

    func windowWillClose(_ notification: Notification) {
        guard let window = notification.object as? NSWindow, let id = window.identifier?.rawValue,
              let entry = entries.removeValue(forKey: id) else { return }
        entry.controller.disposeApplication()
        window.contentViewController = nil
        for other in Array(entries.values) { other.controller.windowClosed(id) }
    }

    private func failure(_ message: String) -> NSError { NSError(domain: "TimelessWindow", code: 1, userInfo: [NSLocalizedDescriptionKey: message]) }
    private func encode(_ value: [String: Any]) -> String { String(data: try! JSONSerialization.data(withJSONObject: value), encoding: .utf8)! }
}
