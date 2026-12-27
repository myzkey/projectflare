import type { LocaleTranslation } from "@/shared/i18n";
import type { manageCategoriesJa } from "../ja";

export default {
  title: "分類",
  description: "任務的類型，例如設計、開發、文件等。在任務的編輯畫面和詳細資料中從這裡選擇。",
  empty: "尚無分類。請在下方新增。",
  name: "名稱",
  color: "顏色",
  tasks: "{{count}} 個任務",
  noTasks: "無任務",
  add: "新增分類",
  newName: "新分類（例如：設計）",
  remove: "刪除 {{name}}",
  removeConfirm: "再按一次即可刪除。任務會保留，並變為無分類。",
  readOnly: "只有編輯者以上的成員才能變更分類。",
  errors: {
    category_name_required: "請輸入名稱。",
    category_name_too_long: "名稱不可超過 60 個字元。",
    category_name_taken: "已有同名的分類。",
    category_color_invalid: "顏色格式不正確。",
    failed: "無法儲存。",
  },
} satisfies LocaleTranslation<typeof manageCategoriesJa, "zh-TW">;
