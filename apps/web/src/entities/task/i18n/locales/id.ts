import type { LocaleTranslation } from "@/shared/i18n";
import type { taskJa } from "../ja";

export default {
  status: {
    in_progress: "Berjalan",
    done: "Selesai",
    archived: "Diarsipkan",
  },
  priority: {
    low: "rendah",
    medium: "sedang",
    high: "tinggi",
    urgent: "mendesak",
  },
  filter: {
    open: "Terbuka",
    done: "Selesai",
    overdue: "Terlambat",
  },
  tasks: "Tugas",
  count: "{{count}} tugas",
  field: {
    description: "Deskripsi",
  },
  noDescription: "Tanpa deskripsi",
} satisfies LocaleTranslation<typeof taskJa, "id">;
