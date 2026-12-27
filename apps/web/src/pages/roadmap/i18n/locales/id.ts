import type { LocaleTranslation } from "@/shared/i18n";
import type { roadmapJa } from "../ja";

export default {
  title: "Peta jalan",
  expandAll: "Bentangkan semua",
  collapseAll: "Ciutkan semua",
  projectCount: "{{count}} proyek",
  noProjects: "Tidak ada proyek untuk ditampilkan.",
  truncated: "Beberapa tugas tidak ditampilkan karena jumlahnya terlalu banyak.",
  unscheduled: "Tanpa tanggal",
  archivedCount: "{{count}} diarsipkan",
  columns: {
    project: "Proyek",
    state: "Status",
    progress: "Progres",
  },
  state: {
    done: "Selesai",
    late: "Terlambat",
    atRisk: "Berisiko",
    notStarted: "Belum dimulai",
    onTrack: "Sesuai jadwal",
  },
  legend: {
    label: "Keterangan",
    progress: "Progres",
    milestone: "Milestone",
  },
} satisfies LocaleTranslation<typeof roadmapJa, "id">;
