import type { LocaleTranslation } from "@/shared/i18n";
import type { projectJa } from "../ja";

export default {
  new: "Proiektu berria",
  details: "Xehetasunak",
  name: "Proiektuaren izena",
  slug: "URLa",
  slugHelp: "Hemen irekitzen da: {{path}}.",
  slugRule: "Letra xeheak, zenbakiak eta marratxoak, gehienez 50 karaktere, marratxoz hasi edo amaitu gabe.",
  slugTaken: "Beste proiektu batek erabiltzen du URL hau.",
  description: "Deskribapena",
  startsOn: "Hasiera-data",
  dueOn: "Amaiera-data",
  members: "Kideak",
  membersHelp: "Proiektu honen administratzaile izango zara. Aukeratu nor sartuko den zurekin, eta zein rolekin.",
  noOneElse: "Oraindik ez dago beste inor erakundean. Geroago gonbida ditzakezu.",
  workspaceRole: "Erakundeko rola: {{role}}",
  adminEverywhere: "Proiektu guztien administratzailea",
  notAdded: "Gehitu gabe",
  create: "Sortu proiektua",
  created: "Sortu da: {{name}}.",
  adminsOnly: "Erakundearen jabeek eta administratzaileek bakarrik sor ditzakete proiektuak.",
} satisfies LocaleTranslation<typeof projectJa, "eu">;
