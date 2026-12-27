import type { LocaleTranslation } from "@/shared/i18n";
import type { manageRecurrencesJa } from "../ja";

export default {
  errors: {
    recurrence_limit_reached: "این پروژه هم‌اکنون بیشترین تعداد وظیفهٔ تکراری مجاز را دارد. ابتدا یکی را حذف کنید.",
  },
} satisfies LocaleTranslation<typeof manageRecurrencesJa, "fa">;
