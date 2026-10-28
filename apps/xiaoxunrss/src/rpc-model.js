import { computed, createWindowApplication, ref } from "@timeless/timeless";
import config from "../.tm.json";
import { ApplicationModel, ArticleWindowModel } from "./model.js";
import { createRpcClient } from "./rpc.js";

export function RpcApplicationModel({
  backend = "Go",
  app = createWindowApplication(config.app),
  rpc = createRpcClient(),
} = {}) {
  const status = ref("loading");
  const message = ref(`正在从 ${backend} 后端加载示例数据…`);
  const ready = computed(status, (value) => value === "ready");
  const failed = computed(status, (value) => value === "error");
  const article_window = app.currentWindow.template === "article";
  let reader = null;
  let disposed = false;
  return {
    status,
    message,
    ready,
    failed,
    article_window,
    get reader() {
      return reader;
    },
    async load() {
      try {
        if (article_window) {
          const article = await rpc.call(
            "articles.get",
            app.currentWindow.params,
          );
          if (disposed) return;
          reader = ArticleWindowModel({
            article_id: article.id,
            articles: [article],
          });
        } else {
          const data = await rpc.call("reader.snapshot");
          if (disposed) return;
          reader = ApplicationModel({ app, ...data });
          reader.subscription_summary = reader.subscription_summary.replace(
            "本地示例",
            `${backend} RPC 示例`,
          );
        }
        status.set("ready");
      } catch (error) {
        if (disposed) return;
        message.set(`${backend} 后端加载失败：${error.message}`);
        status.set("error");
      }
    },
    destroy() {
      if (disposed) return;
      disposed = true;
      rpc.destroy();
      reader?.destroy();
      app.destroy();
      ready.destroy();
      failed.destroy();
      status.destroy();
      message.destroy();
    },
  };
}
