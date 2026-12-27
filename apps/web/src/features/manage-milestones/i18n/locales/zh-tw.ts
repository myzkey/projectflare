import type { LocaleTranslation } from "@/shared/i18n";
import type { manageMilestonesJa } from "../ja";

export default {
  title: "里程碑",
  description: "專案要達成的節點，例如發布或審查。將任務放入里程碑後，可在總覽和甘特圖中查看進度。",
  empty: "尚無里程碑。請在下方新增。",
  name: "名稱",
  due: "截止日期",
  tasks: "已完成 {{done}} / {{total}} 個任務",
  noTasks: "無任務",
  add: "新增里程碑",
  newName: "新里程碑（例如：Beta 版發布）",
  remove: "刪除 {{name}}",
  removeConfirm: "再按一次即可刪除。任務會保留，並變為無里程碑。",
  readOnly: "只有編輯者以上的成員才能變更里程碑。",
  errors: {
    milestone_name_required: "請輸入名稱。",
    milestone_name_too_long: "名稱不可超過 120 個字元。",
    milestone_name_taken: "已有同名的里程碑。",
    milestone_due_invalid: "截止日期格式不正確。",
    failed: "無法儲存。",
  },
} satisfies LocaleTranslation<typeof manageMilestonesJa, "zh-TW">;
