import { expect, it } from "vitest";
import { ApplicationModel } from "../src/model.js";
import { articles, subscriptions } from "../src/data.js";

it("filters each source once and reuses it for selection, counts and pagination", () => {
  let reads = 0;
  const observed = articles.map((article) => ({
    ...article,
    get source() {
      reads++;
      return article.source;
    },
  }));
  const model = ApplicationModel({ articles: observed, subscriptions });
  try {
    reads = 0;
    model.tree.store.clickNode("large-folder");
    expect(reads).toBeLessThan(articles.length + 1000);
    expect(model.article_rows.value.map((article) => article.id)).toEqual(
      articles.slice(489, 509).map((article) => article.id),
    );
    expect(model.state.value.article).toBe("fixture-499");
    reads = 0;
    expect(model.source_count("large-folder")).toBe("10000");
    expect(reads).toBe(0);
    model.tree.store.clickNode("all");
    model.tree.store.clickNode("large-folder");
    model.select_article("fixture-500");
    model.load_more("after");
    expect(reads).toBeLessThan(1000);
    expect(model.article_rows.value.map((article) => article.id)).toEqual(
      articles.slice(489, 529).map((article) => article.id),
    );
    expect(model.list_count.value).toBe("已加载 40 / 10000 篇");
    expect(model.source_count("feed-1999")).toBe("5");
    reads = 0;
    expect(model.source_count("feed-1999")).toBe("5");
    expect(reads).toBe(0);
  } finally {
    model.destroy();
  }
});
