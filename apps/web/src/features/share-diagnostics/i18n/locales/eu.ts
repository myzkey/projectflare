import type { LocaleTranslation } from "@/shared/i18n";
import type { shareDiagnosticsJa } from "../ja";

export default {
  title: "Diagnostikoa",
  help: "Bertsioak, prestasun-egoera eta atzeko planoko lanen kopuruak, akats-txosten bati edo galdera bati eransteko. Ez da ezer automatikoki bidaltzen: berrikusi, kopiatu eta zuk zeuk partekatu.",
  notAvailable:
    "Lehenengo konfiguratutako erakundearen jabeek eta administratzaileek soilik ikus dezakete diagnostikoa.",
  show: "Erakutsi diagnostikoa",
  refresh: "Freskatu",
  preview: "Kopiatuko dena",
  review:
    "Berrikusi partekatu aurretik. Ez dauka izenik, helbide elektronikorik, URLrik, tokenik, ezta zereginen edo wikiaren edukirik ere.",
  copy: "Kopiatu diagnostikoa",
  copied: "Diagnostikoa kopiatu da.",
  loadFailed: "Ezin izan da diagnostikoa eskuratu. Saiatu berriro.",
  report: "Eman arazo baten berri GitHub-en",
} satisfies LocaleTranslation<typeof shareDiagnosticsJa, "eu">;
