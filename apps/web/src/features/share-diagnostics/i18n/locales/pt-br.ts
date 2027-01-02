import type { LocaleTranslation } from "@/shared/i18n";
import type { shareDiagnosticsJa } from "../ja";

export default {
  title: "Diagnóstico",
  help: "Versões, estado de prontidão e contagens de tarefas em segundo plano, para anexar a um relato de bug ou a uma pergunta. Nada é enviado automaticamente: confira, copie e compartilhe você mesmo.",
  notAvailable: "Somente proprietários e administradores da organização configurada primeiro podem ver o diagnóstico.",
  show: "Mostrar diagnóstico",
  refresh: "Atualizar",
  preview: "O que será copiado",
  review:
    "Confira antes de compartilhar. Não contém nomes, endereços de e-mail, URLs, tokens nem conteúdo de tarefas ou da wiki.",
  copy: "Copiar diagnóstico",
  copied: "Diagnóstico copiado.",
  loadFailed: "Não foi possível obter o diagnóstico. Tente novamente.",
  report: "Relatar um problema no GitHub",
} satisfies LocaleTranslation<typeof shareDiagnosticsJa, "pt-BR">;
