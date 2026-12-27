import type { LocaleTranslation } from "@/shared/i18n";
import type { inboxJa } from "../ja";

export default {
  title: "Kotak masuk",
  unread: "Belum dibaca",
  action: {
    assigned: "{{actor}} menugaskan {{task}} kepada Anda",
    commented: "{{actor}} mengomentari {{task}}",
    mentioned: "{{actor}} menyebut Anda di {{task}}",
  },
  someone: "Sebuah otomatisasi",
  aTask: "sebuah tugas",
  time: {
    justNow: "baru saja",
  },
  markRead: "Tandai sudah dibaca",
  markUnread: "Tandai belum dibaca",
  markAllRead: "Tandai semua sudah dibaca",
} satisfies LocaleTranslation<typeof inboxJa, "id">;
