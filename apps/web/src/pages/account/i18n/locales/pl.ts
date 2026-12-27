import type { LocaleTranslation } from "@/shared/i18n";
import type { accountJa } from "../ja";

export default {
  title: "Ustawienia osobiste",
  display: "Wyświetlanie",
  language: "Język",
  languageHint: "Język aplikacji w tej przeglądarce.",
  memberships: "Członkostwa",
  membershipsHelp: "Organizacja i projekty, do których należysz, oraz Twoja rola w każdym z nich.",
  organization: "Organizacja",
  projects: "Projekty",
  open: "Otwórz",
  leave: "Opuść",
  leaveConfirm: "Opuścić {{name}}? Nie otworzysz jej projektów, dopóki ktoś znów Cię nie zaprosi.",
  leaveLastOwner: "Jesteś jedynym właścicielem organizacji. Najpierw uczyń właścicielem kogoś innego.",
} satisfies LocaleTranslation<typeof accountJa, "pl">;
