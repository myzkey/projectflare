import type { LocaleTranslation } from "@/shared/i18n";
import type { layoutJa } from "../ja";

export default {
  signedIn: "Conectado",
  noWorkspace: "Sem organização",
  noProject: "Criar projeto",
  nav: {
    overview: "Visão geral",
    plan: "Gráfico de Gantt",
    integrations: "Integrações",
  },
} satisfies LocaleTranslation<typeof layoutJa, "pt-BR">;
