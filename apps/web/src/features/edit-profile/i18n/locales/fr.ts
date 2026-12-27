import type { LocaleTranslation } from "@/shared/i18n";
import type { editProfileJa } from "../ja";

export default {
  title: "Profil",
  name: "Nom affiché",
  nameHint: "Affiché sur les tâches dont vous êtes responsable, vos commentaires et les listes de membres.",
  email: "E-mail",
  emailHint:
    "L’adresse e-mail avec laquelle vous vous êtes connecté via Cloudflare Access. Elle ne peut pas être modifiée ici.",
  saved: "Profil enregistré.",
  invalidName: "Saisissez un nom affiché de 1 à 80 caractères.",
} satisfies LocaleTranslation<typeof editProfileJa, "fr">;
