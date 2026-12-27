import type { LocaleTranslation } from "@/shared/i18n";
import type { projectJa } from "../ja";

export default {
  new: "مشروع جديد",
  details: "التفاصيل",
  name: "اسم المشروع",
  slug: "URL",
  slugHelp: "يُفتح على {{path}}.",
  slugRule: "أحرف إنجليزية صغيرة وأرقام وشرطات، حتى 50 حرفًا، دون أن يبدأ أو ينتهي بشرطة.",
  slugTaken: "يستخدم مشروع آخر هذا الـ URL بالفعل.",
  description: "الوصف",
  startsOn: "تاريخ البدء",
  dueOn: "تاريخ الانتهاء",
  members: "الأعضاء",
  membersHelp: "ستصبح مشرف هذا المشروع. اختر من سينضم معك، وأدوارهم.",
  noOneElse: "لا يوجد أحد آخر في المؤسسة بعد. يمكنك دعوة الأشخاص لاحقًا.",
  workspaceRole: "{{role}} في المؤسسة",
  adminEverywhere: "مشرف جميع المشاريع",
  notAdded: "غير مضاف",
  create: "إنشاء مشروع",
  created: "تم إنشاء {{name}}.",
  adminsOnly: "لا يمكن إلا لمالكي المؤسسة ومشرفيها إنشاء المشاريع.",
} satisfies LocaleTranslation<typeof projectJa, "ar">;
