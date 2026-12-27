import type { LocaleTranslation } from "@/shared/i18n";
import type { ganttJa } from "../ja";

export default {
  title: "Diagram Gantt",
  scale: {
    label: "Skala",
    day: "Hari",
    week: "Minggu",
    month: "Bulan",
  },
  today: "Hari ini",
  fitAll: "Tampilkan semua",
  fitAllHint: "Beralih ke skala yang menampilkan semua tugas berjadwal",
  showToday: "Ke hari ini",
  showUndated: "Tampilkan yang tanpa tanggal",
  undated: "Tanpa tanggal",
  empty: "Belum ada tugas berjadwal. Atur tanggal mulai atau tenggat untuk melihat tugas di sini.",
  datedCount: "{{dated}} dari {{total}} berjadwal",
  dragHint: "Seret batang untuk memindahkannya, atau tepinya untuk mengubah tanggal mulai atau tenggat.",
  dependencies: "Dependensi",
  columns: {
    task: "Tugas",
    start: "Mulai",
    due: "Tenggat",
  },
  legend: "Keterangan",
  weekend: "Akhir pekan",
  previous: "Tanggal sebelumnya",
  next: "Tanggal berikutnya",
  landscape: "Putar ke lanskap untuk melihat lebih banyak tanggal",
} satisfies LocaleTranslation<typeof ganttJa, "id">;
