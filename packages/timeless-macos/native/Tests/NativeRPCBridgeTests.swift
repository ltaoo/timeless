import Foundation
import AppKit
import JavaScriptCore
import XCTest
@testable import TimelessMacOS

final class NativeRPCBridgeTests: XCTestCase {
    private var repository: URL {
        URL(fileURLWithPath: #filePath).deletingLastPathComponent().appendingPathComponent("../../../..").standardizedFileURL
    }

    func testMissingLibraryReturnsAnError() throws {
        let context = try XCTUnwrap(JSContext())
        let bridge = NativeRPCBridge(context: context, libraryPath: "/missing/timeless-rpc.dylib")
        defer { withExtendedLifetime(bridge) {} }
        let done = expectation(description: "Asynchronous loader failure")
        let complete: @convention(block) () -> Void = { done.fulfill() }
        context.setObject(complete, forKeyedSubscript: "complete" as NSString)
        context.evaluateScript("var failure; __nativeBridge_rpc('{}', (output, error) => { failure = error; complete(); });")
        XCTAssertTrue(context.evaluateScript("failure === undefined")?.toBool() == true)
        wait(for: [done], timeout: 5)
        XCTAssertTrue(context.evaluateScript("failure.includes('timeless-rpc.dylib')")?.toBool() == true)
        XCTAssertNil(context.exception)
    }

    func testGoRoundTripAndReset() throws {
        try checkRoundTripAndReset(backend: "go", label: "Go")
    }

    func testSwiftRoundTripAndReset() throws {
        try checkRoundTripAndReset(backend: "swift", label: "Swift")
    }

    func testRustRoundTripAndReset() throws {
        try checkRoundTripAndReset(backend: "rust", label: "Rust")
    }

    private func checkRoundTripAndReset(backend: String, label: String) throws {
        let library = repository.appendingPathComponent("apps/xiaoxunrss/build/\(backend)-rpc/libtimeless_rpc.dylib").path
        guard FileManager.default.fileExists(atPath: library) else { throw XCTSkip("Run pnpm --filter @timeless/xiaoxunrss build:macos:\(backend) first") }
        let context = try XCTUnwrap(JSContext())
        let bridge = NativeRPCBridge(context: context, libraryPath: library)
        defer { bridge.reset() }
        let done = expectation(description: "JS → Swift → \(label) → JS")
        let complete: @convention(block) (String, Bool) -> Void = { json, mainThread in
            XCTAssertTrue(mainThread)
            let data = try? JSONSerialization.jsonObject(with: Data(json.utf8)) as? [String: Any]
            let result = data?["result"] as? [String: Any]
            let articles = result?["articles"] as? [[String: Any]]
            XCTAssertEqual(articles?.count, 60)
            XCTAssertEqual(articles?.first?["title"] as? String, "\(label) RPC 示例文章 1")
            done.fulfill()
        }
        let isMain: @convention(block) () -> Bool = { Thread.isMainThread }
        context.setObject(complete, forKeyedSubscript: "complete" as NSString)
        context.setObject(isMain, forKeyedSubscript: "isMain" as NSString)
        context.evaluateScript("__nativeBridge_rpc(JSON.stringify({method:'reader.snapshot'}), (output, error) => { if (error) throw Error(error); complete(output, isMain()); });")
        wait(for: [done], timeout: 5)
        context.evaluateScript("var late = 0; __nativeBridge_rpc(JSON.stringify({method:'reader.snapshot'}), () => late++);")
        bridge.reset()
        RunLoop.main.run(until: Date().addingTimeInterval(0.1))
        XCTAssertEqual(context.evaluateScript("late")?.toInt32(), 0)
        XCTAssertNil(context.exception)
    }

    func testGoApplicationLoadsMainAndArticleWindows() throws {
        try checkApplication(backend: "go", label: "Go")
    }

    func testSwiftApplicationLoadsMainAndArticleWindows() throws {
        try checkApplication(backend: "swift", label: "Swift")
    }

    func testRustApplicationLoadsMainAndArticleWindows() throws {
        try checkApplication(backend: "rust", label: "Rust")
    }

    private func checkApplication(backend: String, label: String) throws {
        let app = repository.appendingPathComponent("apps/xiaoxunrss/build/小讯-\(label)RPC.app/Contents")
        let bundle = app.appendingPathComponent("Resources/app.js").path
        let library = app.appendingPathComponent("Frameworks/libtimeless_rpc.dylib").path
        guard FileManager.default.fileExists(atPath: bundle) else { throw XCTSkip("Build the macOS \(label) example first") }
        _ = NSApplication.shared
        let manager = ApplicationWindowManager(config: [:])
        for template in ["main", "article"] {
            let runtime = JSBridge(devScriptPath: bundle, windowContext: ["id": template, "template": template, "params": ["article_id": "\(backend)-article-12"]], windowManager: manager, rpcLibraryPath: library)
            let renderer = NativeViewRenderer(bridge: runtime)
            runtime.onRender = { _ = renderer.render($0, containerWidth: 1200, containerHeight: 800) }
            runtime.onRelayout = { renderer.relayout() }
            runtime.run()
            let root = try XCTUnwrap(runtime.rootElmJSValue)
            let context = try XCTUnwrap(root.context)
            context.setObject(root, forKeyedSubscript: "testRoot" as NSString)
            context.evaluateScript("function nodes(node) { return [node].concat((node.children || []).flatMap(nodes)); }")
            let deadline = Date().addingTimeInterval(5)
            while context.evaluateScript("nodes(testRoot).some(node => node.attrs?.n === 'reader-article-title')")?.toBool() != true && Date() < deadline {
                RunLoop.main.run(until: Date().addingTimeInterval(0.02))
            }
            let title = context.evaluateScript("nodes(nodes(testRoot).find(node => node.attrs?.n === 'reader-article-title')).map(node => node.value || '').join('')")?.toString()
            XCTAssertEqual(title, "\(label) RPC 示例文章 \(template == "main" ? 1 : 13)")
            renderer.relayout()
            let view = try XCTUnwrap(renderer.rootView)
            func all(_ view: NSView) -> [NSView] { [view] + view.subviews.flatMap(all) }
            let column = try XCTUnwrap(all(view).first { $0.identifier?.rawValue == "reader-column" })
            XCTAssertGreaterThan(column.frame.width, 0)
            XCTAssertGreaterThan(column.frame.height, 0)
            XCTAssertTrue(runtime.runtimeErrors.isEmpty, runtime.runtimeErrors.joined(separator: "\n"))
            runtime.disposeApplication()
        }
        withExtendedLifetime(manager) {}
    }
}
