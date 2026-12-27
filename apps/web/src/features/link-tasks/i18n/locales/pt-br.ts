import type { LocaleTranslation } from "@/shared/i18n";
import type { linkTasksJa } from "../ja";

export default {
  title: "Dependências",
  count: "{{count}} dependências",
  count_zero: "{{count}} dependências",
  count_one: "{{count}} dependência",
  count_many: "{{count}} dependências",
  hint: "A segunda tarefa começa depois que a primeira termina.",
  empty: "Nenhuma dependência ainda.",
  submit: "Vincular tarefas",
  predecessor: "Fazer primeiro",
  successor: "Depois começar",
  sameTask: "Escolha duas tarefas diferentes.",
} satisfies LocaleTranslation<typeof linkTasksJa, "pt-BR">;
