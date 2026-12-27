import type { LocaleTranslation } from "@/shared/i18n";
import type { taskStatusesJa } from "../ja";

export default {
  title: "狀態",
  count: "{{count}} 個狀態",
  name: "狀態名稱",
  color: "狀態顏色",
  position: "位置",
  new: "新狀態",
  done: "完成",
} satisfies LocaleTranslation<typeof taskStatusesJa, "zh-TW">;
