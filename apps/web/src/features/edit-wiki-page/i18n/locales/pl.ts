import type { LocaleTranslation } from "@/shared/i18n";
import type { wikiTemplatesJa } from "../ja";

export default {
  label: "Szablon",
  blank: "Pusta",
  minutes: {
    name: "Notatki ze spotkania",
    title: "Notatki ze spotkania {{date}}",
    body: "## Kiedy i kto\n\n- Data: {{date}}\n- Uczestnicy:\n\n## Agenda\n\n1. \n\n## Decyzje\n\n- \n\n## Zadania do wykonania\n\n- [ ] Odpowiedzialny: Termin:\n\n## Notatki\n\n",
  },
  adr: {
    name: "ADR (zapis decyzji)",
    title: "Decyzja ADR: ",
    body: "## Status\n\nProponowana ({{date}})\n\n## Kontekst\n\nNa czym polega problem i dlaczego decyzja jest potrzebna teraz.\n\n## Decyzja\n\nCo zrobimy.\n\n## Rozważane opcje\n\n- Opcja A:\n- Opcja B:\n\n## Konsekwencje\n\nCo się poprawi, co się pogorszy i kiedy do tego wrócić.\n",
  },
  procedure: {
    name: "Procedura",
    title: "Jak: ",
    body: "## Cel\n\nCo pozwala osiągnąć ta procedura.\n\n## Kto i co jest potrzebne\n\n- Dla kogo:\n- Dostępy i narzędzia:\n\n## Kroki\n\n1. \n2. \n3. \n\n## Sprawdzenie\n\nJak poznać, że się udało.\n\n## Jeśli coś pójdzie nie tak\n\n- \n",
  },
  retrospective: {
    name: "Retrospektywa",
    title: "Retrospektywa {{date}}",
    body: "## Okres\n\n\n## Co poszło dobrze\n\n- \n\n## Co nie poszło\n\n- \n\n## Co spróbujemy następnym razem\n\n- [ ] \n",
  },
  spec: {
    name: "Specyfikacja",
    title: "Specyfikacja: ",
    body: "## Podsumowanie\n\nCo budujemy, w jednym zdaniu.\n\n## Tło i cele\n\n\n## Wymagania\n\n- \n\n## Poza zakresem\n\n- \n\n## Ekrany i API\n\n\n## Kryteria akceptacji\n\n- [ ] \n\n## Otwarte pytania\n\n- \n",
  },
  incident: {
    name: "Raport z incydentu",
    title: "Incydent {{date}}: ",
    body: "## Podsumowanie\n\nCo się stało i kogo to dotknęło.\n\n## Przebieg\n\n- {{date}} hh:mm początek\n- hh:mm wykrycie\n- hh:mm rozwiązanie\n\n## Przyczyna\n\n\n## Reakcja\n\n\n## Zapobieganie\n\n- [ ] \n",
  },
} satisfies LocaleTranslation<typeof wikiTemplatesJa, "pl">;
