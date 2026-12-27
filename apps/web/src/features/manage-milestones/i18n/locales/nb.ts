import type { LocaleTranslation } from "@/shared/i18n";
import type { manageMilestonesJa } from "../ja";

export default {
  title: "Milepæler",
  description:
    "Punktene prosjektet jobber mot, som en lansering eller en gjennomgang. Legg oppgaver i en milepæl for å se hvor langt den har kommet i oversikten og Gantt-diagrammet.",
  empty: "Ingen milepæler ennå. Legg til en nedenfor.",
  name: "Navn",
  due: "Forfallsdato",
  tasks: "{{done}} av {{total}} oppgaver ferdig",
  noTasks: "Ingen oppgaver",
  add: "Legg til milepæl",
  newName: "Ny milepæl (f.eks. Betalansering)",
  remove: "Slett {{name}}",
  removeConfirm: "Trykk igjen for å slette. Oppgavene blir værende, uten milepæl.",
  readOnly: "Prosjektets redaktører og administratorer kan endre milepælene.",
  errors: {
    milestone_name_required: "Skriv inn et navn.",
    milestone_name_too_long: "Bruk maks 120 tegn.",
    milestone_name_taken: "En annen milepæl har dette navnet.",
    milestone_due_invalid: "Forfallsdatoen er ikke en gyldig dato.",
    failed: "Kunne ikke lagres.",
  },
} satisfies LocaleTranslation<typeof manageMilestonesJa, "nb">;
