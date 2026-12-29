import type { LocaleTranslation } from "@/shared/i18n";
import type { taskStatusesJa } from "../ja";

export default {
  title: "狀態",
  name: "狀態名稱",
  color: "狀態顏色",
  new: "新狀態",
  done: "完成",
  review: "審查",
  help: "即看板的各欄，表示任務的進展。依由上到下的順序在看板上由左到右排列。位於標示為「完成」之狀態的任務，在進度中計為已完成，且不會出現在「未完成」篩選和逾期任務中。位於標示為「審查」之狀態的任務，會顯示在「審查」篩選中。",
  drag: "拖曳以調整 {{name}} 的順序",
  moveUp: "上移 {{name}}",
  moveDown: "下移 {{name}}",
  add: "新增狀態",
  errors: {
    nameTaken: "已有同名的狀態。請換一個名稱。",
    failed: "無法儲存狀態。請再試一次。",
  },
} satisfies LocaleTranslation<typeof taskStatusesJa, "zh-TW">;
