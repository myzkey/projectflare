import type { LocaleTranslation } from "@/shared/i18n";
import type { accountJa } from "../ja";

export default {
  leave: "Salir",
  leaveConfirm: "¿Salir de {{name}}? No podrás abrir sus proyectos hasta que alguien te vuelva a invitar.",
  leaveLastOwner: "Eres el único propietario de la organización. Primero haz propietario a otra persona.",
} satisfies LocaleTranslation<typeof accountJa, "es-419">;
