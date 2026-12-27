import type { LocaleTranslation } from "@/shared/i18n";
import type { editProfileJa } from "../ja";

export default {
  title: "Profil",
  name: "Wyświetlana nazwa",
  nameHint: "Widoczna przy przypisanych Ci zadaniach, Twoich komentarzach i na listach członków.",
  email: "E-mail",
  emailHint: "Adres e-mail, którym logujesz się przez Cloudflare Access. Nie można go tu zmienić.",
  saved: "Zapisano profil.",
  invalidName: "Wpisz wyświetlaną nazwę o długości od 1 do 80 znaków.",
} satisfies LocaleTranslation<typeof editProfileJa, "pl">;
