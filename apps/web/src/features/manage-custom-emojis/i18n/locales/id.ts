import type { LocaleTranslation } from "@/shared/i18n";
import type { customEmojiJa } from "../ja";

export default {
  title: "Stempel",
  help: "Emoji khusus organisasi Anda untuk bereaksi pada komentar. Semua anggota dapat menambahkannya; hanya penambah atau admin yang dapat menghapusnya.",
  name: "Nama",
  nameHelp: "Huruf kecil, angka, - dan _ (hingga 32). Kosongkan untuk memakai nama file.",
  upload: "Unggah gambar",
  fileHint: "PNG, GIF, WebP, atau JPEG, hingga 256 KB",
  empty: "Belum ada stempel.",
  addedBy: "Ditambahkan oleh {{name}} pada {{date}}",
  delete: "Hapus",
  deleteConfirm: "Hapus {{name}}? Reaksinya juga akan dihapus.",
  added: "{{name}} ditambahkan",
  deleted: "{{name}} dihapus",
} satisfies LocaleTranslation<typeof customEmojiJa, "id">;
