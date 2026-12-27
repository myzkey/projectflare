import type { LocaleTranslation } from "@/shared/i18n";
import type { mentionsPanelJa } from "../ja";

export default {
  title: "Untuk Anda",
  empty: "Sebutan dan tugas yang ditugaskan kepada Anda akan muncul di sini.",
  viewAll: "Lihat semua",
  unread: "{{count}} baru untuk Anda",
  noUnread: "Tidak ada yang baru untuk Anda",
} satisfies LocaleTranslation<typeof mentionsPanelJa, "id">;
