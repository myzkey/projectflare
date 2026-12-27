import type { LocaleTranslation } from "@/shared/i18n";
import type { editProjectJa } from "../ja";

export default {
  edit: "Configurações do projeto",
  general: "Detalhes",
  help: "A descrição e o período aparecem em Sobre este projeto, na visão geral.",
  icon: "Ícone",
  color: "Cor",
  none: "Nenhum",
  colors: {
    blue: "Azul",
    teal: "Verde-azulado",
    violet: "Violeta",
    amber: "Âmbar",
    rose: "Rosa",
    green: "Verde",
  },
  otherIcon: "Outro emoji",
  otherIconHelp: "Digite ou cole um emoji que não esteja na lista.",
  iconRule: "Escolha um único emoji para o ícone.",
  key: "Chave",
  keyHelp:
    "O início dos IDs das tarefas ({{example}}): 2–6 letras ou dígitos, começando com uma letra, único na organização.",
  keyChangeWarning:
    "Uma nova chave altera o ID de todas as tarefas deste projeto para {{key}}-1 e assim por diante. Links e anotações com os IDs antigos não as encontrarão mais.",
  keyRule: "Use de 2 a 6 letras ou dígitos, começando com uma letra.",
  keyTaken: "Outro projeto usa esta chave.",
  failed: "Não foi possível salvar: {{message}}",
  periodRule: "A data de término deve ser igual ou posterior à data de início.",
  saved: "Projeto atualizado.",
  adminsOnly: "Somente os administradores do projeto podem editá-lo.",
} satisfies LocaleTranslation<typeof editProjectJa, "pt-BR">;
