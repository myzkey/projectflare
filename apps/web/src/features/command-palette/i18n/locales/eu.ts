import type { LocaleTranslation } from "@/shared/i18n";
import type { commandPaletteJa } from "../ja";

export default {
  label: "Bilatu edo joan hona",
  placeholder: "Bilatu proiektuak, zereginak eta orriak",
  empty: "Ez dago bat datorren ezer",
  pages: "Orriak",
  projects: "Proiektuak",
  tasks: "Zereginak",
  myTasks: "Nire zereginak",
  roadmap: "Ibilbide-orria",
  inbox: "Sarrera-ontzia",
  settings: "Erakundearen ezarpenak",
  account: "Kontua",
  newTask: "Zeregin berria",
} satisfies LocaleTranslation<typeof commandPaletteJa, "eu">;
