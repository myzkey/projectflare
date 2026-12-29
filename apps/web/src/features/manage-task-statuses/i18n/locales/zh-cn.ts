import type { LocaleTranslation } from "@/shared/i18n";
import type { taskStatusesJa } from "../ja";

export default {
  title: "状态",
  name: "状态名称",
  color: "状态颜色",
  new: "新状态",
  done: "完成",
  review: "评审",
  help: "即看板的各列，表示任务的进展。按从上到下的顺序在看板上从左到右排列。处于标记为“完成”的状态中的任务，在进度中计为已完成，并且不会出现在“未完成”筛选和逾期任务中。处于标记为“评审”的状态中的任务，会显示在“评审”筛选中。",
  drag: "拖动以调整 {{name}} 的顺序",
  moveUp: "上移 {{name}}",
  moveDown: "下移 {{name}}",
  add: "添加状态",
  errors: {
    nameTaken: "已有同名的状态。请换一个名称。",
    failed: "无法保存状态。请重试。",
  },
} satisfies LocaleTranslation<typeof taskStatusesJa, "zh-CN">;
