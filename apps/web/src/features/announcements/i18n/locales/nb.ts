import type { LocaleTranslation } from "@/shared/i18n";
import type { announcementsJa } from "../ja";

export default {
  help: "Kunngjøringer fra organisasjonens administratorer og oppdateringer av ProjectFlare.",
  list: "Kunngjøringer",
  empty: "Ingen kunngjøringer ennå.",
  unread: "Ulest",
  justNow: "Akkurat nå",
  markRead: "Merk som lest",
  markAllRead: "Merk alle som lest",
  releaseTitle: "ProjectFlare ble oppdatert til {{tag}}",
  releaseAvailableTitle: "ProjectFlare {{tag}} er ute",
  releaseAvailableHelp: "Oppdater fra System-fanen i organisasjonsinnstillingene.",
  openUpdates: "Åpne oppdateringer",
  releaseNotes: "Versjonsmerknader",
  system: "ProjectFlare",
  compose: "Skriv en kunngjøring",
  composeTitle: "Skriv en kunngjøring",
  composeHelp: "Alle i organisasjonen får den under Kunngjøringer.",
  title: "Tittel",
  titlePlaceholder: "f.eks. Vedlikehold kvelden 28. desember",
  body: "Detaljer (valgfritt)",
  post: "Publiser",
  cancel: "Avbryt",
  delete: "Slett",
  deleteConfirm: "Slette denne kunngjøringen?",
  failed: "Kunne ikke lagre: {{message}}",
} satisfies LocaleTranslation<typeof announcementsJa, "nb">;
