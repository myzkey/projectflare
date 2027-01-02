import type { LocaleTranslation } from "@/shared/i18n";
import type { shareDiagnosticsJa } from "../ja";

export default {
  title: "Diagnostyka",
  help: "Wersje, stan gotowości i liczby zadań w tle, do dołączenia do zgłoszenia błędu lub pytania. Nic nie jest wysyłane automatycznie: sprawdź dane, skopiuj je i udostępnij samodzielnie.",
  notAvailable:
    "Diagnostykę mogą zobaczyć tylko właściciele i administratorzy organizacji skonfigurowanej jako pierwsza.",
  show: "Pokaż diagnostykę",
  refresh: "Odśwież",
  preview: "To zostanie skopiowane",
  review:
    "Sprawdź dane przed udostępnieniem. Nie zawierają nazw, adresów e-mail, adresów URL, tokenów ani treści zadań i wiki.",
  copy: "Kopiuj diagnostykę",
  copied: "Skopiowano diagnostykę.",
  loadFailed: "Nie udało się pobrać diagnostyki. Spróbuj ponownie.",
  report: "Zgłoś problem na GitHubie",
} satisfies LocaleTranslation<typeof shareDiagnosticsJa, "pl">;
