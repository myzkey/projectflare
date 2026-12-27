import type { LocaleTranslation } from "@/shared/i18n";
import type { onboardingPageJa } from "../ja";

export default {
  progress: "Schritt {{step}} von {{total}}",
  organizationTitle: "Willkommen bei ProjectFlare",
  organizationHelp:
    "Geben Sie zuerst der Organisation Ihres Teams und sich selbst einen Namen. Beides können Sie später in den Einstellungen ändern.",
  language: "Sprache / Language",
  languageHelp:
    "Die Sprache der App in diesem Browser. Sie können sie später in den persönlichen Einstellungen ändern.",
  organizationName: "Name der Organisation",
  organizationPlaceholder: "z. B. Muster GmbH",
  yourName: "Ihr Anzeigename",
  yourNameHelp: "Wird bei Ihnen zugewiesenen Aufgaben und bei Ihren Kommentaren angezeigt.",
  sampleTitle: "Das Beispielprojekt",
  sampleHelp: "„{{name}}“ enthält Beispielaufgaben, ein Gantt-Diagramm und Wiki-Seiten.",
  sampleChoice: "Was soll mit dem Beispiel geschehen?",
  keepSample: "Behalten, um Dinge auszuprobieren (Sie können es später entfernen)",
  removeSample: "Entfernen und leer beginnen",
  projectTitle: "Erstes Projekt erstellen",
  projectHelp: "Hier kommt die Arbeit Ihres Teams zusammen. Ein Name genügt; Termine und Mitglieder können folgen.",
  projectName: "Projektname",
  projectPlaceholder: "z. B. Website-Relaunch",
  inviteTitle: "Team einladen",
  inviteHelp:
    "Laden Sie die Personen, mit denen Sie arbeiten, per E-Mail ein. Sie können auch später über Organisationseinstellungen → Einladungen einladen.",
  invitedSoFar: "Eingeladen ({{count}}): {{emails}}",
  unsentInvite:
    "Die eingegebene Adresse wurde noch nicht eingeladen. Klicken Sie auf „Einladung senden“ oder leeren Sie das Feld, um fortzufahren.",
  next: "Weiter",
  back: "Zurück",
  skip: "Überspringen",
  finish: "Los geht’s",
  saving: "Wird gespeichert…",
  failed: "Speichern nicht möglich: {{message}}",
} satisfies LocaleTranslation<typeof onboardingPageJa, "de">;
