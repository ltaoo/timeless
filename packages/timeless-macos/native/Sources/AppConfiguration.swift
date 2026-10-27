import Cocoa

struct AppConfiguration {
    var width: CGFloat = 800
    var height: CGFloat = 560
    var minWidth: CGFloat = 400
    var minHeight: CGFloat = 300
    var resizable = true

    init(data: Data? = nil) {
        guard let data = data,
              let config = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let window = config["window"] as? [String: Any] else { return }
        func size(_ key: String, _ fallback: CGFloat) -> CGFloat {
            guard let value = window[key] as? NSNumber,
                  value.doubleValue.isFinite, value.doubleValue > 0, value.doubleValue <= 16384 else { return fallback }
            return CGFloat(value.doubleValue)
        }
        width = size("width", width)
        height = size("height", height)
        minWidth = min(size("minWidth", minWidth), width)
        minHeight = min(size("minHeight", minHeight), height)
        resizable = window["resizable"] as? Bool ?? true
    }

    static func load(bundle: Bundle = .main) -> AppConfiguration {
        AppConfiguration(data: bundle.url(forResource: "tm", withExtension: "json").flatMap { try? Data(contentsOf: $0) })
    }

    static func devScript(arguments: [String], directory: String) -> String? {
        guard let index = arguments.firstIndex(of: "--dev") else { return nil }
        if arguments.indices.contains(index + 1), !arguments[index + 1].hasPrefix("--") {
            return URL(fileURLWithPath: arguments[index + 1], relativeTo: URL(fileURLWithPath: directory + "/")).standardized.path
        }
        return (directory as NSString).appendingPathComponent("dist/app.js")
    }
}
