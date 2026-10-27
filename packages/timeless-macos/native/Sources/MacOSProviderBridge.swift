import Foundation
import JavaScriptCore

/// All JavaScript callbacks and task registries stay on the JavaScriptCore main thread.
final class MacOSProviderBridge: NSObject, URLSessionWebSocketDelegate {
    private weak var context: JSContext?
    private let defaults: UserDefaults
    private let configuration: URLSessionConfiguration
    private let storagePrefix = "timeless.storage."
    private var session: URLSession?
    private var nextID = 0
    private var generation = 0
    private var requests: [Int: URLSessionDataTask] = [:]
    private var sockets: [Int: (task: URLSessionWebSocketTask, callback: JSValue)] = [:]

    init(context: JSContext, defaults: UserDefaults = .standard, configuration: URLSessionConfiguration = .default) {
        self.context = context
        self.defaults = defaults
        self.configuration = configuration
        super.init()
        install(context)
    }

    func reset() {
        generation += 1
        for task in requests.values { task.cancel() }
        requests.removeAll()
        sockets.removeAll()
        session?.invalidateAndCancel()
        session = nil
    }

    private func activeSession() -> URLSession {
        if let session = session { return session }
        configuration.timeoutIntervalForResource = .greatestFiniteMagnitude
        let value = URLSession(configuration: configuration, delegate: self, delegateQueue: .main)
        session = value
        return value
    }

    private func identifier() -> Int { nextID += 1; return nextID }

    private func install(_ context: JSContext) {
        context.evaluateScript("globalThis.__timeless_macos = {}")
        let target = context.objectForKeyedSubscript("__timeless_macos")!
        let storage: @convention(block) (String, String, String) -> AnyObject = { [weak self] operation, key, value in
            guard let self = self else { return NSNull() }
            let name = self.storagePrefix + key
            switch operation {
            case "get": return self.defaults.string(forKey: name) as NSString? ?? NSNull()
            case "set": self.defaults.set(value, forKey: name)
            case "remove": self.defaults.removeObject(forKey: name)
            case "clear":
                for key in self.defaults.dictionaryRepresentation().keys where key.hasPrefix(self.storagePrefix) {
                    self.defaults.removeObject(forKey: key)
                }
            default:
                self.context?.exception = JSValue(newErrorFromMessage: "Unknown storage operation", in: self.context)
            }
            return NSNull()
        }
        let http: @convention(block) (JSValue, JSValue) -> Int = { [weak self] options, callback in
            self?.http(options.toDictionary() as? [String: Any] ?? [:], callback: callback) ?? 0
        }
        let cancelHttp: @convention(block) (Int) -> Void = { [weak self] id in self?.requests[id]?.cancel() }
        let openSocket: @convention(block) (JSValue, JSValue) -> Int = { [weak self] options, callback in
            self?.openSocket(options.toDictionary() as? [String: Any] ?? [:], callback: callback) ?? 0
        }
        let sendSocket: @convention(block) (Int, JSValue, JSValue) -> Void = { [weak self] id, payload, callback in
            self?.sendSocket(id, payload: payload.toDictionary() as? [String: Any] ?? [:], callback: callback)
        }
        let closeSocket: @convention(block) (Int, Int, String) -> Void = { [weak self] id, code, reason in
            guard let self = self, let socket = self.sockets[id] else { return }
            guard (code == 1000 || (3000...4999).contains(code)), reason.utf8.count <= 123,
                  let closeCode = URLSessionWebSocketTask.CloseCode(rawValue: code) else {
                self.context?.exception = JSValue(newErrorFromMessage: "Invalid WebSocket close code or reason", in: self.context)
                return
            }
            socket.task.cancel(with: closeCode, reason: reason.data(using: .utf8))
        }
        target.setObject(storage, forKeyedSubscript: "storage" as NSString)
        target.setObject(http, forKeyedSubscript: "http" as NSString)
        target.setObject(cancelHttp, forKeyedSubscript: "cancelHttp" as NSString)
        target.setObject(openSocket, forKeyedSubscript: "openSocket" as NSString)
        target.setObject(sendSocket, forKeyedSubscript: "sendSocket" as NSString)
        target.setObject(closeSocket, forKeyedSubscript: "closeSocket" as NSString)
        installCancellation(context)
    }

    private func request(_ options: [String: Any], schemes: Set<String>) throws -> URLRequest {
        guard let raw = options["url"] as? String, let url = URL(string: raw),
              schemes.contains(url.scheme?.lowercased() ?? ""), let host = url.host, !host.isEmpty else {
            throw providerError("Invalid network URL")
        }
        var request = URLRequest(url: url)
        for (key, value) in options["headers"] as? [String: String] ?? [:] {
            guard key.range(of: "\\A[!#$%&'*+.^_`|~0-9A-Za-z-]+\\z", options: .regularExpression) != nil,
                  value.rangeOfCharacter(from: .newlines) == nil else { throw providerError("Invalid HTTP header") }
            request.setValue(value, forHTTPHeaderField: key)
        }
        return request
    }

    private func providerError(_ message: String) -> NSError {
        NSError(domain: "Timeless.ProviderMacOS", code: 1, userInfo: [NSLocalizedDescriptionKey: message])
    }

    private func http(_ options: [String: Any], callback: JSValue) -> Int {
        let id = identifier()
        do {
            var request = try request(options, schemes: ["http", "https"])
            guard let method = options["method"] as? String,
                  ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"].contains(method) else { throw providerError("Invalid HTTP method") }
            request.httpMethod = method
            request.httpBody = (options["body"] as? String)?.data(using: .utf8)
            request.timeoutInterval = .greatestFiniteMagnitude // Deadlines and cancellation belong to the JS provider.
            let cache = options["cache"] as? String
            if cache == "only-if-cached" || cache == "force-cache" {
                if let cached = configuration.urlCache?.cachedResponse(for: request), let response = cached.response as? HTTPURLResponse {
                    callback.call(withArguments: [["status": response.statusCode, "body": String(decoding: cached.data, as: UTF8.self)]])
                    return id
                }
                if cache == "only-if-cached" { throw providerError("No cached HTTP response") }
            }
            switch cache {
            case "no-store", "reload", "no-cache": request.cachePolicy = .reloadIgnoringLocalCacheData
            case "force-cache": request.cachePolicy = .returnCacheDataElseLoad
            case "only-if-cached": request.cachePolicy = .returnCacheDataDontLoad
            default: break
            }
            let transport: URLSession
            if cache == "no-store" {
                let uncached = configuration.copy() as! URLSessionConfiguration
                uncached.urlCache = nil
                uncached.timeoutIntervalForResource = .greatestFiniteMagnitude
                transport = URLSession(configuration: uncached)
            } else { transport = activeSession() }
            let task = transport.dataTask(with: request) { [weak self] data, response, error in
                if cache == "no-store" { transport.finishTasksAndInvalidate() }
                DispatchQueue.main.async {
                    guard let self = self, self.requests.removeValue(forKey: id) != nil else { return }
                    if let error = error { callback.call(withArguments: [["error": error.localizedDescription]]); return }
                    guard let response = response as? HTTPURLResponse else {
                        callback.call(withArguments: [["error": "Missing HTTP response"]]); return
                    }
                    callback.call(withArguments: [["status": response.statusCode, "body": String(decoding: data ?? Data(), as: UTF8.self)]])
                }
            }
            requests[id] = task
            task.resume()
        } catch { callback.call(withArguments: [["error": error.localizedDescription]]) }
        return id
    }

    private func openSocket(_ options: [String: Any], callback: JSValue) -> Int {
        let id = identifier()
        do {
            var request = try request(options, schemes: ["ws", "wss"])
            var components = URLComponents(url: request.url!, resolvingAgainstBaseURL: false)!
            let query = options["query"] as? [String: String] ?? [:]
            var items = (components.queryItems ?? []).filter { query[$0.name] == nil }
            items += query.keys.sorted().map { URLQueryItem(name: $0, value: query[$0]) }
            if !items.isEmpty { components.queryItems = items }
            request.url = components.url
            let protocols = options["protocols"] as? [String] ?? []
            guard Set(protocols).count == protocols.count,
                  protocols.allSatisfy({ $0.range(of: "\\A[!#$%&'*+.^_`|~0-9A-Za-z-]+\\z", options: .regularExpression) != nil }) else { throw providerError("Invalid WebSocket protocols") }
            if !protocols.isEmpty { request.setValue(protocols.joined(separator: ", "), forHTTPHeaderField: "Sec-WebSocket-Protocol") }
            let task = activeSession().webSocketTask(with: request)
            sockets[id] = (task, callback)
            task.resume()
        } catch {
            callback.call(withArguments: [["type": "error", "error": error.localizedDescription]])
            callback.call(withArguments: [["type": "close", "code": 1006, "reason": error.localizedDescription, "clean": false]])
        }
        return id
    }

    private func sendSocket(_ id: Int, payload: [String: Any], callback: JSValue) {
        guard let socket = sockets[id] else { callback.call(withArguments: ["WebSocket 未连接"]); return }
        let message: URLSessionWebSocketTask.Message
        if let text = payload["text"] as? String { message = .string(text) }
        else if let bytes = payload["bytes"] as? [NSNumber], bytes.allSatisfy({ $0.doubleValue >= 0 && $0.doubleValue <= 255 && $0.doubleValue.rounded() == $0.doubleValue }) {
            message = .data(Data(bytes.map { $0.uint8Value }))
        } else { callback.call(withArguments: ["Invalid WebSocket message"]); return }
        let generation = generation
        socket.task.send(message) { [weak self] error in
            DispatchQueue.main.async {
                guard self?.generation == generation else { return }
                callback.call(withArguments: [error.map { $0.localizedDescription as Any } ?? NSNull()])
            }
        }
    }

    private func receive(_ id: Int) {
        guard let socket = sockets[id] else { return }
        socket.task.receive { [weak self] result in
            DispatchQueue.main.async {
                guard let self = self, let socket = self.sockets[id] else { return }
                switch result {
                case .success(.string(let text)): socket.callback.call(withArguments: [["type": "message", "text": text]])
                case .success(.data(let data)): socket.callback.call(withArguments: [["type": "message", "bytes": Array(data)]])
                case .success: break
                case .failure(let error):
                    if socket.task.closeCode != .invalid {
                        self.finishSocket(id, code: socket.task.closeCode.rawValue, reason: socket.task.closeReason.flatMap { String(data: $0, encoding: .utf8) } ?? "", clean: true)
                    } else {
                        socket.callback.call(withArguments: [["type": "error", "error": error.localizedDescription]])
                        self.finishSocket(id, code: 1006, reason: error.localizedDescription, clean: false)
                    }
                    return
                }
                self.receive(id)
            }
        }
    }

    private func finishSocket(_ id: Int, code: Int, reason: String, clean: Bool) {
        guard let socket = sockets.removeValue(forKey: id) else { return }
        socket.callback.call(withArguments: [["type": "close", "code": code, "reason": reason, "clean": clean]])
    }

    func urlSession(_ session: URLSession, webSocketTask: URLSessionWebSocketTask, didOpenWithProtocol protocol: String?) {
        guard let (id, socket) = sockets.first(where: { $0.value.task === webSocketTask }) else { return }
        socket.callback.call(withArguments: [["type": "open"]])
        receive(id)
    }

    func urlSession(_ session: URLSession, webSocketTask: URLSessionWebSocketTask, didCloseWith closeCode: URLSessionWebSocketTask.CloseCode, reason: Data?) {
        guard let id = sockets.first(where: { $0.value.task === webSocketTask })?.key else { return }
        finishSocket(id, code: closeCode.rawValue, reason: reason.flatMap { String(data: $0, encoding: .utf8) } ?? "", clean: true)
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
        guard let id = sockets.first(where: { $0.value.task === task })?.key else { return }
        if let error = error {
            sockets[id]?.callback.call(withArguments: [["type": "error", "error": error.localizedDescription]])
        }
        finishSocket(id, code: 1006, reason: error?.localizedDescription ?? "WebSocket closed", clean: false)
    }

    private func installCancellation(_ context: JSContext) {
        context.evaluateScript("""
            if (typeof globalThis.AbortController === 'undefined') {
                globalThis.AbortSignal = class AbortSignal {
                    constructor() { this.aborted = false; this.reason = undefined; this.onabort = null; this.listeners = new Map(); }
                    addEventListener(type, listener, options) {
                        if (type === 'abort' && listener) this.listeners.set(listener, !!options?.once);
                    }
                    removeEventListener(type, listener) { if (type === 'abort') this.listeners.delete(listener); }
                    throwIfAborted() { if (this.aborted) throw this.reason; }
                    static abort(reason) { const controller = new AbortController(); controller.abort(reason); return controller.signal; }
                };
                globalThis.AbortController = class AbortController {
                    constructor() { this.signal = new AbortSignal(); }
                    abort(reason) {
                        const signal = this.signal;
                        if (signal.aborted) return;
                        signal.aborted = true;
                        signal.reason = reason === undefined ? Object.assign(new Error('This operation was aborted'), {name: 'AbortError'}) : reason;
                        const event = {type: 'abort', target: signal};
                        try { signal.onabort?.call(signal, event); } catch (error) { globalThis.console?.error(error); }
                        for (const [listener, once] of [...signal.listeners]) {
                            if (!signal.listeners.has(listener)) continue;
                            if (once) signal.listeners.delete(listener);
                            try {
                                if (typeof listener === 'function') listener.call(signal, event);
                                else listener.handleEvent(event);
                            } catch (error) { globalThis.console?.error(error); }
                        }
                    }
                };
            }
        """)
    }
}
