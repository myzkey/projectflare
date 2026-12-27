import type { LocaleTranslation } from "@/shared/i18n";
import type { joinJa } from "../ja";

export default {
  inviteTitle: "الانضمام إلى {{workspace}}",
  invitedBy: "دعاك {{name}}.",
  details: "ستنضم باسم {{email}} بدور {{role}}.",
  project: "ستنضم إلى المشروع «{{name}}» بدور {{role}}.",
  accept: "قبول الدعوة",
  joined: "لقد انضممت.",
  open: "فتح",
  accepting: "جار الانضمام…",
  invalid: "لا يمكن استخدام هذه الدعوة",
  invalidHelp: "انتهت صلاحيتها أو أُلغيت أو استُخدمت بالفعل. اطلب من الشخص الذي دعاك إرسالها مجددًا.",
  mismatch: "هذه الدعوة موجهة إلى {{email}}. سجّل الدخول بعنوان البريد الإلكتروني هذا.",
  signedInAs: "مسجّل الدخول باسم {{email}}",
  noAccessTitle: "لست في أي مؤسسة بعد",
  noAccessHelp:
    "ProjectFlare بالدعوة فقط. اطلب من مشرف المؤسسة دعوة عنوان البريد الإلكتروني هذا، ثم افتح الصفحة مجددًا للانضمام.",
  reload: "إعادة التحميل",
  setupTitle: "إعداد Cloudflare Access",
  setupHelp:
    "اكتمل النشر. يعمل ProjectFlare خلف Cloudflare Access، الذي يخبره بمن يسجّل الدخول. لا يمكن لأحد تسجيل الدخول حتى يتم إعداده.",
  setupAccessApp:
    "في لوحة تحكم Cloudflare، افتح Zero Trust ← Access ← Applications، وأضف تطبيقًا مستضافًا ذاتيًا لـ {{host}}، وامنحه سياسة تسمح لفريقك (مثلًا نطاق بريدكم الإلكتروني).",
  setupVariables:
    "في Workers & Pages ← هذا الـ Worker ← Settings ← Variables and Secrets، أضف ACCESS_TEAM_DOMAIN (مثال: acme.cloudflareaccess.com) وACCESS_AUD (قيمة Application Audience (AUD) Tag للتطبيق).",
  setupSignIn: "أعد تحميل هذه الصفحة وسجّل الدخول. يصبح أول من يسجّل الدخول مالك المؤسسة.",
  setupGuide: "فتح دليل الإعداد",
} satisfies LocaleTranslation<typeof joinJa, "ar">;
