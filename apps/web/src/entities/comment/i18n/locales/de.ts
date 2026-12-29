import type { LocaleTranslation } from "@/shared/i18n";
import type { commentJa } from "../ja";

export default {
  expand: "Weiterlesen",
  collapse: "Weniger anzeigen",
  write: "Kommentar schreiben",
  send: "Kommentar senden",
  editComment: "Kommentar bearbeiten",
  edited: "bearbeitet",
  reactions: "Reaktionen",
  addReaction: "Reaktion hinzufügen",
  reactedBy: "{{names}} hat mit {{emoji}} reagiert",
  you: "Du",
  reaction: {
    "+1": "Daumen hoch",
    "-1": "Daumen runter",
    laugh: "Lachen",
    hooray: "Hurra",
    confused: "Verwirrt",
    heart: "Herz",
    rocket: "Rakete",
    eyes: "Augen",
  },
} satisfies LocaleTranslation<typeof commentJa, "de">;
