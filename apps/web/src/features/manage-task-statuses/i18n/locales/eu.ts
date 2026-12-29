import type { LocaleTranslation } from "@/shared/i18n";
import type { taskStatusesJa } from "../ja";

export default {
  title: "Egoerak",
  name: "Egoeraren izena",
  color: "Egoeraren kolorea",
  new: "Egoera berria",
  done: "Eginda",
  review: "Berrikusketa",
  help: "Taularen zutabeak eta zereginen egoerak, ezkerretik eskuinera ordena honetan. Eginda gisa markatutako egoera bateko zereginak eginda bezala zenbatzen dira aurrerapenean, eta irekien iragazkitik eta atzeratuetatik kanpo geratzen dira. Berrikusketa gisa markatutako egoera bateko zereginak berrikusketaren iragazkian agertzen dira.",
  drag: "Arrastatu {{name}} berrantolatzeko",
  moveUp: "Eraman {{name}} gora",
  moveDown: "Eraman {{name}} behera",
  add: "Gehitu egoera",
  errors: {
    nameTaken: "Beste egoera batek du izen hau. Aukeratu beste bat.",
    failed: "Ezin izan da egoera gorde. Saiatu berriro.",
  },
} satisfies LocaleTranslation<typeof taskStatusesJa, "eu">;
