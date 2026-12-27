import type { LocaleTranslation } from "@/shared/i18n";
import type { quickCreateTaskJa } from "../ja";

export default {
  title: "Tambah cepat",
  taskTitle: "Judul tugas",
  project: "Proyek",
  details: "Penanggung jawab dan tenggat",
  keepOpen: "Tambah lagi",
  create: "Tambah",
  openForm: "Buka formulir lengkap",
  created: "{{key}} dibuat",
  noProject: "Tidak ada proyek yang dapat Anda tambahi tugas.",
} satisfies LocaleTranslation<typeof quickCreateTaskJa, "id">;
