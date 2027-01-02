import type { LocaleTranslation } from "@/shared/i18n";
import type { shareDiagnosticsJa } from "../ja";

export default {
  title: "診斷資訊",
  help: "用於附在錯誤回報或詢問中的版本、就緒狀態與背景工作數量。不會自動傳送：請確認內容後複製，並自行分享。",
  notAvailable: "只有最先設定的組織的擁有者與管理員可以檢視診斷資訊。",
  show: "檢視診斷資訊",
  refresh: "重新取得",
  preview: "將要複製的內容",
  review: "分享前請先確認內容。其中不包含姓名、電子郵件地址、URL、權杖，也不包含工作或 Wiki 的內容。",
  copy: "複製診斷資訊",
  copied: "已複製診斷資訊。",
  loadFailed: "無法取得診斷資訊。請再試一次。",
  report: "在 GitHub 上回報問題",
} satisfies LocaleTranslation<typeof shareDiagnosticsJa, "zh-TW">;
