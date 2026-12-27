import type { LocaleTranslation } from "@/shared/i18n";
import type { editProfileJa } from "../ja";

export default {
  title: "Profil",
  name: "Visningsnavn",
  nameHint: "Vises på oppgaver du er ansvarlig for, kommentarene dine og medlemslister.",
  email: "E-post",
  emailHint: "E-postadressen du logget inn med via Cloudflare Access. Den kan ikke endres her.",
  saved: "Profilen er lagret.",
  invalidName: "Skriv inn et visningsnavn på 1 til 80 tegn.",
} satisfies LocaleTranslation<typeof editProfileJa, "nb">;
