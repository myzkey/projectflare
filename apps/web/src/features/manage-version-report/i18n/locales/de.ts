import type { LocaleTranslation } from "@/shared/i18n";
import type { manageVersionReportJa } from "../ja";

export default {
  title: "Versionsmeldung",
  help: "Optional. Teilt dem Maintainer von ProjectFlare mit, welche Version diese Installation ausführt, damit Support und Sicherheitskorrekturen geplant werden können. Es wird nichts gesendet, bis ein Admin die Meldung einschaltet. Sie ist unabhängig von der Update-Prüfung.",
  notAvailable: "Nur Eigentümer und Admins der zuerst eingerichteten Organisation können diese Einstellung einsehen.",
  managed:
    "Ihr Anbieter betreibt diese Installation und kennt ihre Version bereits. Von hier aus wird keine Versionsmeldung gesendet.",
  loadFailed: "Die Einstellungen der Versionsmeldung konnten nicht geladen werden. Laden Sie die Seite neu.",
  switchLabel: "Versionsmeldung senden",
  stateOn: "Eingeschaltet. Etwa einmal am Tag wird eine Meldung gesendet.",
  stateBlocked: "Eingeschaltet, aber derzeit wird nichts gesendet.",
  stateOff: "Ausgeschaltet. Es wird nichts gesendet.",
  stateUnchosen: "Es wurde noch nichts gewählt, daher ist die Meldung ausgeschaltet. Es wird nichts gesendet.",
  blocked: {
    forcedOff:
      "Diese Installation schaltet die Meldung über die Variable VERSION_REPORT zwingend aus. Es wird nichts gesendet, und sie lässt sich hier nicht einschalten.",
    noDestination:
      "Es ist kein Ziel konfiguriert (Variable VERSION_REPORT_URL), daher kann nichts gesendet werden. Die Meldung lässt sich erst einschalten, wenn ein Ziel festgelegt ist.",
    invalidDestination:
      "Das Ziel in VERSION_REPORT_URL ist keine einfache https-Adresse. Es wird nichts gesendet, und die Meldung lässt sich nicht einschalten.",
    build:
      "Diese Bereitstellung hat keine offizielle Build-ID (12 hexadezimale Zeichen). Es wird nichts gesendet, und die Meldung lässt sich nicht einschalten. Verwenden Sie das offizielle Deploy-Skript.",
    unreportable:
      "Das Feld {{field}} dieser Bereitstellung hat keine Form, die die Meldung übertragen kann. Es wird nichts gesendet, und die Meldung lässt sich nicht einschalten.",
  },
  whatLabel: "Was gesendet wird",
  whatValue:
    "Nur die sechs unten gezeigten Felder. Keine Namen, E-Mail-Adressen, URLs, Zählwerte oder Inhalte von Aufgaben und Wiki.",
  destinationLabel: "Ziel",
  destinationNone: "Nicht konfiguriert",
  frequencyLabel: "Häufigkeit",
  frequencyValue: "Etwa einmal alle 24 Stunden",
  retentionLabel: "Aufbewahrung",
  retentionValue:
    "Wird 60 Tage nach der letzten Meldung gelöscht. Die Datenbank des Empfängers kann einen gelöschten Eintrag noch bis zu 30 weitere Tage wiederherstellen.",
  stopLabel: "So beenden Sie es",
  stopValue:
    "Schalten Sie die Meldung hier jederzeit aus: Ab diesem Moment wird nichts mehr gesendet. Auch die Variable VERSION_REPORT mit dem Wert off beendet sie.",
  payloadLabel: "Das sendet diese Installation",
  idPlaceholder: "zufällige ID, die beim Einschalten erzeugt wird",
  idLabel: "Instanz-ID",
  idHelp:
    "Eine zufällige ID, die aus keiner Angabe über Sie, Ihre Organisation oder Ihren Server gebildet wird. Sie bleibt gleich, wenn Sie die Meldung aus- und wieder einschalten.",
  newId: "Neue ID erzeugen",
  newIdDone: "Eine neue ID wurde erzeugt.",
  lastLabel: "Letzter Versuch",
  nextLabel: "Nächste Meldung",
  result: {
    sent: "Empfangen",
    rejected: "Vom Empfänger abgelehnt",
    redirected: "Nicht gesendet: Das Ziel antwortete mit einer Weiterleitung",
    rateLimited: "Der Empfänger bat um Wartezeit",
    unavailable: "Der Empfänger war nicht verfügbar",
    unreachable: "Der Empfänger war nicht erreichbar",
  },
  turnedOn: "Die Versionsmeldung ist eingeschaltet.",
  turnedOff: "Die Versionsmeldung ist ausgeschaltet. Es wird nichts mehr gesendet.",
  saveFailed: "Speichern fehlgeschlagen. Versuchen Sie es erneut.",
  details: "Einzelheiten in der Dokumentation",
  onboardingTitle: "Ausgeführte Version mitteilen?",
  onboardingHelp:
    "ProjectFlare kann seinem Maintainer mitteilen, welche Version diese Installation ausführt. Das ist freiwillig und bleibt ausgeschaltet, solange Sie das Senden nicht wählen. Sie können es jederzeit unter Einstellungen → System ändern.",
  choiceLabel: "Versionsmeldung",
  choiceSend: "Versionsmeldung senden",
  choiceKeepOff: "Nicht senden",
} satisfies LocaleTranslation<typeof manageVersionReportJa, "de">;
