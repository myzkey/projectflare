import type { LocaleTranslation } from "@/shared/i18n";
import type { commentJa } from "../ja";

export default {
  expand: "Irakurri gehiago",
  collapse: "Erakutsi gutxiago",
  write: "Idatzi iruzkina",
  send: "Bidali iruzkina",
  editComment: "Editatu iruzkina",
  edited: "editatuta",
  reactions: "Erreakzioak",
  addReaction: "Gehitu erreakzioa",
  searchEmoji: "Bilatu emojia",
  emojiLoading: "Emojiak kargatzen…",
  noEmojiFound: "Ez da emojirik aurkitu",
  emojiSearchFailed: "Ezin izan dira emojiak kargatu",
  reactedBy: "{{names}}(e)k {{emoji}} erreakzioa eman du",
  you: "Zu",
  reaction: {
    "+1": "Gora hatza",
    "-1": "Behera hatza",
    laugh: "Barrea",
    hooray: "Hurra",
    confused: "Nahasia",
    heart: "Bihotza",
    rocket: "Kohetea",
    eyes: "Begiak",
  },
} satisfies LocaleTranslation<typeof commentJa, "eu">;
