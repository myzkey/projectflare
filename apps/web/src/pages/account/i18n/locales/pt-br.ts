import type { LocaleTranslation } from "@/shared/i18n";
import type { accountJa } from "../ja";

export default {
  title: "Configurações pessoais",
  display: "Exibição",
  language: "Idioma",
  languageHint: "O idioma do app neste navegador.",
  memberships: "Participações",
  membershipsHelp: "A organização e os projetos dos quais você participa, e sua função em cada um.",
  organization: "Organização",
  projects: "Projetos",
  open: "Abrir",
  leave: "Sair",
  leaveConfirm: "Sair de {{name}}? Você não poderá abrir os projetos até que alguém o convide de novo.",
  leaveLastOwner: "Você é o único proprietário da organização. Torne outra pessoa proprietária primeiro.",
} satisfies LocaleTranslation<typeof accountJa, "pt-BR">;
