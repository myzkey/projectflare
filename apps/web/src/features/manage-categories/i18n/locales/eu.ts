import type { LocaleTranslation } from "@/shared/i18n";
import type { manageCategoriesJa } from "../ja";

export default {
  title: "Kategoriak",
  description:
    "Lan motak, hala nola diseinua, garapena edo dokumentazioa. Zereginaren inprimakiak eta xehetasunek hemendik aukeratzen dute bat.",
  empty: "Ez dago kategoriarik oraindik. Gehitu bat behean.",
  name: "Izena",
  color: "Kolorea",
  tasks: "{{count}} zeregin",
  noTasks: "Zereginik ez",
  add: "Gehitu kategoria",
  newName: "Kategoria berria (adib. Diseinua)",
  remove: "Ezabatu {{name}}",
  removeConfirm: "Sakatu berriro ezabatzeko. Zereginak geratu egiten dira, kategoriarik gabe.",
  readOnly: "Proiektuko editoreek eta administratzaileek alda ditzakete kategoriak.",
  errors: {
    category_name_required: "Idatzi izen bat.",
    category_name_too_long: "Erabili gehienez 60 karaktere.",
    category_name_taken: "Beste kategoria batek du izen hau.",
    category_color_invalid: "Kolorea ez da baliozkoa.",
    failed: "Ezin izan da gorde.",
  },
} satisfies LocaleTranslation<typeof manageCategoriesJa, "eu">;
