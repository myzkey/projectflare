import type { LocaleTranslation } from "@/shared/i18n";
import type { projectJa } from "../ja";

export default {
  new: "Nytt prosjekt",
  details: "Detaljer",
  name: "Prosjektnavn",
  slug: "URL",
  slugHelp: "Åpnes på {{path}}.",
  slugRule: "Små bokstaver, sifre og bindestreker, opptil 50 tegn, uten bindestrek først eller sist.",
  slugTaken: "Et annet prosjekt bruker allerede denne URL-en.",
  description: "Beskrivelse",
  startsOn: "Startdato",
  dueOn: "Sluttdato",
  members: "Medlemmer",
  membersHelp: "Du blir administrator for dette prosjektet. Velg hvem som blir med deg, og hvilke roller de får.",
  noOneElse: "Ingen andre er med i organisasjonen ennå. Du kan invitere folk senere.",
  workspaceRole: "{{role}} i organisasjonen",
  adminEverywhere: "Administrator for alle prosjekter",
  notAdded: "Ikke lagt til",
  create: "Opprett prosjekt",
  created: "{{name}} ble opprettet.",
  adminsOnly: "Bare organisasjonens eiere og administratorer kan opprette prosjekter.",
} satisfies LocaleTranslation<typeof projectJa, "nb">;
