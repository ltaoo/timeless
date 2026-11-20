import { SharedElement, Show, ui, View } from "@timeless/timeless";
import { Button } from "@timeless/shadcn";

export function TransitionPageView(model) {
  return View(
    {
      class: "flex w-full max-w-2xl flex-col gap-6",
      attributes: { n: "transition-page" },
    },
    [
      View(
        { class: "text-2xl font-bold", attributes: { n: "transition-title" } },
        ["Transition / 过渡动画"],
      ),
      View(
        {
          class: "text-sm tt-text-muted-foreground",
          attributes: { n: "transition-description" },
        },
        [
          "参考 shadcn 示例：淡入淡出、滑动和缩放。前四项退场后移除内容；最后一项保留消失动画的最后一帧。",
        ],
      ),
      View({ class: "flex flex-col gap-3", attributes: { n: "shared-route-section" } }, [
        View({ class: "font-semibold", attributes: { n: "shared-route-heading" } }, ["共享元素 / 跨页面"]),
        View({ class: "text-sm tt-text-muted-foreground", attributes: { n: "shared-route-description" } },
          ["进入独立详情页，卡片与标题随页面一起过渡；后退和前进也可体验。"]),
        View({ class: "flex flex-row items-end gap-4", attributes: { n: "shared-route-card-row" } }, [
          View({ class: "relative shrink-0", style: { width: "128px", height: "96px" }, attributes: { n: "shared-route-card" } }, [
            SharedElement({ match: "route-demo:artwork", class: "absolute inset-0 rounded-lg tt-bg-primary", attributes: { n: "shared-route-small" } }),
            View({ class: "absolute inset-0 flex items-center justify-center tt-text-primary-foreground", attributes: { n: "shared-route-card-caption" } }, [
              SharedElement({ match: "route-demo:title", class: "text-xl font-semibold", attributes: { n: "shared-route-small-title" } }, ["Timeless"]),
            ]),
          ]),
          Button({ store: model.openDetail, attributes: { n: "shared-route-open" } }, ["打开详情页"]),
        ]),
      ]),
      View(
        { class: "flex flex-col gap-3", attributes: { n: "shared-element-section" } },
        [
          View({ class: "font-semibold", attributes: { n: "shared-element-title" } }, ["共享元素 / 卡片展开"]),
          View({ class: "text-sm tt-text-muted-foreground", attributes: { n: "shared-element-description" } },
            ["展开卡片时，Timeless 会从卡片中移到详情标题的位置；返回时收回卡片。"]),
          View({ class: "flex flex-row gap-3", attributes: { n: "shared-element-actions" } }, [
            Button({ store: model.openShared, attributes: { n: "shared-element-open" } }, ["展开卡片"]),
            Button({ store: model.closeShared, attributes: { n: "shared-element-close" } }, ["返回缩略图"]),
          ]),
          View({ class: "w-full rounded-lg border p-4", style: { height: "260px" }, attributes: { n: "shared-element-stage" } }, [
            Show({
              when: model.sharedExpanded,
              ok: () => [View({ class: "flex h-full flex-row items-center gap-6", attributes: { n: "shared-element-detail" } }, [
                SharedElement({ match: "transition-demo:artwork", class: "shrink-0 rounded-2xl tt-bg-primary", style: { width: "180px", height: "200px" }, attributes: { n: "shared-element-large" } }),
                View({ class: "flex flex-col gap-2", attributes: { n: "shared-element-detail-copy" } }, [
                  SharedElement({ match: "transition-demo:title", class: "self-start text-xl font-semibold", attributes: { n: "shared-element-detail-title" } }, ["Timeless"]),
                  View({ class: "text-sm tt-text-muted-foreground", attributes: { n: "shared-element-detail-description" } }, ["同一张卡片，保留你的位置感。"]),
                ]),
              ])],
              else: () => [View({ class: "flex h-full flex-col justify-end gap-2", attributes: { n: "shared-element-thumbnail" } }, [
                View({ class: "relative shrink-0", style: { width: "96px", height: "72px" }, attributes: { n: "shared-element-card" } }, [
                  SharedElement({ match: "transition-demo:artwork", class: "absolute inset-0 rounded-lg tt-bg-primary", attributes: { n: "shared-element-small" } }),
                  View({ class: "absolute inset-0 flex items-center justify-center tt-text-primary-foreground", attributes: { n: "shared-element-card-caption" } }, [
                    SharedElement({ match: "transition-demo:title", class: "text-xl font-semibold", attributes: { n: "shared-element-small-title" } }, ["Timeless"]),
                  ]),
                ]),
                View({ class: "text-sm tt-text-muted-foreground", attributes: { n: "shared-element-thumbnail-label" } }, ["卡片预览"]),
              ])],
            }),
          ]),
        ],
      ),
      ...model.effects.map((effect) =>
        View(
          {
            class: "flex flex-col gap-3",
            attributes: { n: `transition-${effect.key}-section` },
          },
          [
            View(
              {
                class: "font-semibold",
                attributes: { n: `transition-${effect.key}-title` },
              },
              [effect.title],
            ),
            View(
              {
                class: "flex flex-row gap-3",
                attributes: { n: `transition-${effect.key}-actions` },
              },
              [
                Button(
                  {
                    store: effect.show,
                    attributes: { n: `transition-${effect.key}-show` },
                  },
                  ["显示"],
                ),
                Button(
                  {
                    store: effect.hide,
                    attributes: { n: `transition-${effect.key}-hide` },
                  },
                  ["隐藏"],
                ),
              ],
            ),
            View(
              {
                class: "min-h-16",
                attributes: { n: `transition-${effect.key}-stage` },
              },
              [
                ui.Transition(
                  {
                    store: effect.presence,
                    class: "rounded-lg tt-bg-muted p-4 text-sm",
                    animation: {
                      in: `tt-animate-in ${effect.enter} tt-duration-300 tt-fill-mode-both`,
                      out: `tt-animate-out ${effect.exit} tt-duration-300 tt-fill-mode-both`,
                    },
                    attributes: { n: `transition-${effect.key}-content` },
                  },
                  [effect.title],
                ),
              ],
            ),
          ],
        ),
      ),
      View(
        {
          class: "flex flex-col gap-3",
          attributes: { n: "transition-sticky-section" },
        },
        [
          View(
            {
              class: "font-semibold",
              attributes: { n: "transition-sticky-title" },
            },
            ["Forwards / 消失后保持最后一帧"],
          ),
          View(
            {
              class: "flex flex-row gap-3",
              attributes: { n: "transition-sticky-actions" },
            },
            [
              Button(
                {
                  store: model.hideSticky,
                  attributes: { n: "transition-sticky-hide" },
                },
                ["消失并保持"],
              ),
              Button(
                {
                  store: model.restoreSticky,
                  attributes: { n: "transition-sticky-restore" },
                },
                ["恢复显示"],
              ),
            ],
          ),
          View(
            {
              class: model.stickyClass,
              style: { "animation-fill-mode": "forwards" },
              attributes: { n: "transition-sticky-content" },
              onAnimationEnd(event) {
                if (event.target === event.currentTarget) model.stickyEnded();
              },
            },
            ["消失后保留节点和布局；点击恢复显示。"],
          ),
          View(
            {
              class: "text-sm tt-text-muted-foreground",
              attributes: {
                n: "transition-sticky-status",
                "aria-live": "polite",
              },
            },
            [model.stickyStatus],
          ),
        ],
      ),
    ],
  );
}
