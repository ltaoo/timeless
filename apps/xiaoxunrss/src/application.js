import { createWindowApplication } from "@timeless/timeless";
import config from "../.tm.json";
import { ApplicationModel, ArticleWindowModel } from "./model.js";
import { ApplicationView, ArticleWindowView } from "./view.js";

export function createApplication({
  app = createWindowApplication(config.app),
  articles,
  subscriptions,
}) {
  const context = app.currentWindow;
  const article = context.template === "article";
  const model = article
    ? ArticleWindowModel({ article_id: context.params.article_id, articles })
    : ApplicationModel({ app, articles, subscriptions });
  const view = article ? ArticleWindowView(model) : ApplicationView(model);
  return { app, model, view };
}
