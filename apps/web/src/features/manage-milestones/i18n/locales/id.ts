import type { LocaleTranslation } from "@/shared/i18n";
import type { manageMilestonesJa } from "../ja";

export default {
  title: "Milestone",
  description:
    "Titik yang dituju proyek, seperti rilis atau peninjauan. Masukkan tugas ke milestone untuk melihat kemajuannya di ringkasan dan diagram Gantt.",
  empty: "Belum ada milestone. Tambahkan di bawah.",
  name: "Nama",
  due: "Tenggat",
  tasks: "{{done}} dari {{total}} tugas selesai",
  noTasks: "Tidak ada tugas",
  add: "Tambah milestone",
  newName: "Milestone baru (mis. Rilis beta)",
  remove: "Hapus {{name}}",
  removeConfirm: "Tekan lagi untuk menghapus. Tugasnya tetap ada, tanpa milestone.",
  readOnly: "Editor dan admin proyek dapat mengubah milestone-nya.",
  errors: {
    milestone_name_required: "Masukkan nama.",
    milestone_name_too_long: "Gunakan paling banyak 120 karakter.",
    milestone_name_taken: "Milestone lain sudah memakai nama ini.",
    milestone_due_invalid: "Tenggat bukan tanggal yang valid.",
    failed: "Tidak dapat disimpan.",
  },
} satisfies LocaleTranslation<typeof manageMilestonesJa, "id">;
