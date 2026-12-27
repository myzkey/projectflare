import type { LocaleTranslation } from "@/shared/i18n";
import type { ganttJa } from "../ja";

export default {
  title: "Gantt diagrama",
  scale: {
    label: "Eskala",
    day: "Eguna",
    week: "Astea",
    month: "Hilabetea",
  },
  today: "Gaur",
  fitAll: "Doitu denak",
  fitAllHint: "Aldatu data duten zeregin guztiak erakusten dituen eskalara",
  showToday: "Joan gaurko egunera",
  showUndated: "Erakutsi datarik gabeak",
  undated: "Datarik gabe",
  empty: "Ez dago datadun zereginik oraindik. Ezarri hasiera-data edo epemuga bat zeregina hemen ikusteko.",
  datedCount: "{{dated}}/{{total}} datarekin",
  dragHint: "Arrastatu barra bat mugitzeko, edo bere ertzak hasiera-data edo epemuga aldatzeko.",
  dependencies: "Mendekotasunak",
  columns: {
    task: "Zeregina",
    start: "Hasiera",
    due: "Epemuga",
  },
  legend: "Legenda",
  weekend: "Asteburua",
  previous: "Lehenagoko datak",
  next: "Geroagoko datak",
  landscape: "Biratu horizontalera data gehiago ikusteko",
} satisfies LocaleTranslation<typeof ganttJa, "eu">;
