import type { LocaleTranslation } from "@/shared/i18n";
import type { customEmojiJa } from "../ja";

export default {
  title: "自定义表情",
  help: "组织专属的表情，可用于回应评论。所有成员都可以添加；只有添加者和管理员可以删除。",
  name: "名称",
  nameHelp: "小写字母、数字、- 和 _（最多 32 个）。留空则使用文件名。",
  upload: "上传图片",
  fileHint: "PNG、GIF、WebP 或 JPEG，最大 256 KB",
  empty: "还没有自定义表情。",
  addedBy: "由 {{name}} 于 {{date}} 添加",
  delete: "删除",
  deleteConfirm: "要删除 {{name}} 吗？使用它的回应也会一并删除。",
  added: "已添加 {{name}}",
  deleted: "已删除 {{name}}",
} satisfies LocaleTranslation<typeof customEmojiJa, "zh-CN">;
