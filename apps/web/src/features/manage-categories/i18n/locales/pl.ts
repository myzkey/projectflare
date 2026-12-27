import type { LocaleTranslation } from "@/shared/i18n";
import type { manageCategoriesJa } from "../ja";

export default {
  title: "Kategorie",
  description:
    "Grupuj zadania według rodzaju pracy, np. projektowania, implementacji lub dokumentacji. Wybierz kategorię podczas tworzenia lub edycji zadania.",
  empty: "Brak kategorii. Dodaj pierwszą poniżej.",
  name: "Nazwa",
  color: "Kolor",
  tasks: "Zadania: {{count}}",
  tasks_one: "Zadania: {{count}}",
  tasks_few: "Zadania: {{count}}",
  tasks_many: "Zadania: {{count}}",
  noTasks: "Brak zadań",
  add: "Dodaj kategorię",
  newName: "Nowa kategoria (np. Projektowanie)",
  remove: "Usuń {{name}}",
  removeConfirm: "Naciśnij ponownie, aby usunąć. Zadania pozostaną, bez kategorii.",
  readOnly: "Kategorie mogą zmieniać edytorzy i administratorzy projektu.",
  errors: {
    category_name_required: "Wpisz nazwę.",
    category_name_too_long: "Użyj najwyżej 60 znaków.",
    category_name_taken: "Inna kategoria ma tę nazwę.",
    category_color_invalid: "Kolor jest nieprawidłowy.",
    failed: "Nie udało się zapisać.",
  },
} satisfies LocaleTranslation<typeof manageCategoriesJa, "pl">;
