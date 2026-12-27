import type { LocaleTranslation } from "@/shared/i18n";
import type { announcementsJa } from "../ja";

export default {
  help: "Mitteilungen der Admins Ihrer Organisation und Neuigkeiten zu ProjectFlare.",
  list: "Mitteilungen",
  empty: "Noch keine Mitteilungen.",
  unread: "Ungelesen",
  justNow: "Gerade eben",
  markRead: "Als gelesen markieren",
  markAllRead: "Alle als gelesen markieren",
  releaseTitle: "ProjectFlare wurde auf {{tag}} aktualisiert",
  releaseAvailableTitle: "ProjectFlare {{tag}} ist erschienen",
  releaseAvailableHelp: "Aktualisieren Sie im Tab „System“ der Organisationseinstellungen.",
  openUpdates: "Updates öffnen",
  releaseNotes: "Versionshinweise",
  system: "ProjectFlare",
  compose: "Mitteilung schreiben",
  composeTitle: "Mitteilung schreiben",
  composeHelp: "Alle in der Organisation erhalten sie unter „Mitteilungen“.",
  title: "Titel",
  titlePlaceholder: "z. B. Wartung am Abend des 28.12.",
  body: "Einzelheiten (optional)",
  post: "Veröffentlichen",
  cancel: "Abbrechen",
  delete: "Löschen",
  deleteConfirm: "Diese Mitteilung löschen?",
  failed: "Speichern nicht möglich: {{message}}",
} satisfies LocaleTranslation<typeof announcementsJa, "de">;
