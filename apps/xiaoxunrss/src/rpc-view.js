import { computed, Show, View } from "@timeless/timeless";
import { ApplicationView, ArticleWindowView } from "./view.js";

export function RpcApplicationView(model) {
  return View(
    {
      attributes: { n: "rpc-application" },
      style: { width: "100%", height: "100%" },
      onUnmounted: () => model.destroy(),
    },
    [
      Show({
        when: model.ready,
        ok: () =>
          model.article_window
            ? ArticleWindowView(model.reader)
            : ApplicationView(model.reader),
        else: () =>
          View(
            {
              attributes: {
                n: "rpc-status",
                role: computed(model.failed, (failed) =>
                  failed ? "alert" : "status",
                ),
              },
              style: { padding: "32px" },
            },
            [model.message],
          ),
      }),
    ],
  );
}
