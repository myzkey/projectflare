import type { LocaleTranslation } from "@/shared/i18n";
import type { commentJa } from "../ja";

export default {
  expand: "Les mer",
  collapse: "Vis mindre",
  write: "Skriv kommentar",
  send: "Send kommentar",
  editComment: "Rediger kommentar",
  edited: "redigert",
  reactions: "Reaksjoner",
  addReaction: "Legg til reaksjon",
  searchEmoji: "Søk etter emoji",
  emojiLoading: "Laster inn emojier…",
  noEmojiFound: "Fant ingen emojier",
  emojiSearchFailed: "Kunne ikke laste inn emojier",
  reactedBy: "{{names}} reagerte med {{emoji}}",
  you: "Du",
  reaction: {
    "+1": "Tommel opp",
    "-1": "Tommel ned",
    laugh: "Latter",
    hooray: "Hurra",
    confused: "Forvirret",
    heart: "Hjerte",
    rocket: "Rakett",
    eyes: "Øyne",
  },
} satisfies LocaleTranslation<typeof commentJa, "nb">;
