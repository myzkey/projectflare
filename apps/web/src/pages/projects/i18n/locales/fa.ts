import type { LocaleTranslation } from "@/shared/i18n";
import type { projectsPageJa } from "../ja";

export default {
  roadmap: "نقشهٔ راه",
  roadmapDescription: "تاریخ‌ها و نقاط عطف {{count}} پروژه",
  roadmapDescription_one: "تاریخ‌ها و نقاط عطف {{count}} پروژه",
  all: "همهٔ پروژه‌ها",
  open: "{{count}} باز",
  behind: "عقب‌افتاده",
  onTrack: "طبق برنامه",
  arrange: "مرتب کردن",
  doneArranging: "تمام",
  moveUp: "انتقال به بالا",
  moveDown: "انتقال به پایین",
  resetOrder: "بازگشت به ترتیب پیش‌فرض",
  empty: "هنوز پروژه‌ای نیست.",
} satisfies LocaleTranslation<typeof projectsPageJa, "fa">;
