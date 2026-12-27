import type { LocaleTranslation } from "@/shared/i18n";
import type { editProfileJa } from "../ja";

export default {
  title: "الملف الشخصي",
  name: "الاسم المعروض",
  nameHint: "يظهر على المهام المسندة إليك وتعليقاتك وقوائم الأعضاء.",
  email: "البريد الإلكتروني",
  emailHint: "البريد الإلكتروني الذي سجّلت الدخول به عبر Cloudflare Access. لا يمكن تغييره هنا.",
  saved: "تم حفظ الملف الشخصي.",
  invalidName: "أدخل اسمًا معروضًا من 1 إلى 80 حرفًا.",
} satisfies LocaleTranslation<typeof editProfileJa, "ar">;
