import type { LocaleTranslation } from "@/shared/i18n";
import type { taskJa } from "../ja";

export default {
  status: {
    todo: "قيد الانتظار",
    in_progress: "قيد التنفيذ",
    review: "مراجعة",
    done: "تم",
    archived: "مؤرشف",
  },
  priority: {
    low: "منخفض",
    medium: "متوسط",
    high: "مرتفع",
    urgent: "عاجل",
  },
  filter: {
    open: "مفتوح",
    review: "مراجعة",
    done: "تم",
    overdue: "متأخر",
  },
  tasks: "المهام",
  count: "{{count}} مهام",
  field: {
    description: "الوصف",
  },
  noDescription: "لا يوجد وصف",
} satisfies LocaleTranslation<typeof taskJa, "ar">;
