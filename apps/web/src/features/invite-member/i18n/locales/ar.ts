import type { LocaleTranslation } from "@/shared/i18n";
import type { inviteMemberJa } from "../ja";

export default {
  open: "دعوة عضو",
  title: "الدعوة إلى المؤسسة",
  project: "المشروع المراد الانضمام إليه (اختياري)",
  noProject: "بلا (المؤسسة فقط)",
  email: "عنوان البريد الإلكتروني المراد دعوته",
  send: "إرسال الدعوة",
  sent: "تم إرسال الدعوة إلى {{email}}.",
  added: "تمت إضافة {{email}} إلى المشروع.",
  notSent: "لم يُرسل أي بريد إلكتروني. أرسل هذا الرابط إلى {{email}} (صالح حتى {{date}}).",
  link: "رابط الدعوة",
  copy: "نسخ",
  copied: "تم نسخ رابط الدعوة.",
  hint: "ينضم المدعوون عندما يسجّلون الدخول بعنوان البريد الإلكتروني هذا. يجب أن تسمح سياسة Cloudflare Access لهذا العنوان (أو نطاقه) بتسجيل الدخول أولًا.",
  accessGuide: "كيفية السماح لهم في Access",
} satisfies LocaleTranslation<typeof inviteMemberJa, "ar">;
