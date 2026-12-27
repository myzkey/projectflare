import type { LocaleTranslation } from "@/shared/i18n";
import type { exportProjectJa } from "../ja";

export default {
  title: "匯出",
  description: "將此專案的資料下載為 ZIP，包括任務（CSV 和 JSON）、留言、變更記錄、Wiki（Markdown）、成員和設定。",
  withFiles: "包含附件",
  download: "下載 ZIP",
  working: "匯出中…",
  progress: "{{kind}}：{{done}} / {{total}}",
  done: "已下載 {{name}}",
  failed: "無法匯出專案",
} satisfies LocaleTranslation<typeof exportProjectJa, "zh-TW">;
