import type { LocaleTranslation } from "@/shared/i18n";
import type { editTaskJa } from "../ja";

export default {
  newTask: "مهمة جديدة",
  editTask: "تعديل المهمة",
  create: "إضافة مهمة",
  taskTitle: "عنوان المهمة",
  dueBeforeStart: "يجب أن يكون تاريخ الاستحقاق في تاريخ البدء أو بعده.",
  copySuffix: " (نسخة)",
  draftFound: "لديك إدخال غير محفوظ من {{date}}.",
  draftFoundConflict: "لديك إدخال غير محفوظ من {{date}}. غيّر شخص آخر المهمة منذ ذلك الحين.",
  restoreDraft: "استعادة الإدخال",
  discardDraft: "تجاهل",
  template: "القالب",
  noTemplate: "بلا",
  replaceWithTemplate: "استبدال ما كتبته بقيم القالب؟",
  replace: "استبدال",
} satisfies LocaleTranslation<typeof editTaskJa, "ar">;
