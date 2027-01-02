import type { LocaleTranslation } from "@/shared/i18n";
import type { shareDiagnosticsJa } from "../ja";

export default {
  title: "التشخيصات",
  help: "الإصدارات وحالة الجاهزية وأعداد مهام الخلفية، لإرفاقها ببلاغ عن خلل أو باستفسار. لا يُرسَل شيء تلقائيًا: راجِعها وانسخها وشاركها بنفسك.",
  notAvailable: "لا يمكن عرض التشخيصات إلا لمالكي ومسؤولي المؤسسة التي أُعدّت أولًا.",
  show: "عرض التشخيصات",
  refresh: "تحديث",
  preview: "ما سيُنسخ",
  review:
    "راجِعها قبل مشاركتها. لا تحتوي على أسماء أو عناوين بريد إلكتروني أو روابط أو رموز وصول أو محتوى المهام والويكي.",
  copy: "نسخ التشخيصات",
  copied: "تم نسخ التشخيصات.",
  loadFailed: "تعذّر الحصول على التشخيصات. حاول مرة أخرى.",
  report: "الإبلاغ عن مشكلة على GitHub",
} satisfies LocaleTranslation<typeof shareDiagnosticsJa, "ar">;
