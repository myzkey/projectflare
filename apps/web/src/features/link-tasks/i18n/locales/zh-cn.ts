import type { LocaleTranslation } from "@/shared/i18n";
import type { linkTasksJa } from "../ja";

export default {
  title: "依赖",
  count: "{{count}} 个依赖",
  hint: "第一个任务完成后，第二个任务才开始。",
  empty: "暂无依赖。",
  submit: "关联任务",
  predecessor: "先完成的任务",
  successor: "之后开始的任务",
  sameTask: "请选择两个不同的任务。",
} satisfies LocaleTranslation<typeof linkTasksJa, "zh-CN">;
