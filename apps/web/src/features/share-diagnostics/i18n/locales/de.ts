import type { LocaleTranslation } from "@/shared/i18n";
import type { shareDiagnosticsJa } from "../ja";

export default {
  title: "Diagnose",
  help: "Versionen, Bereitschaft und Anzahl der Hintergrundaufgaben, als Beilage zu einem Fehlerbericht oder einer Frage. Nichts wird automatisch gesendet: Prüfen Sie die Angaben, kopieren Sie sie und geben Sie sie selbst weiter.",
  notAvailable: "Nur Eigentümer und Admins der zuerst eingerichteten Organisation können die Diagnose einsehen.",
  show: "Diagnose anzeigen",
  refresh: "Aktualisieren",
  preview: "Das wird kopiert",
  review:
    "Prüfen Sie die Angaben, bevor Sie sie weitergeben. Sie enthalten keine Namen, E-Mail-Adressen, URLs, Tokens oder Inhalte von Aufgaben und Wiki.",
  copy: "Diagnose kopieren",
  copied: "Diagnose kopiert.",
  loadFailed: "Die Diagnose konnte nicht abgerufen werden. Versuchen Sie es erneut.",
  report: "Problem auf GitHub melden",
} satisfies LocaleTranslation<typeof shareDiagnosticsJa, "de">;
