import type { LocaleTranslation } from "@/shared/i18n";
import type { bulkEditTasksJa } from "../ja";

export default {
  select: "Pilih “{{title}}”",
  selectAll: "Pilih semua tugas yang ditampilkan",
  bar: "Ubah tugas yang dipilih",
  selected: "{{count}} dipilih",
  clear: "Hapus pilihan",
  status: "Status",
  priority: "Prioritas",
  assignee: "Penanggung jawab",
  due: "Tenggat",
  choose: "Ubah…",
  updated: "{{count}} tugas diperbarui",
} satisfies LocaleTranslation<typeof bulkEditTasksJa, "id">;
