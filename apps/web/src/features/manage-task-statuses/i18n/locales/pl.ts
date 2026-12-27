import type { LocaleTranslation } from "@/shared/i18n";
import type { taskStatusesJa } from "../ja";

export default {
  title: "Statusy",
  count: "{{count}} statusu",
  count_one: "jeden status",
  count_few: "{{count}} statusy",
  count_many: "{{count}} statusów",
  name: "Nazwa statusu",
  color: "Kolor statusu",
  position: "Kolejność",
  new: "Nowy status",
  done: "Ukończone",
  help: "Kolumny tablicy i stany zadań, od lewej do prawej w tej kolejności. Zadania w statusie oznaczonym jako ukończony liczą się jako ukończone w postępie i nie trafiają do filtra otwartych ani do zadań po terminie.",
  drag: "Przeciągnij, aby zmienić kolejność: {{name}}",
  moveUp: "Przesuń {{name}} w górę",
  moveDown: "Przesuń {{name}} w dół",
  add: "Dodaj status",
  errors: {
    nameTaken: "Inny status ma tę nazwę. Wybierz inną.",
    failed: "Nie udało się zapisać statusu. Spróbuj ponownie.",
  },
} satisfies LocaleTranslation<typeof taskStatusesJa, "pl">;
