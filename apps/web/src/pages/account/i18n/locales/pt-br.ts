import type { LocaleTranslation } from "@/shared/i18n";
import type { accountJa } from "../ja";

export default {
  leave: "Sair",
  leaveConfirm: "Sair de {{name}}? Você não poderá abrir os projetos até que alguém o convide de novo.",
  leaveLastOwner: "Você é o único proprietário da organização. Torne outra pessoa proprietária primeiro.",
} satisfies LocaleTranslation<typeof accountJa, "pt-BR">;
