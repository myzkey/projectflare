import type { LocaleTranslation } from "@/shared/i18n";
import type { manageVersionReportJa } from "../ja";

export default {
  title: "Raport o wersji",
  help: "Opcjonalne. Informuje opiekuna ProjectFlare, którą wersję uruchamia ta instalacja, aby można było planować wsparcie i poprawki bezpieczeństwa. Nic nie jest wysyłane, dopóki administrator tego nie włączy. To ustawienie jest niezależne od sprawdzania aktualizacji.",
  notAvailable:
    "To ustawienie mogą zobaczyć tylko właściciele i administratorzy organizacji skonfigurowanej jako pierwsza.",
  managed: "Tą instalacją zarządza dostawca, który zna już jej wersję. Stąd nie jest wysyłany żaden raport o wersji.",
  loadFailed: "Nie udało się wczytać ustawień raportu o wersji. Odśwież stronę, aby spróbować ponownie.",
  switchLabel: "Wysyłaj raport o wersji",
  stateOn: "Włączone. Raport jest wysyłany mniej więcej raz dziennie.",
  stateBlocked: "Włączone, ale obecnie nic nie jest wysyłane.",
  stateOff: "Wyłączone. Nic nie jest wysyłane.",
  stateUnchosen: "Nikt jeszcze nie wybrał, więc raport jest wyłączony. Nic nie jest wysyłane.",
  blocked: {
    forcedOff:
      "Ta instalacja wymusza wyłączenie raportu zmienną VERSION_REPORT. Nic nie jest wysyłane i nie można go tutaj włączyć.",
    noDestination:
      "Nie skonfigurowano miejsca docelowego (zmienna VERSION_REPORT_URL), więc nic nie może zostać wysłane. Raportu nie można włączyć, dopóki nie zostanie ono ustawione.",
    invalidDestination:
      "Miejsce docelowe w VERSION_REPORT_URL nie jest zwykłym adresem https, więc nic nie jest wysyłane i raportu nie można włączyć.",
    build:
      "To wdrożenie nie ma oficjalnego identyfikatora kompilacji (12 znaków szesnastkowych), więc nic nie jest wysyłane i raportu nie można włączyć. Wdróż za pomocą oficjalnego skryptu wdrożeniowego.",
    unreportable:
      "Pole {{field}} tego wdrożenia nie ma postaci, którą raport może przekazać, więc nic nie jest wysyłane i raportu nie można włączyć.",
  },
  whatLabel: "Co jest wysyłane",
  whatValue:
    "Tylko sześć pól pokazanych poniżej. Żadnych nazw, adresów e-mail, adresów URL, liczników ani treści zadań i wiki.",
  destinationLabel: "Miejsce docelowe",
  destinationNone: "Nie skonfigurowano",
  frequencyLabel: "Jak często",
  frequencyValue: "Mniej więcej raz na 24 godziny",
  retentionLabel: "Jak długo są przechowywane",
  retentionValue:
    "Usuwane po 60 dniach od ostatniego raportu. Baza danych odbiorcy może jeszcze przywrócić usunięty wpis przez maksymalnie 30 kolejnych dni.",
  stopLabel: "Jak to zatrzymać",
  stopValue:
    "Wyłącz to tutaj w dowolnej chwili: od tego momentu nic nie jest wysyłane. Ustawienie zmiennej VERSION_REPORT na off również to zatrzymuje.",
  payloadLabel: "Co wysyła ta instalacja",
  idPlaceholder: "losowy identyfikator, tworzony przy włączeniu",
  idLabel: "Identyfikator instancji",
  idHelp:
    "Losowy identyfikator, który nie powstaje z żadnych danych o Tobie, Twojej organizacji ani Twoim serwerze. Pozostaje taki sam, gdy wyłączysz raport i włączysz go ponownie.",
  newId: "Utwórz nowy identyfikator",
  newIdDone: "Utworzono nowy identyfikator.",
  lastLabel: "Ostatnia próba",
  nextLabel: "Następny raport",
  result: {
    sent: "Odebrano",
    rejected: "Odrzucone przez odbiorcę",
    redirected: "Nie wysłano: miejsce docelowe odpowiedziało przekierowaniem",
    rateLimited: "Odbiorca poprosił o odczekanie",
    unavailable: "Odbiorca był niedostępny",
    unreachable: "Nie udało się połączyć z odbiorcą",
  },
  turnedOn: "Raport o wersji jest włączony.",
  turnedOff: "Raport o wersji jest wyłączony. Nic więcej nie jest wysyłane.",
  saveFailed: "Nie udało się zapisać. Spróbuj ponownie.",
  details: "Szczegóły w dokumentacji",
  onboardingTitle: "Udostępnić uruchomioną wersję?",
  onboardingHelp:
    "ProjectFlare może informować swojego opiekuna, którą wersję uruchamia ta instalacja. Jest to opcjonalne i pozostaje wyłączone, dopóki nie wybierzesz wysyłania. Możesz to zmienić w dowolnej chwili w Ustawienia → System.",
  choiceLabel: "Raport o wersji",
  choiceSend: "Wysyłaj raport o wersji",
  choiceKeepOff: "Nie wysyłaj",
} satisfies LocaleTranslation<typeof manageVersionReportJa, "pl">;
