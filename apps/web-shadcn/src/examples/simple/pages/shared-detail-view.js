import { SharedElement, View } from "@timeless/timeless";
import { Button } from "@timeless/shadcn";

export function SharedDetailPageView(model) {
  return View({ class: "flex w-full max-w-2xl flex-col gap-6", attributes: { n: "shared-route-detail" } }, [
    View({ class: "flex flex-row", attributes: { n: "shared-route-detail-actions" } }, [
      Button({ store: model.returnToCards, attributes: { n: "shared-route-return" } }, ["返回卡片页"]),
    ]),
    View({ class: "flex flex-row items-start gap-8", attributes: { n: "shared-route-detail-content" } }, [
      SharedElement({ match: "route-demo:artwork", class: "shrink-0 rounded-2xl tt-bg-primary", style: { width: "240px", height: "280px" }, attributes: { n: "shared-route-large" } }),
      View({ class: "flex min-w-0 flex-1 flex-col gap-3", attributes: { n: "shared-route-detail-copy" } }, [
        SharedElement({ match: "route-demo:title", class: "self-start text-xl font-semibold", attributes: { n: "shared-route-detail-title" } }, ["Timeless"]),
        View({ class: "text-sm tt-text-muted-foreground", attributes: { n: "shared-route-detail-description" } },
          ["从卡片进入独立详情页，保留你的位置感。返回时，封面和标题会回到原来的卡片。"]),
      ]),
    ]),
  ]);
}
