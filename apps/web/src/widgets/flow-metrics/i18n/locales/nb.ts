import type { LocaleTranslation } from "@/shared/i18n";
import type { flowMetricsJa } from "../ja";

export default {
  title: "Flytmålinger",
  period: "Periode",
  lastDays: "{{count}} dager",
  lastDays_one: "{{count}} dag",
  completed: "Fullført",
  completedHint: "Oppgaver fullført i perioden",
  leadTime: "Median gjennomløpstid",
  leadTimeHint: "Fra opprettet til ferdig",
  cycleTime: "Median syklustid",
  cycleTimeHint: "Fra start til ferdig",
  rework: "Omarbeid",
  reworkHint: "Ganger gjenåpnet etter ferdig",
  timeInStatus: "Tid i hver status (totalt)",
  throughput: "Fullført per dag",
  throughputDay: "{{date}}: {{count}} fullført",
  noValue: "—",
  unknownStatus: "Slettet status",
  empty:
    "Ingen oppgaveaktivitet i denne perioden. Målingene kommer fra historikken over statusendringer (endringer gjort før historikken ble registrert, er ikke med).",
  loading: "Beregner…",
  duration: {
    minutes: "{{value}} min.",
    hours: "{{value}} t",
    days: "{{value}} dager",
  },
} satisfies LocaleTranslation<typeof flowMetricsJa, "nb">;
