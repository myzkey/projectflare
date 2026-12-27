import type { LocaleTranslation } from "@/shared/i18n";
import type { projectJa } from "../ja";

export default {
  name: "Nombre del proyecto",
  description: "Descripción",
  create: "Crear proyecto",
} satisfies LocaleTranslation<typeof projectJa, "es-419">;
