import type { LocaleTranslation } from "@/shared/i18n";
import type { accountJa } from "../ja";

export default {
  title: "Configuración personal",
  display: "Visualización",
  language: "Idioma",
  languageHint: "El idioma de la app en este navegador.",
  memberships: "Membresías",
  membershipsHelp: "La organización y los proyectos a los que perteneces, y tu rol en cada uno.",
  organization: "Organización",
  projects: "Proyectos",
  open: "Abrir",
  leave: "Salir",
  leaveConfirm: "¿Salir de {{name}}? No podrás abrir sus proyectos hasta que alguien te vuelva a invitar.",
  leaveLastOwner: "Eres el único propietario de la organización. Primero haz propietario a otra persona.",
} satisfies LocaleTranslation<typeof accountJa, "es-419">;
