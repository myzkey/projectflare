import type { LocaleTranslation } from "@/shared/i18n";
import type { wikiTemplatesJa } from "../ja";

export default {
  label: "Vorlage",
  blank: "Leer",
  minutes: {
    name: "Besprechungsprotokoll",
    title: "Besprechungsprotokoll {{date}}",
    body: "## Wann und wer\n\n- Datum: {{date}}\n- Teilnehmende:\n\n## Tagesordnung\n\n1. \n\n## Beschlüsse\n\n- \n\n## Aufgaben\n\n- [ ] Zuständig: Fällig:\n\n## Notizen\n\n",
  },
  adr: {
    name: "ADR (Entscheidungsprotokoll)",
    title: "Entscheidung (ADR): ",
    body: "## Status\n\nVorgeschlagen ({{date}})\n\n## Kontext\n\nWas das Problem ist und warum jetzt eine Entscheidung nötig ist.\n\n## Entscheidung\n\nWas wir tun werden.\n\n## Betrachtete Optionen\n\n- Option A:\n- Option B:\n\n## Konsequenzen\n\nWas besser wird, was schlechter wird und wann wir das überprüfen.\n",
  },
  procedure: {
    name: "Arbeitsanweisung",
    title: "Anleitung: ",
    body: "## Zweck\n\nWas mit diesem Ablauf erledigt wird.\n\n## Wer und was benötigt wird\n\n- Für:\n- Zugriffe und Werkzeuge:\n\n## Schritte\n\n1. \n2. \n3. \n\n## Prüfung\n\nWoran man erkennt, dass es geklappt hat.\n\n## Wenn etwas schiefgeht\n\n- \n",
  },
  retrospective: {
    name: "Retrospektive",
    title: "Retrospektive {{date}}",
    body: "## Zeitraum\n\n\n## Was gut lief\n\n- \n\n## Was nicht gut lief\n\n- \n\n## Was wir als Nächstes ausprobieren\n\n- [ ] \n",
  },
  spec: {
    name: "Spezifikation",
    title: "Spezifikation: ",
    body: "## Zusammenfassung\n\nWas wir bauen, in einem Satz.\n\n## Hintergrund und Ziele\n\n\n## Anforderungen\n\n- \n\n## Nicht im Umfang\n\n- \n\n## Oberflächen und API\n\n\n## Abnahmekriterien\n\n- [ ] \n\n## Offene Fragen\n\n- \n",
  },
  incident: {
    name: "Störungsbericht",
    title: "Störung {{date}}: ",
    body: "## Zusammenfassung\n\nWas passiert ist und wer betroffen war.\n\n## Zeitverlauf\n\n- {{date}} hh:mm begonnen\n- hh:mm erkannt\n- hh:mm behoben\n\n## Ursache\n\n\n## Maßnahmen\n\n\n## Vorbeugung\n\n- [ ] \n",
  },
} satisfies LocaleTranslation<typeof wikiTemplatesJa, "de">;
