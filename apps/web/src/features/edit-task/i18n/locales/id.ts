import type { LocaleTranslation } from "@/shared/i18n";
import type { editTaskJa } from "../ja";

export default {
  newTask: "Tugas baru",
  editTask: "Sunting tugas",
  create: "Tambah tugas",
  taskTitle: "Judul tugas",
  dueBeforeStart: "Tenggat harus sama dengan atau setelah tanggal mulai.",
  copySuffix: " (salinan)",
  draftFound: "Anda memiliki isian yang belum disimpan dari {{date}}.",
  draftFoundConflict:
    "Anda memiliki isian yang belum disimpan dari {{date}}. Tugas ini telah diubah oleh orang lain sejak itu.",
  restoreDraft: "Pulihkan isian",
  discardDraft: "Buang",
  template: "Templat",
  noTemplate: "Tidak ada",
  replaceWithTemplate: "Ganti yang sudah Anda ketik dengan nilai dari templat?",
  replace: "Ganti",
} satisfies LocaleTranslation<typeof editTaskJa, "id">;
