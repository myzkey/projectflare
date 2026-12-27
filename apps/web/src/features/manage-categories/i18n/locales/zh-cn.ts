import type { LocaleTranslation } from "@/shared/i18n";
import type { manageCategoriesJa } from "../ja";

export default {
  title: "分类",
  description: "任务的类型，例如设计、开发、文档等。在任务的编辑界面和详情中从这里选择。",
  empty: "暂无分类。请在下方添加。",
  name: "名称",
  color: "颜色",
  tasks: "{{count}} 个任务",
  noTasks: "无任务",
  add: "添加分类",
  newName: "新分类（例如：设计）",
  remove: "删除 {{name}}",
  removeConfirm: "再按一次即可删除。任务会保留，并变为无分类。",
  readOnly: "只有编辑者及以上的成员才能更改分类。",
  errors: {
    category_name_required: "请输入名称。",
    category_name_too_long: "名称不能超过 60 个字符。",
    category_name_taken: "已有同名的分类。",
    category_color_invalid: "颜色格式不正确。",
    failed: "无法保存。",
  },
} satisfies LocaleTranslation<typeof manageCategoriesJa, "zh-CN">;
