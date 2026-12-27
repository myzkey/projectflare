import type { LocaleTranslation } from "@/shared/i18n";
import type { roadmapJa } from "../ja";

export default {
  title: "نقشهٔ راه",
  expandAll: "باز کردن همه",
  collapseAll: "بستن همه",
  projectCount: "{{count}} پروژه",
  projectCount_one: "{{count}} پروژه",
  noProjects: "پروژه‌ای برای نمایش نیست.",
  truncated: "برخی وظیفه‌ها نشان داده نمی‌شوند، چون تعدادشان زیاد است.",
  unscheduled: "بدون تاریخ",
  archivedCount: "{{count}} بایگانی‌شده",
  archivedCount_one: "{{count}} بایگانی‌شده",
  columns: {
    project: "پروژه",
    state: "وضعیت",
    progress: "پیشرفت",
  },
  state: {
    done: "انجام شد",
    late: "با سررسید گذشته",
    atRisk: "در خطر",
    notStarted: "شروع‌نشده",
    onTrack: "طبق برنامه",
  },
  legend: {
    label: "راهنما",
    progress: "پیشرفت",
    milestone: "نقطهٔ عطف",
  },
} satisfies LocaleTranslation<typeof roadmapJa, "fa">;
