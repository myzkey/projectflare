import type { LocaleTranslation } from "@/shared/i18n";
import type { flowMetricsJa } from "../ja";

export default {
  title: "Fluxu-metrikak",
  period: "Epea",
  lastDays: "{{count}} egun",
  lastDays_one: "Egun bat",
  completed: "Osatuak",
  completedHint: "Epean amaitutako zereginak",
  leadTime: "Entrega-denboraren mediana",
  leadTimeHint: "Sortzetik amaitu arte",
  cycleTime: "Ziklo-denboraren mediana",
  cycleTimeHint: "Hasieratik amaitu arte",
  rework: "Berregitea",
  reworkHint: "Amaitu ondoren berriro irekitako aldiak",
  timeInStatus: "Egoera bakoitzean emandako denbora (guztira)",
  throughput: "Egunean osatuak",
  throughputDay: "{{date}}: {{count}} osatu",
  noValue: "—",
  unknownStatus: "Ezabatutako egoera",
  empty:
    "Ez dago zereginen jarduerarik epe honetan. Metrikak egoera-aldaketen historiatik datoz (historia erregistratzen hasi aurreko aldaketak ez daude barne).",
  loading: "Kalkulatzen…",
  duration: {
    minutes: "{{value}} minutu",
    hours: "{{value}} ordu",
    days: "{{value}} egun",
  },
} satisfies LocaleTranslation<typeof flowMetricsJa, "eu">;
