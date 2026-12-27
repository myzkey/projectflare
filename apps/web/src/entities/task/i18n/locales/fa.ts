import type { LocaleTranslation } from "@/shared/i18n";
import type { taskJa } from "../ja";

export default {
  status: {
    todo: "برای انجام",
    in_progress: "در حال انجام",
    review: "بازبینی",
    done: "انجام شد",
    archived: "بایگانی",
  },
  priority: {
    low: "کم",
    medium: "متوسط",
    high: "زیاد",
    urgent: "فوری",
  },
  filter: {
    open: "باز",
    review: "بازبینی",
    done: "انجام‌شده",
    overdue: "دیرکرده",
  },
  tasks: "وظایف",
  count: "{{count}} وظیفه",
  field: {
    description: "توضیح",
  },
  noDescription: "بدون توضیح",
} satisfies LocaleTranslation<typeof taskJa, "fa">;
