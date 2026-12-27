import type { LocaleTranslation } from "@/shared/i18n";
import type { editProjectJa } from "../ja";

export default {
  edit: "專案設定",
  general: "基本資訊",
  help: "描述和期間會顯示在總覽的「關於此專案」中。",
  icon: "圖示",
  color: "顏色",
  none: "無",
  colors: {
    blue: "藍色",
    teal: "青色",
    violet: "紫色",
    amber: "琥珀色",
    rose: "玫瑰色",
    green: "綠色",
  },
  otherIcon: "其他表情符號",
  otherIconHelp: "可輸入或貼上一個清單中沒有的表情符號。",
  iconRule: "圖示只能使用一個表情符號。",
  key: "代碼",
  keyHelp: "任務 ID 的前綴（{{example}}）：以英文字母開頭的 2–6 個英數字元，在組織內不可重複。",
  keyChangeWarning:
    "變更代碼後，此專案所有任務的 ID 都會變成 {{key}}-1 這樣的形式。使用舊 ID 的連結和筆記將無法再找到它們。",
  keyRule: "請使用以英文字母開頭的 2–6 個英數字元。",
  keyTaken: "此代碼已被其他專案使用。",
  failed: "無法儲存：{{message}}",
  periodRule: "結束日期不可早於開始日期。",
  saved: "已更新專案。",
  adminsOnly: "只有該專案的管理員才能編輯專案。",
} satisfies LocaleTranslation<typeof editProjectJa, "zh-TW">;
