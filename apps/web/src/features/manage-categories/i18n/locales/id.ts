import type { LocaleTranslation } from "@/shared/i18n";
import type { manageCategoriesJa } from "../ja";

export default {
  title: "Kategori",
  description:
    "Kelompokkan tugas berdasarkan jenis pekerjaan, seperti desain, pengembangan, atau dokumentasi. Pilih kategori saat membuat atau menyunting tugas.",
  empty: "Belum ada kategori. Tambahkan di bawah.",
  name: "Nama",
  color: "Warna",
  tasks: "{{count}} tugas",
  noTasks: "Tidak ada tugas",
  add: "Tambah kategori",
  newName: "Kategori baru (mis. Desain)",
  remove: "Hapus {{name}}",
  removeConfirm: "Tekan lagi untuk menghapus. Tugasnya tetap ada, tanpa kategori.",
  readOnly: "Editor dan admin proyek dapat mengubah kategorinya.",
  errors: {
    category_name_required: "Masukkan nama.",
    category_name_too_long: "Gunakan paling banyak 60 karakter.",
    category_name_taken: "Kategori lain sudah memakai nama ini.",
    category_color_invalid: "Warna tidak valid.",
    failed: "Tidak dapat disimpan.",
  },
} satisfies LocaleTranslation<typeof manageCategoriesJa, "id">;
