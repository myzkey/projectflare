import type { LocaleTranslation } from "@/shared/i18n";
import type { quickCreateTaskJa } from "../ja";

export default {
  title: "إضافة سريعة",
  taskTitle: "عنوان المهمة",
  project: "المشروع",
  details: "المسؤول وتاريخ الاستحقاق",
  keepOpen: "إضافة أخرى",
  create: "إضافة",
  openForm: "فتح النموذج الكامل",
  created: "تم إنشاء {{key}}",
  noProject: "لا يوجد مشروع يمكنك إضافة مهام إليه.",
} satisfies LocaleTranslation<typeof quickCreateTaskJa, "ar">;
