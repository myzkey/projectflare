import type { LocaleTranslation } from "@/shared/i18n";
import type { exportProjectJa } from "../ja";

export default {
  title: "Exportar",
  description:
    "Baixe os dados deste projeto como ZIP: tarefas (CSV e JSON), comentários, histórico, a wiki (Markdown), membros e configurações.",
  withFiles: "Incluir anexos",
  download: "Baixar ZIP",
  working: "Exportando…",
  progress: "{{kind}}: {{done}}/{{total}}",
  done: "{{name}} baixado",
  failed: "Não foi possível exportar o projeto",
} satisfies LocaleTranslation<typeof exportProjectJa, "pt-BR">;
