import type { LocaleTranslation } from "@/shared/i18n";
import type { bulkEditTasksJa } from "../ja";

export default {
  select: "انتخاب «{{title}}»",
  selectAll: "انتخاب همهٔ وظیفه‌های نمایش‌داده‌شده",
  bar: "تغییر وظیفه‌های انتخاب‌شده",
  selected: "{{count}} مورد انتخاب شده",
  clear: "پاک کردن انتخاب",
  status: "وضعیت",
  priority: "اولویت",
  assignee: "مسئول",
  due: "سررسید",
  choose: "تغییر…",
  updated: "{{count}} وظیفه به‌روز شد",
  updated_one: "{{count}} وظیفه به‌روز شد",
} satisfies LocaleTranslation<typeof bulkEditTasksJa, "fa">;
