import Foundation
import JavaScriptCore
import Darwin

private final class NativeRPCLibrary {
    typealias Call = @convention(c) (UnsafePointer<CChar>?) -> UnsafeMutablePointer<CChar>?
    typealias Free = @convention(c) (UnsafeMutablePointer<CChar>?) -> Void
    let call: Call
    let free: Free

    init(path: String) throws {
        guard let handle = dlopen(path, RTLD_NOW | RTLD_LOCAL) else {
            throw NSError(domain: "Timeless.RPC", code: 1, userInfo: [NSLocalizedDescriptionKey: String(cString: dlerror())])
        }
        // Go's runtime has background threads; keep its library loaded for the process lifetime.
        guard let call = dlsym(handle, "timeless_rpc_call"), let free = dlsym(handle, "timeless_rpc_free") else {
            throw NSError(domain: "Timeless.RPC", code: 2, userInfo: [NSLocalizedDescriptionKey: "RPC library must export timeless_rpc_call and timeless_rpc_free"])
        }
        self.call = unsafeBitCast(call, to: Call.self)
        self.free = unsafeBitCast(free, to: Free.self)
    }

    func request(_ input: String) -> String? {
        guard let output = input.withCString({ call($0) }) else { return nil }
        defer { free(output) }
        return String(validatingUTF8: output)
    }
}

final class NativeRPCBridge {
    private let path: String
    private let queue = DispatchQueue(label: "timeless.rpc", qos: .userInitiated)
    private var library: NativeRPCLibrary?
    private var callbacks: [Int: JSValue] = [:]
    private var nextID = 0

    init(context: JSContext, libraryPath: String? = nil) {
        path = libraryPath ?? Bundle.main.bundleURL.appendingPathComponent("Contents/Frameworks/libtimeless_rpc.dylib").path
        let request: @convention(block) (String, JSValue) -> Void = { [weak self] input, callback in
            self?.request(input, callback: callback)
        }
        context.setObject(request, forKeyedSubscript: "__nativeBridge_rpc" as NSString)
    }

    func reset() {
        callbacks.removeAll()
    }

    private func request(_ input: String, callback: JSValue) {
        do {
            guard !input.utf8.contains(0), input.utf8.count <= 1_048_576 else {
                throw NSError(domain: "Timeless.RPC", code: 3, userInfo: [NSLocalizedDescriptionKey: "Invalid RPC request size or embedded NUL"])
            }
            nextID += 1
            let id = nextID
            callbacks[id] = callback
            queue.async { [weak self] in
                guard let self else { return }
                // Loading a backend also starts its runtime; keep that work off the UI thread.
                let result = Result { () throws -> String? in
                    if self.library == nil { self.library = try NativeRPCLibrary(path: self.path) }
                    return self.library!.request(input)
                }
                DispatchQueue.main.async { [weak self] in
                    guard let callback = self?.callbacks.removeValue(forKey: id) else { return }
                    switch result {
                    case .success(let output):
                        callback.call(withArguments: [output as Any? ?? NSNull(), output == nil ? "Invalid RPC response" as Any : NSNull()])
                    case .failure(let error):
                        callback.call(withArguments: [NSNull(), error.localizedDescription])
                    }
                }
            }
        } catch {
            callback.call(withArguments: [NSNull(), error.localizedDescription])
        }
    }
}
