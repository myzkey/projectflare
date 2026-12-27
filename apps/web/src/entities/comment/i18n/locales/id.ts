import type { LocaleTranslation } from "@/shared/i18n";
import type { commentJa } from "../ja";

export default {
  title: "Komentar",
  count: "{{count}} komentar",
  empty: "Belum ada komentar.",
  showMore: "Tampilkan komentar lainnya",
  expand: "Baca selengkapnya",
  collapse: "Tampilkan lebih sedikit",
  write: "Tulis komentar",
  send: "Kirim komentar",
  editComment: "Sunting komentar",
  edited: "disunting",
} satisfies LocaleTranslation<typeof commentJa, "id">;
