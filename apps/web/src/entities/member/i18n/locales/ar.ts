import type { LocaleTranslation } from "@/shared/i18n";
import type { memberJa } from "../ja";

export default {
  unassigned: "غير مُسند",
  workspaceRole: {
    owner: "مالك",
    admin: "مشرف",
    member: "عضو",
  },
  workspaceRoleHelp: {
    owner: "يدير كل شيء في المؤسسة، بما في ذلك مالكيها.",
    admin: "يدير إعدادات المؤسسة والدعوات وجميع المشاريع.",
    member: "يرى المشاريع التي ينتمي إليها فقط.",
  },
  projectRole: {
    admin: "مشرف",
    editor: "محرر",
    viewer: "مشاهد",
  },
  projectRoleHelp: {
    admin: "يدير إعدادات المشروع وأعضاءه وحالاته وتكاملاته، ويصدّره.",
    editor: "ينشئ المهام والتعليقات وصفحات الويكي ويعدّلها.",
    viewer: "يمكنه المشاهدة فقط.",
  },
  you: "أنت",
  role: "الدور",
  projectRoleLabel: "الدور في المشروع",
  remove: "إزالة",
  email: "البريد الإلكتروني",
  noName: "بلا اسم",
  error: {
    forbidden: "ليست لديك صلاحية للقيام بذلك.",
    owner_required: "لا يمكن إلا للمالكين إضافة المالكين أو تغييرهم.",
    last_owner: "تحتاج المؤسسة إلى مالك واحد على الأقل.",
    already_member: "هذا الشخص موجود بالفعل في المؤسسة.",
    invalid_email: "أدخل عنوان بريد إلكتروني صالحًا.",
    invitation_email_mismatch: "سجّل الدخول بعنوان البريد الإلكتروني الذي تمت دعوته.",
    invitation_not_found: "لم يتم العثور على الدعوة أو انتهت صلاحيتها.",
  },
} satisfies LocaleTranslation<typeof memberJa, "ar">;
