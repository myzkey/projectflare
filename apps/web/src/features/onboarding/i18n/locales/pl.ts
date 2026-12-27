import type { LocaleTranslation } from "@/shared/i18n";
import type { onboardingJa } from "../ja";

export default {
  checklistTitle: "Pierwsze kroki",
  checklistProgress: "Ukończono {{done}} z {{total}}",
  hideChecklist: "Ukryj",
  done: "Gotowe",
  sampleTitle: "Usuń przykładowy projekt",
  sampleHelp:
    "„{{name}}” służy do wypróbowania aplikacji. Usuń go razem z zadaniami i wiki, gdy przestanie być potrzebny.",
  removeSample: "Usuń",
  removeSampleConfirm:
    "Spowoduje to usunięcie „{{name}}” wraz z zadaniami, wiki i plikami. Tej operacji nie można cofnąć.",
  removeSampleConfirmButton: "Usuń",
  cancel: "Anuluj",
  sampleRemoved: "Usunięto przykładowy projekt.",
  projectTitle: "Utwórz pierwszy projekt",
  projectHelp: "Miejsce, w którym spotyka się praca Twojego zespołu. Na początek wystarczy nazwa.",
  createProject: "Utwórz",
  inviteTitle: "Zaproś zespół",
  inviteHelp: "Zapraszaj osoby przez e-mail. Gdy nie można wysłać wiadomości, możesz udostępnić link z zaproszeniem.",
  invite: "Zaproś",
  updatesTitle: "Przygotuj się na aktualizacje",
  updatesHelp: "Zarejestruj raz deploy hook, a nowe wydania będzie można instalować z panelu administracyjnego.",
  openUpdates: "Otwórz ustawienia",
  welcomeTitle: "Witamy w {{workspace}}",
  welcomeHelp: "Trzy miejsca, od których warto zacząć pracę zespołu w ProjectFlare:",
  welcomeMyTasks: "Moje zadania: zadania przypisane do Ciebie, od najbliższego terminu.",
  welcomeMentions: "Powiadomienia: @wzmianki i przypisania. Napisz „@nazwa” w komentarzu, aby kogoś powiadomić.",
  welcomeProfile: "Ustawienia osobiste: wyświetlana nazwa i język.",
  openProfile: "Otwórz ustawienia osobiste",
  start: "Zaczynamy",
} satisfies LocaleTranslation<typeof onboardingJa, "pl">;
