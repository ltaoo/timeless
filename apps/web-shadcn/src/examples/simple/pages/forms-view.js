import { computed, ui, View } from "@timeless/timeless";
import {
  Button,
  Input,
  Textarea,
  NumberInput,
  Select,
  DateRangePicker,
  Cascader,
  FileInput,
  Checkbox,
  Switch,
  Label,
  Form,
  Field,
} from "@timeless/shadcn";

const { DropZone: FileUploadZone } = ui.FilePickerPrimitive;

export function FormPageView(model) {
  const field = (key, title, children) =>
    Field(
      {
        class: "flex w-full flex-col gap-3",
        attributes: { n: `field-${key}` },
      },
      [
        Label({ for: `form-${key}`, attributes: { n: `label-${key}` } }, [
          title,
        ]),
        ...children,
      ],
    );
  return Form(
    {
      class: "flex w-full max-w-2xl flex-col gap-6",
      attributes: { n: "form-page" },
      onSubmit: model.preventSubmit,
    },
    [
      View(
        { class: "text-2xl font-bold", attributes: { n: "form-page-title" } },
        ["表单组件"],
      ),
      View(
        {
          class: "text-sm tt-text-muted-foreground",
          attributes: { n: "form-description" },
        },
        [
          "真实 shadcn 组件：输入、选择、级联选择、日期范围和文件选择，三端共享同一份页面。",
        ],
      ),
      field("name", "姓名", [
        Input({
          store: model.name,
          id: "form-name",
          attributes: { n: "form-name" },
        }),
      ]),
      field("email", "邮箱", [
        Input({
          store: model.email,
          id: "form-email",
          attributes: { n: "form-email" },
        }),
      ]),
      field("role", "角色 / Select", [
        Select({
          store: model.role,
          id: "form-role",
          attributes: { n: "form-role" },
        }),
      ]),
      field("dates", "日期范围 / DateRangePicker", [
        DateRangePicker({
          store: model.dates,
          id: "form-dates",
          attributes: { n: "form-dates" },
        }),
        View(
          {
            class: "text-sm tt-text-muted-foreground",
            attributes: { n: "form-date-value" },
          },
          [model.dateText],
        ),
      ]),
      field("region", "地区 / Cascader", [
        Cascader({
          store: model.region,
          id: "form-region",
          attributes: { n: "form-region" },
        }),
        View(
          {
            class: "text-sm tt-text-muted-foreground",
            attributes: { n: "form-region-value" },
          },
          [model.regionText],
        ),
      ]),
      field("files", "附件 / FilePicker", [
        FileInput({
          store: model.files,
          id: "form-files",
          attributes: { n: "form-files" },
        }),
        FileUploadZone(
          {
            store: model.files,
            class: computed(model.fileState, (state) => [
              "flex min-h-28 w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed p-6 text-center text-sm outline-none focus-visible:tt-ring-3 focus-visible:tt-ring-ring/50",
              state.dragging
                ? "tt-border-primary tt-bg-accent tt-text-accent-foreground"
                : "tt-border-input tt-bg-muted/30 tt-text-muted-foreground",
            ].join(" ")),
            attributes: {
              n: "form-upload-zone",
              "aria-label": "拖拽附件到此处，或点击选择文件",
              "aria-describedby": "form-upload-hint",
            },
          },
          [
            View({ attributes: { n: "form-upload-title" } }, [
              computed(model.fileState, (state) =>
                state.dragging ? "松手选择文件" : "拖拽文件到此处，或点击选择文件",
              ),
            ]),
            View(
              {
                id: "form-upload-hint",
                class: "text-xs",
                attributes: { n: "form-upload-hint" },
              },
              ["FileUploadZone · 支持 .txt、.md、.pdf，可多选"],
            ),
          ],
        ),
        View(
          {
            class: "text-sm tt-text-muted-foreground",
            attributes: { n: "form-file-value" },
          },
          [model.fileNames],
        ),
        View(
          {
            class: "whitespace-pre-wrap break-all text-sm tt-text-muted-foreground",
            attributes: { n: "form-file-info", role: "status" },
          },
          [model.fileInfo],
        ),
      ]),
      field("quantity", "席位 / NumberInput", [
        NumberInput({
          store: model.quantity,
          id: "form-quantity",
          attributes: { n: "form-quantity" },
        }),
      ]),
      field("bio", "简介 / Textarea", [
        Textarea({
          store: model.bio,
          id: "form-bio",
          attributes: { n: "form-bio" },
        }),
      ]),
      View(
        {
          class: "flex flex-row items-center gap-3",
          attributes: { n: "form-agreement-row" },
        },
        [
          Checkbox({
            store: model.agreed,
            id: "form-agreed",
            attributes: { n: "form-agreed-box" },
          }),
          Label(
            { for: "form-agreed", attributes: { n: "form-agreed-label" } },
            ["同意示例条款"],
          ),
        ],
      ),
      View(
        {
          class: "flex flex-row items-center gap-3",
          attributes: { n: "form-notification-row" },
        },
        [
          Switch({
            store: model.notifications,
            id: "form-notifications",
            attributes: { n: "form-notifications" },
          }),
          Label(
            {
              for: "form-notifications",
              attributes: { n: "form-notification-label" },
            },
            ["接收通知"],
          ),
        ],
      ),
      View(
        { class: "flex flex-row gap-3", attributes: { n: "form-actions" } },
        [
          Button({ store: model.submit, attributes: { n: "form-submit" } }, [
            "提交表单",
          ]),
          Button({ store: model.reset, attributes: { n: "form-reset" } }, [
            "重置",
          ]),
        ],
      ),
      View(
        {
          class: "rounded-lg tt-bg-muted p-4 text-sm",
          attributes: { n: "form-result", role: "status" },
        },
        [model.result],
      ),
    ],
  );
}
