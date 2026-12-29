import type { LocaleTranslation } from "@/shared/i18n";
import type { commentJa } from "../ja";

export default {
  expand: "قراءة المزيد",
  collapse: "عرض أقل",
  write: "اكتب تعليقًا",
  send: "إرسال التعليق",
  editComment: "تعديل التعليق",
  edited: "معدَّل",
  reactions: "التفاعلات",
  addReaction: "إضافة تفاعل",
  reactedBy: "تفاعل {{names}} بـ {{emoji}}",
  you: "أنت",
  reaction: {
    "+1": "إعجاب",
    "-1": "عدم إعجاب",
    laugh: "ضحك",
    hooray: "تهانينا",
    confused: "حيرة",
    heart: "قلب",
    rocket: "صاروخ",
    eyes: "عيون",
  },
} satisfies LocaleTranslation<typeof commentJa, "ar">;
