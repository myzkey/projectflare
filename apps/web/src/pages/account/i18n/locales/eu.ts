import type { LocaleTranslation } from "@/shared/i18n";
import type { accountJa } from "../ja";

export default {
  leave: "Irten",
  leaveConfirm: "{{name}} utzi nahi duzu? Ezingo dituzu bere proiektuak ireki norbaitek berriro gonbidatu arte.",
  leaveLastOwner: "Erakundearen jabe bakarra zara. Egin beste norbait jabe lehenik.",
} satisfies LocaleTranslation<typeof accountJa, "eu">;
