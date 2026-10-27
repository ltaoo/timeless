import Foundation
import JavaScriptCore
import XCTest
@testable import TimelessMacOS

final class MacOSProviderTests: XCTestCase {
    func testStoragePersistenceIsolationAndCancellationSignal() throws {
        let name = "timeless-provider-test-\(UUID().uuidString)"
        let defaults = try XCTUnwrap(UserDefaults(suiteName: name))
        defer { defaults.removePersistentDomain(forName: name) }
        defaults.set("keep", forKey: "unrelated-setting")
        let context = try XCTUnwrap(JSContext())
        let provider = MacOSProviderBridge(context: context, defaults: defaults)
        context.evaluateScript("__timeless_macos.storage('set', 'example', '中文');")
        XCTAssertEqual(defaults.string(forKey: "timeless.storage.example"), "中文")
        let nextContext = try XCTUnwrap(JSContext())
        let nextProvider = MacOSProviderBridge(context: nextContext, defaults: try XCTUnwrap(UserDefaults(suiteName: name)))
        defer { provider.reset(); nextProvider.reset() }
        XCTAssertEqual(nextContext.evaluateScript("__timeless_macos.storage('get', 'example', '')")?.toString(), "中文")
        context.evaluateScript("__timeless_macos.storage('clear', '', '')")
        XCTAssertNil(defaults.string(forKey: "timeless.storage.example"))
        XCTAssertEqual(defaults.string(forKey: "unrelated-setting"), "keep")
        XCTAssertTrue(context.evaluateScript("__timeless_macos.storage('get', 'missing', '') === null")?.toBool() == true)
        XCTAssertTrue(context.evaluateScript("""
            (() => {
                const controller = new AbortController(); let calls = 0;
                const removed = () => { calls += 100; };
                controller.signal.addEventListener('abort', removed);
                controller.signal.removeEventListener('abort', removed);
                controller.signal.addEventListener('abort', () => { throw new Error('listener failure'); });
                controller.signal.addEventListener('abort', () => calls++, {once: true});
                controller.abort(); controller.abort('again');
                let threw = false;
                try { controller.signal.throwIfAborted(); } catch(error) { threw = error.name === 'AbortError'; }
                return calls === 1 && controller.signal.aborted && threw && AbortSignal.abort('reason').reason === 'reason';
            })()
        """)?.toBool() == true)
        XCTAssertNil(context.exception)
    }

    func testInvalidNetworkInputsReturnErrors() throws {
        let context = try XCTUnwrap(JSContext())
        let provider = MacOSProviderBridge(context: context)
        defer { provider.reset() }
        context.evaluateScript("""
            var errors = [];
            __timeless_macos.http({url:'file:///etc/hosts',method:'GET'}, value => errors.push(value));
            __timeless_macos.http({url:'http://127.0.0.1',method:'GET',headers:{'X-Test':'a'+String.fromCharCode(13,10)+'b'}}, value => errors.push(value));
            __timeless_macos.http({url:'http://127.0.0.1',method:'GET',headers:{['X-Test'+String.fromCharCode(10)]:'value'}}, value => errors.push(value));
            __timeless_macos.openSocket({url:'https://example.com'}, value => errors.push(value));
        """)
        XCTAssertEqual(context.evaluateScript("errors.filter(value => value.error).length")?.toInt32(), 4)
        XCTAssertNil(context.exception)
    }

    func testBuiltProviderWithLocalHTTPAndWebSocketServer() throws {
        let repository = URL(fileURLWithPath: #filePath).deletingLastPathComponent().appendingPathComponent("../../../..").standardizedFileURL
        let providerDirectory = repository.appendingPathComponent("packages/provider-macos")
        let files = [repository.appendingPathComponent("packages/timeless/dist/timeless.umd.min.js"), providerDirectory.appendingPathComponent("dist/timeless.provider-macos.umd.min.js"), providerDirectory.appendingPathComponent("tests/native.js")]
        guard files.allSatisfy({ FileManager.default.fileExists(atPath: $0.path) }) else { throw XCTSkip("Build timeless and provider-macos first") }
        let server = try LocalProviderExampleServer()
        defer { server.stop() }
        let port = server.port
        let runtime = JSBridge(devScriptPath: files[2].path)
        runtime.run()
        defer { withExtendedLifetime(runtime) {} }
        let context = try XCTUnwrap(runtime.rootElmJSValue?.context)
        let name = "timeless-provider-integration-\(UUID().uuidString)"
        let defaults = try XCTUnwrap(UserDefaults(suiteName: name))
        let provider = MacOSProviderBridge(context: context, defaults: defaults)
        defer { provider.reset(); defaults.removePersistentDomain(forName: name) }
        var exception: String?
        context.exceptionHandler = { _, error in exception = error?.toString() }
        for file in files.prefix(2) { context.evaluateScript(try String(contentsOf: file, encoding: .utf8), withSourceURL: file) }
        XCTAssertNil(exception)
        let done = expectation(description: "Native provider HTTP/WS round-trips")
        var failure: String?
        let complete: @convention(block) (JSValue) -> Void = { error in
            if !error.isNull && !error.isUndefined { failure = error.toString() }
            done.fulfill()
        }
        context.setObject(complete, forKeyedSubscript: "providerTestComplete" as NSString)
        context.evaluateScript("verify_provider('http://127.0.0.1:\(port)').then(() => providerTestComplete(null), error => providerTestComplete(String(error) + ' | ' + error.stack))")
        wait(for: [done], timeout: 15)
        XCTAssertNil(failure)
        XCTAssertNil(exception)

        context.evaluateScript("var lateCallbacks = 0; __timeless_macos.http({url:'http://127.0.0.1:\(port)/slow',method:'GET'}, () => lateCallbacks++);")
        provider.reset()
        RunLoop.main.run(until: Date().addingTimeInterval(0.3))
        XCTAssertEqual(context.evaluateScript("lateCallbacks")?.toInt32(), 0, "Reload must discard callbacks from the previous JS application")
    }
}
