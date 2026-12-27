import type { LocaleTranslation } from "@/shared/i18n";
import type { onboardingPageJa } from "../ja";

export default {
  progress: "Krok {{step}} z {{total}}",
  organizationTitle: "Witamy w ProjectFlare",
  organizationHelp: "Najpierw nadaj nazwę organizacji zespołu i sobie. Obie możesz później zmienić w ustawieniach.",
  language: "Język / Language",
  languageHelp: "Język aplikacji w tej przeglądarce. Możesz go później zmienić w ustawieniach osobistych.",
  organizationName: "Nazwa organizacji",
  organizationPlaceholder: "np. Przykładowa sp. z o.o.",
  yourName: "Twoja wyświetlana nazwa",
  yourNameHelp: "Widoczna przy przypisanych Ci zadaniach i Twoich komentarzach.",
  sampleTitle: "Przykładowy projekt",
  sampleHelp: "„{{name}}” zawiera przykładowe zadania, wykres Gantta i strony wiki.",
  sampleChoice: "Co zrobić z przykładem?",
  keepSample: "Zachowaj go, aby wypróbować aplikację (możesz go później usunąć)",
  removeSample: "Usuń go i zacznij od zera",
  projectTitle: "Utwórz pierwszy projekt",
  projectHelp: "Miejsce, w którym spotyka się praca Twojego zespołu. Wystarczy nazwa; daty i członków dodasz później.",
  projectName: "Nazwa projektu",
  projectPlaceholder: "np. Nowa strona internetowa",
  inviteTitle: "Zaproś zespół",
  inviteHelp:
    "Zaproś współpracowników przez e-mail. Możesz też zaprosić ich później w Ustawienia organizacji → Zaproszenia.",
  invitedSoFar: "Zaproszeni ({{count}}): {{emails}}",
  unsentInvite:
    "Wpisany adres nie został jeszcze zaproszony. Naciśnij „Wyślij zaproszenie” lub wyczyść pole, aby kontynuować.",
  next: "Dalej",
  back: "Wstecz",
  skip: "Pomiń",
  finish: "Zaczynamy",
  saving: "Zapisywanie…",
  failed: "Nie udało się zapisać: {{message}}",
} satisfies LocaleTranslation<typeof onboardingPageJa, "pl">;
