import type { LocaleTranslation } from "@/shared/i18n";
import type { wikiTemplatesJa } from "../ja";

export default {
  label: "Mal",
  blank: "Tom",
  minutes: {
    name: "Møtereferat",
    title: "Møtereferat {{date}}",
    body: "## Når og hvem\n\n- Dato: {{date}}\n- Deltakere:\n\n## Agenda\n\n1. \n\n## Beslutninger\n\n- \n\n## Oppfølgingspunkter\n\n- [ ] Ansvarlig: Frist:\n\n## Notater\n\n",
  },
  adr: {
    name: "ADR (beslutningslogg)",
    title: "Beslutning (ADR): ",
    body: "## Status\n\nForeslått ({{date}})\n\n## Kontekst\n\nHva problemet er, og hvorfor det trenger en beslutning nå.\n\n## Beslutning\n\nHva vi skal gjøre.\n\n## Vurderte alternativer\n\n- Alternativ A:\n- Alternativ B:\n\n## Konsekvenser\n\nHva som blir bedre, hva som blir verre, og når dette bør vurderes på nytt.\n",
  },
  procedure: {
    name: "Prosedyre",
    title: "Slik gjør du: ",
    body: "## Formål\n\nHva denne prosedyren får gjort.\n\n## Hvem og hva du trenger\n\n- For:\n- Tilganger og verktøy:\n\n## Trinn\n\n1. \n2. \n3. \n\n## Kontroll\n\nHvordan du ser at det fungerte.\n\n## Hvis noe går galt\n\n- \n",
  },
  retrospective: {
    name: "Retrospektiv",
    title: "Retrospektiv {{date}}",
    body: "## Periode\n\n\n## Hva gikk bra\n\n- \n\n## Hva gikk ikke bra\n\n- \n\n## Hva vi prøver neste gang\n\n- [ ] \n",
  },
  spec: {
    name: "Spesifikasjon",
    title: "Spesifikasjon: ",
    body: "## Sammendrag\n\nHva vi bygger, i én setning.\n\n## Bakgrunn og mål\n\n\n## Krav\n\n- \n\n## Utenfor omfang\n\n- \n\n## Skjermbilder og API\n\n\n## Akseptansekriterier\n\n- [ ] \n\n## Åpne spørsmål\n\n- \n",
  },
  incident: {
    name: "Hendelsesrapport",
    title: "Hendelse {{date}}: ",
    body: "## Sammendrag\n\nHva som skjedde, og hvem som ble berørt.\n\n## Tidslinje\n\n- {{date}} tt:mm startet\n- tt:mm oppdaget\n- tt:mm løst\n\n## Årsak\n\n\n## Håndtering\n\n\n## Forebygging\n\n- [ ] \n",
  },
} satisfies LocaleTranslation<typeof wikiTemplatesJa, "nb">;
