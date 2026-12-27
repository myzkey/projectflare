import type { LocaleTranslation } from "@/shared/i18n";
import type { inviteMemberJa } from "../ja";

export default {
  open: "Inviter medlem",
  title: "Inviter til organisasjonen",
  project: "Prosjekt å bli med i (valgfritt)",
  noProject: "Ingen (bare organisasjonen)",
  email: "E-postadresse som skal inviteres",
  send: "Send invitasjon",
  sent: "Invitasjonen er sendt til {{email}}.",
  added: "{{email}} ble lagt til i prosjektet.",
  notSent: "Ingen e-post ble sendt. Send denne lenken til {{email}} (gyldig til {{date}}).",
  link: "Invitasjonslenke",
  copy: "Kopier",
  copied: "Invitasjonslenken er kopiert.",
  hint: "Inviterte blir med når de logger inn med denne e-postadressen. Cloudflare Access-policyen din må først la denne adressen (eller domenet) logge inn.",
  accessGuide: "Slik gir du dem tilgang i Access",
} satisfies LocaleTranslation<typeof inviteMemberJa, "nb">;
