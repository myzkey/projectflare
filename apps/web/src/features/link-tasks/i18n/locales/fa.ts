import type { LocaleTranslation } from "@/shared/i18n";
import type { linkTasksJa } from "../ja";

export default {
  title: "وابستگی‌ها",
  count: "{{count}} وابستگی",
  count_one: "{{count}} وابستگی",
  hint: "وظیفهٔ دوم پس از پایان وظیفهٔ اول شروع می‌شود.",
  empty: "هنوز وابستگی‌ای نیست.",
  submit: "پیوند وظایف",
  predecessor: "اول انجام شود",
  successor: "سپس شروع شود",
  sameTask: "دو وظیفهٔ متفاوت انتخاب کنید.",
} satisfies LocaleTranslation<typeof linkTasksJa, "fa">;
