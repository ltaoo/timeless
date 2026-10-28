import Foundation
import Darwin

func mockData() -> [String: Any] {
    let feeds = [
        ["key": "swift-rss", "title": "Swift 与 RSS"],
        ["key": "native-app", "title": "原生应用"],
        ["key": "reading", "title": "阅读手记"],
    ]
    let articles = (0..<60).map { index -> [String: String] in
        let feed = feeds[index % feeds.count]
        return [
            "id": "swift-article-\(index)", "source": feed["key"]!,
            "title": "Swift RPC 示例文章 \(index + 1)", "author": feed["title"]!,
            "date": "今天 09:30", "duration": "2 分钟阅读",
            "summary": "这篇示例文章由 Swift 生成，通过 JavaScriptCore 返回给前端。",
            "content": """
                <h2 data-n="swift-article-heading">来自 Swift 的第 \(index + 1) 篇文章</h2><p data-n="swift-article-introduction">订阅源、标题与正文全部来自 Swift 后端。JS Model 通过 RPC 获取数据，View 负责显示。</p><p data-n="swift-article-details">当前来源：\(feed["title"]!)。可以切换订阅源、滚动加载，也可以右键在新窗口打开。</p>
                """,
        ]
    }
    return [
        "subscriptions": [
            ["key": "all", "title": "加载更多"],
            ["key": "swift-folder", "title": "Swift 后端示例", "children": feeds],
        ],
        "articles": articles,
    ]
}

func dispatch(_ input: String) -> [String: Any] {
    guard let data = input.data(using: .utf8),
          let request = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any],
          let method = request["method"] as? String else {
        return ["error": "Invalid RPC request"]
    }
    switch method {
    case "reader.snapshot":
        // shortcut: load one mock snapshot, add backend pagination when real feeds are connected.
        return ["result": mockData()]
    case "articles.get":
        guard let params = request["params"] as? [String: Any],
              let id = params["article_id"] as? String, !id.isEmpty else {
            return ["error": "article_id is required"]
        }
        let articles = mockData()["articles"] as! [[String: String]]
        guard let article = articles.first(where: { $0["id"] == id }) else {
            return ["error": "Article not found: \(id)"]
        }
        return ["result": article]
    default:
        return ["error": "Unknown RPC method: \(method)"]
    }
}

@_cdecl("timeless_rpc_call")
public func timeless_rpc_call(_ input: UnsafePointer<CChar>?) -> UnsafeMutablePointer<CChar>? {
    guard let input = input, let request = String(validatingUTF8: input) else {
        return strdup("{\"error\":\"Invalid RPC request\"}")
    }
    do {
        let data = try JSONSerialization.data(withJSONObject: dispatch(request))
        return strdup(String(decoding: data, as: UTF8.self))
    } catch {
        return strdup("{\"error\":\"Cannot encode RPC response\"}")
    }
}

@_cdecl("timeless_rpc_free")
public func timeless_rpc_free(_ output: UnsafeMutablePointer<CChar>?) {
    free(output)
}
