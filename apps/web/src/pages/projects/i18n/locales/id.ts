import type { LocaleTranslation } from "@/shared/i18n";
import type { projectsPageJa } from "../ja";

export default {
  roadmap: "Peta jalan",
  roadmapDescription: "Tanggal dan milestone dari {{count}} proyek",
  all: "Semua proyek",
  open: "{{count}} terbuka",
  behind: "Tertinggal",
  onTrack: "Sesuai jadwal",
  arrange: "Urutkan ulang",
  doneArranging: "Selesai",
  moveUp: "Pindahkan ke atas",
  moveDown: "Pindahkan ke bawah",
  resetOrder: "Kembalikan ke urutan bawaan",
  empty: "Belum ada proyek.",
} satisfies LocaleTranslation<typeof projectsPageJa, "id">;
