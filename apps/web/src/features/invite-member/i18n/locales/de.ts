import type { LocaleTranslation } from "@/shared/i18n";
import type { inviteMemberJa } from "../ja";

export default {
  open: "Mitglied einladen",
  title: "In die Organisation einladen",
  project: "Beizutretendes Projekt (optional)",
  noProject: "Keines (nur Organisation)",
  email: "Einzuladende E-Mail-Adresse",
  send: "Einladung senden",
  sent: "Einladung an {{email}} gesendet.",
  added: "{{email}} wurde dem Projekt hinzugefügt.",
  notSent: "Es wurde keine E-Mail gesendet. Senden Sie diesen Link an {{email}} (gültig bis {{date}}).",
  link: "Einladungslink",
  copy: "Kopieren",
  copied: "Einladungslink kopiert.",
  hint: "Eingeladene Personen treten bei, wenn sie sich mit dieser E-Mail-Adresse anmelden. Ihre Cloudflare-Access-Richtlinie muss die Anmeldung dieser Adresse (oder ihrer Domain) zuerst erlauben.",
  accessGuide: "So erlauben Sie sie in Access",
} satisfies LocaleTranslation<typeof inviteMemberJa, "de">;
