import type { LocaleTranslation } from "@/shared/i18n";
import type { manageMilestonesJa } from "../ja";

export default {
  title: "Kamienie milowe",
  description:
    "Punkty, do których zmierza projekt, np. wydanie lub przegląd. Przypisz zadania do kamienia milowego, aby widzieć jego postęp w przeglądzie i na wykresie Gantta.",
  empty: "Brak kamieni milowych. Dodaj pierwszy poniżej.",
  name: "Nazwa",
  due: "Termin",
  tasks: "Ukończono {{done}} z {{total}} zadań",
  noTasks: "Brak zadań",
  add: "Dodaj kamień milowy",
  newName: "Nowy kamień milowy (np. Wydanie beta)",
  remove: "Usuń {{name}}",
  removeConfirm: "Naciśnij ponownie, aby usunąć. Zadania pozostaną, bez kamienia milowego.",
  readOnly: "Kamienie milowe mogą zmieniać edytorzy i administratorzy projektu.",
  errors: {
    milestone_name_required: "Wpisz nazwę.",
    milestone_name_too_long: "Użyj najwyżej 120 znaków.",
    milestone_name_taken: "Inny kamień milowy ma tę nazwę.",
    milestone_due_invalid: "Termin nie jest prawidłową datą.",
    failed: "Nie udało się zapisać.",
  },
} satisfies LocaleTranslation<typeof manageMilestonesJa, "pl">;
