import type { LocaleTranslation } from "@/shared/i18n";
import type { taskStatusesJa } from "../ja";

export default {
  title: "Estados",
  count: "{{count}} estados",
  name: "Nombre del estado",
  color: "Color del estado",
  position: "Posición",
  new: "Nuevo estado",
  done: "Completado",
} satisfies LocaleTranslation<typeof taskStatusesJa, "es-419">;
