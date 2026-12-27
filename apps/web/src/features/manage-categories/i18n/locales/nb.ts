import type { LocaleTranslation } from "@/shared/i18n";
import type { manageCategoriesJa } from "../ja";

export default {
  title: "Kategorier",
  description:
    "Typer arbeid, som design, utvikling eller dokumentasjon. Skjemaet og detaljene til en oppgave velger én herfra.",
  empty: "Ingen kategorier ennå. Legg til en nedenfor.",
  name: "Navn",
  color: "Farge",
  tasks: "{{count}} oppgaver",
  noTasks: "Ingen oppgaver",
  add: "Legg til kategori",
  newName: "Ny kategori (f.eks. Design)",
  remove: "Slett {{name}}",
  removeConfirm: "Trykk igjen for å slette. Oppgavene blir værende, uten kategori.",
  readOnly: "Prosjektets redaktører og administratorer kan endre kategoriene.",
  errors: {
    category_name_required: "Skriv inn et navn.",
    category_name_too_long: "Bruk maks 60 tegn.",
    category_name_taken: "En annen kategori har dette navnet.",
    category_color_invalid: "Fargen er ikke gyldig.",
    failed: "Kunne ikke lagres.",
  },
} satisfies LocaleTranslation<typeof manageCategoriesJa, "nb">;
