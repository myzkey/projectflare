import type { LocaleTranslation } from "@/shared/i18n";
import type { accountJa } from "../ja";

export default {
  title: "Ezarpen pertsonalak",
  display: "Bistaratzea",
  language: "Hizkuntza",
  languageHint: "Aplikazioaren hizkuntza nabigatzaile honetan.",
  memberships: "Kidetzak",
  membershipsHelp: "Kide zaren erakundea eta proiektuak, eta bakoitzean duzun rola.",
  organization: "Erakundea",
  projects: "Proiektuak",
  open: "Ireki",
  leave: "Irten",
  leaveConfirm: "{{name}} utzi nahi duzu? Ezingo dituzu bere proiektuak ireki norbaitek berriro gonbidatu arte.",
  leaveLastOwner: "Erakundearen jabe bakarra zara. Egin beste norbait jabe lehenik.",
} satisfies LocaleTranslation<typeof accountJa, "eu">;
