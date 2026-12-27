import type { LocaleTranslation } from "@/shared/i18n";
import type { linkTasksJa } from "../ja";

export default {
  title: "Dependensi",
  count: "{{count}} dependensi",
  hint: "Tugas kedua dimulai setelah tugas pertama selesai.",
  empty: "Belum ada dependensi.",
  submit: "Hubungkan tugas",
  predecessor: "Kerjakan dulu",
  successor: "Lalu mulai",
  sameTask: "Pilih dua tugas yang berbeda.",
} satisfies LocaleTranslation<typeof linkTasksJa, "id">;
