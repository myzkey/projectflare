import type { LocaleTranslation } from "@/shared/i18n";
import type { editProjectJa } from "../ja";

export default {
  edit: "إعدادات المشروع",
  general: "التفاصيل",
  help: "يظهر الوصف والفترة تحت «حول هذا المشروع» في النظرة العامة.",
  icon: "الأيقونة",
  color: "اللون",
  none: "بلا",
  colors: {
    blue: "أزرق",
    teal: "أزرق مخضر",
    violet: "بنفسجي",
    amber: "كهرماني",
    rose: "وردي",
    green: "أخضر",
  },
  otherIcon: "رمز تعبيري آخر",
  otherIconHelp: "اكتب أو الصق رمزًا تعبيريًا واحدًا غير موجود في القائمة.",
  iconRule: "اختر رمزًا تعبيريًا واحدًا للأيقونة.",
  key: "المفتاح",
  keyHelp:
    "بداية معرّفات المهام ({{example}}): من 2 إلى 6 أحرف إنجليزية أو أرقام من 0 إلى 9، تبدأ بحرف، ولا تتكرر داخل المؤسسة.",
  keyChangeWarning:
    "يغيّر المفتاح الجديد معرّف كل مهمة في هذا المشروع إلى {{key}}-1 وهكذا. لن تعثر الروابط والملاحظات ذات المعرّفات القديمة عليها بعد الآن.",
  keyRule: "استخدم من 2 إلى 6 أحرف إنجليزية أو أرقام من 0 إلى 9، تبدأ بحرف.",
  keyTaken: "يستخدم مشروع آخر هذا المفتاح.",
  failed: "تعذّر الحفظ: {{message}}",
  periodRule: "يجب أن يكون تاريخ الانتهاء في تاريخ البدء أو بعده.",
  saved: "تم تحديث المشروع.",
  adminsOnly: "لا يمكن إلا لمشرفي المشروع تعديله.",
} satisfies LocaleTranslation<typeof editProjectJa, "ar">;
