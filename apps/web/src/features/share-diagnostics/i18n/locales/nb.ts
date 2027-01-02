import type { LocaleTranslation } from "@/shared/i18n";
import type { shareDiagnosticsJa } from "../ja";

export default {
  title: "Diagnostikk",
  help: "Versjoner, beredskapsstatus og antall bakgrunnsjobber, til å legge ved en feilrapport eller et spørsmål. Ingenting sendes automatisk: se gjennom det, kopier det og del det selv.",
  notAvailable: "Bare eiere og administratorer av organisasjonen som ble satt opp først, kan se diagnostikken.",
  show: "Vis diagnostikk",
  refresh: "Oppdater",
  preview: "Dette blir kopiert",
  review:
    "Se gjennom det før du deler det. Det inneholder ingen navn, e-postadresser, URL-er, tokener eller innhold fra oppgaver og wiki.",
  copy: "Kopier diagnostikk",
  copied: "Diagnostikken er kopiert.",
  loadFailed: "Kunne ikke hente diagnostikken. Prøv igjen.",
  report: "Rapporter et problem på GitHub",
} satisfies LocaleTranslation<typeof shareDiagnosticsJa, "nb">;
