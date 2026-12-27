import type { LocaleTranslation } from "@/shared/i18n";
import type { projectJa } from "../ja";

export default {
  name: "Nome do projeto",
  description: "Descrição",
  create: "Criar projeto",
} satisfies LocaleTranslation<typeof projectJa, "pt-BR">;
