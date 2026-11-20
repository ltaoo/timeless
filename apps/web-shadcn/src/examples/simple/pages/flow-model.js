import { ref, vm } from "@timeless/timeless";

const NODES = [
  { id: "trigger", label: "手动触发", position: { x: 24, y: 160 } },
  {
    id: "request",
    label: "页面请求",
    desc: "HTTP / CDP",
    position: { x: 200, y: 160 },
  },
  { id: "parse", label: "响应解析", position: { x: 380, y: 160 } },
  { id: "save", label: "保存结果", position: { x: 560, y: 160 } },
];

const EDGES = [
  { id: "e-trigger-request", source: "trigger", target: "request" },
  { id: "e-request-parse", source: "request", target: "parse" },
  { id: "e-parse-save", source: "parse", target: "save" },
];

export function WorkflowPageModel() {
  const status = ref("拖动任意节点可移动它，坐标会显示在这里。");
  const nodes = NODES.map(
    (node) =>
      new vm.FlowNodeModel({
        id: node.id,
        type: "default",
        position: node.position,
        data: { label: node.label, desc: node.desc },
      }),
  );

  nodes.forEach((node) => {
    node.onPositionChange((position) => {
      status.as(
        `${node.id} · x=${Math.round(position.x)} y=${Math.round(position.y)}`,
      );
    });
  });

  const flow = new vm.FlowCanvasModel({ nodes, edges: EDGES });

  return {
    flow,
    status,
    dismiss() {},
  };
}
