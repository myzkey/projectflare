import type { LocaleTranslation } from "@/shared/i18n";
import type { linkTasksJa } from "../ja";

export default {
  title: "Avhengigheter",
  count: "{{count}} avhengigheter",
  count_one: "{{count}} avhengighet",
  hint: "Den andre oppgaven starter etter at den første er ferdig.",
  empty: "Ingen avhengigheter ennå.",
  submit: "Koble oppgaver",
  predecessor: "Gjør først",
  successor: "Start deretter",
  sameTask: "Velg to forskjellige oppgaver.",
} satisfies LocaleTranslation<typeof linkTasksJa, "nb">;
