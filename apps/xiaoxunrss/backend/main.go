package main

/*
#include <stdlib.h>
*/
import "C"

import (
	"encoding/json"
	"fmt"
	"unsafe"
)

type subscription struct {
	Key      string         `json:"key"`
	Title    string         `json:"title"`
	Children []subscription `json:"children,omitempty"`
}

type article struct {
	ID       string `json:"id"`
	Source   string `json:"source"`
	Title    string `json:"title"`
	Author   string `json:"author"`
	Date     string `json:"date"`
	Duration string `json:"duration"`
	Summary  string `json:"summary"`
	Content  string `json:"content"`
}

type snapshot struct {
	Subscriptions []subscription `json:"subscriptions"`
	Articles      []article      `json:"articles"`
}

type request struct {
	Method string          `json:"method"`
	Params json.RawMessage `json:"params"`
}

type response struct {
	Result any    `json:"result,omitempty"`
	Error  string `json:"error,omitempty"`
}

func mock_data() snapshot {
	feeds := []subscription{
		{Key: "go-rss", Title: "Go 与 RSS"},
		{Key: "native-app", Title: "原生应用"},
		{Key: "reading", Title: "阅读手记"},
	}
	data := snapshot{Subscriptions: []subscription{
		{Key: "all", Title: "加载更多"},
		{Key: "go-folder", Title: "Go 后端示例", Children: feeds},
	}}
	for index := 0; index < 60; index++ {
		feed := feeds[index%len(feeds)]
		data.Articles = append(data.Articles, article{
			ID: fmt.Sprintf("go-article-%d", index), Source: feed.Key,
			Title: fmt.Sprintf("Go RPC 示例文章 %d", index+1), Author: feed.Title,
			Date: "今天 09:30", Duration: "2 分钟阅读",
			Summary: "这篇示例文章由 Go 生成，通过 Swift 和 JavaScriptCore 返回给前端。",
			Content: fmt.Sprintf(`<h2 data-n="go-article-heading">来自 Go 的第 %d 篇文章</h2><p data-n="go-article-introduction">订阅源、标题与正文全部来自 Go 后端。JS Model 通过 RPC 获取数据，View 负责显示。</p><p data-n="go-article-details">当前来源：%s。可以切换订阅源、滚动加载，也可以右键在新窗口打开。</p>`, index+1, feed.Title),
		})
	}
	return data
}

func dispatch(input string) response {
	var call request
	if err := json.Unmarshal([]byte(input), &call); err != nil {
		return response{Error: "Invalid RPC request"}
	}
	switch call.Method {
	case "reader.snapshot":
		// shortcut: load one mock snapshot, add backend pagination when real feeds are connected.
		return response{Result: mock_data()}
	case "articles.get":
		var params struct {
			ArticleID string `json:"article_id"`
		}
		if err := json.Unmarshal(call.Params, &params); err != nil || params.ArticleID == "" {
			return response{Error: "article_id is required"}
		}
		for _, item := range mock_data().Articles {
			if item.ID == params.ArticleID {
				return response{Result: item}
			}
		}
		return response{Error: "Article not found: " + params.ArticleID}
	default:
		return response{Error: "Unknown RPC method: " + call.Method}
	}
}

//export timeless_rpc_call
func timeless_rpc_call(input *C.char) *C.char {
	output, err := json.Marshal(dispatch(C.GoString(input)))
	if err != nil {
		return C.CString(`{"error":"Cannot encode RPC response"}`)
	}
	return C.CString(string(output))
}

//export timeless_rpc_free
func timeless_rpc_free(output *C.char) {
	C.free(unsafe.Pointer(output))
}

func main() {}
