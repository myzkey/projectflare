import type { LocaleTranslation } from "@/shared/i18n";
import type { flowMetricsJa } from "../ja";

export default {
  title: "Metryki przepływu",
  period: "Okres",
  lastDays: "{{count}} dni",
  lastDays_one: "{{count}} dzień",
  lastDays_few: "{{count}} dni",
  lastDays_many: "{{count}} dni",
  completed: "Ukończone",
  completedHint: "Zadania ukończone w tym okresie",
  leadTime: "Mediana czasu realizacji",
  leadTimeHint: "Od utworzenia do ukończenia",
  cycleTime: "Mediana czasu cyklu",
  cycleTimeHint: "Od rozpoczęcia do ukończenia",
  rework: "Poprawki",
  reworkHint: "Liczba ponownych otwarć po ukończeniu",
  timeInStatus: "Czas w każdym statusie (łącznie)",
  throughput: "Ukończone dziennie",
  throughputDay: "{{date}}: ukończono {{count}}",
  noValue: "—",
  unknownStatus: "Usunięty status",
  empty:
    "Brak aktywności zadań w tym okresie. Metryki pochodzą z historii zmian statusu (zmiany sprzed rozpoczęcia zapisywania historii nie są uwzględniane).",
  loading: "Obliczanie…",
  duration: {
    minutes: "{{value}} min.",
    hours: "{{value}} godz.",
    days: "{{value}} dni",
  },
} satisfies LocaleTranslation<typeof flowMetricsJa, "pl">;
