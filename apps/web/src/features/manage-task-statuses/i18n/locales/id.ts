import type { LocaleTranslation } from "@/shared/i18n";
import type { taskStatusesJa } from "../ja";

export default {
  title: "Status",
  name: "Nama status",
  color: "Warna status",
  new: "Status baru",
  done: "Selesai",
  review: "Ditinjau",
  help: "Kolom papan dan keadaan tugas, dari kiri ke kanan sesuai urutan ini. Tugas dalam status yang ditandai selesai dihitung selesai dalam progres, dan tidak termasuk dalam saringan terbuka maupun yang terlambat. Tugas dalam status yang ditandai ditinjau ditampilkan oleh saringan Ditinjau.",
  drag: "Seret untuk mengurutkan ulang {{name}}",
  moveUp: "Pindahkan {{name}} ke atas",
  moveDown: "Pindahkan {{name}} ke bawah",
  add: "Tambah status",
  errors: {
    nameTaken: "Status lain sudah memakai nama ini. Pilih nama lain.",
    failed: "Status tidak dapat disimpan. Silakan coba lagi.",
  },
} satisfies LocaleTranslation<typeof taskStatusesJa, "id">;
