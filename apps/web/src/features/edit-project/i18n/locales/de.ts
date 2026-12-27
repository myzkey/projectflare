import type { LocaleTranslation } from "@/shared/i18n";
import type { editProjectJa } from "../ja";

export default {
  edit: "Projekteinstellungen",
  general: "Details",
  help: "Beschreibung und Zeitraum erscheinen in der Übersicht unter „Über dieses Projekt“.",
  icon: "Symbol",
  color: "Farbe",
  none: "Keine",
  colors: {
    blue: "Blau",
    teal: "Petrol",
    violet: "Violett",
    amber: "Bernstein",
    rose: "Rosa",
    green: "Grün",
  },
  otherIcon: "Anderes Emoji",
  otherIconHelp: "Geben Sie ein Emoji ein, das nicht in der Liste steht, oder fügen Sie es ein.",
  iconRule: "Wählen Sie ein einzelnes Emoji als Symbol.",
  key: "Schlüssel",
  keyHelp:
    "Der Anfang der Aufgaben-IDs ({{example}}): 2–6 Buchstaben oder Ziffern, beginnend mit einem Buchstaben, eindeutig in der Organisation.",
  keyChangeWarning:
    "Ein neuer Schlüssel ändert die ID jeder Aufgabe in diesem Projekt, zu {{key}}-1 usw. Links und Notizen mit den alten IDs finden sie dann nicht mehr.",
  keyRule: "Verwenden Sie 2–6 Buchstaben oder Ziffern, beginnend mit einem Buchstaben.",
  keyTaken: "Ein anderes Projekt verwendet diesen Schlüssel.",
  failed: "Speichern nicht möglich: {{message}}",
  periodRule: "Das Enddatum muss am oder nach dem Startdatum liegen.",
  saved: "Projekt aktualisiert.",
  adminsOnly: "Nur die Admins des Projekts können es bearbeiten.",
} satisfies LocaleTranslation<typeof editProjectJa, "de">;
