import type { LocaleTranslation } from "@/shared/i18n";
import type { memberJa } from "../ja";

export default {
  unassigned: "Ikke tildelt",
  workspaceRole: {
    owner: "Eier",
    admin: "Administrator",
    member: "Medlem",
  },
  workspaceRoleHelp: {
    owner: "Administrerer alt i organisasjonen, også eierne.",
    admin: "Administrerer organisasjonens innstillinger, invitasjoner og alle prosjekter.",
    member: "Ser bare prosjektene de er med i.",
  },
  projectRole: {
    admin: "Administrator",
    editor: "Redaktør",
    viewer: "Leser",
  },
  projectRoleHelp: {
    admin: "Administrerer prosjektets innstillinger, medlemmer, statuser og integrasjoner, og eksporterer det.",
    editor: "Oppretter og redigerer oppgaver, kommentarer og wikisider.",
    viewer: "Kan se innhold, men ikke gjøre endringer.",
  },
  you: "Du",
  role: "Rolle",
  projectRoleLabel: "Prosjektrolle",
  remove: "Fjern",
  email: "E-post",
  noName: "Uten navn",
  error: {
    forbidden: "Du har ikke tilgang til å gjøre dette.",
    owner_required: "Bare eiere kan legge til eller endre eiere.",
    last_owner: "Organisasjonen trenger minst én eier.",
    already_member: "Denne personen er allerede med i organisasjonen.",
    invalid_email: "Skriv inn en gyldig e-postadresse.",
    invitation_email_mismatch: "Logg inn med e-postadressen som ble invitert.",
    invitation_not_found: "Invitasjonen ble ikke funnet eller er utløpt.",
  },
} satisfies LocaleTranslation<typeof memberJa, "nb">;
