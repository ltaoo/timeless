use serde_json::{json, Value};
use std::ffi::{c_char, CStr, CString};

fn mock_data() -> Value {
    let feeds = json!([
        {"key": "rust-rss", "title": "Rust 与 RSS"},
        {"key": "native-app", "title": "原生应用"},
        {"key": "reading", "title": "阅读手记"}
    ]);
    let articles: Vec<Value> = (0..60)
        .map(|index| {
            let feed = &feeds[index % 3];
            json!({
                "id": format!("rust-article-{index}"), "source": feed["key"],
                "title": format!("Rust RPC 示例文章 {}", index + 1), "author": feed["title"],
                "date": "今天 09:30", "duration": "2 分钟阅读",
                "summary": "这篇示例文章由 Rust 生成，通过 Swift 和 JavaScriptCore 返回给前端。",
                "content": format!(r#"<h2 data-n="rust-article-heading">来自 Rust 的第 {} 篇文章</h2><p data-n="rust-article-introduction">订阅源、标题与正文全部来自 Rust 后端。JS Model 通过 RPC 获取数据，View 负责显示。</p><p data-n="rust-article-details">当前来源：{}。可以切换订阅源、滚动加载，也可以右键在新窗口打开。</p>"#, index + 1, feed["title"].as_str().unwrap())
            })
        })
        .collect();
    json!({
        "subscriptions": [
            {"key": "all", "title": "加载更多"},
            {"key": "rust-folder", "title": "Rust 后端示例", "children": feeds}
        ],
        "articles": articles
    })
}

fn dispatch(input: &str) -> Value {
    let request: Value = match serde_json::from_str(input) {
        Ok(value) => value,
        Err(_) => return json!({"error": "Invalid RPC request"}),
    };
    match request["method"].as_str() {
        // shortcut: load one mock snapshot, add backend pagination when real feeds are connected.
        Some("reader.snapshot") => json!({"result": mock_data()}),
        Some("articles.get") => {
            let id = match request["params"]["article_id"].as_str() {
                Some(id) if !id.is_empty() => id,
                _ => return json!({"error": "article_id is required"}),
            };
            let data = mock_data();
            match data["articles"]
                .as_array()
                .unwrap()
                .iter()
                .find(|item| item["id"] == id)
            {
                Some(article) => json!({"result": article}),
                None => json!({"error": format!("Article not found: {id}")}),
            }
        }
        Some(method) => json!({"error": format!("Unknown RPC method: {method}")}),
        None => json!({"error": "Invalid RPC request"}),
    }
}

/// # Safety
/// `input` must be null or a valid NUL-terminated byte string for the duration of the call.
#[no_mangle]
pub unsafe extern "C" fn timeless_rpc_call(input: *const c_char) -> *mut c_char {
    let response = if input.is_null() {
        json!({"error": "Invalid RPC request"})
    } else {
        match CStr::from_ptr(input).to_str() {
            Ok(request) => dispatch(request),
            Err(_) => json!({"error": "Invalid RPC request"}),
        }
    };
    CString::new(response.to_string())
        .expect("JSON encoding escapes NUL bytes")
        .into_raw()
}

/// # Safety
/// `output` must be null or a pointer returned by `timeless_rpc_call`, freed exactly once.
#[no_mangle]
pub unsafe extern "C" fn timeless_rpc_free(output: *mut c_char) {
    if !output.is_null() {
        drop(CString::from_raw(output));
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn snapshot_and_article() {
        let response = dispatch(r#"{"method":"reader.snapshot"}"#);
        let data = &response["result"];
        let articles = data["articles"].as_array().unwrap();
        assert_eq!(articles.len(), 60);
        assert_eq!(
            data["subscriptions"][1]["children"]
                .as_array()
                .unwrap()
                .len(),
            3
        );
        for article in articles {
            let input = json!({"method": "articles.get", "params": {"article_id": article["id"]}});
            assert_eq!(dispatch(&input.to_string())["result"], *article);
        }
    }

    #[test]
    fn invalid_requests() {
        for input in [
            "{",
            "null",
            "[]",
            "{}",
            r#"{"method":1}"#,
            r#"{"method":"missing"}"#,
            r#"{"method":"articles.get"}"#,
            r#"{"method":"articles.get","params":null}"#,
            r#"{"method":"articles.get","params":{"article_id":1}}"#,
            r#"{"method":"articles.get","params":{"article_id":"missing"}}"#,
            r#"{"method":"articles.get","params":{"article_id":"\u0000"}}"#,
        ] {
            let response = dispatch(input);
            assert!(response["error"].as_str().is_some(), "{input}");
            assert!(response.get("result").is_none(), "{input}");
        }
    }

    #[test]
    fn c_abi_and_memory_ownership() {
        let input =
            CString::new(r#"{"method":"articles.get","params":{"article_id":"rust-article-12"}}"#)
                .unwrap();
        unsafe {
            let output = timeless_rpc_call(input.as_ptr());
            let response: Value =
                serde_json::from_str(CStr::from_ptr(output).to_str().unwrap()).unwrap();
            assert_eq!(response["result"]["title"], "Rust RPC 示例文章 13");
            timeless_rpc_free(output);
            for input in [std::ptr::null(), c"\xff".as_ptr()] {
                let output = timeless_rpc_call(input);
                assert!(CStr::from_ptr(output).to_str().unwrap().contains("error"));
                timeless_rpc_free(output);
            }
            timeless_rpc_free(std::ptr::null_mut());
        }
    }
}
