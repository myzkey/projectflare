import type { LocaleTranslation } from "@/shared/i18n";
import type { settingsJa } from "../ja";

export default {
  tabs: {
    general: "عام",
    members: "الأعضاء",
    invitations: "الدعوات",
    system: "النظام",
    emoji: "الملصقات",
  },
  general: "المؤسسة",
  name: "اسم المؤسسة",
  saved: "تم حفظ المؤسسة.",
  members: "أعضاء المؤسسة",
  membersHelp:
    "يدير المالكون والمشرفون جميع المشاريع. يرى الأعضاء فقط المشاريع التي أُضيفوا إليها من «الأعضاء» في المشروع.",
  removeConfirm: "إزالة {{name}} من المؤسسة؟ سيغادر أيضًا جميع المشاريع.",
  removed: "تمت إزالة {{name}} من المؤسسة.",
  invitations: "الدعوات المعلّقة",
  noInvitations: "لا توجد دعوات معلّقة.",
  invitedBy: "دعاه {{name}}",
  expires: "صالحة حتى {{date}}",
  project: "المشروع: {{name}} ({{role}})",
  resend: "إعادة الإرسال",
  resent: "تم إرسال الدعوة مجددًا.",
  resentLink: "لم يُرسل أي بريد إلكتروني. تم نسخ رابط جديد.",
  revoke: "إلغاء",
  revoked: "تم إلغاء الدعوة.",
  readOnly: "لا يمكن إلا للمالكين والمشرفين تغيير إعدادات المؤسسة.",
} satisfies LocaleTranslation<typeof settingsJa, "ar">;
