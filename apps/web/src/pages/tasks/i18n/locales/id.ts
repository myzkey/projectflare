import type { LocaleTranslation } from "@/shared/i18n";
import type { taskListJa } from "../ja";

export default {
  search: "Cari tugas",
  searchPlaceholder: "Cari di proyek ini",
  noMatches: "Tidak ada tugas yang cocok.",
  notSet: "Belum diatur",
  unassigned: "Belum ditugaskan",
  previousMonth: "Bulan sebelumnya",
  nextMonth: "Bulan berikutnya",
  previousWeek: "Minggu sebelumnya",
  nextWeek: "Minggu berikutnya",
  today: "Hari ini",
  calendarRange: "Rentang",
  month: "Bulan",
  week: "Minggu",
  moreTasks: "{{count}} lagi",
  openDay: "Tampilkan daftar tugas {{date}} ({{count}})",
  noTasksOnDay: "Tidak ada tugas pada hari ini.",
  noTasksThisMonth: "Tidak ada tugas yang jatuh tempo atau dimulai bulan ini.",
  noTasksThisWeek: "Tidak ada tugas yang jatuh tempo atau dimulai minggu ini.",
  undatedHidden: "{{count}} tugas tanpa tenggat maupun tanggal mulai tidak ditampilkan.",
} satisfies LocaleTranslation<typeof taskListJa, "id">;
