import type { LocaleTranslation } from "@/shared/i18n";
import type { editProfileJa } from "../ja";

export default {
  title: "Perfil",
  name: "Nome de exibição",
  nameHint: "Exibido nas tarefas atribuídas a você, nos seus comentários e nas listas de membros.",
  email: "E-mail",
  emailHint: "O e-mail com que você entrou pelo Cloudflare Access. Não pode ser alterado aqui.",
  saved: "Perfil salvo.",
  invalidName: "Informe um nome de exibição de 1 a 80 caracteres.",
} satisfies LocaleTranslation<typeof editProfileJa, "pt-BR">;
