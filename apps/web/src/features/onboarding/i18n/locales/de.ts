import type { LocaleTranslation } from "@/shared/i18n";
import type { onboardingJa } from "../ja";

export default {
  checklistTitle: "Erste Schritte",
  checklistProgress: "{{done}} von {{total}} erledigt",
  hideChecklist: "Ausblenden",
  done: "Erledigt",
  sampleTitle: "Beispielprojekt entfernen",
  sampleHelp:
    "„{{name}}“ ist zum Ausprobieren da. Entfernen Sie es samt Aufgaben und Wiki, sobald Sie es nicht mehr brauchen.",
  removeSample: "Entfernen",
  removeSampleConfirm:
    "Damit wird „{{name}}“ samt Aufgaben, Wiki und Dateien entfernt. Das kann nicht rückgängig gemacht werden.",
  removeSampleConfirmButton: "Entfernen",
  cancel: "Abbrechen",
  sampleRemoved: "Das Beispielprojekt wurde entfernt.",
  projectTitle: "Erstes Projekt erstellen",
  projectHelp: "Hier kommt die Arbeit Ihres Teams zusammen. Ein Name genügt für den Anfang.",
  createProject: "Erstellen",
  inviteTitle: "Team einladen",
  inviteHelp:
    "Laden Sie Personen per E-Mail ein. Kann keine E-Mail gesendet werden, können Sie stattdessen den Einladungslink weitergeben.",
  invite: "Einladen",
  updatesTitle: "Für Updates vorbereiten",
  updatesHelp:
    "Registrieren Sie einmal einen Deploy Hook, dann lassen sich neue Releases über die Verwaltung installieren.",
  openUpdates: "Einstellungen öffnen",
  welcomeTitle: "Willkommen bei {{workspace}}",
  welcomeHelp: "Drei Orte, um mit der Arbeit Ihres Teams in ProjectFlare zu beginnen:",
  welcomeMyTasks: "Meine Aufgaben: die Ihnen zugewiesenen Aufgaben, die am frühesten fälligen zuerst.",
  welcomeMentions:
    "Benachrichtigungen: @Erwähnungen und Zuweisungen. Schreiben Sie „@Name“ in einen Kommentar, um jemanden zu benachrichtigen.",
  welcomeProfile: "Persönliche Einstellungen: Ihr Anzeigename und Ihre Sprache.",
  openProfile: "Persönliche Einstellungen öffnen",
  start: "Los geht’s",
} satisfies LocaleTranslation<typeof onboardingJa, "de">;
