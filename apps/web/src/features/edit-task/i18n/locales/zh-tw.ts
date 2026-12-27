import type { LocaleTranslation } from "@/shared/i18n";
import type { editTaskJa } from "../ja";

export default {
  newTask: "新增任務",
  editTask: "編輯任務",
  create: "新增任務",
  taskTitle: "任務標題",
  dueBeforeStart: "截止日期不可早於開始日期。",
  copySuffix: "（副本）",
  draftFound: "有 {{date}} 未儲存的輸入內容。",
  draftFoundConflict: "有 {{date}} 未儲存的輸入內容。此後任務已被其他人變更。",
  restoreDraft: "還原輸入",
  discardDraft: "捨棄",
  template: "範本",
  noTemplate: "不使用",
  replaceWithTemplate: "要以範本的值取代已輸入的內容嗎？",
  replace: "取代",
} satisfies LocaleTranslation<typeof editTaskJa, "zh-TW">;
