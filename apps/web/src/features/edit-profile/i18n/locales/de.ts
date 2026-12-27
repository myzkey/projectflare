import type { LocaleTranslation } from "@/shared/i18n";
import type { editProfileJa } from "../ja";

export default {
  title: "Profil",
  name: "Anzeigename",
  nameHint: "Wird bei Ihnen zugewiesenen Aufgaben, Ihren Kommentaren und in Mitgliederlisten angezeigt.",
  email: "E-Mail",
  emailHint:
    "Die E-Mail-Adresse, mit der Sie sich über Cloudflare Access angemeldet haben. Sie kann hier nicht geändert werden.",
  saved: "Profil gespeichert.",
  invalidName: "Geben Sie einen Anzeigenamen mit 1 bis 80 Zeichen ein.",
} satisfies LocaleTranslation<typeof editProfileJa, "de">;
