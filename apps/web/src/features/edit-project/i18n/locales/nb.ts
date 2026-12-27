import type { LocaleTranslation } from "@/shared/i18n";
import type { editProjectJa } from "../ja";

export default {
  edit: "Prosjektinnstillinger",
  general: "Detaljer",
  help: "Beskrivelsen og perioden vises under Om dette prosjektet i oversikten.",
  icon: "Ikon",
  color: "Farge",
  none: "Ingen",
  colors: {
    blue: "Blå",
    teal: "Blågrønn",
    violet: "Fiolett",
    amber: "Rav",
    rose: "Rosa",
    green: "Grønn",
  },
  otherIcon: "En annen emoji",
  otherIconHelp: "Skriv eller lim inn én emoji som ikke er i listen.",
  iconRule: "Velg én enkelt emoji som ikon.",
  key: "Nøkkel",
  keyHelp:
    "Starten på oppgavenes ID-er ({{example}}): 2–6 bokstaver eller sifre, med bokstav først, unik i organisasjonen.",
  keyChangeWarning:
    "En ny nøkkel endrer ID-en til alle oppgavene i dette prosjektet, til {{key}}-1 og så videre. Lenker og notater med de gamle ID-ene vil ikke lenger finne dem.",
  keyRule: "Bruk 2–6 bokstaver eller sifre, med bokstav først.",
  keyTaken: "Et annet prosjekt bruker denne nøkkelen.",
  failed: "Kunne ikke lagre: {{message}}",
  periodRule: "Sluttdatoen må være samme dag som eller etter startdatoen.",
  saved: "Prosjektet er oppdatert.",
  adminsOnly: "Bare prosjektets administratorer kan redigere det.",
} satisfies LocaleTranslation<typeof editProjectJa, "nb">;
