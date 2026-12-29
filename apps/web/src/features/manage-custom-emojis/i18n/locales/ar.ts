import type { LocaleTranslation } from "@/shared/i18n";
import type { customEmojiJa } from "../ja";

export default {
  title: "الملصقات",
  help: "رموز تعبيرية خاصة بمؤسستك للتفاعل مع التعليقات. يمكن لأي عضو إضافتها؛ ولا يحذفها إلا من أضافها أو المسؤول.",
  name: "الاسم",
  nameHelp: "أحرف لاتينية صغيرة وأرقام و- و_ (حتى 32). اتركه فارغًا لاستخدام اسم الملف.",
  upload: "رفع صورة",
  fileHint: "PNG أو GIF أو WebP أو JPEG، حتى 256 كيلوبايت",
  empty: "لا توجد ملصقات بعد.",
  addedBy: "أضافه {{name}} في {{date}}",
  delete: "حذف",
  deleteConfirm: "هل تريد حذف {{name}}؟ ستُحذف تفاعلاته أيضًا.",
  added: "تمت إضافة {{name}}",
  deleted: "تم حذف {{name}}",
} satisfies LocaleTranslation<typeof customEmojiJa, "ar">;
