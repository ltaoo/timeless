import { View } from "@timeless/timeless";
import { FlowCanvasView } from "@timeless/shadcn";

export function WorkflowPageView(model) {
  return View(
    {
      class: "flex w-full flex-col gap-4",
      attributes: { n: "workflow-page" },
    },
    [
      View(
        { class: "text-2xl font-bold", attributes: { n: "workflow-title" } },
        ["Workflow / 工作流"],
      ),
      View(
        {
          class: "text-sm tt-text-muted-foreground",
          attributes: { n: "workflow-description" },
        },
        ["拖动节点即可移动，连线会跟随节点位置更新。"],
      ),
      View(
        {
          class:
            "relative h-[520px] w-full overflow-hidden rounded-lg border border-border",
          attributes: { n: "workflow-canvas-frame" },
        },
        [
          FlowCanvasView({
            store: model.flow,
            showBackground: true,
            showControls: false,
            showMinimap: false,
            backgroundVariant: "dots",
            class: "h-full w-full",
            attributes: { n: "workflow-canvas" },
          }),
        ],
      ),
      View(
        {
          class: "text-sm tt-text-muted-foreground",
          attributes: { n: "workflow-status", "aria-live": "polite" },
        },
        [model.status],
      ),
    ],
  );
}
