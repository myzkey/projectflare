import type { LocaleTranslation } from "@/shared/i18n";
import type { announcementsJa } from "../ja";

export default {
  help: "Pengumuman dari admin organisasi Anda, dan pembaruan ProjectFlare.",
  list: "Pengumuman",
  empty: "Belum ada pengumuman.",
  unread: "Belum dibaca",
  justNow: "Baru saja",
  markRead: "Tandai sudah dibaca",
  markAllRead: "Tandai semua sudah dibaca",
  releaseTitle: "ProjectFlare telah diperbarui ke {{tag}}",
  releaseAvailableTitle: "ProjectFlare {{tag}} telah dirilis",
  releaseAvailableHelp: "Perbarui dari tab Sistem di Pengaturan organisasi.",
  openUpdates: "Buka pembaruan",
  releaseNotes: "Catatan rilis",
  system: "ProjectFlare",
  compose: "Tulis pengumuman",
  composeTitle: "Tulis pengumuman",
  composeHelp: "Semua orang di organisasi menerimanya di Pengumuman.",
  title: "Judul",
  titlePlaceholder: "mis. Pemeliharaan pada malam 28 Des",
  body: "Detail (opsional)",
  post: "Kirim",
  cancel: "Batal",
  delete: "Hapus",
  deleteConfirm: "Hapus pengumuman ini?",
  failed: "Tidak dapat menyimpan: {{message}}",
} satisfies LocaleTranslation<typeof announcementsJa, "id">;
