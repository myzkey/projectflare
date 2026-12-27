import type { LocaleTranslation } from "@/shared/i18n";
import type { flowMetricsJa } from "../ja";

export default {
  title: "Metrik alur",
  period: "Periode",
  lastDays: "{{count}} hari",
  completed: "Selesai",
  completedHint: "Tugas yang selesai dalam periode ini",
  leadTime: "Median waktu penyelesaian",
  leadTimeHint: "Dari dibuat hingga selesai",
  cycleTime: "Median waktu siklus",
  cycleTimeHint: "Dari dimulai hingga selesai",
  rework: "Pengerjaan ulang",
  reworkHint: "Berapa kali dibuka kembali setelah selesai",
  timeInStatus: "Waktu di setiap status (total)",
  throughput: "Selesai per hari",
  throughputDay: "{{date}}: {{count}} selesai",
  noValue: "—",
  unknownStatus: "Status yang dihapus",
  empty:
    "Tidak ada aktivitas tugas dalam periode ini. Metrik berasal dari riwayat perubahan status (perubahan sebelum riwayat dicatat tidak termasuk).",
  loading: "Menghitung…",
  duration: {
    minutes: "{{value}} mnt",
    hours: "{{value}} jam",
    days: "{{value}} hari",
  },
} satisfies LocaleTranslation<typeof flowMetricsJa, "id">;
