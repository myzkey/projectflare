import type { LocaleTranslation } from "@/shared/i18n";
import type { manageMilestonesJa } from "../ja";

export default {
  title: "Mugarriak",
  description:
    "Proiektuak lortu nahi dituen uneak, hala nola argitalpen bat edo berrikuspen bat. Jarri zereginak mugarri batean ikuspegi orokorrean eta Gantt diagraman zenbat aurreratu den ikusteko.",
  empty: "Ez dago mugarririk oraindik. Gehitu bat behean.",
  name: "Izena",
  due: "Epemuga",
  tasks: "{{done}}/{{total}} zeregin eginda",
  noTasks: "Zereginik ez",
  add: "Gehitu mugarria",
  newName: "Mugarri berria (adib. Beta argitalpena)",
  remove: "Ezabatu {{name}}",
  removeConfirm: "Sakatu berriro ezabatzeko. Zereginak geratu egiten dira, mugarririk gabe.",
  readOnly: "Proiektuko editoreek eta administratzaileek alda ditzakete mugarriak.",
  errors: {
    milestone_name_required: "Idatzi izen bat.",
    milestone_name_too_long: "Erabili gehienez 120 karaktere.",
    milestone_name_taken: "Beste mugarri batek du izen hau.",
    milestone_due_invalid: "Epemuga ez da baliozko data.",
    failed: "Ezin izan da gorde.",
  },
} satisfies LocaleTranslation<typeof manageMilestonesJa, "eu">;
