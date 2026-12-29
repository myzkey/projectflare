import type { LocaleTranslation } from "@/shared/i18n";
import type { commentJa } from "../ja";

export default {
  expand: "Baca selengkapnya",
  collapse: "Tampilkan lebih sedikit",
  write: "Tulis komentar",
  send: "Kirim komentar",
  editComment: "Sunting komentar",
  edited: "disunting",
  reactions: "Reaksi",
  addReaction: "Tambahkan reaksi",
  searchEmoji: "Cari emoji",
  emojiLoading: "Memuat emoji…",
  noEmojiFound: "Emoji tidak ditemukan",
  emojiSearchFailed: "Tidak dapat memuat emoji",
  reactedBy: "{{names}} bereaksi dengan {{emoji}}",
  you: "Anda",
  reaction: {
    "+1": "Jempol ke atas",
    "-1": "Jempol ke bawah",
    laugh: "Tertawa",
    hooray: "Hore",
    confused: "Bingung",
    heart: "Hati",
    rocket: "Roket",
    eyes: "Mata",
  },
} satisfies LocaleTranslation<typeof commentJa, "id">;
