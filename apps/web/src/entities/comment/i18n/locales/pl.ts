import type { LocaleTranslation } from "@/shared/i18n";
import type { commentJa } from "../ja";

export default {
  expand: "Czytaj dalej",
  collapse: "Zwiń",
  write: "Napisz komentarz",
  send: "Wyślij komentarz",
  editComment: "Edytuj komentarz",
  edited: "edytowano",
  reactions: "Reakcje",
  addReaction: "Dodaj reakcję",
  searchEmoji: "Szukaj emoji",
  emojiLoading: "Wczytywanie emoji…",
  noEmojiFound: "Nie znaleziono emoji",
  emojiSearchFailed: "Nie udało się wczytać emoji",
  reactedBy: "{{names}} – reakcja {{emoji}}",
  you: "Ty",
  reaction: {
    "+1": "Kciuk w górę",
    "-1": "Kciuk w dół",
    laugh: "Śmiech",
    hooray: "Hura",
    confused: "Zdezorientowanie",
    heart: "Serce",
    rocket: "Rakieta",
    eyes: "Oczy",
  },
} satisfies LocaleTranslation<typeof commentJa, "pl">;
