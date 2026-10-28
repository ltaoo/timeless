package main

import (
	"encoding/json"
	"testing"
)

func Test_snapshot_and_article(t *testing.T) {
	result := dispatch(`{"method":"reader.snapshot","params":{}}`)
	data, ok := result.Result.(snapshot)
	if result.Error != "" || !ok || len(data.Articles) != 60 || len(data.Subscriptions[1].Children) != 3 {
		t.Fatalf("unexpected snapshot: %v", result)
	}
	for _, item := range data.Articles {
		input, err := json.Marshal(map[string]any{"method": "articles.get", "params": map[string]string{"article_id": item.ID}})
		if err != nil {
			t.Fatal(err)
		}
		found := dispatch(string(input))
		if found.Error != "" || found.Result != item {
			t.Fatalf("article round-trip failed: %v", found)
		}
	}
}

func Test_invalid_requests(t *testing.T) {
	for _, input := range []string{
		`{`, `null`, `{}`, `{"method":"missing"}`, `{"method":1}`,
		`{"method":"articles.get"}`, `{"method":"articles.get","params":null}`,
		`{"method":"articles.get","params":{"article_id":1}}`,
		`{"method":"articles.get","params":{"article_id":"missing"}}`,
	} {
		if result := dispatch(input); result.Error == "" || result.Result != nil {
			t.Fatalf("invalid request accepted: %s", input)
		}
	}
}
