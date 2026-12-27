import type { LocaleTranslation } from "@/shared/i18n";
import type { quickCreateTaskJa } from "../ja";

export default {
  title: "Gehitze azkarra",
  taskTitle: "Zereginaren izenburua",
  project: "Proiektua",
  details: "Arduraduna eta epemuga",
  keepOpen: "Gehitu beste bat",
  create: "Gehitu",
  openForm: "Ireki inprimaki osoa",
  created: "Sortu da: {{key}}",
  noProject: "Ez dago zereginak gehi diezazkiokezun proiekturik.",
} satisfies LocaleTranslation<typeof quickCreateTaskJa, "eu">;
