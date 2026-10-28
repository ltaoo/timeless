import Foundation
import XCTest
@testable import XiaoxunBackend

final class RPCTests: XCTestCase {
    func testSnapshotAndArticle() throws {
        let snapshot = try XCTUnwrap(dispatch("{\"method\":\"reader.snapshot\"}")["result"] as? [String: Any])
        let articles = try XCTUnwrap(snapshot["articles"] as? [[String: String]])
        let subscriptions = try XCTUnwrap(snapshot["subscriptions"] as? [[String: Any]])
        XCTAssertEqual(articles.count, 60)
        XCTAssertEqual((subscriptions[1]["children"] as? [Any])?.count, 3)
        for article in articles {
            let id = try XCTUnwrap(article["id"])
            let result = dispatch("{\"method\":\"articles.get\",\"params\":{\"article_id\":\"\(id)\"}}")
            XCTAssertEqual(result["result"] as? [String: String], article)
        }
    }

    func testInvalidRequests() {
        for input in [
            "{", "null", "[]", "{}", "{\"method\":1}", "{\"method\":\"missing\"}",
            "{\"method\":\"articles.get\"}", "{\"method\":\"articles.get\",\"params\":null}",
            "{\"method\":\"articles.get\",\"params\":{\"article_id\":1}}",
            "{\"method\":\"articles.get\",\"params\":{\"article_id\":\"missing\"}}",
        ] {
            let result = dispatch(input)
            XCTAssertNotNil(result["error"], input)
            XCTAssertNil(result["result"], input)
        }
    }

    func testCABIAndMemoryOwnership() throws {
        let pointer = try XCTUnwrap("{\"method\":\"articles.get\",\"params\":{\"article_id\":\"swift-article-12\"}}".withCString { timeless_rpc_call($0) })
        defer { timeless_rpc_free(pointer) }
        let response = try XCTUnwrap(JSONSerialization.jsonObject(with: Data(String(cString: pointer).utf8)) as? [String: Any])
        XCTAssertEqual((response["result"] as? [String: String])?["title"], "Swift RPC 示例文章 13")
        let invalid = try XCTUnwrap(timeless_rpc_call(nil))
        defer { timeless_rpc_free(invalid) }
        XCTAssertTrue(String(cString: invalid).contains("error"))
        timeless_rpc_free(nil)
    }
}
