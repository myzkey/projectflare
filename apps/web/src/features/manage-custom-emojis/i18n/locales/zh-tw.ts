import type { LocaleTranslation } from "@/shared/i18n";
import type { customEmojiJa } from "../ja";

export default {
  title: "自訂表情",
  help: "組織專屬的表情符號，可用來回應留言。所有成員都能新增；只有新增者和管理員可以刪除。",
  name: "名稱",
  nameHelp: "小寫英文字母、數字、- 和 _（最多 32 個）。留空則使用檔案名稱。",
  upload: "上傳圖片",
  fileHint: "PNG、GIF、WebP 或 JPEG，最大 256 KB",
  empty: "尚無自訂表情。",
  addedBy: "由 {{name}} 於 {{date}} 新增",
  delete: "刪除",
  deleteConfirm: "要刪除 {{name}} 嗎？使用它的回應也會一併刪除。",
  added: "已新增 {{name}}",
  deleted: "已刪除 {{name}}",
} satisfies LocaleTranslation<typeof customEmojiJa, "zh-TW">;
