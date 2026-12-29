import type { LocaleTranslation } from "@/shared/i18n";
import type { commentJa } from "../ja";

export default {
  expand: "Lire la suite",
  collapse: "Afficher moins",
  write: "Écrire un commentaire",
  send: "Envoyer le commentaire",
  editComment: "Modifier le commentaire",
  edited: "modifié",
  reactions: "Réactions",
  addReaction: "Ajouter une réaction",
  searchEmoji: "Rechercher un emoji",
  emojiLoading: "Chargement des emojis…",
  noEmojiFound: "Aucun emoji trouvé",
  emojiSearchFailed: "Impossible de charger les emojis",
  reactedBy: "{{names}} a réagi avec {{emoji}}",
  you: "Vous",
  reaction: {
    "+1": "Pouce levé",
    "-1": "Pouce baissé",
    laugh: "Rire",
    hooray: "Hourra",
    confused: "Perplexe",
    heart: "Cœur",
    rocket: "Fusée",
    eyes: "Yeux",
  },
} satisfies LocaleTranslation<typeof commentJa, "fr">;
