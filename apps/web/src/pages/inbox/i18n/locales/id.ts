import type { LocaleTranslation } from "@/shared/i18n";
import type { inboxPageJa } from "../ja";

export default {
  tabs: {
    notifications: "Notifikasi",
    announcements: "Pengumuman",
  },
  list: "Notifikasi",
  show: "Tampilkan",
  all: "Semua",
  unread: "Belum dibaca",
  unreadCount: "{{count}} belum dibaca",
  help: "Tugas yang ditugaskan kepada Anda, komentar pada tugas Anda, dan @sebutan masuk ke sini. Untuk menyebut seseorang dalam komentar, tulis “@” lalu namanya (atau bagian email sebelum @).",
  empty:
    "Belum ada notifikasi. Notifikasi muncul di sini saat seseorang menugaskan tugas kepada Anda atau menyebut Anda.",
  emptyUnread: "Tidak ada notifikasi yang belum dibaca.",
  showMore: "Tampilkan lebih banyak",
} satisfies LocaleTranslation<typeof inboxPageJa, "id">;
