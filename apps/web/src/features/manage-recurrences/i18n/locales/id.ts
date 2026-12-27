import type { LocaleTranslation } from "@/shared/i18n";
import type { manageRecurrencesJa } from "../ja";

export default {
  errors: {
    recurrence_limit_reached:
      "Proyek ini sudah memiliki jumlah tugas berulang maksimum. Hapus salah satu terlebih dahulu.",
  },
} satisfies LocaleTranslation<typeof manageRecurrencesJa, "id">;
