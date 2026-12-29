import type { LocaleTranslation } from "@/shared/i18n";
import type { settingsJa } from "../ja";

export default {
  tabs: {
    general: "Generelt",
    members: "Medlemmer",
    invitations: "Invitasjoner",
    system: "System",
    emoji: "Stempler",
  },
  general: "Organisasjon",
  name: "Organisasjonsnavn",
  saved: "Organisasjonen er lagret.",
  members: "Organisasjonens medlemmer",
  membersHelp:
    "Eiere og administratorer administrerer alle prosjekter. Medlemmer ser bare prosjektene de er lagt til i under prosjektets Medlemmer.",
  removeConfirm: "Fjerne {{name}} fra organisasjonen? Vedkommende forlater også alle prosjekter.",
  removed: "{{name}} ble fjernet fra organisasjonen.",
  invitations: "Ventende invitasjoner",
  noInvitations: "Ingen ventende invitasjoner.",
  invitedBy: "Invitert av {{name}}",
  expires: "Gyldig til {{date}}",
  project: "Prosjekt: {{name}} ({{role}})",
  resend: "Send på nytt",
  resent: "Invitasjonen er sendt på nytt.",
  resentLink: "Ingen e-post ble sendt. En ny lenke ble kopiert.",
  revoke: "Tilbakekall",
  revoked: "Invitasjonen er tilbakekalt.",
  readOnly: "Bare eiere og administratorer kan endre organisasjonens innstillinger.",
} satisfies LocaleTranslation<typeof settingsJa, "nb">;
