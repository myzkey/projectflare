import type { LocaleTranslation } from "@/shared/i18n";
import type { accountJa } from "../ja";

export default {
  leave: "Forlat",
  leaveConfirm: "Forlate {{name}}? Du kan ikke åpne prosjektene før noen inviterer deg igjen.",
  leaveLastOwner: "Du er organisasjonens eneste eier. Gjør noen andre til eier først.",
} satisfies LocaleTranslation<typeof accountJa, "nb">;
