import type { LocaleTranslation } from "@/shared/i18n";
import type { inviteMemberJa } from "../ja";

export default {
  open: "Convidar membro",
  title: "Convidar para a organização",
  project: "Projeto para participar (opcional)",
  noProject: "Nenhum (somente a organização)",
  email: "Endereço de e-mail a convidar",
  send: "Enviar convite",
  sent: "Convite enviado para {{email}}.",
  added: "{{email}} foi adicionado ao projeto.",
  notSent: "Nenhum e-mail foi enviado. Envie este link para {{email}} (válido até {{date}}).",
  link: "Link de convite",
  copy: "Copiar",
  copied: "Link de convite copiado.",
  hint: "As pessoas convidadas entram quando fazem login com este endereço de e-mail. Antes, sua política do Cloudflare Access precisa permitir o login deste endereço (ou do domínio dele).",
  accessGuide: "Como permitir no Access",
} satisfies LocaleTranslation<typeof inviteMemberJa, "pt-BR">;
