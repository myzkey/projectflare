import type { LocaleTranslation } from "@/shared/i18n";
import type { taskStatusesJa } from "../ja";

export default {
  title: "Statusy",
  name: "Nazwa statusu",
  color: "Kolor statusu",
  new: "Nowy status",
  done: "Ukończone",
  review: "Weryfikacja",
  help: "Kolumny tablicy i stany zadań, od lewej do prawej w tej kolejności. Zadania w statusie oznaczonym jako ukończony liczą się jako ukończone w postępie i nie trafiają do filtra otwartych ani do zadań po terminie. Zadania w statusie oznaczonym jako weryfikacja pokazuje filtr weryfikacji.",
  drag: "Przeciągnij, aby zmienić kolejność: {{name}}",
  moveUp: "Przesuń {{name}} w górę",
  moveDown: "Przesuń {{name}} w dół",
  add: "Dodaj status",
  errors: {
    nameTaken: "Inny status ma tę nazwę. Wybierz inną.",
    failed: "Nie udało się zapisać statusu. Spróbuj ponownie.",
  },
} satisfies LocaleTranslation<typeof taskStatusesJa, "pl">;
