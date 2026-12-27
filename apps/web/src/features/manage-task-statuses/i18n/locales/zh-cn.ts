import type { LocaleTranslation } from "@/shared/i18n";
import type { taskStatusesJa } from "../ja";

export default {
  title: "状态",
  count: "{{count}} 个状态",
  name: "状态名称",
  color: "状态颜色",
  position: "位置",
  new: "新状态",
  done: "完成",
} satisfies LocaleTranslation<typeof taskStatusesJa, "zh-CN">;
