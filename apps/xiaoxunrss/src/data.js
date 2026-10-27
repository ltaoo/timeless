import { articles as templates } from "./sample-data.js";

export const subscriptions = [
  { key: "all", title: "加载更多" },
  {
    key: "large-folder",
    title: "示例订阅",
    children: Array.from({ length: 2000 }, (_, index) => ({
      key: `feed-${index}`,
      title: `订阅源 ${index}`,
    })),
  },
];

export const articles = Array.from({ length: 10000 }, (_, index) => ({
  ...templates[0],
  id: `fixture-${index}`,
  source: `feed-${index % 2000}`,
  title: `虚拟文章 ${index + 1}`,
}));
