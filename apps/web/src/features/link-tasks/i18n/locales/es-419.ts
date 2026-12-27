import type { LocaleTranslation } from "@/shared/i18n";
import type { linkTasksJa } from "../ja";

export default {
  title: "Dependencias",
  count_one: "{{count}} dependencia",
  count_many: "{{count}} dependencias",
  count: "{{count}} dependencias",
  hint: "La segunda tarea empieza cuando termina la primera.",
  empty: "Aún no hay dependencias.",
  submit: "Vincular tareas",
  predecessor: "Hacer primero",
  successor: "Luego empezar",
  sameTask: "Elige dos tareas distintas.",
} satisfies LocaleTranslation<typeof linkTasksJa, "es-419">;
